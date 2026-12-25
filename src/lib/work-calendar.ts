export const MS_PER_DAY = 86400000;

export interface CalendarHolidayInput {
  date: string | Date;
  name?: string;
  isWorkday?: boolean;
}

export interface CalendarTimeOffInput {
  userId: string;
  startDate: string | Date;
  endDate: string | Date;
  reason?: string | null;
}

export interface WorkCalendarOptions {
  holidays?: CalendarHolidayInput[];
  timeOffs?: CalendarTimeOffInput[];
  respectWeekends?: boolean;
}

export interface CalendarIndex {
  holidayKeys: Set<string>;
  makeupWorkdayKeys: Set<string>;
  holidayNameByKey: Map<string, string>;
  timeOffByUser: Map<string, Array<{ startMs: number; endMs: number; reason: string | null }>>;
}

export function toUtcDay(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) {
      const y = Number.parseInt(dateOnly[1], 10);
      const m = Number.parseInt(dateOnly[2], 10);
      const d = Number.parseInt(dateOnly[3], 10);
      return new Date(Date.UTC(y, m - 1, d));
    }
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function formatUtcDayKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

export function diffUtcDays(later: Date, earlier: Date): number {
  return Math.round((later.getTime() - earlier.getTime()) / MS_PER_DAY);
}

export function buildCalendarIndex(
  holidays: CalendarHolidayInput[] = [],
  timeOffs: CalendarTimeOffInput[] = []
): CalendarIndex {
  const holidayKeys = new Set<string>();
  const makeupWorkdayKeys = new Set<string>();
  const holidayNameByKey = new Map<string, string>();

  for (const h of holidays) {
    const d = toUtcDay(h.date);
    if (!d) continue;
    const key = formatUtcDayKey(d);
    if (h.isWorkday) {
      makeupWorkdayKeys.add(key);
      holidayKeys.delete(key);
    } else {
      holidayKeys.add(key);
      makeupWorkdayKeys.delete(key);
    }
    if (h.name) {
      holidayNameByKey.set(key, h.name);
    }
  }

  const timeOffByUser = new Map<
    string,
    Array<{ startMs: number; endMs: number; reason: string | null }>
  >();
  for (const pto of timeOffs) {
    const s = toUtcDay(pto.startDate);
    const e = toUtcDay(pto.endDate);
    if (!s || !e || e.getTime() < s.getTime()) continue;
    const list = timeOffByUser.get(pto.userId) ?? [];
    list.push({ startMs: s.getTime(), endMs: e.getTime(), reason: pto.reason ?? null });
    timeOffByUser.set(pto.userId, list);
  }

  return { holidayKeys, makeupWorkdayKeys, holidayNameByKey, timeOffByUser };
}

export function isWorkspaceWorkingDay(
  date: Date,
  index: CalendarIndex,
  respectWeekends = true
): boolean {
  const key = formatUtcDayKey(date);
  if (index.holidayKeys.has(key)) return false;
  if (index.makeupWorkdayKeys.has(key)) return true;
  if (!respectWeekends) return true;
  const dow = date.getUTCDay();
  return dow !== 0 && dow !== 6;
}

export function isUserOnTimeOff(
  date: Date,
  userId: string | null | undefined,
  index: CalendarIndex
): string | null {
  if (!userId) return null;
  const ranges = index.timeOffByUser.get(userId);
  if (!ranges || ranges.length === 0) return null;
  const ts = date.getTime();
  for (const r of ranges) {
    if (ts >= r.startMs && ts <= r.endMs) {
      return r.reason?.trim() || "个人休假";
    }
  }
  return null;
}

function isEffectiveWorkingDay(
  date: Date,
  index: CalendarIndex,
  opts?: { respectWeekends?: boolean; userId?: string | null }
): boolean {
  const respectWeekends = opts?.respectWeekends ?? true;
  if (!isWorkspaceWorkingDay(date, index, respectWeekends)) return false;
  if (opts?.userId && isUserOnTimeOff(date, opts.userId, index) !== null) return false;
  return true;
}

export function countWorkingDaysInclusive(
  start: Date,
  end: Date,
  index: CalendarIndex,
  opts?: { respectWeekends?: boolean; userId?: string | null }
): number {
  const s = toUtcDay(start);
  const e = toUtcDay(end);
  if (!s || !e || e.getTime() < s.getTime()) return 0;

  let count = 0;
  let cursor = s;
  while (cursor.getTime() <= e.getTime()) {
    if (isEffectiveWorkingDay(cursor, index, opts)) {
      count += 1;
    }
    cursor = addUtcDays(cursor, 1);
  }
  return count;
}

export function shiftByWorkingDays(
  date: Date,
  workingDaysDelta: number,
  index: CalendarIndex,
  opts?: { respectWeekends?: boolean; userId?: string | null }
): Date {
  const base = toUtcDay(date) ?? new Date(Date.UTC(2026, 0, 1));
  if (workingDaysDelta === 0) return base;

  const step = workingDaysDelta > 0 ? 1 : -1;
  let remaining = Math.abs(workingDaysDelta);
  let cursor = base;
  let safety = 0;

  while (remaining > 0 && safety < 3660) {
    cursor = addUtcDays(cursor, step);
    safety += 1;
    if (isEffectiveWorkingDay(cursor, index, opts)) {
      remaining -= 1;
    }
  }
  return cursor;
}

export function nextWorkingDayAfter(
  date: Date,
  index: CalendarIndex,
  opts?: { respectWeekends?: boolean; userId?: string | null }
): Date {
  let cursor = addUtcDays(toUtcDay(date) ?? new Date(Date.UTC(2026, 0, 1)), 1);
  let safety = 0;
  while (!isEffectiveWorkingDay(cursor, index, opts) && safety < 366) {
    cursor = addUtcDays(cursor, 1);
    safety += 1;
  }
  return cursor;
}

export function hasCalendarRules(calendar?: WorkCalendarOptions): boolean {
  if (!calendar) return false;
  return Boolean(
    calendar.respectWeekends ||
      (calendar.holidays && calendar.holidays.length > 0) ||
      (calendar.timeOffs && calendar.timeOffs.length > 0)
  );
}
