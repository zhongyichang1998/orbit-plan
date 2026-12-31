import { describe, expect, it } from "vitest";
import {
  formatUtcDateKey,
  formatUtcMonthDay,
  formatUtcMonthDayLocalized,
} from "@/lib/date-key";

describe("date-key 负时区回归（AUDIT-P1-09）", () => {
  const iso = "2027-02-10T00:00:00.000Z";

  it("formatUtcDateKey 恒输出 UTC 日期键，不受本地时区影响", () => {
    expect(formatUtcDateKey(iso)).toBe("2027-02-10");
  });

  it("formatUtcDateKey 对已是日期键的字符串直接截取", () => {
    expect(formatUtcDateKey("2027-02-10")).toBe("2027-02-10");
    expect(formatUtcDateKey("2027-02-10T16:00:00.000Z")).toBe("2027-02-10");
  });

  it("formatUtcMonthDay 恒输出 MM/dd（补零）", () => {
    expect(formatUtcMonthDay(iso)).toBe("02/10");
  });

  it("formatUtcMonthDayLocalized 中文输出 2月10日 / 2/10", () => {
    expect(formatUtcMonthDayLocalized(iso, "zh-CN")).toBe("2月10日");
    expect(formatUtcMonthDayLocalized(iso, "zh-CN", "short")).toBe("2/10");
  });

  it("formatUtcMonthDayLocalized 英文输出 Feb 10", () => {
    expect(formatUtcMonthDayLocalized(iso, "en-US")).toBe("Feb 10");
    expect(formatUtcMonthDayLocalized(iso, "en-US", "short")).toBe("Feb 10");
  });

  it("跨月边界按 UTC 分量计算，不回退到前一天", () => {
    expect(formatUtcDateKey("2027-01-01T00:00:00.000Z")).toBe("2027-01-01");
    expect(formatUtcMonthDay("2027-12-31T00:00:00.000Z")).toBe("12/31");
    expect(formatUtcMonthDayLocalized("2027-12-31T00:00:00.000Z", "zh-CN")).toBe("12月31日");
    expect(formatUtcMonthDayLocalized("2027-12-31T00:00:00.000Z", "en-US")).toBe("Dec 31");
  });
});
