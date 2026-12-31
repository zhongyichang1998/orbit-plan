import { beforeEach, describe, expect, it, vi } from "vitest";

const projectFindFirstMock = vi.fn();
const projectFindManyMock = vi.fn();
const timesheetFindManyMock = vi.fn();
const wbsTaskFindManyMock = vi.fn();
const raidItemFindManyMock = vi.fn();
const deliverableFindManyMock = vi.fn();
const statusReportFindManyMock = vi.fn();
const demandRequestFindManyMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const loadWorkspacePpmOverviewMock = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
      findMany: (...args: unknown[]) => projectFindManyMock(...args),
    },
    timesheet: {
      findMany: (...args: unknown[]) => timesheetFindManyMock(...args),
    },
    wbsTask: {
      findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
    },
    raidItem: {
      findMany: (...args: unknown[]) => raidItemFindManyMock(...args),
    },
    deliverable: {
      findMany: (...args: unknown[]) => deliverableFindManyMock(...args),
    },
    statusReport: {
      findMany: (...args: unknown[]) => statusReportFindManyMock(...args),
    },
    demandRequest: {
      findMany: (...args: unknown[]) => demandRequestFindManyMock(...args),
    },
  },
}));

vi.mock("@/lib/project-finance", () => ({
  loadProjectFinanceBundle: (...args: unknown[]) => loadProjectFinanceBundleMock(...args),
  loadWorkspacePpmOverview: (...args: unknown[]) => loadWorkspacePpmOverviewMock(...args),
}));

import {
  buildFinanceExport,
  buildProjectPackExport,
} from "@/lib/exports/project-datasets";
import {
  buildPpmPackExport,
  buildTimesheetsExport,
} from "@/lib/exports/workspace-datasets";
import type { ExportContext } from "@/lib/exports/types";

const baseCtx: ExportContext = {
  workspaceId: "ws-ent",
  workspaceType: "ENTERPRISE",
  userId: "u-pm",
  canApproveTimesheet: true,
  canManagePortfolio: false,
  projectId: "proj-1",
  format: "csv",
  dateStamp: "2026-12-31",
};

function makeTimesheetRow(overrides: {
  id: string;
  userId: string;
  entries: Array<Record<string, unknown>>;
  totalHours?: number;
}) {
  return {
    id: overrides.id,
    userId: overrides.userId,
    weekStart: new Date("2026-12-28T00:00:00.000Z"),
    status: "APPROVED",
    totalHours: overrides.totalHours ?? 8,
    user: { name: `用户-${overrides.userId}`, email: `${overrides.userId}@orbitplan.local` },
    reviewedBy: { name: "审批人" },
    submittedAt: new Date("2026-12-25T00:00:00.000Z"),
    reviewComment: null,
    entries: overrides.entries.map((e, i) => ({
      projectId: e.projectId,
      project: e.project,
      task: e.task ?? null,
      workDate: new Date("2026-12-28T00:00:00.000Z"),
      hours: e.hours ?? 4,
      billable: true,
      costType: "OPEX",
      unitRateSnapshot: 300,
      id: `e-${i}`,
    })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  projectFindManyMock.mockResolvedValue([{ id: "p-mine" }]);
  wbsTaskFindManyMock.mockResolvedValue([]);
  raidItemFindManyMock.mockResolvedValue([]);
  deliverableFindManyMock.mockResolvedValue([]);
  statusReportFindManyMock.mockResolvedValue([]);
  demandRequestFindManyMock.mockResolvedValue([]);
});

describe("AUDIT-P1-08 timesheets 导出按负责项目过滤明细行", () => {
  it("非 PMO 审批人仅导出本人填报与本人负责项目的明细行，同一张跨项目周单逐行过滤", async () => {
    timesheetFindManyMock.mockResolvedValue([
      makeTimesheetRow({
        id: "ts-1",
        userId: "u-pm",
        entries: [
          {
            projectId: "p-other",
            project: { code: "P-OTHER", name: "他人项目" },
            task: { wbsCode: "1.1", title: "OWN-TASK" },
            hours: 8,
          },
        ],
      }),
      makeTimesheetRow({
        id: "ts-2",
        userId: "u-alice",
        totalHours: 10.5,
        entries: [
          {
            projectId: "p-mine",
            project: { code: "P-MINE", name: "我负责项目" },
            task: { wbsCode: "2.1", title: "ALICE-MINE-TASK" },
            hours: 4,
          },
          {
            projectId: "p-other",
            project: { code: "P-OTHER", name: "他人项目" },
            task: { wbsCode: "2.2", title: "SECRET-OTHER-TASK" },
            hours: 6.5,
          },
        ],
      }),
      makeTimesheetRow({
        id: "ts-3",
        userId: "u-bob",
        entries: [
          {
            projectId: "p-other",
            project: { code: "P-OTHER", name: "他人项目" },
            task: { wbsCode: "3.1", title: "SECRET-BOB-TASK" },
            hours: 7,
          },
        ],
      }),
    ]);

    const result = await buildTimesheetsExport(baseCtx);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toContain("OWN-TASK");
    expect(result.body).toContain("ALICE-MINE-TASK");
    expect(result.body).not.toContain("SECRET-OTHER-TASK");
    expect(result.body).not.toContain("SECRET-BOB-TASK");
    // P1：隐藏项目工时既不在明细行，也不得经「周总工时」列侧信道泄露
    // （ts-2 真实周总 10.5，仅可见行 4h → 该列只能输出 4）
    expect(result.body).not.toContain("10.5");
    expect(result.body).not.toContain("6.5");
    expect(result.body).toContain(",4,P-MINE");
    // 表头 + 本人 1 行 + 爱丽丝负责项目 1 行
    expect(result.body.trim().split("\r\n")).toHaveLength(3);
  });

  it("非 PMO 审批人的查询条件包含本人 OR 负责项目分片", async () => {
    timesheetFindManyMock.mockResolvedValue([]);

    await buildTimesheetsExport(baseCtx);

    expect(projectFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspaceId: "ws-ent",
          OR: [
            { ownerId: "u-pm" },
            { projectMembers: { some: { userId: "u-pm", role: "PM" } } },
          ],
        },
      })
    );
    expect(timesheetFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { userId: "u-pm" },
            { entries: { some: { projectId: { in: ["p-mine"] } } } },
          ],
        }),
      })
    );
  });

  it("普通 MEMBER 仅导出本人工时", async () => {
    timesheetFindManyMock.mockResolvedValue([
      makeTimesheetRow({
        id: "ts-1",
        userId: "u-mem",
        entries: [
          {
            projectId: "p-mine",
            project: { code: "P-MINE", name: "我负责项目" },
            task: { wbsCode: "1.1", title: "MEM-OWN-TASK" },
          },
        ],
      }),
    ]);

    const result = await buildTimesheetsExport({
      ...baseCtx,
      userId: "u-mem",
      canApproveTimesheet: false,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toContain("MEM-OWN-TASK");
    expect(timesheetFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: "ws-ent", userId: "u-mem" } })
    );
    expect(projectFindManyMock).not.toHaveBeenCalled();
  });
});

