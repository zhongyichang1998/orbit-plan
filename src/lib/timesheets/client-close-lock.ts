/**
 * 工时跨期单元格关账纯函数（v1.3-1a 前端闭环）。
 * closedDateKey 为财务关账截止日（含当天，"YYYY-MM-DD"），null 表示未关账。
 * 仅整周 7 天均 <= closedDateKey 才整周锁死；跨期周仅冻结已关账日期单元格。
 */
import type { BudgetType } from "@/types/domain";

/** 单个日期是否已关账（dateKey <= closedDateKey）。 */
export function isDateClosed(dateKey: string, closedDateKey: string | null): boolean {
  return Boolean(closedDateKey && dateKey <= closedDateKey);
}

/** 整周是否全部已关账（须逐日判断，防止跨期周被整周误锁）。 */
export function isWeekFullyClosed(weekDates: string[], closedDateKey: string | null): boolean {
  if (!closedDateKey || weekDates.length === 0) return false;
  return weekDates.every((d) => d <= closedDateKey);
}

/** 是否为跨期周（部分日期已关账、部分仍开放）。 */
export function isWeekPartiallyClosed(
  weekDates: string[],
  closedDateKey: string | null
): boolean {
  if (!closedDateKey) return false;
  return weekDates.some((d) => d <= closedDateKey) && weekDates.some((d) => d > closedDateKey);
}

/** 工时行结构（与 timesheet-helpers 的 MatrixRow 结构兼容） */
export interface TimesheetSaveRowLike {
  projectId: string;
  taskId: string;
  billable: boolean;
  costType: BudgetType;
  days: Record<string, string>;
}

export interface TimesheetSaveEntry {
  projectId: string;
  taskId: string | null;
  workDate: string;
  hours: number;
  billable: boolean;
  costType: BudgetType;
}

/**
 * 构造 PUT /api/v1/timesheets 载荷明细（保存/提交链路共用的真实构造函数）。
 * 已关账日期的冻结行必须原样回传（服务端 closedEntriesArePreserved 多重集比对，只比对不写库），
 * 仅通过单元格 disabled 阻止用户改写，禁止在载荷层剔除，否则跨期周保存恒 403。
 */
export function buildTimesheetSaveEntries(
  rows: TimesheetSaveRowLike[],
  weekDates: string[],
  isRowLocked: (projectId: string) => boolean
): TimesheetSaveEntry[] {
  const entries: TimesheetSaveEntry[] = [];
  for (const row of rows) {
    if (!row.projectId || isRowLocked(row.projectId)) continue;
    for (const dateKey of weekDates) {
      const raw = row.days[dateKey];
      if (!raw || raw.trim() === "") continue;
      const hours = Number.parseFloat(raw);
      if (!Number.isFinite(hours) || hours <= 0) continue;
      entries.push({
        projectId: row.projectId,
        taskId: row.taskId || null,
        workDate: dateKey,
        hours: Math.round(hours * 10) / 10,
        billable: row.billable,
        costType: row.costType,
      });
    }
  }
  return entries;
}
