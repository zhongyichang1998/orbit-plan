import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const canManageProjectMock = vi.fn();
const canMutateProjectTasksMock = vi.fn();
const ensureProjectMemberMock = vi.fn();
const computeBudgetCapWarningsMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const getWorkspaceManagerUserIdsMock = vi.fn();
const recalculateProjectRollupsMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectBaselineFindFirstMock = vi.fn();
const projectBaselineFindManyMock = vi.fn();
const projectBaselineCreateMock = vi.fn();
const projectBaselineUpdateMock = vi.fn();
const projectBaselineUpdateManyMock = vi.fn();
const projectBaselineDeleteMock = vi.fn();
const raidItemFindFirstMock = vi.fn();
const raidItemUpdateMock = vi.fn();
const budgetLineFindManyMock = vi.fn();
const budgetLineCreateMock = vi.fn();
const statusReportCreateMock = vi.fn();
const projectUpdateMock = vi.fn();
const wbsTaskFindFirstMock = vi.fn();
const wbsTaskFindManyMock = vi.fn();
const wbsTaskCountMock = vi.fn();
const wbsTaskUpdateMock = vi.fn();
const wbsTaskCreateMock = vi.fn();
const timesheetEntryAggregateMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-access", () => ({
  canManageProject: (...args: unknown[]) => canManageProjectMock(...args),
  canMutateProjectTasks: (...args: unknown[]) => canMutateProjectTasksMock(...args),
  ensureProjectMember: (...args: unknown[]) => ensureProjectMemberMock(...args),
}));

vi.mock("@/lib/project-finance", () => ({
  computeBudgetCapWarnings: (...args: unknown[]) => computeBudgetCapWarningsMock(...args),
  loadProjectFinanceBundle: (...args: unknown[]) => loadProjectFinanceBundleMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
  getWorkspaceManagerUserIds: (...args: unknown[]) => getWorkspaceManagerUserIdsMock(...args),
}));

vi.mock("@/lib/wbs-rollup", () => ({
  recalculateProjectRollups: (...args: unknown[]) => recalculateProjectRollupsMock(...args),
}));

const txMock = {
  projectBaseline: {
    findFirst: (...args: unknown[]) => projectBaselineFindFirstMock(...args),
    updateMany: (...args: unknown[]) => projectBaselineUpdateManyMock(...args),
    create: (...args: unknown[]) => projectBaselineCreateMock(...args),
    findMany: (...args: unknown[]) => projectBaselineFindManyMock(...args),
    update: (...args: unknown[]) => projectBaselineUpdateMock(...args),
  },
  raidItem: {
    findFirst: (...args: unknown[]) => raidItemFindFirstMock(...args),
    update: (...args: unknown[]) => raidItemUpdateMock(...args),
  },
  wbsTask: {
    findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
    count: (...args: unknown[]) => wbsTaskCountMock(...args),
    create: (...args: unknown[]) => wbsTaskCreateMock(...args),
    update: (...args: unknown[]) => wbsTaskUpdateMock(...args),
  },
  budgetLine: {
    findMany: (...args: unknown[]) => budgetLineFindManyMock(...args),
  },
  statusReport: {
    create: (...args: unknown[]) => statusReportCreateMock(...args),
  },
  project: {
    update: (...args: unknown[]) => projectUpdateMock(...args),
  },
};

