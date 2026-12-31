import { describe, expect, it } from "vitest";
import {
  computeCascadeDateUpdates,
  computeCriticalPath,
  evaluateCrossProjectRisks,
  wouldDependencyCreateCycle,
  type CpmInputDependency,
  type CpmInputTask,
} from "@/lib/cpm";
import type { TaskDependencyDTO } from "@/types/domain";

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

  it("does not mislabel short independent tail tasks as critical (pure logical ES = 0)", () => {
    const tasks: CpmInputTask[] = [
      {
        id: "long",
        parentId: null,
        type: "TASK",
        startDate: new Date("2027-03-01T00:00:00Z"),
        endDate: new Date("2027-03-20T00:00:00Z"), // 20d 关键路径
      },
      {
        id: "short-indep",
        parentId: null,
        type: "TASK",
        startDate: new Date("2027-03-19T00:00:00Z"),
        endDate: new Date("2027-03-20T00:00:00Z"), // 2d 无依赖短任务
      },
    ];

    const result = computeCriticalPath(tasks, []);
    expect(result.criticalTaskIds).toEqual(["long"]);
    expect(result.metricsByTaskId.long.totalFloat).toBe(0);
    expect(result.metricsByTaskId.long.isCritical).toBe(true);
    expect(result.metricsByTaskId["short-indep"].totalFloat).toBe(18);
    expect(result.metricsByTaskId["short-indep"].isCritical).toBe(false);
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

  it("uses unified exclusive FS 1-day convention matching forward pass", () => {
    const baseTasks: CpmInputTask[] = [
      {
        id: "pred",
        parentId: null,
        type: "TASK",
        startDate: "2026-12-01T00:00:00.000Z",
        endDate: "2026-12-03T00:00:00.000Z",
      },
      {
        id: "succ-overlap",
        parentId: null,
        type: "TASK",
        startDate: "2026-12-03T00:00:00.000Z", // overlaps pred's last day -> violated
        endDate: "2026-12-05T00:00:00.000Z",
      },
      {
        id: "succ-ok",
        parentId: null,
        type: "TASK",
        startDate: "2026-12-04T00:00:00.000Z", // starts predEnd + 1 -> valid
        endDate: "2026-12-06T00:00:00.000Z",
      },
      {
        id: "ms",
        parentId: null,
        type: "MILESTONE",
        startDate: "2026-12-03T00:00:00.000Z",
        endDate: "2026-12-03T00:00:00.000Z",
      },
    ];
    const deps: CpmInputDependency[] = [
      { id: "fs-bad", predecessorId: "pred", successorId: "succ-overlap", type: "FS", lagDays: 0 },
      { id: "fs-ok", predecessorId: "pred", successorId: "succ-ok", type: "FS", lagDays: 0 },
      { id: "ms-ok", predecessorId: "ms", successorId: "succ-overlap", type: "FS", lagDays: 0 },
    ];

    const res = computeCriticalPath(baseTasks, deps);
    expect(res.violatedDependencyIds).toEqual(["fs-bad"]);
  });

  it("cascades chained downstream tasks forward while preserving duration and skipping unaffected tasks", () => {
    const tasks: CpmInputTask[] = [
      { id: "a", parentId: null, type: "TASK", startDate: "2026-12-01", endDate: "2026-12-03" },
      { id: "b", parentId: null, type: "TASK", startDate: "2026-12-04", endDate: "2026-12-05" },
      { id: "c", parentId: null, type: "TASK", startDate: "2026-12-06", endDate: "2026-12-07" },
      { id: "p", parentId: null, type: "TASK", startDate: "2026-12-01", endDate: "2026-12-10" },
    ];
    const deps: CpmInputDependency[] = [
      { id: "d1", predecessorId: "a", successorId: "b", type: "FS", lagDays: 0 },
      { id: "d2", predecessorId: "b", successorId: "c", type: "FS", lagDays: 0 },
    ];

    const updates = computeCascadeDateUpdates(tasks, deps, "a", "2026-12-03", "2026-12-05");
    expect(updates.map((u) => ({
      id: u.taskId,
      start: u.startDate.toISOString().slice(0, 10),
      end: u.endDate.toISOString().slice(0, 10),
    }))).toEqual([
      { id: "b", start: "2026-12-06", end: "2026-12-07" },
      { id: "c", start: "2026-12-08", end: "2026-12-09" },
    ]);

    // Calendar-aware cascade skips Sat/Sun and Monday holiday
    const calTasks: CpmInputTask[] = [
      { id: "x", parentId: null, type: "TASK", startDate: "2026-12-03", endDate: "2026-12-03" },
      { id: "y", parentId: null, type: "TASK", startDate: "2026-12-04", endDate: "2026-12-04" },
    ];
    const calUpdates = computeCascadeDateUpdates(
      calTasks,
      [{ id: "xy", predecessorId: "x", successorId: "y", type: "FS", lagDays: 0 }],
      "x",
      "2026-12-04", // Friday
      "2026-12-04",
      {
        respectWeekends: true,
        holidays: [{ date: "2026-12-07", name: "调休假", isWorkday: false }],
      }
    );
    expect(calUpdates[0].startDate.toISOString().slice(0, 10)).toBe("2026-12-08");
    expect(calUpdates[0].endDate.toISOString().slice(0, 10)).toBe("2026-12-08");
  });

  it("computes working-day durations and FS violations with WorkspaceHoliday and UserTimeOff", () => {
    const tasks: CpmInputTask[] = [
      {
        id: "a",
        parentId: null,
        type: "TASK",
        assigneeId: "u-1",
        startDate: "2026-12-24", // Thu
        endDate: "2026-12-29",   // Tue (Fri holiday + Sat/Sun + Mon PTO => 2 working days)
      },
      {
        id: "b",
        parentId: null,
        type: "TASK",
        assigneeId: "u-2",
        startDate: "2026-12-29", // violates FS (needs >= Dec 30)
        endDate: "2026-12-30",
      },
    ];
    const deps: CpmInputDependency[] = [
      { id: "d-cal", predecessorId: "a", successorId: "b", type: "FS", lagDays: 0 },
    ];

    const res = computeCriticalPath(tasks, deps, {
      respectWeekends: true,
      holidays: [{ date: "2026-12-25", name: "圣诞假期", isWorkday: false }],
      timeOffs: [{ userId: "u-1", startDate: "2026-12-28", endDate: "2026-12-28", reason: "年假" }],
    });

    expect(res.metricsByTaskId.a.durationDays).toBe(2);
    expect(res.violatedDependencyIds).toContain("d-cal");
    expect(res.totalDurationDays).toBe(4); // a(2) + b(2)
  });

  it("evaluates cross-project dependency risks across DONE, ON_HOLD, schedule violation, overdue, and RED", () => {
    const localTasks = [
      { id: "s1", wbsCode: "1.1", title: "下游联调", type: "TASK" as const, startDate: "2026-12-20", endDate: "2026-12-25" },
      { id: "s2", wbsCode: "1.2", title: "下游上线", type: "TASK" as const, startDate: "2026-12-28", endDate: "2026-12-30" },
    ];
    const makeDep = (
      id: string,
      succId: string,
      predOverrides: Omit<
        Partial<NonNullable<TaskDependencyDTO["predecessorTask"]>>,
        "project"
      > & {
        project?: Partial<NonNullable<TaskDependencyDTO["predecessorTask"]>["project"]>;
      }
    ): TaskDependencyDTO => ({
      id,
      projectId: "prj-local",
      predecessorId: `pred-${id}`,
      successorId: succId,
      type: "FS",
      lagDays: 0,
      isCrossProject: true,
      createdAt: "2026-12-01T00:00:00.000Z",
      predecessorTask: {
        id: `pred-${id}`,
        projectId: "prj-up",
        wbsCode: "2.1",
        title: "上游里程碑",
        type: "MILESTONE",
        status: "IN_PROGRESS",
        startDate: "2026-12-24",
        endDate: "2026-12-24",
        ...predOverrides,
        project: {
          id: "prj-up",
          code: "UP-1",
          name: "上游项目",
          status: "ACTIVE",
          ragStatus: "GREEN",
          programId: "prog-1",
          ...predOverrides.project,
        },
      },
    });

    const risks = evaluateCrossProjectRisks(
      "prj-local",
      localTasks,
      [
        makeDep("ok", "s2", { status: "DONE", startDate: "2026-12-10", endDate: "2026-12-10" }),
        makeDep("hold", "s2", { project: { status: "ON_HOLD" } }),
        makeDep("viol", "s1", { startDate: "2026-12-22", endDate: "2026-12-22" }),
        makeDep("late", "s2", { startDate: "2026-12-18", endDate: "2026-12-18" }),
        makeDep("red", "s2", { project: { ragStatus: "RED" }, startDate: "2026-12-26", endDate: "2026-12-26" }),
      ],
      "2026-12-25"
    );

    const byId = Object.fromEntries(risks.map((r) => [r.dependencyId, r.severity]));
    expect(byId).toEqual({
      ok: "OK",
      hold: "BLOCKED",
      viol: "BLOCKED",
      late: "BLOCKED",
      red: "WARNING",
    });
  });
});
