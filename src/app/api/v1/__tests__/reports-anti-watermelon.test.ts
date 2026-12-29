import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const emitGovernanceEventMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const projectUpdateMock = vi.fn();
const statusReportFindFirstMock = vi.fn();
const statusReportUpdateMock = vi.fn();
const statusReportDeleteMock = vi.fn();

const txMock = {
  statusReport: {
    update: (...args: unknown[]) => statusReportUpdateMock(...args),
  },
  project: {
    update: (...args: unknown[]) => projectUpdateMock(...args),
  },
};

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-finance", () => ({
  loadProjectFinanceBundle: (...args: unknown[]) => loadProjectFinanceBundleMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
    },
    projectMember: {
      findUnique: (...args: unknown[]) => projectMemberFindUniqueMock(...args),
    },
    statusReport: {
      findFirst: (...args: unknown[]) => statusReportFindFirstMock(...args),
      delete: (...args: unknown[]) => statusReportDeleteMock(...args),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import {
  DELETE,
  PATCH,
} from "@/app/api/v1/projects/[projectId]/reports/[reportId]/route";

function makeAuth(overrides?: Partial<AuthContextDTO>): AuthContextDTO {
  return {
    user: {
      id: "u-pm",
      email: "pm@orbitplan.local",
      name: "陈浩",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: "ws-ent",
      name: "星轨科技",
      slug: "orbit-ent",
      type: "ENTERPRISE",
      description: null,
      enforceDemandIntake: true,
      financialClosedThrough: null,
      role: "PROJECT_MANAGER",
      memberCount: 5,
      projectCount: 3,
    },
    role: "PROJECT_MANAGER",
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio: false,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
    },
    workspaces: [],
    ...overrides,
  };
}

function makeReportRow(overrides?: Record<string, unknown>) {
  return {
    id: "rep-1",
    projectId: "proj-1",
    periodLabel: "2026年第52周",
    reportDate: new Date("2026-12-25T00:00:00.000Z"),
    overallRag: "AMBER",
    scheduleRag: "AMBER",
    scopeRag: "GREEN",
    riskRag: "RED",
    progressSnapshot: 45,
    summary: "核心联调推进中",
    accomplishments: null,
    nextWeekPlan: null,
    blockers: null,
    evmHealthSnapshot: "CRITICAL",
    cpiSnapshot: 0.72,
    spiSnapshot: 0.68,
    ragOverrideReason: null,
    authorId: "u-pm",
    createdAt: new Date("2026-12-25T00:00:00.000Z"),
    updatedAt: new Date("2026-12-25T00:00:00.000Z"),
    author: { id: "u-pm", name: "陈浩", email: "pm@orbitplan.local" },
    ...overrides,
  };
}