vi.mock("@/lib/db", () => ({
  prisma: {
    project: { findFirst: (...args: unknown[]) => projectFindFirstMock(...args) },
    projectBaseline: {
      findFirst: (...args: unknown[]) => projectBaselineFindFirstMock(...args),
      findMany: (...args: unknown[]) => projectBaselineFindManyMock(...args),
      delete: (...args: unknown[]) => projectBaselineDeleteMock(...args),
      update: (...args: unknown[]) => projectBaselineUpdateMock(...args),
    },
    raidItem: {
      findFirst: (...args: unknown[]) => raidItemFindFirstMock(...args),
      update: (...args: unknown[]) => raidItemUpdateMock(...args),
    },
    budgetLine: { create: (...args: unknown[]) => budgetLineCreateMock(...args) },
    wbsTask: {
      findFirst: (...args: unknown[]) => wbsTaskFindFirstMock(...args),
      findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
      count: (...args: unknown[]) => wbsTaskCountMock(...args),
    },
    timesheetEntry: {
      aggregate: (...args: unknown[]) => timesheetEntryAggregateMock(...args),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import { POST as createTask } from "@/app/api/v1/projects/[projectId]/tasks/route";
import { PATCH as updateTask } from "@/app/api/v1/projects/[projectId]/tasks/[taskId]/route";
import {
  DELETE as deleteBaseline,
  PATCH as patchBaseline,
} from "@/app/api/v1/projects/[projectId]/baselines/[baselineId]/route";
import { POST as createBaseline } from "@/app/api/v1/projects/[projectId]/baselines/route";
import { POST as createBudget } from "@/app/api/v1/projects/[projectId]/finance/budgets/route";
import { POST as createReport } from "@/app/api/v1/projects/[projectId]/reports/route";
import { PATCH as updateRaidItem } from "@/app/api/v1/projects/[projectId]/raid/[itemId]/route";

function makeAuth(canManagePortfolio = false): AuthContextDTO {
  return {
    user: {
      id: canManagePortfolio ? "u-pmo" : "u-pm",
      email: "pm@orbitplan.local",
      name: canManagePortfolio ? "PMO" : "项目经理",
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
      role: canManagePortfolio ? "PMO" : "PROJECT_MANAGER",
      memberCount: 5,
      projectCount: 3,
    },
    role: canManagePortfolio ? "PMO" : "PROJECT_MANAGER",
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
    },
    workspaces: [],
  };
}

function reqJson(method: string, body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/v1/projects/proj-1/test", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function setupBaselineTx() {
  const taskRows = [
    {
      id: "phase-1",
      parentId: null,
      type: "PHASE",
      wbsCode: "1",
      title: "阶段",
      startDate: null,
      endDate: null,
      progress: 0,
      estimatedHours: null,
    },
    {
      id: "task-1",
      parentId: "phase-1",
      type: "TASK",
      wbsCode: "1.1",
      title: "任务",
      startDate: null,
      endDate: null,
      progress: 20,
      estimatedHours: 8,
    },
  ];
  const budgetRows = [
    { id: "bl-1", name: "人力", type: "OPEX", category: "LABOR", plannedAmount: 10000 },
    { id: "bl-2", name: "云资源", type: "CAPEX", category: "HARDWARE", plannedAmount: 5000 },
  ];
  wbsTaskFindManyMock.mockResolvedValue(taskRows);
  budgetLineFindManyMock.mockResolvedValue(budgetRows);
  projectBaselineCreateMock.mockImplementation((args: { data: Record<string, unknown> }) => {
    const data = args.data;
    const created = {
      id: "b-new",
      projectId: "proj-1",
      name: data.name,
      description: data.description ?? null,
      isActive: data.isActive,
      bacSnapshot: data.bacSnapshot ?? null,
      changeRaidItemId: data.changeRaidItemId ?? null,
      rebaselineReason: data.rebaselineReason ?? null,
      approvedById: data.approvedById ?? null,
      createdById: data.createdById,
      createdAt: new Date("2026-12-29T00:00:00.000Z"),
      createdBy: null,
      approvedBy: null,
      changeRaidItem: null,
      snapshots: ((data.snapshots as { create: Array<Record<string, unknown>> })?.create ?? []).map(
        (s, i) => ({ id: `snap-${i}`, baselineId: "b-new", ...s })
      ),
      budgetSnapshots: (
        (data.budgetSnapshots as { create: Array<Record<string, unknown>> })?.create ?? []
      ).map((s, i) => ({ id: `bsnap-${i}`, baselineId: "b-new", ...s })),
    };
    projectBaselineFindManyMock.mockResolvedValue([created]);
    return created;
  });
}

function budgetRow() {
  return {
    id: "bl-new",
    projectId: "proj-1",
    name: "云资源",
    type: "CAPEX",
    category: "HARDWARE",
    plannedAmount: 20000,
    changeRaidItemId: "chg-approved",
    changeRaidItem: { id: "chg-approved", code: "CHG-001", title: "增补云资源" },
    notes: null,
    createdAt: new Date("2026-12-29T00:00:00.000Z"),
    updatedAt: new Date("2026-12-29T00:00:00.000Z"),
  };
}

function reportRow(data: Record<string, unknown>) {
  return {
    id: "rep-new",
    projectId: "proj-1",
    periodLabel: data.periodLabel,
    reportDate: data.reportDate,
    overallRag: data.overallRag,
    scheduleRag: data.scheduleRag,
    scopeRag: data.scopeRag,
    riskRag: data.riskRag,
    progressSnapshot: data.progressSnapshot,
    summary: data.summary,
    accomplishments: data.accomplishments ?? null,
    nextWeekPlan: data.nextWeekPlan ?? null,
    blockers: data.blockers ?? null,
    evmHealthSnapshot: data.evmHealthSnapshot ?? null,
    cpiSnapshot: data.cpiSnapshot ?? null,
    spiSnapshot: data.spiSnapshot ?? null,
    approvedLaborCostSnapshot: data.approvedLaborCostSnapshot ?? null,
    pendingLaborCostSnapshot: data.pendingLaborCostSnapshot ?? null,
    cpiWithPendingSnapshot: data.cpiWithPendingSnapshot ?? null,
    unestimatedLeafCountSnapshot: data.unestimatedLeafCountSnapshot ?? null,
    ragOverrideReason: data.ragOverrideReason ?? null,
    authorId: data.authorId ?? "u-pm",
    author: { id: "u-pm", name: "项目经理", email: "pm@orbitplan.local" },
    createdAt: new Date("2026-12-29T00:00:00.000Z"),
    updatedAt: new Date("2026-12-29T00:00:00.000Z"),
  };
}


function baselineRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "b-1",
    projectId: "proj-1",
    name: "基线 A",
    description: null,
    isActive: false,
    bacSnapshot: 15000,
    changeRaidItemId: null,
    changeRaidItem: null,
    rebaselineReason: null,
    approvedById: null,
    approvedBy: null,
    createdById: "u-pm",
    createdBy: null,
    createdAt: new Date("2026-12-29T00:00:00.000Z"),
    snapshots: [],
    budgetSnapshots: [],
    ...overrides,
  };
}

function raidChangeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "chg-1",
    projectId: "proj-1",
    code: "CHG-001",
    type: "CHANGE",
    title: "范围变更",
    description: null,
    status: "OPEN",
    severity: "MEDIUM",
    probability: null,
    mitigationPlan: null,
    ownerId: "u-pm",
    dueDate: null,
    changeApprovalStatus: "APPROVED",
    impactScheduleDays: 5,
    impactBudget: 1000,
    changeReviewedById: "u-old",
    changeReviewedAt: new Date("2026-12-28T00:00:00.000Z"),
    changeReviewNotes: "原审批意见",
    createdAt: new Date("2026-12-27T00:00:00.000Z"),
    updatedAt: new Date("2026-12-28T00:00:00.000Z"),
    owner: { id: "u-pm", name: "项目经理", email: "pm@orbitplan.local" },
    changeReviewedBy: { id: "u-old", name: "旧审批人", email: "old@orbitplan.local" },
    project: { id: "proj-1", code: "PRJ-001", name: "核心平台" },
    ...overrides,
  };
}