describe("AUDIT-P1-08 财务导出 CAPEX/OPEX 拆行与自动核算备注", () => {
  it("buildFinanceExport 按 CAPEX/OPEX 拆两行且 autoLaborCosting=false 时注明未计入自动核算", async () => {
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "P-1",
      name: "项目一",
      startDate: new Date("2026-12-01T00:00:00.000Z"),
      endDate: new Date("2027-03-01T00:00:00.000Z"),
      progress: 10,
      autoLaborCosting: false,
    });
    loadProjectFinanceBundleMock.mockResolvedValue({
      budgetLines: [],
      costEntries: [],
      evmSnapshots: [],
      evm: {
        approvedCapexLaborCost: 3800,
        approvedOpexLaborCost: 1200,
        pendingLaborCost: 500,
        bac: 100000,
        cpi: 0.9,
        spi: 1.1,
      },
    });

    const result = await buildFinanceExport(baseCtx);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toContain("资本性支出 (CAPEX)");
    expect(result.body).toContain("运营性支出 (OPEX)");
    expect(result.body).toContain("3800");
    expect(result.body).toContain("1200");
    expect(result.body).toContain("未计入自动核算");
  });

  it("buildFinanceExport 金额为 0 的类型跳过，autoLaborCosting=true 不加备注", async () => {
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "P-1",
      name: "项目一",
      startDate: null,
      endDate: null,
      progress: 0,
      autoLaborCosting: true,
    });
    loadProjectFinanceBundleMock.mockResolvedValue({
      budgetLines: [],
      costEntries: [],
      evmSnapshots: [],
      evm: {
        approvedCapexLaborCost: 3800,
        approvedOpexLaborCost: 0,
        pendingLaborCost: 0,
        bac: 100000,
        cpi: 1,
        spi: 1,
      },
    });

    const result = await buildFinanceExport(baseCtx);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toContain("资本性支出 (CAPEX)");
    expect(result.body).not.toContain("运营性支出 (OPEX)");
    expect(result.body).not.toContain("未计入自动核算");
    // 表头 + 1 行工时联动成本
    expect(result.body.trim().split("\r\n")).toHaveLength(2);
  });

  it("buildProjectPackExport 财务页签同样拆 CAPEX/OPEX 并注明未计入自动核算", async () => {
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "P-1",
      name: "项目一",
      startDate: null,
      endDate: null,
      progress: 0,
      autoLaborCosting: false,
    });
    loadProjectFinanceBundleMock.mockResolvedValue({
      budgetLines: [],
      costEntries: [],
      evmSnapshots: [],
      evm: {
        approvedCapexLaborCost: 2000,
        approvedOpexLaborCost: 1000,
        pendingLaborCost: 0,
        bac: 50000,
        cpi: 1.0,
        spi: 1.0,
      },
    });

    const result = await buildProjectPackExport(baseCtx);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toContain("CAPEX");
    expect(result.body).toContain("OPEX");
    expect(result.body).toContain("未计入自动核算");
  });
});

describe("AUDIT-P1-08 ppm-pack 纵深防御", () => {
  it("企业空间非 PMO+ 直接返回 403，不触发任何聚合查询", async () => {
    const result = await buildPpmPackExport(baseCtx);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(403);
    expect(loadWorkspacePpmOverviewMock).not.toHaveBeenCalled();
    expect(timesheetFindManyMock).not.toHaveBeenCalled();
  });

  it("PMO+ 正常导出不受影响", async () => {
    loadWorkspacePpmOverviewMock.mockResolvedValue({
      summary: { portfolios: [] },
      projectFinancials: [],
    });
    timesheetFindManyMock.mockResolvedValue([]);

    const result = await buildPpmPackExport({ ...baseCtx, canManagePortfolio: true });

    expect(result.ok).toBe(true);
    expect(loadWorkspacePpmOverviewMock).toHaveBeenCalled();
  });
});
