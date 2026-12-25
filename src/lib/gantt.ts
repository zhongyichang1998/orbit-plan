import { addDays, differenceInCalendarDays, format, startOfDay } from "date-fns";

export type GanttZoom = "day" | "week" | "month";

export const COLUMN_WIDTH_BY_ZOOM: Record<GanttZoom, number> = {
  day: 36,
  week: 16,
  month: 6,
};

export interface TimelineRange {
  rangeStart: Date;
  rangeEnd: Date;
  totalDays: number;
}

export interface TimelineGroupHeader {
  label: string;
  leftPx: number;
  widthPx: number;
}

export interface TimelineTick {
  label: string;
  leftPx: number;
  widthPx: number;
  isWeekend: boolean;
  dateKey: string;
}

export function computeTimelineRange(
  tasks: Array<{ startDate: string | Date | null; endDate: string | Date | null }>,
  projectStart?: string | Date | null,
  projectEnd?: string | Date | null,
  referenceDate: Date = new Date()
): TimelineRange {
  const timestamps: number[] = [];

  const pushDate = (value: string | Date | null | undefined) => {
    if (!value) return;
    const d = value instanceof Date ? value : new Date(value);
    if (!Number.isNaN(d.getTime())) {
      timestamps.push(startOfDay(d).getTime());
    }
  };

  pushDate(projectStart);
  pushDate(projectEnd);
  for (const task of tasks) {
    pushDate(task.startDate);
    pushDate(task.endDate);
  }

  const today = startOfDay(referenceDate);
  if (timestamps.length === 0) {
    const rangeStart = addDays(today, -7);
    const rangeEnd = addDays(today, 30);
    return {
      rangeStart,
      rangeEnd,
      totalDays: differenceInCalendarDays(rangeEnd, rangeStart) + 1,
    };
  }

  const minDate = new Date(Math.min(...timestamps));
  const maxDate = new Date(Math.max(...timestamps));

  const rangeStart = addDays(minDate, -5);
  let rangeEnd = addDays(maxDate, 10);

  if (differenceInCalendarDays(rangeEnd, rangeStart) + 1 < 30) {
    rangeEnd = addDays(rangeStart, 29);
  }

  return {
    rangeStart,
    rangeEnd,
    totalDays: differenceInCalendarDays(rangeEnd, rangeStart) + 1,
  };
}

export function dateToOffsetPx(
  date: string | Date,
  rangeStart: Date,
  pxPerDay: number
): number {
  const target = startOfDay(date instanceof Date ? date : new Date(date));
  const origin = startOfDay(rangeStart);
  return differenceInCalendarDays(target, origin) * pxPerDay;
}

export function barWidthPx(
  startDate: string | Date,
  endDate: string | Date,
  pxPerDay: number,
  minWidth = 14
): number {
  const start = startOfDay(startDate instanceof Date ? startDate : new Date(startDate));
  const end = startOfDay(endDate instanceof Date ? endDate : new Date(endDate));
  const days = Math.max(1, differenceInCalendarDays(end, start) + 1);
  return Math.max(minWidth, days * pxPerDay);
}

export function shiftDateByDays(date: string | Date, deltaDays: number): Date {
  const base = startOfDay(date instanceof Date ? date : new Date(date));
  return addDays(base, deltaDays);
}

export function buildTimelineColumns(
  rangeStart: Date,
  totalDays: number,
  zoom: GanttZoom
): { groups: TimelineGroupHeader[]; ticks: TimelineTick[] } {
  const pxPerDay = COLUMN_WIDTH_BY_ZOOM[zoom];
  const origin = startOfDay(rangeStart);

  // Build month groups
  const groups: TimelineGroupHeader[] = [];
  let i = 0;
  while (i < totalDays) {
    const current = addDays(origin, i);
    const monthKey = format(current, "yyyy-MM");
    let span = 1;
    while (i + span < totalDays && format(addDays(origin, i + span), "yyyy-MM") === monthKey) {
      span += 1;
    }
    groups.push({
      label: `${current.getFullYear()}年${current.getMonth() + 1}月`,
      leftPx: i * pxPerDay,
      widthPx: span * pxPerDay,
    });
    i += span;
  }

  const ticks: TimelineTick[] = [];
  if (zoom === "day") {
    for (let d = 0; d < totalDays; d += 1) {
      const date = addDays(origin, d);
      const dayOfWeek = date.getDay();
      ticks.push({
        label: String(date.getDate()),
        leftPx: d * pxPerDay,
        widthPx: pxPerDay,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        dateKey: format(date, "yyyy-MM-dd"),
      });
    }
  } else if (zoom === "week") {
    let d = 0;
    while (d < totalDays) {
      const date = addDays(origin, d);
      const span = Math.min(7, totalDays - d);
      ticks.push({
        label: format(date, "M/d"),
        leftPx: d * pxPerDay,
        widthPx: span * pxPerDay,
        isWeekend: false,
        dateKey: format(date, "yyyy-MM-dd"),
      });
      d += span;
    }
  } else {
    let d = 0;
    while (d < totalDays) {
      const date = addDays(origin, d);
      const monthKey = format(date, "yyyy-MM");
      let span = 1;
      while (d + span < totalDays && format(addDays(origin, d + span), "yyyy-MM") === monthKey) {
        span += 1;
      }
      ticks.push({
        label: `${date.getMonth() + 1}月`,
        leftPx: d * pxPerDay,
        widthPx: span * pxPerDay,
        isWeekend: false,
        dateKey: format(date, "yyyy-MM"),
      });
      d += span;
    }
  }

  return { groups, ticks };
}
