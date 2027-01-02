import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  workspace: { findUnique: vi.fn() },
  timesheet: { findUnique: vi.fn() },
  project: { findMany: vi.fn() },
  wbsTask: { findMany: vi.fn() },
  workspaceMember: { findUnique: vi.fn() },
  projectMember: { findMany: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

import {
  saveWeeklyTimesheet,
  validateAndPrepareTimesheetEntries,
} from "@/lib/timesheets/save";

/**
 * AUDIT-P0-03：工时财务关账锁统一按明细行 workDate 校验。
 * 关账截止 financialClosedThrough = 2026-12-31，跨年周 weekStart = 2026-12-28。
 */
const CLOSED_THROUGH = new Date("2026-12-31T00:00:00.000Z");
const WEEK_START = "2026-12-28";
const weekStartMs = Date.parse("2026-12-28T00:00:00.000Z");
const weekEndMs = Date.parse("2027-01-03T00:00:00.000Z");

const closedRow = {
  projectId: "p-1",
  taskId: null,
  workDate: new Date("2026-12-30T00:00:00.000Z"),
  hours: 8,
  billable: true,
  costType: "OPEX" as const,
  notes: null,
};

const openEntry = {
  projectId: "p-1",
  taskId: null,
  workDate: "2027-01-02",
  hours: 4,
  billable: true,
  costType: "OPEX" as const,
};

const verbatimClosedEntry = {
  projectId: "p-1",
  taskId: null,
  workDate: "2026-12-30",
  hours: 8,
  billable: true,
  costType: "OPEX" as const,
};

function validParams(
  overrides: Partial<Parameters<typeof validateAndPrepareTimesheetEntries>[0]> = {}
) {
  return {
    entries: [] as Array<(typeof openEntry) & { notes?: string | null }>,
    lockedProjectIds: new Set<string>(),
    preservedEntries: [],
    preservedClosedEntries: [closedRow],
    projectMap: new Map([["p-1", { id: "p-1", name: "项目A", status: "ACTIVE" }]]),
    taskProjectMap: new Map<string, string>(),
    weekStartMs,
    weekEndMs,
    financialClosedThrough: CLOSED_THROUGH,
    workspaceType: "ENTERPRISE" as const,
    ...overrides,
  };
}

describe("validateAndPrepareTimesheetEntries 关账锁（AUDIT-P0-03）", () => {
  it("原样保留关账明细 + 仅新增开放期明细时放行", () => {
    const res = validateAndPrepareTimesheetEntries(
      validParams({ entries: [verbatimClosedEntry, openEntry] })
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.mutableEntries).toHaveLength(1);
    expect(res.mutableEntries[0].workDate.toISOString().slice(0, 10)).toBe("2027-01-02");
    // 汇总 = 冻结关账行 8h + 开放行 4h
    expect(res.totalHours).toBe(12);
    expect(res.hoursByProject.get("p-1")).toBe(12);
  });

  it("修改关账明细（工时数变化）返回 403", () => {
    const res = validateAndPrepareTimesheetEntries(
      validParams({
        entries: [{ ...verbatimClosedEntry, hours: 6 }, openEntry],
      })
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(403);
    expect(res.error).toContain("不可新增、修改或删除");
  });

  it("新增关账明细返回 403", () => {
    const res = validateAndPrepareTimesheetEntries(
      validParams({
        entries: [
          verbatimClosedEntry,
          { ...verbatimClosedEntry, workDate: "2026-12-31", hours: 2 },
          openEntry,
        ],
      })
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(403);
  });

  it("删除关账明细（仅提交开放期明细但数据库存在冻结行）返回 403", () => {
    const res = validateAndPrepareTimesheetEntries(validParams({ entries: [openEntry] }));
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(403);
  });

  it("数据库无冻结关账明细时，仅提交开放期明细正常放行", () => {
    const res = validateAndPrepareTimesheetEntries(
      validParams({ entries: [openEntry], preservedClosedEntries: [] })
    );
    expect(res.ok).toBe(true);
  });

  it("冻结行所属项目已终态（COMPLETED/ON_HOLD）时，原样回传冻结行仍可保存开放期明细（场景 A）", () => {
    for (const frozenStatus of ["COMPLETED", "ON_HOLD"]) {
      const params = validParams({
        entries: [verbatimClosedEntry, { ...openEntry, projectId: "p-2" }],
        projectMap: new Map([
          ["p-1", { id: "p-1", name: "历史项目", status: frozenStatus }],
          ["p-2", { id: "p-2", name: "活跃项目", status: "ACTIVE" }],
        ]),
      });

      const res = validateAndPrepareTimesheetEntries(params);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.mutableEntries).toHaveLength(1);
      expect(res.mutableEntries[0].projectId).toBe("p-2");
      expect(res.totalHours).toBe(12);

      // 冻结行删改仍严格 403（多重集比对兜底）
      const tampered = validateAndPrepareTimesheetEntries({
        ...params,
        entries: [{ ...verbatimClosedEntry, hours: 6 }, { ...openEntry, projectId: "p-2" }],
      });
      expect(tampered.ok).toBe(false);
      if (tampered.ok) return;
      expect(tampered.status).toBe(403);
    }
  });
});

describe("saveWeeklyTimesheet PUT 保存（AUDIT-P0-03）", () => {
  const txMock = {
    workspace: { findUnique: (...args: unknown[]) => prismaMock.workspace.findUnique(...args) },
    timesheet: {
      findUnique: (...args: unknown[]) => prismaMock.timesheet.findUnique(...args),
      upsert: vi.fn(),
      update: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    project: { findMany: (...args: unknown[]) => prismaMock.project.findMany(...args) },
    wbsTask: { findMany: (...args: unknown[]) => prismaMock.wbsTask.findMany(...args) },
    workspaceMember: {
      findUnique: (...args: unknown[]) => prismaMock.workspaceMember.findUnique(...args),
    },
    projectMember: { findMany: (...args: unknown[]) => prismaMock.projectMember.findMany(...args) },
    timesheetEntry: { deleteMany: vi.fn(), createMany: vi.fn() },
    timesheetProjectApproval: { deleteMany: vi.fn(), upsert: vi.fn(), findMany: vi.fn() },
    $executeRaw: vi.fn().mockResolvedValue(1),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.workspace.findUnique.mockResolvedValue({
      financialClosedThrough: CLOSED_THROUGH,
      type: "ENTERPRISE",
    });
    prismaMock.timesheet.findUnique.mockResolvedValue({
      id: "ts-1",
      workspaceId: "ws-1",
      userId: "u-1",
      weekStart: new Date("2026-12-28T00:00:00.000Z"),
      status: "DRAFT",
      totalHours: 8,
      entries: [
        {
          id: "e-closed",
          timesheetId: "ts-1",
          projectId: "p-1",
          taskId: null,
          workDate: new Date("2026-12-30T00:00:00.000Z"),
          hours: 8,
          billable: true,
          costType: "OPEX",
          unitRateSnapshot: null,
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      projectApprovals: [
        {
          id: "pa-1",
          timesheetId: "ts-1",
          projectId: "p-1",
          status: "DRAFT",
          totalHours: 8,
          submittedAt: null,
          reviewedById: null,
          reviewedAt: null,
          reviewComment: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    });
    prismaMock.project.findMany.mockResolvedValue([
      { id: "p-1", name: "项目A", status: "ACTIVE", ownerId: "u-1" },
    ]);
    prismaMock.wbsTask.findMany.mockResolvedValue([]);
    prismaMock.workspaceMember.findUnique.mockResolvedValue({ role: "MEMBER" });

    txMock.timesheet.upsert.mockResolvedValue({ id: "ts-1" });
    txMock.timesheetEntry.deleteMany.mockResolvedValue({ count: 1 });
    txMock.timesheetEntry.createMany.mockResolvedValue({ count: 1 });
    txMock.timesheetProjectApproval.deleteMany.mockResolvedValue({ count: 0 });
    txMock.timesheetProjectApproval.upsert.mockResolvedValue({});
    txMock.timesheetProjectApproval.findMany.mockResolvedValue([]);
    txMock.timesheet.update.mockResolvedValue({});
    txMock.timesheet.findUniqueOrThrow.mockResolvedValue({
      id: "ts-1",
      workspaceId: "ws-1",
      userId: "u-1",
      weekStart: new Date("2026-12-28T00:00:00.000Z"),
      status: "DRAFT",
      totalHours: 12,
      submittedAt: null,
      reviewedById: null,
      reviewedBy: null,
      reviewedAt: null,
      reviewComment: null,
      user: { id: "u-1", name: "成员", email: "u1@test.local" },
      entries: [],
      projectApprovals: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(txMock)
    );
  });

  it("跨年周可保存 2027-01-02 明细，且绝不误删已关账明细", async () => {
    const res = await saveWeeklyTimesheet({
      workspaceId: "ws-1",
      userId: "u-1",
      input: {
        weekStart: WEEK_START,
        entries: [verbatimClosedEntry, openEntry],
      },
    });

    expect(res.ok).toBe(true);
    // deleteMany 仅清理开放期明细，已关账明细行永不删除
    const delWhere = txMock.timesheetEntry.deleteMany.mock.calls[0][0].where;
    expect(delWhere.workDate).toEqual({ gt: CLOSED_THROUGH });
    expect(delWhere.projectId).toBeUndefined();

    // 仅重写开放期明细（2027-01-02），关账行原样保留不再写入
    const created = txMock.timesheetEntry.createMany.mock.calls[0][0].data;
    expect(created).toHaveLength(1);
    expect(created[0].workDate.toISOString().slice(0, 10)).toBe("2027-01-02");

    // 分片与工时单汇总合并冻结关账行 8h + 开放行 4h = 12h
    const upsertArgs = txMock.timesheetProjectApproval.upsert.mock.calls[0][0];
    expect(upsertArgs.create.totalHours).toBe(12);
    expect(upsertArgs.update.totalHours).toBe(12);
    expect(txMock.timesheet.update.mock.calls[0][0].data.totalHours).toBe(12);
  });

  it("PUT 触碰 2026-12-30 关账明细（修改工时数）严格返回 403", async () => {
    const res = await saveWeeklyTimesheet({
      workspaceId: "ws-1",
      userId: "u-1",
      input: {
        weekStart: WEEK_START,
        entries: [{ ...verbatimClosedEntry, hours: 6 }, openEntry],
      },
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(403);
    expect(res.error).toContain("不可新增、修改或删除");
    expect(txMock.timesheet.upsert).not.toHaveBeenCalled();
    expect(txMock.timesheetEntry.deleteMany).not.toHaveBeenCalled();
  });

  it("PUT 删除 2026-12-30 关账明细（漏提交该行）严格返回 403", async () => {
    const res = await saveWeeklyTimesheet({
      workspaceId: "ws-1",
      userId: "u-1",
      input: {
        weekStart: WEEK_START,
        entries: [openEntry],
      },
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(403);
    expect(txMock.timesheet.upsert).not.toHaveBeenCalled();
    expect(txMock.timesheetEntry.deleteMany).not.toHaveBeenCalled();
  });

  it("冻结行所属项目用户已被移出成员时，开放期仍可对有权限项目保存（场景 B）", async () => {
    // p-1（冻结行项目）：历史项目，用户既非 owner 也非成员；p-2（开放行项目）：用户是成员
    prismaMock.project.findMany.mockResolvedValue([
      { id: "p-1", name: "历史项目", status: "ACTIVE", ownerId: "u-other" },
      { id: "p-2", name: "活跃项目", status: "ACTIVE", ownerId: "u-other" },
    ]);
    prismaMock.projectMember.findMany.mockResolvedValue([{ projectId: "p-2" }]);

    const res = await saveWeeklyTimesheet({
      workspaceId: "ws-1",
      userId: "u-1",
      input: {
        weekStart: WEEK_START,
        entries: [verbatimClosedEntry, { ...openEntry, projectId: "p-2" }],
      },
    });

    // 冻结行不参与成员边界校验，开放期明细正常保存
    expect(res.ok).toBe(true);
    expect(prismaMock.$transaction).toHaveBeenCalled();

    // 负向对照：开放行项目失去成员资格仍应 403
    prismaMock.projectMember.findMany.mockResolvedValue([]);
    const blocked = await saveWeeklyTimesheet({
      workspaceId: "ws-1",
      userId: "u-1",
      input: {
        weekStart: WEEK_START,
        entries: [verbatimClosedEntry, { ...openEntry, projectId: "p-2" }],
      },
    });
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.status).toBe(403);
    expect(blocked.error).toContain("无权在该项目填报工时");
  });
});
