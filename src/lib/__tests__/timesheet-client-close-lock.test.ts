import { describe, expect, it } from "vitest";
import {
  isDateClosed,
  isWeekFullyClosed,
  isWeekPartiallyClosed,
} from "@/lib/timesheets/client-close-lock";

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
