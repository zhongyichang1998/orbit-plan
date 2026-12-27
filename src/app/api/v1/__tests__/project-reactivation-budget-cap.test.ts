import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const computeBudgetCapWarningsMock = vi.fn();
const validateProgramPortfolioHierarchyMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const emitGovernanceEventMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectFindUniqueMock = vi.fn();
const projectFindUniqueOrThrowMock = vi.fn();
const projectCreateMock = vi.fn();
const projectUpdateMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const projectMemberUpsertMock = vi.fn();
const workspaceFindUniqueMock = vi.fn();
const workspaceMemberFindUniqueMock = vi.fn();
const budgetLineAggregateMock = vi.fn();

const txMock = {
  project: {
    create: (...args: unknown[]) => projectCreateMock(...args),
    update: (...args: unknown[]) => projectUpdateMock(...args),
    findUniqueOrThrow: (...args: unknown[]) => projectFindUniqueOrThrowMock(...args),
  },
  projectMember: {
    upsert: (...args: unknown[]) => projectMemberUpsertMock(...args),
  },
  resourceAllocation: {
    deleteMany: vi.fn(),
    updateMany: vi.fn(),
  },
};

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-finance", () => ({
  computeBudgetCapWarnings: (...args: unknown[]) => computeBudgetCapWarningsMock(...args),
  validateProgramPortfolioHierarchy: (...args: unknown[]) =>
    validateProgramPortfolioHierarchyMock(...args),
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
      findUnique: (...args: unknown[]) => projectFindUniqueMock(...args),
    },
    projectMember: {
      findUnique: (...args: unknown[]) => projectMemberFindUniqueMock(...args),
    },
    workspace: {
      findUnique: (...args: unknown[]) => workspaceFindUniqueMock(...args),
    },
    workspaceMember: {
      findUnique: (...args: unknown[]) => workspaceMemberFindUniqueMock(...args),
    },
    budgetLine: {
      aggregate: (...args: unknown[]) => budgetLineAggregateMock(...args),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import { POST as createProject } from "@/app/api/v1/projects/route";
import { PATCH as patchProject } from "@/app/api/v1/projects/[projectId]/route";

function makeAuth(role: "PMO" | "PROJECT_MANAGER"): AuthContextDTO {
  const isPmo = role === "PMO";
  return {
    user: {
      id: isPmo ? "u-pmo" : "u-pm",
      email: isPmo ? "pmo@orbitplan.local" : "pm@orbitplan.local",
      name: isPmo ? "林悦" : "陈浩",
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
      role,
      memberCount: 5,
      projectCount: 3,
    },
    role,
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio: isPmo,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
    },
    workspaces: [],
  };
}

function makeProjectRow(overrides?: Record<string, unknown>) {
  return {
    id: "proj-1",
    workspaceId: "ws-ent",
    portfolioId: "pf-1",
    programId: "pg-1",
    code: "PRJ-001",
    name: "已归档项目",
    description: null,
    status: "ARCHIVED",
    ragStatus: "GREEN",
    priority: "MEDIUM",
    ownerId: "u-pm",
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    endDate: new Date("2026-06-30T00:00:00.000Z"),
    autoScheduleDates: false,
    autoLaborCosting: true,
    pausedAt: null,
    cancelledAt: null,
    cancelReason: null,
    releasedBudget: 0,
    progress: 20,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    sourceDemand: null,
    owner: { id: "u-pm", name: "陈浩", email: "pm@orbitplan.local" },
    portfolio: { id: "pf-1", code: "PF-1", name: "战略组合" },
    program: { id: "pg-1", code: "PG-1", name: "核心项目群" },
    tasks: [],
    ...overrides,
  };
}

