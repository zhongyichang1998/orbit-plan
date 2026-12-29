import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const emitGovernanceEventMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const workspaceFindUniqueMock = vi.fn();
const budgetLineFindFirstMock = vi.fn();
const costEntryCreateMock = vi.fn();
const costEntryFindFirstMock = vi.fn();
const costEntryUpdateMock = vi.fn();
const costEntryDeleteMock = vi.fn();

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
    workspace: {
      findUnique: (...args: unknown[]) => workspaceFindUniqueMock(...args),
    },
    budgetLine: {
      findFirst: (...args: unknown[]) => budgetLineFindFirstMock(...args),
    },
    costEntry: {
      create: (...args: unknown[]) => costEntryCreateMock(...args),
      findFirst: (...args: unknown[]) => costEntryFindFirstMock(...args),
      update: (...args: unknown[]) => costEntryUpdateMock(...args),
      delete: (...args: unknown[]) => costEntryDeleteMock(...args),
    },
  },
}));

import { POST } from "@/app/api/v1/projects/[projectId]/finance/costs/route";
import {
  DELETE,
  PATCH,
} from "@/app/api/v1/projects/[projectId]/finance/costs/[costId]/route";

function makeAuth(): AuthContextDTO {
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
      financialClosedThrough: "2026-11-30T00:00:00.000Z",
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
  };
}

function makeCostRow(overrides?: Record<string, unknown>) {
  return {
    id: "cost-1",
    projectId: "proj-1",
    budgetLineId: null,
    title: "云服务器采购",
    type: "OPEX",
    category: "VENDOR",
    amount: 12000,
    incurredDate: new Date("2026-12-10T00:00:00.000Z"),
    vendor: "CloudCo",
    notes: null,
    recordedById: "u-pm",
    createdAt: new Date("2026-12-10T00:00:00.000Z"),
    updatedAt: new Date("2026-12-10T00:00:00.000Z"),
    budgetLine: null,
    recordedBy: { id: "u-pm", name: "陈浩", email: "pm@orbitplan.local" },
    ...overrides,
  };
}

const fakeEvm = {
  bac: 100000,
  ac: 12000,
  ev: 20000,
  pv: 20000,
  cpi: 1.67,
  spi: 1,
  health: "HEALTHY",
};

