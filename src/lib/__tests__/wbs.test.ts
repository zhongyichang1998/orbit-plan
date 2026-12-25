import { describe, expect, it } from "vitest";
import {
  buildWbsCode,
  calculateWeightedProgress,
  compareWbsCodes,
} from "@/lib/wbs";

describe("wbs utilities", () => {
  it("builds 1-based hierarchical WBS codes", () => {
    expect(buildWbsCode(null, 1)).toBe("1");
    expect(buildWbsCode("", 3)).toBe("3");
    expect(buildWbsCode("1", 2)).toBe("1.2");
    expect(buildWbsCode("1.2", 10)).toBe("1.2.10");
  });

  it("rejects non-positive or non-integer WBS indices", () => {
    expect(() => buildWbsCode(null, 0)).toThrow(RangeError);
    expect(() => buildWbsCode("1", -2)).toThrow(RangeError);
    expect(() => buildWbsCode("1", 1.5)).toThrow(RangeError);
  });

  it("compares WBS codes numerically by segment", () => {
    const unsorted = ["1.10", "1.2", "2", "1.2.1", "1", "1.1"];
    expect([...unsorted].sort(compareWbsCodes)).toEqual([
      "1",
      "1.1",
      "1.2",
      "1.2.1",
      "1.10",
      "2",
    ]);
  });

  it("calculates weighted and clamped progress rollups", () => {
    expect(calculateWeightedProgress([])).toBe(0);
    expect(calculateWeightedProgress([{ progress: 50 }, { progress: 100 }])).toBe(75);
    expect(
      calculateWeightedProgress([
        { progress: 100, weight: 3 },
        { progress: 0, weight: 1 },
      ])
    ).toBe(75);
    expect(
      calculateWeightedProgress([
        { progress: 150, weight: 1 },
        { progress: -20, weight: 1 },
      ])
    ).toBe(50);
    expect(calculateWeightedProgress([{ progress: 80, weight: 0 }])).toBe(0);
  });
});
