import { describe, expect, it, vi } from "vitest";
import {
  buildTimesheetSaveEntries,
  isDateClosed,
  isWeekFullyClosed,
  isWeekPartiallyClosed,
} from "@/lib/timesheets/client-close-lock";
import { validateAndPrepareTimesheetEntries } from "@/lib/timesheets/save";

vi.mock("@/lib/db", () => ({ prisma: {} }));

describe("工时跨期单元格关账（v1.3-1a）", () => {
  it("整周关账：7 天均 <= 关账截止日才整周锁死", () => {
    const week = [
      "2027-02-08", "2027-02-09", "2027-02-10", "2027-02-11",
      "2027-02-12", "2027-02-13", "2027-02-14",
    ];
    expect(isWeekFullyClosed(week, "2027-02-14")).toBe(true);
    expect(isWeekPartiallyClosed(week, "2027-02-14")).toBe(false);
    expect(isDateClosed("2027-02-08", "2027-02-14")).toBe(true);
    expect(isDateClosed("2027-02-14", "2027-02-14")).toBe(true);
  });

  it("跨年周部分关账：仅 <= 截止日的日期冻结，其余可编辑", () => {
    const week = [
      "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
      "2027-01-01", "2027-01-02", "2027-01-03",
    ];
    expect(isWeekFullyClosed(week, "2026-12-31")).toBe(false);
    expect(isWeekPartiallyClosed(week, "2026-12-31")).toBe(true);
    expect(isDateClosed("2026-12-31", "2026-12-31")).toBe(true);
    expect(isDateClosed("2027-01-01", "2026-12-31")).toBe(false);
  });

  it("开放周：无关账或整周均晚于截止日时全部可编辑", () => {
    const week = [
      "2027-02-08", "2027-02-09", "2027-02-10", "2027-02-11",
      "2027-02-12", "2027-02-13", "2027-02-14",
    ];
    expect(isWeekFullyClosed(week, null)).toBe(false);
    expect(isWeekPartiallyClosed(week, null)).toBe(false);
    expect(isWeekFullyClosed(week, "2027-02-07")).toBe(false);
    expect(isWeekPartiallyClosed(week, "2027-02-07")).toBe(false);
    expect(isDateClosed("2027-02-08", null)).toBe(false);
  });
});

describe("跨期周回传契约（前端 buildEntriesPayload ↔ 服务端 validateAndPrepareTimesheetEntries）", () => {
  const weekStartMs = Date.UTC(2026, 11, 28); // 2026-12-28
  const weekEndMs = Date.UTC(2027, 0, 4) - 1; // 2027-01-03 结束
  const financialClosedThrough = new Date("2026-12-31T00:00:00.000Z");
  const projectMap = new Map([["p-1", { id: "p-1", name: "项目甲", status: "ACTIVE" }]]);
  // 数据库冻结保留行：12-30 已关账 4h
  const preservedClosedEntries = [
    {
      projectId: "p-1",
      taskId: null,
      workDate: new Date("2026-12-30T00:00:00.000Z"),
      hours: 4,
      billable: true,
      costType: "OPEX" as const,
      notes: null,
    },
  ];
  const baseParams = {
    lockedProjectIds: new Set<string>(),
    preservedEntries: [] as Array<{ workDate: Date; hours: number }>,
    preservedClosedEntries,
    projectMap,
    taskProjectMap: new Map<string, string>(),
    weekStartMs,
    weekEndMs,
    financialClosedThrough,
  };

  it("冻结行原样回传可通过校验，仅开放期明细可变，totalHours = 7", () => {
    // 直接使用真实载荷构造函数：冻结行（12-30 4h）与开放行（01-02 编辑为 3h）一并回传
    const entries = buildTimesheetSaveEntries(
      [
        {
          projectId: "p-1",
          taskId: "",
          billable: true,
          costType: "OPEX",
          days: { "2026-12-30": "4", "2027-01-02": "3" },
        },
      ],
      ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"],
      () => false
    );
    expect(entries).toHaveLength(2);

    const result = validateAndPrepareTimesheetEntries({
      ...baseParams,
      entries,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mutableEntries).toHaveLength(1);
    expect(result.mutableEntries[0].workDate.getTime()).toBe(Date.UTC(2027, 0, 2));
    expect(result.mutableEntries[0].hours).toBe(3);
    expect(result.totalHours).toBe(7);
  });

  it("若丢弃冻结行（修复前的载荷剔除 bug），服务端以 403 拒绝", () => {
    const entries = buildTimesheetSaveEntries(
      [
        {
          projectId: "p-1",
          taskId: "",
          billable: true,
          costType: "OPEX",
          days: { "2027-01-02": "3" },
        },
      ],
      ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"],
      () => false
    );
    const result = validateAndPrepareTimesheetEntries({
      ...baseParams,
      entries,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(403);
  });
});
