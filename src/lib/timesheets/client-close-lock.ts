/**
 * 工时跨期单元格关账纯函数（v1.3-1a 前端闭环）。
 * closedDateKey 为财务关账截止日（含当天，"YYYY-MM-DD"），null 表示未关账。
 * 仅整周 7 天均 <= closedDateKey 才整周锁死；跨期周仅冻结已关账日期单元格。
 */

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
