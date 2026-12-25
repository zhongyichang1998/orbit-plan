import { describe, expect, it } from "vitest";
import {
  computeWbsRollups,
  wouldCreateCycle,
  type RollupInputTask,
} from "@/lib/wbs-rollup";

describe("computeWbsRollups", () => {
  it("assigns deterministic WBS codes, rolls up weighted progress and PHASE date envelopes", () => {
    const tasks: RollupInputTask[] = [
      {
        id: "p1",
        parentId: null,
        wbsCode: "old",
        sortOrder: 1,
        type: "PHASE",
        progress: 0,
        estimatedHours: 40,
        startDate: new Date("2026-12-10T00:00:00Z"),
        endDate: new Date("2026-12-12T00:00:00Z"),
      },
      {
        id: "t1",
        parentId: "p1",
        wbsCode: "old",
        sortOrder: 1,
        type: "TASK",
        progress: 100,
        estimatedHours: 30,
        startDate: new Date("2026-12-01T00:00:00Z"),
        endDate: new Date("2026-12-05T00:00:00Z"),
      },
      {
        id: "t2",
        parentId: "p1",
        wbsCode: "old",
        sortOrder: 2,
        type: "TASK",
        progress: 0,
        estimatedHours: 10,
        startDate: new Date("2026-12-06T00:00:00Z"),
        endDate: new Date("2026-12-20T00:00:00Z"),
      },
      {
        id: "m1",
        parentId: null,
        wbsCode: "old",
        sortOrder: 2,
        type: "MILESTONE",
        progress: 0,
        estimatedHours: 40,
        startDate: new Date("2026-12-22T00:00:00Z"),
        endDate: new Date("2026-12-22T00:00:00Z"),
      },
    ];

    const result = computeWbsRollups(tasks);
    const byId = new Map(result.updates.map((u) => [u.id, u]));

    expect(byId.get("p1")?.wbsCode).toBe("1");
    expect(byId.get("t1")?.wbsCode).toBe("1.1");
    expect(byId.get("t2")?.wbsCode).toBe("1.2");
    expect(byId.get("m1")?.wbsCode).toBe("2");

    // (100*30 + 0*10) / 40 = 75
    expect(byId.get("p1")?.progress).toBe(75);
    expect(byId.get("p1")?.startDate?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(byId.get("p1")?.endDate?.toISOString()).toBe("2026-12-20T00:00:00.000Z");

    // Overall project progress: (75*40 + 0*40) / 80 = 37.5 -> 38
    expect(result.projectProgress).toBe(38);
  });

  it("handles empty task lists cleanly", () => {
    expect(computeWbsRollups([])).toEqual({
      updates: [],
      orderedIds: [],
      projectProgress: 0,
    });
  });

  it("detects direct and indirect parent cycles", () => {
    const hierarchy = [
      { id: "a", parentId: null },
      { id: "b", parentId: "a" },
      { id: "c", parentId: "b" },
      { id: "d", parentId: null },
    ];

    expect(wouldCreateCycle(hierarchy, "a", "a")).toBe(true);
    expect(wouldCreateCycle(hierarchy, "a", "b")).toBe(true);
    expect(wouldCreateCycle(hierarchy, "a", "c")).toBe(true);
    expect(wouldCreateCycle(hierarchy, "a", "d")).toBe(false);
    expect(wouldCreateCycle(hierarchy, "c", null)).toBe(false);
  });
});