describe("GAP-05 (AC-40) & AC-41: project reactivation budgetCap gate & demand intake gates", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO"), response: null });
    workspaceFindUniqueMock.mockResolvedValue({
      type: "ENTERPRISE",
      enforceDemandIntake: true,
    });
    workspaceMemberFindUniqueMock.mockResolvedValue({ userId: "u-pm" });
    validateProgramPortfolioHierarchyMock.mockResolvedValue({
      ok: true,
      portfolioId: "pf-1",
      programId: "pg-1",
    });
    projectFindFirstMock.mockResolvedValue(makeProjectRow());
    projectFindUniqueMock.mockResolvedValue(null);
    budgetLineAggregateMock.mockResolvedValue({ _sum: { plannedAmount: 600000 } });
    computeBudgetCapWarningsMock.mockResolvedValue([
      "项目群「核心项目群」预算占用将达 ¥1,300,000 / 上限 ¥1,000,000（130%，超帽预警）",
    ]);
  });

  it("blocks reactivating ARCHIVED project with 409 BUDGET_CAP_EXCEEDED when override reason is missing", async () => {
    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    const payload = await res.json();

    expect(res.status).toBe(409);
    expect(payload.code).toBe("BUDGET_CAP_EXCEEDED");
    expect(payload.budgetCapWarnings).toHaveLength(1);
    expect(computeBudgetCapWarningsMock).toHaveBeenCalledWith("ws-ent", {
      portfolioId: "pf-1",
      programId: "pg-1",
      additionalBac: 600000,
      excludeProjectId: "proj-1",
    });
    expect(projectUpdateMock).not.toHaveBeenCalled();
  });

  it("blocks reactivating CANCELLED project to PLANNING when breaching budgetCap (409)", async () => {
    projectFindFirstMock.mockResolvedValue(
      makeProjectRow({ status: "CANCELLED", cancelledAt: new Date("2026-05-01T00:00:00.000Z") })
    );

    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PLANNING", budgetCapOverrideReason: "   " }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    const payload = await res.json();

    expect(res.status).toBe(409);
    expect(payload.code).toBe("BUDGET_CAP_EXCEEDED");
    expect(projectUpdateMock).not.toHaveBeenCalled();
  });

  it("allows reactivating ARCHIVED project when budgetCapOverrideReason is provided and audits it (200)", async () => {
    projectUpdateMock.mockResolvedValueOnce({});
    projectFindUniqueOrThrowMock.mockResolvedValueOnce(makeProjectRow({ status: "ACTIVE" }));

    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "ACTIVE",
          budgetCapOverrideReason: "投委会特批重启",
        }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(payload.project.status).toBe("ACTIVE");
    expect(emitGovernanceEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({
          action: "PROJECT_UPDATED",
          metadata: expect.objectContaining({
            budgetCapOverrideReason: "投委会特批重启",
          }),
        }),
      })
    );
  });

  it("resets cancelledAt, cancelReason, and releasedBudget when reactivating CANCELLED project and preserves prior values in AuditLog", async () => {
    const priorCancelledAt = new Date("2026-05-01T00:00:00.000Z");
    projectFindFirstMock.mockResolvedValue(
      makeProjectRow({
        status: "CANCELLED",
        cancelledAt: priorCancelledAt,
        cancelReason: "Q2 优先级调整止损",
        releasedBudget: 350000,
      })
    );
    projectUpdateMock.mockResolvedValueOnce({});
    projectFindUniqueOrThrowMock.mockResolvedValueOnce(
      makeProjectRow({
        status: "ACTIVE",
        cancelledAt: null,
        cancelReason: null,
        releasedBudget: 0,
      })
    );

    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "ACTIVE",
          budgetCapOverrideReason: "战略恢复重启",
        }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(payload.project).toMatchObject({
      status: "ACTIVE",
      cancelledAt: null,
      cancelReason: null,
      releasedBudget: 0,
    });
    expect(projectUpdateMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: "proj-1" },
        data: expect.objectContaining({
          status: "ACTIVE",
          cancelledAt: null,
          cancelReason: null,
          releasedBudget: 0,
        }),
      })
    );
    expect(emitGovernanceEventMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({
          action: "PROJECT_UPDATED",
          metadata: expect.objectContaining({
            previousCancelledAt: priorCancelledAt.toISOString(),
            previousCancelReason: "Q2 优先级调整止损",
            previousReleasedBudget: 350000,
            budgetCapOverrideReason: "战略恢复重启",
          }),
        }),
      })
    );
  });

  it("skips budgetCap block when reactivating a project with zero BAC (200)", async () => {
    budgetLineAggregateMock.mockResolvedValueOnce({ _sum: { plannedAmount: 0 } });
    projectUpdateMock.mockResolvedValueOnce({});
    projectFindUniqueOrThrowMock.mockResolvedValueOnce(makeProjectRow({ status: "ACTIVE" }));

    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    expect(computeBudgetCapWarningsMock).not.toHaveBeenCalled();
  });

  it("blocks non-PMO from bypassing demand intake via ON_HOLD -> ACTIVE or creating ACTIVE/ON_HOLD directly (403)", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PROJECT_MANAGER"), response: null });
    projectFindFirstMock.mockResolvedValue(
      makeProjectRow({ status: "ON_HOLD", sourceDemand: null })
    );

    const bypassPatch = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(bypassPatch.status).toBe(403);

    const rollbackPatch = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PLANNING" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(rollbackPatch.status).toBe(403);

    const directActive = await createProject(
      new NextRequest("http://localhost/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "PRJ-NEW", name: "黑户项目", status: "ACTIVE" }),
      })
    );
    expect(directActive.status).toBe(403);

    const directOnHold = await createProject(
      new NextRequest("http://localhost/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "PRJ-HOLD", name: "绕过暂停", status: "ON_HOLD" }),
      })
    );
    expect(directOnHold.status).toBe(403);
  });

  it("allows non-PMO to create a PLANNING project when demand intake is enforced (201)", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PROJECT_MANAGER"), response: null });
    projectCreateMock.mockResolvedValueOnce({ id: "proj-new" });
    projectFindUniqueOrThrowMock.mockResolvedValueOnce(
      makeProjectRow({ id: "proj-new", code: "PRJ-PLAN", status: "PLANNING" })
    );

    const res = await createProject(
      new NextRequest("http://localhost/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "PRJ-PLAN",
          name: "规划中项目",
          status: "PLANNING",
          template: "BLANK",
          endDate: "2027-06-30",
        }),
      })
    );
    expect(res.status).toBe(201);
    expect(projectCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "PLANNING",
          autoScheduleDates: false,
        }),
      })
    );
  });
});
