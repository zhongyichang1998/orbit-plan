import { describe, expect, it } from "vitest";
import {
  barWidthPx,
  buildTimelineColumns,
  COLUMN_WIDTH_BY_ZOOM,
  computeTimelineRange,
  dateToOffsetPx,
  shiftDateByDays,
} from "@/lib/gantt";

describe("gantt utilities", () => {
  it("computes padded timeline range with minimum 30 days", () => {
    const range = computeTimelineRange(
      [
        {
          startDate: new Date("2026-12-10T00:00:00Z"),
          endDate: new Date("2026-12-12T00:00:00Z"),
        },
      ],
      null,
      null
    );

    expect(range.totalDays).toBeGreaterThanOrEqual(30);
    expect(range.rangeStart.getTime()).toBeLessThan(new Date("2026-12-10T00:00:00Z").getTime());
  });

  it("converts dates to pixel offsets and bar widths accurately", () => {
    const origin = new Date(2026, 11, 1);
    const target = new Date(2026, 11, 6);
    const px = COLUMN_WIDTH_BY_ZOOM.week;

    expect(dateToOffsetPx(target, origin, px)).toBe(5 * px);
    expect(barWidthPx(origin, target, px)).toBe(6 * px);
    expect(barWidthPx(target, target, px, 14)).toBe(Math.max(14, px));
  });

  it("shifts dates cleanly by integer days", () => {
    const base = new Date(2026, 11, 10);
    expect(shiftDateByDays(base, 5).getDate()).toBe(15);
    expect(shiftDateByDays(base, -3).getDate()).toBe(7);
  });

  it("builds grouped headers and ticks for day/week/month zoom levels", () => {
    const start = new Date(2026, 11, 20);
    const totalDays = 25;

    const dayCols = buildTimelineColumns(start, totalDays, "day");
    expect(dayCols.ticks.length).toBe(25);
    expect(dayCols.groups.length).toBe(2); // Dec 2026 + Jan 2027

    const weekCols = buildTimelineColumns(start, totalDays, "week");
    expect(weekCols.ticks.length).toBe(4);

    const monthCols = buildTimelineColumns(start, totalDays, "month");
    expect(monthCols.ticks.length).toBe(2);
  });
});