describe("GAP-02 & GAP-04 (AC-35, AC-42, AC-43): manual cost close-period lock, anti-double-counting & PATCH", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "核心平台",
      ownerId: "u-pm",
      autoLaborCosting: true,
      status: "ACTIVE",
    });
    workspaceFindUniqueMock.mockResolvedValue({
      financialClosedThrough: new Date("2026-11-30T00:00:00.000Z"),
    });
    loadProjectFinanceBundleMock.mockResolvedValue({ evm: fakeEvm });
  });

  describe("POST /api/v1/projects/[projectId]/finance/costs", () => {
    it("blocks manual cost creation on or before financialClosedThrough (403)", async () => {
      const res = await POST(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "补录11月账单",
            type: "OPEX",
            category: "VENDOR",
            amount: 5000,
            incurredDate: "2026-11-30T23:59:59.000Z",
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      const payload = await res.json();

      expect(res.status).toBe(403);
      expect(payload.error).toContain("2026-11-30");
      expect(costEntryCreateMock).not.toHaveBeenCalled();
    });

    it("blocks manual LABOR entry inside closed period with 403 before autoLaborCosting 409", async () => {
      const res = await POST(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "关账期内手工人力成本",
            type: "OPEX",
            category: "LABOR",
            amount: 8000,
            incurredDate: "2026-11-15",
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      const payload = await res.json();

      expect(res.status).toBe(403);
      expect(payload.error).toContain("2026-11-30");
      expect(costEntryCreateMock).not.toHaveBeenCalled();
    });

    it("blocks manual LABOR entry when autoLaborCosting is enabled (409)", async () => {
      const res = await POST(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "手工人力成本",
            type: "OPEX",
            category: "LABOR",
            amount: 8000,
            incurredDate: "2026-12-05",
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );

      expect(res.status).toBe(409);
      expect(costEntryCreateMock).not.toHaveBeenCalled();
    });

    it("creates manual VENDOR entry after closed period and emits COST_RECORDED (201)", async () => {
      costEntryCreateMock.mockResolvedValueOnce(makeCostRow({ incurredDate: new Date("2026-12-01T00:00:00.000Z") }));

      const res = await POST(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "云服务器采购",
            type: "OPEX",
            category: "VENDOR",
            amount: 12000,
            incurredDate: "2026-12-01",
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      const payload = await res.json();

      expect(res.status).toBe(201);
      expect(payload.costEntry.id).toBe("cost-1");
      expect(payload.evm).toEqual(fakeEvm);
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({
            action: "COST_RECORDED",
            entityType: "FINANCE",
          }),
        })
      );
    });

    it("allows manual LABOR entry when autoLaborCosting is disabled (201)", async () => {
      projectFindFirstMock.mockResolvedValue({
        id: "proj-1",
        code: "PRJ-001",
        name: "核心平台",
        ownerId: "u-pm",
        autoLaborCosting: false,
        status: "ACTIVE",
      });
      costEntryCreateMock.mockResolvedValueOnce(makeCostRow({ category: "LABOR" }));

      const res = await POST(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "手工人力成本",
            type: "OPEX",
            category: "LABOR",
            amount: 12000,
            incurredDate: "2026-12-05",
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(res.status).toBe(201);
    });

    it("rejects unauthorized non-project PM with 403", async () => {
      projectFindFirstMock.mockResolvedValueOnce({
        id: "proj-1",
        code: "PRJ-001",
        name: "核心平台",
        ownerId: "u-other",
        autoLaborCosting: true,
        status: "ACTIVE",
      });
      projectMemberFindUniqueMock.mockResolvedValueOnce(null);

      const res = await POST(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "越权费用",
            amount: 100,
            incurredDate: "2026-12-05",
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(res.status).toBe(403);
    });
  });

  describe("PATCH /api/v1/projects/[projectId]/finance/costs/[costId]", () => {
    it("blocks editing a cost whose original incurredDate is in a closed period even if moved to open date (403)", async () => {
      costEntryFindFirstMock.mockResolvedValueOnce({
        id: "cost-1",
        title: "旧费用",
        type: "OPEX",
        category: "VENDOR",
        amount: 3000,
        incurredDate: new Date("2026-11-25T00:00:00.000Z"),
        budgetLineId: null,
      });

      const res = await PATCH(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ incurredDate: "2026-12-05", amount: 4000 }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      expect(res.status).toBe(403);
      expect(costEntryUpdateMock).not.toHaveBeenCalled();
    });

    it("blocks moving an open-period cost into a closed period (403)", async () => {
      costEntryFindFirstMock.mockResolvedValueOnce({
        id: "cost-1",
        title: "开放期费用",
        type: "OPEX",
        category: "VENDOR",
        amount: 3000,
        incurredDate: new Date("2026-12-05T00:00:00.000Z"),
        budgetLineId: null,
      });

      const res = await PATCH(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ incurredDate: "2026-11-30" }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      expect(res.status).toBe(403);
      expect(costEntryUpdateMock).not.toHaveBeenCalled();
    });

    it("blocks switching category to LABOR when autoLaborCosting is enabled (409)", async () => {
      costEntryFindFirstMock.mockResolvedValueOnce({
        id: "cost-1",
        title: "外包费用",
        type: "OPEX",
        category: "VENDOR",
        amount: 3000,
        incurredDate: new Date("2026-12-05T00:00:00.000Z"),
        budgetLineId: null,
      });

      const res = await PATCH(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ category: "LABOR" }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      expect(res.status).toBe(409);
      expect(costEntryUpdateMock).not.toHaveBeenCalled();
    });

    it("updates open-period cost, returns { cost, evm }, and emits COST_UPDATED audit (200)", async () => {
      costEntryFindFirstMock.mockResolvedValueOnce({
        id: "cost-1",
        title: "外包费用",
        type: "OPEX",
        category: "VENDOR",
        amount: 3000,
        incurredDate: new Date("2026-12-05T00:00:00.000Z"),
        budgetLineId: null,
      });
      costEntryUpdateMock.mockResolvedValueOnce(
        makeCostRow({
          title: "外包费用（调价）",
          type: "CAPEX",
          category: "SOFTWARE",
          amount: 15000.56,
        })
      );

      const res = await PATCH(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "外包费用（调价）",
            type: "CAPEX",
            category: "SOFTWARE",
            amount: 15000.556,
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      const payload = await res.json();

      expect(res.status).toBe(200);
      expect(payload.cost.amount).toBe(15000.56);
      expect(payload.evm).toEqual(fakeEvm);
      expect(costEntryUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "cost-1" },
          data: expect.objectContaining({ amount: 15000.56 }),
        })
      );
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({
            action: "COST_UPDATED",
            entityType: "FINANCE",
            metadata: expect.objectContaining({
              previousAmount: 3000,
              amount: 15000.56,
              previousCategory: "VENDOR",
              category: "SOFTWARE",
            }),
          }),
        })
      );
    });

    it("returns 404 when updating non-existent cost entry", async () => {
      costEntryFindFirstMock.mockResolvedValueOnce(null);

      const res = await PATCH(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/missing", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount: 100 }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "missing" }) }
      );
      expect(res.status).toBe(404);
    });
  });

  describe("DELETE /api/v1/projects/[projectId]/finance/costs/[costId]", () => {
    it("blocks deleting a cost in a closed period (403)", async () => {
      costEntryFindFirstMock.mockResolvedValueOnce({
        id: "cost-1",
        title: "已关账费用",
        amount: 2000,
        incurredDate: new Date("2026-11-30T00:00:00.000Z"),
      });

      const res = await DELETE(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      expect(res.status).toBe(403);
      expect(costEntryDeleteMock).not.toHaveBeenCalled();
    });

    it("deletes an open-period cost, returns { ok: true, evm }, and emits COST_DELETED (200)", async () => {
      costEntryFindFirstMock.mockResolvedValueOnce({
        id: "cost-1",
        title: "待删费用",
        amount: 2000,
        incurredDate: new Date("2026-12-01T00:00:00.000Z"),
      });
      costEntryDeleteMock.mockResolvedValueOnce({ id: "cost-1" });

      const res = await DELETE(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      const payload = await res.json();

      expect(res.status).toBe(200);
      expect(payload).toEqual({ ok: true, evm: fakeEvm });
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({ action: "COST_DELETED" }),
        })
      );
    });
  });
});

