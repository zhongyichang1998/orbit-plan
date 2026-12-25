import { describe, expect, it } from "vitest";
import {
  computeCriticalPath,
  wouldDependencyCreateCycle,
  type CpmInputDependency,
  type CpmInputTask,
} from "@/lib/cpm";

describe("cpm utilities", () => {
  it("handles empty task lists cleanly", () => {
    expect(computeCriticalPath([], [])).toEqual({
      criticalTaskIds: [],
      criticalDependencyIds: [],
      violatedDependencyIds: [],
      totalDurationDays: 0,
      metricsByTaskId: {},
      hasCycle: false,
    });
  });

  it("detects self-links and indirect dependency cycles", () => {
    const deps = [
      { predecessorId: "a", successorId: "b" },
      { predecessorId: "b", successorId: "c" },
    ];
    expect(wouldDependencyCreateCycle(deps, "a", "a")).toBe(true);
    expect(wouldDependencyCreateCycle(deps, "c", "a")).toBe(true);
    expect(wouldDependencyCreateCycle(deps, "b", "a")).toBe(true);
    expect(wouldDependencyCreateCycle(deps, "a", "c")).toBe(false);
    expect(wouldDependencyCreateCycle(deps, "c", "d")).toBe(false);
  });

  it("identifies critical path, float, and critical edges in a branching diamond DAG", () => {
    const tasks: CpmInputTask[] = [
      {
        id: "t1",
        parentId: "phase",
        type: "TASK",
        startDate: new Date("2026-12-01T00:00:00Z"),
        endDate: new Date("2026-12-03T00:00:00Z"), // 3d
      },
      {
        id: "long",
        parentId: "phase",
        type: "TASK",
        startDate: new Date("2026-12-04T00:00:00Z"),
        endDate: new Date("2026-12-10T00:00:00Z"), // 7d
      },
      {
        id: "short",
        parentId: "phase",
        type: "TASK",
        startDate: new Date("2026-12-04T00:00:00Z"),
        endDate: new Date("2026-12-05T00:00:00Z"), // 2d -> 5d float
      },
      {
        id: "ms",
        parentId: "phase",
        type: "MILESTONE",
        startDate: new Date("2026-12-11T00:00:00Z"),
        endDate: new Date("2026-12-11T00:00:00Z"), // 0d
      },
      {
        id: "phase",
        parentId: null,
        type: "PHASE",
        startDate: new Date("2026-12-01T00:00:00Z"),
        endDate: new Date("2026-12-11T00:00:00Z"),
      },
    ];

    const deps: CpmInputDependency[] = [
      { id: "d1", predecessorId: "t1", successorId: "long", type: "FS", lagDays: 0 },
      { id: "d2", predecessorId: "t1", successorId: "short", type: "FS", lagDays: 0 },
      { id: "d3", predecessorId: "long", successorId: "ms", type: "FS", lagDays: 0 },
      { id: "d4", predecessorId: "short", successorId: "ms", type: "FS", lagDays: 0 },
    ];

    const result = computeCriticalPath(tasks, deps);

    expect(result.hasCycle).toBe(false);
    expect(result.totalDurationDays).toBe(10); // 3 + 7 + 0
    expect(result.criticalTaskIds).toContain("t1");
    expect(result.criticalTaskIds).toContain("long");
    expect(result.criticalTaskIds).toContain("ms");
    expect(result.criticalTaskIds).toContain("phase"); // propagated to ancestor
    expect(result.criticalTaskIds).not.toContain("short");

    expect(result.metricsByTaskId.short.totalFloat).toBe(5);
    expect(result.criticalDependencyIds).toEqual(expect.arrayContaining(["d1", "d3"]));
    expect(result.criticalDependencyIds).not.toContain("d2");
    expect(result.criticalDependencyIds).not.toContain("d4");
  });

  it("supports SS/FF/SF lag constraints and detects schedule date violations", () => {
    const tasks: CpmInputTask[] = [
      {
        id: "a",
        parentId: null,
        type: "TASK",
        startDate: new Date("2026-12-01T00:00:00Z"),
        endDate: new Date("2026-12-10T00:00:00Z"),
      },
      {
        id: "b",
        parentId: null,
        type: "TASK",
        startDate: new Date("2026-12-03T00:00:00Z"), // violates SS +4 lag (needs >= Dec 5)
        endDate: new Date("2026-12-12T00:00:00Z"),
      },
    ];

    const deps: CpmInputDependency[] = [
      { id: "ss1", predecessorId: "a", successorId: "b", type: "SS", lagDays: 4 },
    ];

    const result = computeCriticalPath(tasks, deps);
    expect(result.hasCycle).toBe(false);
    expect(result.violatedDependencyIds).toContain("ss1");
    expect(result.totalDurationDays).toBe(14); // SS+4 => b starts at day 4, dur 10 => finish 14
  });

  it("reports hasCycle=true safely when passed cyclic input", () => {
    const tasks: CpmInputTask[] = [
      { id: "a", parentId: null, type: "TASK", startDate: null, endDate: null },
      { id: "b", parentId: null, type: "TASK", startDate: null, endDate: null },
    ];
    const deps: CpmInputDependency[] = [
      { id: "d1", predecessorId: "a", successorId: "b", type: "FS", lagDays: 0 },
      { id: "d2", predecessorId: "b", successorId: "a", type: "FS", lagDays: 0 },
    ];
    const result = computeCriticalPath(tasks, deps);
    expect(result.hasCycle).toBe(true);
    expect(result.criticalTaskIds).toEqual([]);
  });
});
