import { describe, expect, it } from "vitest";
import {
  computeWbsRollups,
  wouldCreateCycle,
  type RollupInputTask,
} from "@/lib/wbs-rollup";

describe("computeWbsRollups", () => {
  it("assigns deterministic WBS codes, rolls up recursive hours, weighted progress and date envelopes", () => {
    const tasks: RollupInputTask[] = [
      {
        id: "p1",
        parentId: null,
        wbsCode: "old",
        sortOrder: 1,
        type: "PHASE",
        progress: 0,
        // Intentionally stale static value (8h) — must be overwritten by leaf sum (30 + 10 = 40h)
        estimatedHours: 8,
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

    // Recursive hours overwrite stale static 8h with 30 + 10 = 40h
    expect(byId.get("p1")?.estimatedHours).toBe(40);
    // (100*30 + 0*10) / 40 = 75
    expect(byId.get("p1")?.progress).toBe(75);
    expect(byId.get("p1")?.startDate?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(byId.get("p1")?.endDate?.toISOString()).toBe("2026-12-20T00:00:00.000Z");

    // Project date envelope spans min start to max end across all nodes
    expect(result.projectStartDate?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(result.projectEndDate?.toISOString()).toBe("2026-12-22T00:00:00.000Z");

    // Overall project progress: (75*40 + 0*40) / 80 = 37.5 -> 38
    expect(result.projectProgress).toBe(38);
  });

  it("weights multi-level ancestor progress by rolled-up subtree hours rather than stale parent defaults", () => {
    const tasks: RollupInputTask[] = [
      {
        id: "root-big",
        parentId: null,
        wbsCode: "1",
        sortOrder: 1,
        type: "PHASE",
        progress: 0,
        estimatedHours: 8, // stale static default
        startDate: null,
        endDate: null,
      },
      {
        id: "sub-phase",
        parentId: "root-big",
        wbsCode: "1.1",
        sortOrder: 1,
        type: "PHASE",
        progress: 0,
        estimatedHours: 1, // stale static default
        startDate: new Date("2026-12-02T00:00:00Z"),
        endDate: new Date("2026-12-04T00:00:00Z"),
      },
      {
        id: "leaf-a",
        parentId: "sub-phase",
        wbsCode: "1.1.1",
        sortOrder: 1,
        type: "TASK",
        progress: 100,
        estimatedHours: 90,
        startDate: new Date("2026-12-01T00:00:00Z"),
        endDate: new Date("2026-12-10T00:00:00Z"),
      },
      {
        id: "root-small",
        parentId: null,
        wbsCode: "2",
        sortOrder: 2,
        type: "TASK",
        progress: 0,
        estimatedHours: 10,
        startDate: new Date("2026-12-11T00:00:00Z"),
        endDate: new Date("2026-12-15T00:00:00Z"),
      },
    ];

    const result = computeWbsRollups(tasks);
    const byId = new Map(result.updates.map((u) => [u.id, u]));

    expect(byId.get("sub-phase")?.estimatedHours).toBe(90);
    expect(byId.get("root-big")?.estimatedHours).toBe(90);
    expect(byId.get("root-big")?.progress).toBe(100);
    expect(byId.get("root-big")?.changed).toBe(true);
    // (100 * 90 + 0 * 10) / 100 = 90%
    expect(result.projectProgress).toBe(90);
    expect(result.projectStartDate?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(result.projectEndDate?.toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });

  it("handles empty task lists cleanly", () => {
    expect(computeWbsRollups([])).toEqual({
      updates: [],
      orderedIds: [],
      projectProgress: 0,
      projectStartDate: null,
      projectEndDate: null,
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
