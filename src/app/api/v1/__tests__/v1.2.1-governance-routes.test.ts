import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const computeBudgetCapWarningsMock = vi.fn();
const loadWorkspaceRateMapMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectFindUniqueMock = vi.fn();
const projectDeleteMock = vi.fn();
const projectUpdateMock = vi.fn();
const projectFindUniqueOrThrowMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const projectMemberFindManyMock = vi.fn();
const workspaceFindUniqueMock = vi.fn();
const workspaceMemberFindUniqueMock = vi.fn();
const wbsTaskFindManyMock = vi.fn();
const deliverableFindManyMock = vi.fn();
const deliverableCountMock = vi.fn();
const raidItemFindManyMock = vi.fn();
const raidItemCountMock = vi.fn();
const timesheetEntryCountMock = vi.fn();
const costEntryCountMock = vi.fn();
const budgetLineCountMock = vi.fn();
const projectBaselineCountMock = vi.fn();
const statusReportCountMock = vi.fn();
const timesheetFindUniqueMock = vi.fn();
const projectFindManyMock = vi.fn();

const txMock = {
  project: {
    findMany: (...args: unknown[]) => projectFindManyMock(...args),
    update: (...args: unknown[]) => projectUpdateMock(...args),
    findUniqueOrThrow: (...args: unknown[]) => projectFindUniqueOrThrowMock(...args),
  },
  resourceAllocation: {
    deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
  },
  wbsTask: {
    findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
    update: vi.fn(),
  },
  workspace: {
    findUnique: (...args: unknown[]) => workspaceFindUniqueMock(...args),
  },
  workspaceMember: {
    findUnique: (...args: unknown[]) => workspaceMemberFindUniqueMock(...args),
  },
  projectMember: {
    findMany: (...args: unknown[]) => projectMemberFindManyMock(...args),
  },
  timesheet: {
    findUnique: (...args: unknown[]) => timesheetFindUniqueMock(...args),
  },
  $executeRaw: vi.fn().mockResolvedValue(1),
};

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-finance", () => ({
  loadProjectFinanceBundle: (...args: unknown[]) => loadProjectFinanceBundleMock(...args),
  computeBudgetCapWarnings: (...args: unknown[]) => computeBudgetCapWarningsMock(...args),
  loadWorkspaceRateMap: (...args: unknown[]) => loadWorkspaceRateMapMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
  getWorkspaceManagerUserIds: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
      findMany: (...args: unknown[]) => projectFindManyMock(...args),
      findUnique: (...args: unknown[]) => projectFindUniqueMock(...args),
      delete: (...args: unknown[]) => projectDeleteMock(...args),
    },
    projectMember: {
      findUnique: (...args: unknown[]) => projectMemberFindUniqueMock(...args),
      findMany: (...args: unknown[]) => projectMemberFindManyMock(...args),
    },
    workspace: {
      findUnique: (...args: unknown[]) => workspaceFindUniqueMock(...args),
    },
    workspaceMember: {
      findUnique: (...args: unknown[]) => workspaceMemberFindUniqueMock(...args),
    },
    wbsTask: {
      findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
    },
    deliverable: {
      findMany: (...args: unknown[]) => deliverableFindManyMock(...args),
      count: (...args: unknown[]) => deliverableCountMock(...args),
    },
    raidItem: {
      findMany: (...args: unknown[]) => raidItemFindManyMock(...args),
      count: (...args: unknown[]) => raidItemCountMock(...args),
    },
    timesheetEntry: {
      count: (...args: unknown[]) => timesheetEntryCountMock(...args),
    },
    costEntry: {
      count: (...args: unknown[]) => costEntryCountMock(...args),
    },
    budgetLine: {
      count: (...args: unknown[]) => budgetLineCountMock(...args),
      aggregate: vi.fn().mockResolvedValue({ _sum: { plannedAmount: 0 } }),
    },
    projectBaseline: {
      count: (...args: unknown[]) => projectBaselineCountMock(...args),
    },
    statusReport: {
      count: (...args: unknown[]) => statusReportCountMock(...args),
    },
    timesheet: {
      findUnique: (...args: unknown[]) => timesheetFindUniqueMock(...args),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import {
  DELETE as deleteProject,
  PATCH as patchProject,
} from "@/app/api/v1/projects/[projectId]/route";
import { POST as quickLog } from "@/app/api/v1/timesheets/quick-log/route";
import { PUT as putTimesheet } from "@/app/api/v1/timesheets/route";

function makeAuth(
  role: AuthContextDTO["role"],
  userId = "u-actor",
  workspaceType: "ENTERPRISE" | "PERSONAL" = "ENTERPRISE"
): AuthContextDTO {
  const rank: Record<AuthContextDTO["role"], number> = {
    VIEWER: 10,
    MEMBER: 20,
    PROJECT_MANAGER: 30,
    PMO: 40,
    ADMIN: 50,
    OWNER: 60,
  };
  return {
    user: {
      id: userId,
      email: `${userId}@orbitplan.local`,
      name: userId,
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: workspaceType === "PERSONAL" ? "ws-personal" : "ws-ent",
      name: workspaceType === "PERSONAL" ? "个人空间" : "星轨科技",
      slug: workspaceType === "PERSONAL" ? "orbit-personal" : "orbit-ent",
      type: workspaceType,
      description: null,
      enforceDemandIntake: false,
      financialClosedThrough: null,
      role,
      memberCount: 5,
      projectCount: 3,
    },
    role,
    permissions: {
      canManageWorkspace: rank[role] >= 50,
      canManagePortfolio: rank[role] >= 40,
      canCreateProject: rank[role] >= 30,
      canEditTask: rank[role] >= 20,
      canApproveTimesheet: rank[role] >= 30,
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
    name: "核心平台",
    description: null,
    status: "ACTIVE",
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

function mockEmptyReferenceCounts() {
  timesheetEntryCountMock.mockResolvedValue(0);
  costEntryCountMock.mockResolvedValue(0);
  budgetLineCountMock.mockResolvedValue(0);
  projectBaselineCountMock.mockResolvedValue(0);
  raidItemCountMock.mockResolvedValue(0);
  deliverableCountMock.mockResolvedValue(0);
  statusReportCountMock.mockResolvedValue(0);
}

describe("v1.2-1 PATCH project status matrix & closure gate", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
    workspaceFindUniqueMock.mockResolvedValue({ enforceDemandIntake: false });
    loadProjectFinanceBundleMock.mockResolvedValue({ evm: { bac: 100000, ac: 10000 } });
    computeBudgetCapWarningsMock.mockResolvedValue([]);
    projectUpdateMock.mockResolvedValue({});
    wbsTaskFindManyMock.mockResolvedValue([]);
    deliverableFindManyMock.mockResolvedValue([]);
    raidItemFindManyMock.mockResolvedValue([]);
  });

  it("returns 400 with detailed blockers when leaf tasks / milestone deliverables / critical RAID remain open", async () => {
    requireApiAuthMock.mockResolvedValue({
      auth: makeAuth("PROJECT_MANAGER", "u-pm"),
      response: null,
    });
    projectFindFirstMock.mockResolvedValue(makeProjectRow({ status: "ACTIVE", ownerId: "u-pm" }));
    wbsTaskFindManyMock.mockResolvedValue([
      { id: "phase-1", parentId: null, type: "PHASE", status: "IN_PROGRESS", wbsCode: "1", title: "阶段" },
      { id: "t-1", parentId: "phase-1", type: "TASK", status: "IN_PROGRESS", wbsCode: "1.1", title: "开发" },
      { id: "t-2", parentId: "phase-1", type: "TASK", status: "DONE", wbsCode: "1.2", title: "设计" },
    ]);
    deliverableFindManyMock.mockResolvedValue([
      { id: "d-1", name: "验收报告", status: "SUBMITTED" },
    ]);
    raidItemFindManyMock.mockResolvedValue([
      { id: "r-1", code: "R-01", title: "供应商延期", status: "OPEN" },
    ]);

    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED", closureSummary: "申请带病结项" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    const payload = await res.json();
    expect(Array.isArray(payload.blockers)).toBe(true);
    expect(payload.blockers).toHaveLength(3);
    expect(payload.blockers[0]).toContain("未完成真叶子任务 1 项");
    expect(payload.blockers[1]).toContain("里程碑关联交付物");
    expect(payload.blockers[2]).toContain("CRITICAL");
    expect(projectUpdateMock).not.toHaveBeenCalled();
  });

  it("requires non-empty closureSummary when all blockers are clean (400)", async () => {
    projectFindFirstMock.mockResolvedValue(makeProjectRow({ status: "ACTIVE" }));
    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    const payload = await res.json();
    expect(payload.error).toContain("closureSummary");
    expect(projectUpdateMock).not.toHaveBeenCalled();
  });

  it("writes closureSummary / closureExceptionReason / closureSnapshot into AuditLog.metadata on clean COMPLETED", async () => {
    projectFindFirstMock.mockResolvedValue(makeProjectRow({ status: "ACTIVE" }));
    projectFindUniqueOrThrowMock.mockResolvedValue(makeProjectRow({ status: "COMPLETED" }));

    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "COMPLETED",
          closureSummary: "全部里程碑验收通过",
          closureExceptionReason: "无",
        }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
    expect(event.audit.metadata).toMatchObject({
      closureSummary: "全部里程碑验收通过",
      closureExceptionReason: "无",
      closureSnapshot: {
        incompleteLeafTaskCount: 0,
        unapprovedMilestoneDeliverableCount: 0,
        openCriticalRaidCount: 0,
      },
    });
  });

  it("forbids PLANNING -> ARCHIVED (403) and PLANNING -> COMPLETED (403) without running closure queries", async () => {
    projectFindFirstMock.mockResolvedValue(makeProjectRow({ status: "PLANNING" }));
    const wbsCallsBefore = wbsTaskFindManyMock.mock.calls.length;
    const deliverableCallsBefore = deliverableFindManyMock.mock.calls.length;
    const raidCallsBefore = raidItemFindManyMock.mock.calls.length;
    for (const nextStatus of ["ARCHIVED", "COMPLETED"]) {
      const res = await patchProject(
        new NextRequest("http://localhost/api/v1/projects/proj-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus, closureSummary: "done" }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(res.status).toBe(403);
    }
    expect(projectUpdateMock).not.toHaveBeenCalled();
    // Matrix precheck must reject before collectProjectClosureSnapshot runs
    expect(wbsTaskFindManyMock.mock.calls.length).toBe(wbsCallsBefore);
    expect(deliverableFindManyMock.mock.calls.length).toBe(deliverableCallsBefore);
    expect(raidItemFindManyMock.mock.calls.length).toBe(raidCallsBefore);
  });

  it("restricts COMPLETED -> ACTIVE reopen to PMO+ with reopenReason", async () => {
    requireApiAuthMock.mockResolvedValue({
      auth: makeAuth("PROJECT_MANAGER", "u-pm"),
      response: null,
    });
    projectFindFirstMock.mockResolvedValue(
      makeProjectRow({ status: "COMPLETED", ownerId: "u-pm" })
    );
    const denied = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE", reopenReason: "重新启动" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(denied.status).toBe(403);

    requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
    const missingReason = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(missingReason.status).toBe(400);

    projectFindUniqueOrThrowMock.mockResolvedValue(makeProjectRow({ status: "ACTIVE" }));
    const ok = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE", reopenReason: "客户追加二期" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(ok.status).toBe(200);
    const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
    expect(event.audit.metadata.reopenReason).toBe("客户追加二期");
  });

  it("allows PMO+ CANCELLED -> ARCHIVED without clearing stop-loss fields", async () => {
    projectFindFirstMock.mockResolvedValue(
      makeProjectRow({
        status: "CANCELLED",
        cancelledAt: new Date("2026-11-01T00:00:00.000Z"),
        cancelReason: "预算削减",
        releasedBudget: 50000,
      })
    );
    projectFindUniqueOrThrowMock.mockResolvedValue(makeProjectRow({ status: "ARCHIVED" }));

    const res = await patchProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ARCHIVED" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    const updateData = projectUpdateMock.mock.calls.at(-1)?.[0]?.data;
    expect(updateData.status).toBe("ARCHIVED");
    expect(updateData).not.toHaveProperty("cancelledAt");
    expect(updateData).not.toHaveProperty("releasedBudget");
  });
});

describe("v1.2-1 DELETE project protection", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "空壳项目",
      ownerId: "u-pm",
    });
    projectDeleteMock.mockResolvedValue({});
    mockEmptyReferenceCounts();
  });

  it("tightens ENTERPRISE delete permission to PMO+ or ADMIN+ (owner PROJECT_MANAGER 403)", async () => {
    requireApiAuthMock.mockResolvedValue({
      auth: makeAuth("PROJECT_MANAGER", "u-pm"),
      response: null,
    });
    const res = await deleteProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", { method: "DELETE" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(403);
    expect(projectDeleteMock).not.toHaveBeenCalled();
  });

  it("rejects physical deletion with 409 when any business record exists", async () => {
    raidItemCountMock.mockResolvedValue(2);
    const res = await deleteProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", { method: "DELETE" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(409);
    const payload = await res.json();
    expect(payload.error).toContain("终止并归档");
    expect(payload.counts.raidItems).toBe(2);
    expect(projectDeleteMock).not.toHaveBeenCalled();
  });

  it("allows PMO to delete an empty shell project and records counts in audit metadata", async () => {
    const res = await deleteProject(
      new NextRequest("http://localhost/api/v1/projects/proj-1", { method: "DELETE" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    expect(projectDeleteMock).toHaveBeenCalledWith({ where: { id: "proj-1" } });
    const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
    expect(event.audit.metadata.referenceCounts).toEqual({
      timesheetEntries: 0,
      costEntries: 0,
      budgetLines: 0,
      baselines: 0,
      raidItems: 0,
      deliverables: 0,
      statusReports: 0,
    });
  });

  it("keeps PERSONAL space owner delete rule unchanged", async () => {
    requireApiAuthMock.mockResolvedValue({
      auth: makeAuth("PROJECT_MANAGER", "u-owner", "PERSONAL"),
      response: null,
    });
    projectFindFirstMock.mockResolvedValue({
      id: "proj-p",
      code: "P-001",
      name: "个人项目",
      ownerId: "u-owner",
    });
    const res = await deleteProject(
      new NextRequest("http://localhost/api/v1/projects/proj-p", { method: "DELETE" }),
      { params: Promise.resolve({ projectId: "proj-p" }) }
    );
    expect(res.status).toBe(200);
    expect(projectDeleteMock).toHaveBeenCalled();
  });
});

describe("v1.2-1 timesheet reporting gates (quick-log & PUT)", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({
      auth: makeAuth("MEMBER", "u-dev"),
      response: null,
    });
    workspaceFindUniqueMock.mockResolvedValue({
      financialClosedThrough: null,
      type: "ENTERPRISE",
    });
    timesheetFindUniqueMock.mockResolvedValue(null);
    workspaceMemberFindUniqueMock.mockResolvedValue({ role: "MEMBER" });
    projectMemberFindUniqueMock.mockResolvedValue(null);
    projectMemberFindManyMock.mockResolvedValue([]);
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "规划中项目",
      status: "PLANNING",
      ownerId: "u-pm",
    });
    projectFindManyMock.mockResolvedValue([
      {
        id: "proj-1",
        name: "规划中项目",
        status: "PLANNING",
        ownerId: "u-pm",
      },
    ]);
    wbsTaskFindManyMock.mockResolvedValue([]);
  });

  it("quick-log rejects non-ProjectMember in ENTERPRISE with 403", async () => {
    const res = await quickLog(
      new NextRequest("http://localhost/api/v1/timesheets/quick-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: "proj-1",
          hours: 2,
          workDate: "2026-12-22",
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it("quick-log blocks PLANNING project reporting in ENTERPRISE for members (400)", async () => {
    projectMemberFindUniqueMock.mockResolvedValue({ id: "pm-1" });
    const res = await quickLog(
      new NextRequest("http://localhost/api/v1/timesheets/quick-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: "proj-1",
          hours: 2,
          workDate: "2026-12-22",
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("PUT /api/v1/timesheets blocks PLANNING project reporting in ENTERPRISE (400)", async () => {
    projectMemberFindManyMock.mockResolvedValue([{ projectId: "proj-1" }]);
    const res = await putTimesheet(
      new NextRequest("http://localhost/api/v1/timesheets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStart: "2026-12-21",
          entries: [{ projectId: "proj-1", workDate: "2026-12-22", hours: 8 }],
        }),
      })
    );
    expect(res.status).toBe(400);
    const payload = await res.json();
    expect(payload.error).toContain("PLANNING");
  });

  it("PUT /api/v1/timesheets rejects non-ProjectMember reporting in ENTERPRISE (403)", async () => {
    projectFindManyMock.mockResolvedValue([
      { id: "proj-1", name: "进行中项目", status: "ACTIVE", ownerId: "u-pm" },
    ]);
    projectMemberFindManyMock.mockResolvedValue([]);
    const res = await putTimesheet(
      new NextRequest("http://localhost/api/v1/timesheets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStart: "2026-12-21",
          entries: [{ projectId: "proj-1", workDate: "2026-12-22", hours: 8 }],
        }),
      })
    );
    expect(res.status).toBe(403);
  });
});