function makePatchReq(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/v1/projects/proj-1/reports/rep-1", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GAP-01 / AC-25: PATCH & DELETE /api/v1/projects/[projectId]/reports/[reportId]", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "核心平台",
      ownerId: "u-pm",
      ragStatus: "AMBER",
    });
    statusReportFindFirstMock.mockResolvedValue({
      id: "rep-1",
      periodLabel: "2026年第52周",
      overallRag: "AMBER",
      ragOverrideReason: null,
      evmHealthSnapshot: "CRITICAL",
      cpiSnapshot: 0.72,
      spiSnapshot: 0.68,
    });
    loadProjectFinanceBundleMock.mockResolvedValue({
      evm: { health: "CRITICAL", cpi: 0.71, spi: 0.69 },
    });
  });

  it("returns 401 when unauthenticated", async () => {
    requireApiAuthMock.mockResolvedValueOnce({
      auth: null,
      response: NextResponse.json({ error: "请先登录" }, { status: 401 }),
    });

    const res = await PATCH(makePatchReq({ overallRag: "RED" }), {
      params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 when caller is neither owner, project PM, nor PMO+", async () => {
    projectFindFirstMock.mockResolvedValueOnce({
      id: "proj-1",
      code: "PRJ-001",
      name: "核心平台",
      ownerId: "u-other-pm",
      ragStatus: "AMBER",
    });
    projectMemberFindUniqueMock.mockResolvedValueOnce({ role: "MEMBER" });

    const res = await PATCH(makePatchReq({ overallRag: "RED" }), {
      params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }),
    });
    expect(res.status).toBe(403);
    expect(statusReportUpdateMock).not.toHaveBeenCalled();
  });

  it("blocks changing overallRag to GREEN under CRITICAL EVM without ragOverrideReason (400)", async () => {
    const res = await PATCH(makePatchReq({ overallRag: "GREEN" }), {
      params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }),
    });
    const payload = await res.json();

    expect(res.status).toBe(400);
    expect(payload.error).toContain("GREEN");
    expect(statusReportUpdateMock).not.toHaveBeenCalled();
    expect(emitGovernanceEventMock).not.toHaveBeenCalled();
  });

  it("blocks PATCH setting GREEN under critical pending-labor CPI even when approved CPI is healthy (400)", async () => {
    statusReportFindFirstMock.mockResolvedValueOnce({
      id: "rep-1",
      periodLabel: "2026年第52周",
      overallRag: "AMBER",
      ragOverrideReason: null,
      evmHealthSnapshot: "HEALTHY",
      cpiSnapshot: 1.02,
      spiSnapshot: 1.0,
      cpiWithPendingSnapshot: null,
    });
    loadProjectFinanceBundleMock.mockResolvedValueOnce({
      evm: {
        health: "HEALTHY",
        cpi: 1.02,
        spi: 1.0,
        healthWithPending: "CRITICAL",
        cpiWithPending: 0.78,
      },
    });

    const res = await PATCH(makePatchReq({ overallRag: "GREEN" }), {
      params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }),
    });
    const payload = await res.json();

    expect(res.status).toBe(400);
    expect(payload.error).toContain("含待批工时");
    expect(statusReportUpdateMock).not.toHaveBeenCalled();
    expect(emitGovernanceEventMock).not.toHaveBeenCalled();
  });

  it("blocks whitespace-only ragOverrideReason when setting GREEN under CRITICAL EVM (400)", async () => {
    const res = await PATCH(
      makePatchReq({ overallRag: "GREEN", ragOverrideReason: "    " }),
      { params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }) }
    );
    expect(res.status).toBe(400);
    expect(statusReportUpdateMock).not.toHaveBeenCalled();
  });

  it("blocks clearing ragOverrideReason on an existing GREEN report under CRITICAL EVM (400)", async () => {
    statusReportFindFirstMock.mockResolvedValueOnce({
      id: "rep-1",
      periodLabel: "2026年第52周",
      overallRag: "GREEN",
      ragOverrideReason: "原特批解释",
      evmHealthSnapshot: "CRITICAL",
      cpiSnapshot: 0.72,
      spiSnapshot: 0.68,
    });

    const res = await PATCH(makePatchReq({ ragOverrideReason: "" }), {
      params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }),
    });
    expect(res.status).toBe(400);
    expect(statusReportUpdateMock).not.toHaveBeenCalled();
  });

  it("falls back to report evmHealthSnapshot when live finance bundle is null (400)", async () => {
    loadProjectFinanceBundleMock.mockResolvedValueOnce(null);

    const res = await PATCH(makePatchReq({ overallRag: "GREEN" }), {
      params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }),
    });
    expect(res.status).toBe(400);
    expect(statusReportUpdateMock).not.toHaveBeenCalled();
  });

  it("allows GREEN with valid ragOverrideReason, syncs Project.ragStatus, and emits REPORT_UPDATED audit", async () => {
    statusReportUpdateMock.mockResolvedValueOnce(
      makeReportRow({
        overallRag: "GREEN",
        ragOverrideReason: "追加预算已批复，下周恢复健康",
      })
    );
    projectUpdateMock.mockResolvedValueOnce({});

    const res = await PATCH(
      makePatchReq({
        overallRag: "GREEN",
        ragOverrideReason: "  追加预算已批复，下周恢复健康  ",
        syncProjectRag: true,
      }),
      { params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }) }
    );
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(payload.projectRagStatus).toBe("GREEN");
    expect(payload.report.overallRag).toBe("GREEN");
    expect(projectUpdateMock).toHaveBeenCalledWith({
      where: { id: "proj-1" },
      data: { ragStatus: "GREEN" },
    });
    expect(emitGovernanceEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({
          action: "REPORT_UPDATED",
          entityType: "REPORT",
          entityId: "rep-1",
          metadata: expect.objectContaining({
            overallRag: "GREEN",
            evmHealth: "CRITICAL",
            ragOverrideReason: "追加预算已批复，下周恢复健康",
            syncProjectRag: true,
          }),
        }),
      })
    );
  });

  it("does not update Project.ragStatus when syncProjectRag is false/omitted", async () => {
    statusReportUpdateMock.mockResolvedValueOnce(makeReportRow({ overallRag: "RED" }));

    const res = await PATCH(makePatchReq({ overallRag: "RED" }), {
      params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }),
    });
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(payload.projectRagStatus).toBe("AMBER");
    expect(projectUpdateMock).not.toHaveBeenCalled();
    expect(emitGovernanceEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({ action: "REPORT_UPDATED" }),
      })
    );
  });

  it("returns 404 when deleting a missing report and 200 when valid", async () => {
    statusReportFindFirstMock.mockResolvedValueOnce(null);
    const missingRes = await DELETE(
      new NextRequest("http://localhost/api/v1/projects/proj-1/reports/rep-x", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ projectId: "proj-1", reportId: "rep-x" }) }
    );
    expect(missingRes.status).toBe(404);

    statusReportFindFirstMock.mockResolvedValueOnce({
      id: "rep-1",
      periodLabel: "2026年第52周",
      overallRag: "AMBER",
    });
    statusReportDeleteMock.mockResolvedValueOnce({ id: "rep-1" });
    const okRes = await DELETE(
      new NextRequest("http://localhost/api/v1/projects/proj-1/reports/rep-1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ projectId: "proj-1", reportId: "rep-1" }) }
    );
    expect(okRes.status).toBe(200);
    expect(statusReportDeleteMock).toHaveBeenCalledWith({ where: { id: "rep-1" } });
    expect(emitGovernanceEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({
          action: "REPORT_DELETED",
          entityType: "REPORT",
          entityId: "rep-1",
          metadata: expect.objectContaining({
            projectId: "proj-1",
            periodLabel: "2026年第52周",
            overallRag: "AMBER",
          }),
        }),
      })
    );
  });
});