describe("OrbitPlan v1.2-4 API controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(false), response: null });
    canManageProjectMock.mockResolvedValue({ ok: true, isProjectManager: true, ownerId: "u-pm" });
    canMutateProjectTasksMock.mockResolvedValue({
      ok: true,
      isProjectManager: true,
      ownerId: "u-pm",
    });
    ensureProjectMemberMock.mockResolvedValue(undefined);
    emitGovernanceEventMock.mockResolvedValue(undefined);
    getWorkspaceManagerUserIdsMock.mockResolvedValue([]);
    computeBudgetCapWarningsMock.mockResolvedValue([]);
    recalculateProjectRollupsMock.mockResolvedValue(50);
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "核心平台",
      status: "ACTIVE",
      portfolioId: null,
      programId: null,
      progress: 50,
      ragStatus: "GREEN",
      ownerId: "u-pm",
      startDate: new Date("2026-12-01T00:00:00.000Z"),
    });
    projectBaselineFindFirstMock.mockResolvedValue(null);
    projectBaselineUpdateManyMock.mockResolvedValue({ count: 1 });
    projectBaselineDeleteMock.mockResolvedValue({ id: "b-1" });
    raidItemFindFirstMock.mockResolvedValue(null);
    wbsTaskCreateMock.mockResolvedValue({ id: "t-new", assigneeId: null });
    wbsTaskFindManyMock.mockResolvedValue([]);
  });

  it("creates new tasks with estimatedHours defaulting to null", async () => {
    wbsTaskCountMock.mockResolvedValue(0);
    const res = await createTask(
      reqJson("POST", { title: "未估时任务" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(201);
    const createArgs = wbsTaskCreateMock.mock.calls[0]?.[0] as {
      data: { estimatedHours: unknown };
    };
    expect(createArgs.data.estimatedHours).toBeNull();
  });

  it("surfaces effort warnings on task progress updates", async () => {
    const existingTask = {
      id: "t-1",
      projectId: "proj-1",
      parentId: null,
      wbsCode: "1.1",
      sortOrder: 1,
      title: "开发任务",
      description: null,
      type: "TASK",
      status: "IN_PROGRESS",
      priority: "MEDIUM",
      assigneeId: null,
      startDate: null,
      endDate: null,
      estimatedHours: 8,
      progress: 20,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    };
    wbsTaskFindFirstMock.mockResolvedValue(existingTask);
    wbsTaskCountMock.mockResolvedValue(0);
    timesheetEntryAggregateMock.mockResolvedValue({ _sum: { hours: 12 } });
    const updatedRow = {
      ...existingTask,
      progress: 50,
      assignee: null,
    };
    wbsTaskUpdateMock.mockResolvedValue(updatedRow);
    wbsTaskFindManyMock.mockResolvedValue([updatedRow]);

    const res = await updateTask(
      reqJson("PATCH", { progress: 50 }),
      { params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0]).toContain("150%");
  });

  it("freezes budgets and isLeaf on first baseline, then gates re-baseline by PMO and approved change", async () => {
    setupBaselineTx();
    const first = await createBaseline(reqJson("POST", { name: "首次基线" }), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.baseline.bacSnapshot).toBe(15000);
    expect(firstBody.baseline.budgetSnapshots).toHaveLength(2);
    expect(
      firstBody.baseline.snapshots.find((s: { taskId: string }) => s.taskId === "phase-1").isLeaf
    ).toBe(false);
    expect(
      firstBody.baseline.snapshots.find((s: { taskId: string }) => s.taskId === "task-1").isLeaf
    ).toBe(true);
    expect(emitGovernanceEventMock.mock.calls.at(-1)?.[0]?.audit?.action).toBe(
      "BASELINE_CREATED"
    );

    // PM cannot re-baseline an active baseline
    projectBaselineFindFirstMock.mockResolvedValue({ id: "b-old" });
    const pmDenied = await createBaseline(
      reqJson("POST", { name: "PM 重设", rebaselineReason: "需求范围重大调整" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(pmDenied.status).toBe(403);

    // PMO requires changeRaidItemId or >=5-char reason
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(true), response: null });
    const missingReason = await createBaseline(reqJson("POST", { name: "PMO 重设" }), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(missingReason.status).toBe(400);

    // PMO with approved CHANGE succeeds and records BASELINE_REBASELINED
    raidItemFindFirstMock.mockResolvedValue({
      id: "chg-1",
      type: "CHANGE",
      changeApprovalStatus: "APPROVED",
    });
    const rebaselined = await createBaseline(
      reqJson("POST", {
        name: "PMO 重设基线",
        changeRaidItemId: "chg-1",
        rebaselineReason: "客户新增范围",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(rebaselined.status).toBe(201);
    const rebaselinedBody = await rebaselined.json();
    expect(rebaselinedBody.baseline.approvedById).toBe("u-pmo");
    expect(rebaselinedBody.baseline.changeRaidItemId).toBe("chg-1");
    expect(rebaselinedBody.baseline.bacSnapshot).toBe(15000);
    expect(emitGovernanceEventMock.mock.calls.at(-1)?.[0]?.audit?.action).toBe(
      "BASELINE_REBASELINED"
    );
  });

  it("blocks PM from deleting an active baseline in enterprise spaces", async () => {
    projectBaselineFindFirstMock.mockResolvedValue({ id: "b-1", isActive: true });
    const res = await deleteBaseline(new NextRequest("http://localhost/test", { method: "DELETE" }), {
      params: Promise.resolve({ projectId: "proj-1", baselineId: "b-1" }),
    });
    expect(res.status).toBe(403);
    expect(projectBaselineDeleteMock).not.toHaveBeenCalled();

    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(true), response: null });
    projectBaselineFindFirstMock.mockResolvedValue({ id: "b-1", isActive: true });
    const ok = await deleteBaseline(new NextRequest("http://localhost/test", { method: "DELETE" }), {
      params: Promise.resolve({ projectId: "proj-1", baselineId: "b-1" }),
    });
    expect(ok.status).toBe(200);
    expect(projectBaselineDeleteMock).toHaveBeenCalled();
  });

  it("requires an approved CHANGE raid before linking budgets", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(true), response: null });
    budgetLineCreateMock.mockResolvedValue(budgetRow());
    raidItemFindFirstMock.mockResolvedValue({
      id: "chg-draft",
      type: "CHANGE",
      changeApprovalStatus: "DRAFT",
    });
    const denied = await createBudget(
      reqJson("POST", {
        name: "云资源",
        type: "CAPEX",
        category: "HARDWARE",
        plannedAmount: 20000,
        changeRaidItemId: "chg-draft",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(denied.status).toBe(400);
    expect((await denied.json()).error).toContain("尚未获 PMO 批准");
    expect(budgetLineCreateMock).not.toHaveBeenCalled();

    raidItemFindFirstMock.mockResolvedValue({
      id: "chg-approved",
      type: "CHANGE",
      changeApprovalStatus: "APPROVED",
    });
    const approved = await createBudget(
      reqJson("POST", {
        name: "云资源",
        type: "CAPEX",
        category: "HARDWARE",
        plannedAmount: 20000,
        changeRaidItemId: "chg-approved",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(approved.status).toBe(201);
    expect((await approved.json()).budgetLine.changeRaidItemId).toBe("chg-approved");
  });

  it("blocks GREEN report on pending-labor CRITICAL and persists pending snapshots", async () => {
    loadProjectFinanceBundleMock.mockResolvedValue({
      evm: {
        health: "HEALTHY",
        cpi: 1,
        spi: 1,
        healthWithPending: "CRITICAL",
        cpiWithPending: 0.62,
        approvedLaborCost: 100000,
        pendingLaborCost: 60000,
        unestimatedLeafCount: 1,
      },
    });
    statusReportCreateMock.mockImplementation((args: { data: Record<string, unknown> }) =>
      reportRow(args.data)
    );

    const blocked = await createReport(
      reqJson("POST", {
        periodLabel: "2026年第52周",
        summary: "表面健康但有待批工时风险",
        overallRag: "GREEN",
        syncProjectRag: false,
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(blocked.status).toBe(400);
    expect(statusReportCreateMock).not.toHaveBeenCalled();

    const created = await createReport(
      reqJson("POST", {
        periodLabel: "2026年第52周",
        summary: "含待批工时偏差说明",
        overallRag: "GREEN",
        ragOverrideReason: "待批工时下周审批，已确认预算可覆盖",
        syncProjectRag: false,
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.report.approvedLaborCostSnapshot).toBe(100000);
    expect(body.report.pendingLaborCostSnapshot).toBe(60000);
    expect(body.report.cpiWithPendingSnapshot).toBe(0.62);
    expect(body.report.unestimatedLeafCountSnapshot).toBe(1);
    const createData = statusReportCreateMock.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(createData.pendingLaborCostSnapshot).toBe(60000);
    expect(createData.unestimatedLeafCountSnapshot).toBe(1);
  });

  it("lets a PM activate an existing baseline when no other active baseline exists", async () => {
    const existing = baselineRow({ isActive: false });
    projectBaselineFindFirstMock
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(null);
    projectBaselineUpdateMock.mockResolvedValue(baselineRow({ isActive: true }));

    const res = await patchBaseline(reqJson("PATCH", { isActive: true }), {
      params: Promise.resolve({ projectId: "proj-1", baselineId: "b-1" }),
    });
    expect(res.status).toBe(200);
    const updateData = projectBaselineUpdateMock.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(updateData.isActive).toBe(true);
    expect(updateData.approvedById).toBeUndefined();
    expect(emitGovernanceEventMock.mock.calls.at(-1)?.[0]?.audit?.action).toBe(
      "BASELINE_ACTIVATED"
    );
  });

  it("blocks a PM from deactivating the active baseline in enterprise spaces", async () => {
    projectBaselineFindFirstMock.mockResolvedValueOnce(
      baselineRow({ isActive: true })
    );
    const res = await patchBaseline(reqJson("PATCH", { isActive: false }), {
      params: Promise.resolve({ projectId: "proj-1", baselineId: "b-1" }),
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("仅 PMO 及以上角色可停用生效基线");
    expect(projectBaselineUpdateMock).not.toHaveBeenCalled();
  });

  it("lets a PMO re-baseline by inheriting the target baseline's saved changeRaidItemId", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(true), response: null });
    projectBaselineFindFirstMock
      .mockResolvedValueOnce(
        baselineRow({
          isActive: false,
          changeRaidItemId: "chg-saved",
          rebaselineReason: null,
        })
      )
      .mockResolvedValueOnce({ id: "b-active" });
    raidItemFindFirstMock.mockResolvedValue({
      id: "chg-saved",
      type: "CHANGE",
      changeApprovalStatus: "APPROVED",
    });
    projectBaselineUpdateMock.mockResolvedValue(
      baselineRow({
        isActive: true,
        changeRaidItemId: "chg-saved",
        approvedById: "u-pmo",
      })
    );

    const res = await patchBaseline(reqJson("PATCH", { isActive: true }), {
      params: Promise.resolve({ projectId: "proj-1", baselineId: "b-1" }),
    });
    expect(res.status).toBe(200);
    const raidQuery = raidItemFindFirstMock.mock.calls[0]?.[0] as {
      where: { id: string; projectId: string; type: string };
    };
    expect(raidQuery.where).toMatchObject({ id: "chg-saved", projectId: "proj-1", type: "CHANGE" });
    const updateData = projectBaselineUpdateMock.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(updateData.approvedById).toBe("u-pmo");
    expect(emitGovernanceEventMock.mock.calls.at(-1)?.[0]?.audit?.action).toBe(
      "BASELINE_REBASELINED"
    );
  });

  it("blocks a non-PMO from editing approved change notes or impact assessment", async () => {
    raidItemFindFirstMock.mockResolvedValue(raidChangeRow());
    const notesRes = await updateRaidItem(
      reqJson("PATCH", { changeReviewNotes: "偷偷改意见" }),
      { params: Promise.resolve({ projectId: "proj-1", itemId: "chg-1" }) }
    );
    expect(notesRes.status).toBe(403);
    expect((await notesRes.json()).error).toBe("仅 PMO 及以上角色可填写或修改变更审批意见");

    raidItemFindFirstMock.mockResolvedValue(raidChangeRow());
    const impactRes = await updateRaidItem(
      reqJson("PATCH", { impactBudget: 9999 }),
      { params: Promise.resolve({ projectId: "proj-1", itemId: "chg-1" }) }
    );
    expect(impactRes.status).toBe(403);
    expect((await impactRes.json()).error).toBe(
      "已批准或已实施的变更单影响评估仅 PMO 及以上角色可修改"
    );
    expect(raidItemUpdateMock).not.toHaveBeenCalled();
    expect(emitGovernanceEventMock).not.toHaveBeenCalled();
  });

  it("rejects idempotent APPROVED replay with review notes for non-PMO without overwriting reviewer", async () => {
    raidItemFindFirstMock.mockResolvedValue(raidChangeRow());
    const res = await updateRaidItem(
      reqJson("PATCH", {
        changeApprovalStatus: "APPROVED",
        changeReviewNotes: "篡改",
      }),
      { params: Promise.resolve({ projectId: "proj-1", itemId: "chg-1" }) }
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("仅 PMO 及以上角色可填写或修改变更审批意见");
    expect(raidItemUpdateMock).not.toHaveBeenCalled();
    expect(emitGovernanceEventMock).not.toHaveBeenCalled();
  });

  it("surfaces effort warning warnings when only estimatedHours changes", async () => {
    const existingTask = {
      id: "t-1",
      projectId: "proj-1",
      parentId: null,
      wbsCode: "1.1",
      sortOrder: 1,
      title: "开发任务",
      description: null,
      type: "TASK",
      status: "IN_PROGRESS",
      priority: "MEDIUM",
      assigneeId: null,
      startDate: null,
      endDate: null,
      estimatedHours: 16,
      progress: 50,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    };
    wbsTaskFindFirstMock.mockResolvedValue(existingTask);
    wbsTaskCountMock.mockResolvedValue(0);
    timesheetEntryAggregateMock.mockResolvedValue({ _sum: { hours: 16 } });
    const updatedRow = {
      ...existingTask,
      estimatedHours: 8,
      assignee: null,
    };
    wbsTaskUpdateMock.mockResolvedValue(updatedRow);
    wbsTaskFindManyMock.mockResolvedValue([updatedRow]);

    const res = await updateTask(reqJson("PATCH", { estimatedHours: 8 }), {
      params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0]).toContain("150%");
  });

  it("allows PMO to update approved change impact and records CHANGE_IMPACT_UPDATED", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(true), response: null });
    raidItemFindFirstMock.mockResolvedValue(raidChangeRow());
    raidItemUpdateMock.mockImplementation((args: { data: Record<string, unknown> }) =>
      raidChangeRow(args.data)
    );
    const res = await updateRaidItem(
      reqJson("PATCH", { impactBudget: 2000 }),
      { params: Promise.resolve({ projectId: "proj-1", itemId: "chg-1" }) }
    );
    expect(res.status).toBe(200);
    expect(raidItemUpdateMock.mock.calls[0]?.[0]?.data?.impactBudget).toBe(2000);
    expect(emitGovernanceEventMock.mock.calls.at(-1)?.[0]?.audit?.action).toBe(
      "CHANGE_IMPACT_UPDATED"
    );
  });

  it("treats same-status APPROVED replay without notes as a no-op for reviewer and audit", async () => {
    raidItemFindFirstMock.mockResolvedValue(raidChangeRow());
    raidItemUpdateMock.mockResolvedValue(raidChangeRow());
    const res = await updateRaidItem(
      reqJson("PATCH", { changeApprovalStatus: "APPROVED" }),
      { params: Promise.resolve({ projectId: "proj-1", itemId: "chg-1" }) }
    );
    expect(res.status).toBe(200);
    const updateData = raidItemUpdateMock.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(updateData.changeReviewedById).toBeUndefined();
    expect(updateData.changeReviewedAt).toBeUndefined();
    expect(updateData.changeReviewNotes).toBeUndefined();
    expect(emitGovernanceEventMock).not.toHaveBeenCalled();
  });
});