describe("v1.2-1 lifecycle financial lock: CostEntry only writable on ACTIVE in ENTERPRISE", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    workspaceFindUniqueMock.mockResolvedValue({
      financialClosedThrough: new Date("2026-11-30T00:00:00.000Z"),
    });
    loadProjectFinanceBundleMock.mockResolvedValue({ evm: fakeEvm });
  });

  it("rejects POST/PATCH/DELETE costs with 403 for PLANNING/ON_HOLD/COMPLETED/ARCHIVED/CANCELLED", async () => {
    for (const status of ["PLANNING", "ON_HOLD", "COMPLETED", "ARCHIVED", "CANCELLED"]) {
      projectFindFirstMock.mockResolvedValue({
        id: "proj-1",
        code: "PRJ-001",
        name: "核心平台",
        ownerId: "u-pm",
        autoLaborCosting: false,
        status,
      });
      costEntryFindFirstMock.mockResolvedValue(makeCostRow());

      const postRes = await POST(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "测试费用",
            type: "OPEX",
            category: "VENDOR",
            amount: 1000,
            incurredDate: "2026-12-10T00:00:00.000Z",
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(postRes.status).toBe(403);

      const patchRes = await PATCH(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount: 2000 }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      expect(patchRes.status).toBe(403);

      const deleteRes = await DELETE(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/costs/cost-1", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ projectId: "proj-1", costId: "cost-1" }) }
      );
      expect(deleteRes.status).toBe(403);
    }
    expect(costEntryCreateMock).not.toHaveBeenCalled();
    expect(costEntryUpdateMock).not.toHaveBeenCalled();
    expect(costEntryDeleteMock).not.toHaveBeenCalled();
  });
});
