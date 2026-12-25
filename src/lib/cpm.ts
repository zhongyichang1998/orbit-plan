import type {
  CpmResultDTO,
  CpmTaskMetricDTO,
  CrossProjectRiskDTO,
  DependencyType,
  TaskDependencyDTO,
  TaskType,
} from "@/types/domain";
import {
  addUtcDays,
  buildCalendarIndex,
  countWorkingDaysInclusive,
  diffUtcDays,
  hasCalendarRules,
  nextWorkingDayAfter,
  shiftByWorkingDays,
  toUtcDay,
  type CalendarIndex,
  type WorkCalendarOptions,
} from "@/lib/work-calendar";

export interface CpmInputTask {
  id: string;
  parentId: string | null;
  type: TaskType;
  assigneeId?: string | null;
  startDate: string | Date | null;
  endDate: string | Date | null;
}

export interface CpmInputDependency {
  id: string;
  predecessorId: string;
  successorId: string;
  type: DependencyType;
  lagDays: number;
}

export type CpmCalendarOptions = WorkCalendarOptions;

export interface CascadeDateUpdate {
  taskId: string;
  startDate: Date;
  endDate: Date;
}

/**
 * Check whether adding (predecessorId -> successorId) creates a cycle in the dependency graph.
 */
export function wouldDependencyCreateCycle(
  dependencies: Array<{ predecessorId: string; successorId: string }>,
  predecessorId: string,
  successorId: string
): boolean {
  if (predecessorId === successorId) return true;

  const adj = new Map<string, string[]>();
  for (const dep of dependencies) {
    const list = adj.get(dep.predecessorId) ?? [];
    list.push(dep.successorId);
    adj.set(dep.predecessorId, list);
  }

  const queue: string[] = [successorId];
  const visited = new Set<string>([successorId]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === predecessorId) return true;
    for (const next of adj.get(current) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  return false;
}

function computeTaskDuration(
  task: CpmInputTask,
  useCalendar: boolean,
  index: CalendarIndex,
  respectWeekends: boolean
): number {
  if (task.type === "MILESTONE") return 0;
  const s = toUtcDay(task.startDate);
  const e = toUtcDay(task.endDate);
  if (!s || !e) return 1;
  if (useCalendar) {
    return Math.max(
      1,
      countWorkingDaysInclusive(s, e, index, {
        respectWeekends,
        userId: task.assigneeId ?? null,
      })
    );
  }
  return Math.max(1, diffUtcDays(e, s) + 1);
}

function computeWorkingOffset(
  origin: Date,
  target: Date,
  index: CalendarIndex,
  respectWeekends: boolean
): number {
  if (target.getTime() <= origin.getTime()) return 0;
  return countWorkingDaysInclusive(origin, addUtcDays(target, -1), index, {
    respectWeekends,
  });
}

function isConstraintViolated(
  dep: CpmInputDependency,
  pred: CpmInputTask,
  succ: CpmInputTask,
  ps: Date,
  pe: Date,
  ss: Date,
  se: Date,
  useCalendar: boolean,
  index: CalendarIndex,
  respectWeekends: boolean
): boolean {
  if (useCalendar) {
    if (dep.type === "FS") {
      const base =
        pred.type === "MILESTONE"
          ? pe
          : nextWorkingDayAfter(pe, index, { respectWeekends });
      const requiredStart =
        dep.lagDays === 0
          ? base
          : shiftByWorkingDays(base, dep.lagDays, index, { respectWeekends });
      return ss.getTime() < requiredStart.getTime();
    }
    if (dep.type === "SS") {
      const requiredStart =
        dep.lagDays === 0
          ? ps
          : shiftByWorkingDays(ps, dep.lagDays, index, { respectWeekends });
      return ss.getTime() < requiredStart.getTime();
    }
    if (dep.type === "FF") {
      const requiredEnd =
        dep.lagDays === 0
          ? pe
          : shiftByWorkingDays(pe, dep.lagDays, index, { respectWeekends });
      return se.getTime() < requiredEnd.getTime();
    }
    // SF
    const requiredFinish =
      dep.lagDays === 0
        ? ps
        : shiftByWorkingDays(ps, dep.lagDays, index, { respectWeekends });
    const succEf = succ.type === "MILESTONE" ? se : addUtcDays(se, 1);
    return succEf.getTime() < requiredFinish.getTime();
  }

  // Exclusive finish convention matches forward pass: predEf = predEnd + (milestone ? 0 : 1)
  const predEf = pred.type === "MILESTONE" ? pe : addUtcDays(pe, 1);
  const succEf = succ.type === "MILESTONE" ? se : addUtcDays(se, 1);

  if (dep.type === "FS") {
    return ss.getTime() < addUtcDays(predEf, dep.lagDays).getTime();
  }
  if (dep.type === "SS") {
    return ss.getTime() < addUtcDays(ps, dep.lagDays).getTime();
  }
  if (dep.type === "FF") {
    return succEf.getTime() < addUtcDays(predEf, dep.lagDays).getTime();
  }
  return succEf.getTime() < addUtcDays(ps, dep.lagDays).getTime();
}

/**
 * Compute Critical Path Method (CPM) metrics, critical task/edge IDs, and date violations.
 * Pure function using UTC midnight arithmetic; safe for both server and client bundles.
 *
 * FS convention (unified with forward pass):
 * - Non-milestone predecessor covering [start..end] has exclusive earlyFinish = end + 1 day,
 *   so FS lag=0 requires successor start >= predEnd + 1 day.
 * - Milestone predecessor at date D has exclusive earlyFinish = D, so FS lag=0 requires
 *   successor start >= D.
 */
export function computeCriticalPath(
  tasks: CpmInputTask[],
  dependencies: CpmInputDependency[],
  calendar?: CpmCalendarOptions
): CpmResultDTO {
  if (tasks.length === 0) {
    return {
      criticalTaskIds: [],
      criticalDependencyIds: [],
      violatedDependencyIds: [],
      totalDurationDays: 0,
      metricsByTaskId: {},
      hasCycle: false,
    };
  }

  const useCalendar = hasCalendarRules(calendar);
  const respectWeekends = Boolean(calendar?.respectWeekends);
  const index = buildCalendarIndex(calendar?.holidays, calendar?.timeOffs);

  const taskMap = new Map<string, CpmInputTask>();
  const parentSet = new Set<string>();
  for (const t of tasks) {
    taskMap.set(t.id, t);
    if (t.parentId) parentSet.add(t.parentId);
  }

  // Executable leaf tasks (or non-PHASE tasks without children)
  const executableTasks = tasks.filter((t) => !(t.type === "PHASE" && parentSet.has(t.id)));
  const execIds = new Set(executableTasks.map((t) => t.id));

  // Detect violated dependencies using actual scheduled dates
  const violatedDependencyIds: string[] = [];
  for (const dep of dependencies) {
    const pred = taskMap.get(dep.predecessorId);
    const succ = taskMap.get(dep.successorId);
    if (!pred || !succ) continue;
    const ps = toUtcDay(pred.startDate);
    const pe = toUtcDay(pred.endDate) ?? ps;
    const ss = toUtcDay(succ.startDate);
    const se = toUtcDay(succ.endDate) ?? ss;
    if (!ps || !pe || !ss || !se) continue;

    if (isConstraintViolated(dep, pred, succ, ps, pe, ss, se, useCalendar, index, respectWeekends)) {
      violatedDependencyIds.push(dep.id);
    }
  }

  if (executableTasks.length === 0) {
    return {
      criticalTaskIds: [],
      criticalDependencyIds: [],
      violatedDependencyIds,
      totalDurationDays: 0,
      metricsByTaskId: {},
      hasCycle: false,
    };
  }

  const edges = dependencies.filter(
    (d) => execIds.has(d.predecessorId) && execIds.has(d.successorId)
  );

  // Kahn's topological sort
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, CpmInputDependency[]>();
  const incoming = new Map<string, CpmInputDependency[]>();

  for (const t of executableTasks) {
    inDegree.set(t.id, 0);
    outgoing.set(t.id, []);
    incoming.set(t.id, []);
  }

  for (const edge of edges) {
    outgoing.get(edge.predecessorId)!.push(edge);
    incoming.get(edge.successorId)!.push(edge);
    inDegree.set(edge.successorId, (inDegree.get(edge.successorId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const topoOrder: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    topoOrder.push(id);
    for (const edge of outgoing.get(id) ?? []) {
      const nextDeg = (inDegree.get(edge.successorId) ?? 1) - 1;
      inDegree.set(edge.successorId, nextDeg);
      if (nextDeg === 0) queue.push(edge.successorId);
    }
  }

  if (topoOrder.length !== executableTasks.length) {
    return {
      criticalTaskIds: [],
      criticalDependencyIds: [],
      violatedDependencyIds,
      totalDurationDays: 0,
      metricsByTaskId: {},
      hasCycle: true,
    };
  }

  // Anchor origin date to minimum start date across executable tasks
  const startTimestamps = executableTasks
    .map((t) => toUtcDay(t.startDate)?.getTime())
    .filter((ts): ts is number => typeof ts === "number");
  const originDate =
    startTimestamps.length > 0
      ? new Date(Math.min(...startTimestamps))
      : toUtcDay(new Date())!;

  const durationMap = new Map<string, number>();
  const esMap = new Map<string, number>();
  const efMap = new Map<string, number>();

  for (const t of executableTasks) {
    const dur = computeTaskDuration(t, useCalendar, index, respectWeekends);
    durationMap.set(t.id, dur);
    const start = toUtcDay(t.startDate);
    const scheduledOffset = start
      ? useCalendar
        ? computeWorkingOffset(originDate, start, index, respectWeekends)
        : Math.max(0, diffUtcDays(start, originDate))
      : 0;
    esMap.set(t.id, scheduledOffset);
  }

  // Forward pass
  for (const id of topoOrder) {
    const dur = durationMap.get(id) ?? 0;
    let es = esMap.get(id) ?? 0;

    for (const edge of incoming.get(id) ?? []) {
      const predEs = esMap.get(edge.predecessorId) ?? 0;
      const predEf = efMap.get(edge.predecessorId) ?? 0;
      let requiredEs = es;

      if (edge.type === "FS") {
        requiredEs = predEf + edge.lagDays;
      } else if (edge.type === "SS") {
        requiredEs = predEs + edge.lagDays;
      } else if (edge.type === "FF") {
        requiredEs = predEf + edge.lagDays - dur;
      } else if (edge.type === "SF") {
        requiredEs = predEs + edge.lagDays - dur;
      }

      if (requiredEs > es) {
        es = requiredEs;
      }
    }

    esMap.set(id, es);
    efMap.set(id, es + dur);
  }

  const projectFinish = Math.max(0, ...Array.from(efMap.values()));

  // Backward pass
  const lfMap = new Map<string, number>();
  const lsMap = new Map<string, number>();

  for (let i = topoOrder.length - 1; i >= 0; i -= 1) {
    const id = topoOrder[i];
    const dur = durationMap.get(id) ?? 0;
    let lf = projectFinish;

    for (const edge of outgoing.get(id) ?? []) {
      const succLs = lsMap.get(edge.successorId) ?? projectFinish;
      const succLf = lfMap.get(edge.successorId) ?? projectFinish;
      let allowedLf = lf;

      if (edge.type === "FS") {
        allowedLf = succLs - edge.lagDays;
      } else if (edge.type === "SS") {
        allowedLf = succLs - edge.lagDays + dur;
      } else if (edge.type === "FF") {
        allowedLf = succLf - edge.lagDays;
      } else if (edge.type === "SF") {
        allowedLf = succLf - edge.lagDays + dur;
      }

      if (allowedLf < lf) {
        lf = allowedLf;
      }
    }

    lfMap.set(id, lf);
    lsMap.set(id, lf - dur);
  }

  const metricsByTaskId: Record<string, CpmTaskMetricDTO> = {};
  const criticalSet = new Set<string>();

  for (const t of executableTasks) {
    const dur = durationMap.get(t.id) ?? 0;
    const es = esMap.get(t.id) ?? 0;
    const ef = efMap.get(t.id) ?? 0;
    const ls = lsMap.get(t.id) ?? 0;
    const lf = lfMap.get(t.id) ?? 0;
    const totalFloat = ls - es;
    const isCritical = totalFloat <= 0;

    if (isCritical) criticalSet.add(t.id);

    metricsByTaskId[t.id] = {
      taskId: t.id,
      durationDays: dur,
      earlyStart: es,
      earlyFinish: ef,
      lateStart: ls,
      lateFinish: lf,
      totalFloat,
      isCritical,
    };
  }

  const criticalDependencyIds: string[] = [];
  for (const edge of edges) {
    if (!criticalSet.has(edge.predecessorId) || !criticalSet.has(edge.successorId)) continue;
    const predEs = esMap.get(edge.predecessorId) ?? 0;
    const predEf = efMap.get(edge.predecessorId) ?? 0;
    const succEs = esMap.get(edge.successorId) ?? 0;
    const succEf = efMap.get(edge.successorId) ?? 0;

    let tight = false;
    if (edge.type === "FS") tight = predEf + edge.lagDays === succEs;
    else if (edge.type === "SS") tight = predEs + edge.lagDays === succEs;
    else if (edge.type === "FF") tight = predEf + edge.lagDays === succEf;
    else if (edge.type === "SF") tight = predEs + edge.lagDays === succEf;

    if (tight) criticalDependencyIds.push(edge.id);
  }

  const criticalWithAncestors = new Set<string>(criticalSet);
  for (const critId of criticalSet) {
    let parentId = taskMap.get(critId)?.parentId ?? null;
    const guard = new Set<string>();
    while (parentId && !guard.has(parentId)) {
      guard.add(parentId);
      criticalWithAncestors.add(parentId);
      parentId = taskMap.get(parentId)?.parentId ?? null;
    }
  }

  return {
    criticalTaskIds: Array.from(criticalWithAncestors),
    criticalDependencyIds,
    violatedDependencyIds,
    totalDurationDays: projectFinish,
    metricsByTaskId,
    hasCycle: false,
  };
}

/**
 * Push downstream dependent executable tasks forward whenever moving `movedTaskId`
 * violates their dependency constraint. Preserves each downstream task's duration
 * (working-day duration if `calendar` has active rules, else calendar days).
 * Never pulls tasks earlier, and never modifies `movedTaskId` in the returned list.
 */
export function computeCascadeDateUpdates(
  tasks: CpmInputTask[],
  dependencies: CpmInputDependency[],
  movedTaskId: string,
  newStartDate: string | Date,
  newEndDate: string | Date,
  calendar?: CpmCalendarOptions
): CascadeDateUpdate[] {
  const movedStart = toUtcDay(newStartDate);
  const movedEnd = toUtcDay(newEndDate) ?? movedStart;
  if (!movedStart || !movedEnd) return [];

  const useCalendar = hasCalendarRules(calendar);
  const respectWeekends = Boolean(calendar?.respectWeekends);
  const index = buildCalendarIndex(calendar?.holidays, calendar?.timeOffs);

  const parentSet = new Set<string>();
  const taskMap = new Map<string, CpmInputTask>();
  for (const t of tasks) {
    taskMap.set(t.id, t);
    if (t.parentId) parentSet.add(t.parentId);
  }

  const execIds = new Set(
    tasks.filter((t) => !(t.type === "PHASE" && parentSet.has(t.id))).map((t) => t.id)
  );
  if (!execIds.has(movedTaskId)) return [];

  const outgoing = new Map<string, CpmInputDependency[]>();
  const incoming = new Map<string, CpmInputDependency[]>();
  for (const id of execIds) {
    outgoing.set(id, []);
    incoming.set(id, []);
  }
  for (const dep of dependencies) {
    if (!execIds.has(dep.predecessorId) || !execIds.has(dep.successorId)) continue;
    outgoing.get(dep.predecessorId)!.push(dep);
    incoming.get(dep.successorId)!.push(dep);
  }

  // BFS reachable downstream nodes from movedTaskId
  const reachable = new Set<string>();
  const bfsQueue = [movedTaskId];
  while (bfsQueue.length > 0) {
    const cur = bfsQueue.shift()!;
    for (const edge of outgoing.get(cur) ?? []) {
      if (!reachable.has(edge.successorId) && edge.successorId !== movedTaskId) {
        reachable.add(edge.successorId);
        bfsQueue.push(edge.successorId);
      }
    }
  }
  if (reachable.size === 0) return [];

  // Topological order among reachable downstream tasks
  const inDeg = new Map<string, number>();
  for (const id of reachable) inDeg.set(id, 0);
  for (const id of reachable) {
    for (const edge of incoming.get(id) ?? []) {
      if (reachable.has(edge.predecessorId)) {
        inDeg.set(id, (inDeg.get(id) ?? 0) + 1);
      }
    }
  }

  const topoQueue: string[] = [];
  for (const [id, deg] of inDeg.entries()) {
    if (deg === 0) topoQueue.push(id);
  }
  const topoOrder: string[] = [];
  while (topoQueue.length > 0) {
    const id = topoQueue.shift()!;
    topoOrder.push(id);
    for (const edge of outgoing.get(id) ?? []) {
      if (!reachable.has(edge.successorId)) continue;
      const next = (inDeg.get(edge.successorId) ?? 1) - 1;
      inDeg.set(edge.successorId, next);
      if (next === 0) topoQueue.push(edge.successorId);
    }
  }

  const dateMap = new Map<string, { start: Date; end: Date }>();
  for (const t of tasks) {
    const s = toUtcDay(t.startDate);
    const e = toUtcDay(t.endDate) ?? s;
    if (s && e) dateMap.set(t.id, { start: s, end: e });
  }
  dateMap.set(movedTaskId, { start: movedStart, end: movedEnd });

  const updates: CascadeDateUpdate[] = [];

  for (const id of topoOrder) {
    const succ = taskMap.get(id);
    const current = dateMap.get(id);
    if (!succ || !current) continue;

    const succDur = computeTaskDuration(succ, useCalendar, index, respectWeekends);
    const userId = succ.assigneeId ?? null;
    let nextStart = current.start;

    for (const edge of incoming.get(id) ?? []) {
      const pred = taskMap.get(edge.predecessorId);
      const predDates = dateMap.get(edge.predecessorId);
      if (!pred || !predDates) continue;

      let reqStart: Date | null = null;
      if (useCalendar) {
        if (edge.type === "FS") {
          const base =
            pred.type === "MILESTONE"
              ? predDates.end
              : nextWorkingDayAfter(predDates.end, index, { respectWeekends });
          reqStart =
            edge.lagDays === 0
              ? base
              : shiftByWorkingDays(base, edge.lagDays, index, { respectWeekends });
        } else if (edge.type === "SS") {
          reqStart =
            edge.lagDays === 0
              ? predDates.start
              : shiftByWorkingDays(predDates.start, edge.lagDays, index, { respectWeekends });
        } else if (edge.type === "FF") {
          const reqEnd =
            edge.lagDays === 0
              ? predDates.end
              : shiftByWorkingDays(predDates.end, edge.lagDays, index, { respectWeekends });
          reqStart =
            succ.type === "MILESTONE"
              ? reqEnd
              : shiftByWorkingDays(reqEnd, -(Math.max(1, succDur) - 1), index, {
                  respectWeekends,
                  userId,
                });
        } else {
          // SF
          const reqFinish =
            edge.lagDays === 0
              ? predDates.start
              : shiftByWorkingDays(predDates.start, edge.lagDays, index, { respectWeekends });
          const reqEnd = succ.type === "MILESTONE" ? reqFinish : addUtcDays(reqFinish, -1);
          reqStart =
            succ.type === "MILESTONE"
              ? reqEnd
              : shiftByWorkingDays(reqEnd, -(Math.max(1, succDur) - 1), index, {
                  respectWeekends,
                  userId,
                });
        }
      } else {
        const predEf = pred.type === "MILESTONE" ? predDates.end : addUtcDays(predDates.end, 1);
        if (edge.type === "FS") {
          reqStart = addUtcDays(predEf, edge.lagDays);
        } else if (edge.type === "SS") {
          reqStart = addUtcDays(predDates.start, edge.lagDays);
        } else if (edge.type === "FF") {
          const reqSuccEf = addUtcDays(predEf, edge.lagDays);
          reqStart =
            succ.type === "MILESTONE"
              ? reqSuccEf
              : addUtcDays(reqSuccEf, -Math.max(1, succDur));
        } else {
          const reqSuccEf = addUtcDays(predDates.start, edge.lagDays);
          reqStart =
            succ.type === "MILESTONE"
              ? reqSuccEf
              : addUtcDays(reqSuccEf, -Math.max(1, succDur));
        }
      }

      if (reqStart && reqStart.getTime() > nextStart.getTime()) {
        nextStart = reqStart;
      }
    }

    if (nextStart.getTime() > current.start.getTime()) {
      const nextEnd =
        succ.type === "MILESTONE"
          ? nextStart
          : useCalendar
            ? shiftByWorkingDays(nextStart, Math.max(1, succDur) - 1, index, {
                respectWeekends,
                userId,
              })
            : addUtcDays(nextStart, Math.max(1, succDur) - 1);

      dateMap.set(id, { start: nextStart, end: nextEnd });
      updates.push({ taskId: id, startDate: nextStart, endDate: nextEnd });
    }
  }

  return updates;
}

/**
 * Evaluate upstream cross-project milestone dependency risks for `currentProjectId`.
 */
export function evaluateCrossProjectRisks(
  currentProjectId: string,
  tasks: Array<{
    id: string;
    wbsCode: string;
    title: string;
    type: TaskType;
    startDate: string | Date | null;
    endDate: string | Date | null;
  }>,
  dependencies: TaskDependencyDTO[],
  referenceDate: Date | string = new Date()
): CrossProjectRiskDTO[] {
  const today = toUtcDay(referenceDate) ?? toUtcDay(new Date())!;
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const risks: CrossProjectRiskDTO[] = [];

  for (const dep of dependencies) {
    const pred = dep.predecessorTask;
    if (!pred || pred.projectId === currentProjectId) continue;
    const succ = taskMap.get(dep.successorId);
    if (!succ) continue;

    if (pred.status === "DONE") {
      risks.push({
        dependencyId: dep.id,
        successorTaskId: succ.id,
        successorWbsCode: succ.wbsCode,
        successorTitle: succ.title,
        predecessorTask: pred,
        severity: "OK",
        reason: "上游跨项目节点已完成",
      });
      continue;
    }

    if (pred.project.status === "ON_HOLD" || pred.project.status === "CANCELLED") {
      risks.push({
        dependencyId: dep.id,
        successorTaskId: succ.id,
        successorWbsCode: succ.wbsCode,
        successorTitle: succ.title,
        predecessorTask: pred,
        severity: "BLOCKED",
        reason: `上游项目 ${pred.project.code} 当前处于${pred.project.status === "ON_HOLD" ? "暂停" : "已终止"}状态`,
      });
      continue;
    }

    const ps = toUtcDay(pred.startDate);
    const pe = toUtcDay(pred.endDate) ?? ps;
    const ss = toUtcDay(succ.startDate);
    const se = toUtcDay(succ.endDate) ?? ss;

    if (ps && pe && ss && se) {
      const predEf = pred.type === "MILESTONE" ? pe : addUtcDays(pe, 1);
      const succEf = succ.type === "MILESTONE" ? se : addUtcDays(se, 1);
      const violated =
        dep.type === "FS"
          ? ss.getTime() < addUtcDays(predEf, dep.lagDays).getTime()
          : dep.type === "SS"
            ? ss.getTime() < addUtcDays(ps, dep.lagDays).getTime()
            : dep.type === "FF"
              ? succEf.getTime() < addUtcDays(predEf, dep.lagDays).getTime()
              : succEf.getTime() < addUtcDays(ps, dep.lagDays).getTime();

      if (violated) {
        risks.push({
          dependencyId: dep.id,
          successorTaskId: succ.id,
          successorWbsCode: succ.wbsCode,
          successorTitle: succ.title,
          predecessorTask: pred,
          severity: "BLOCKED",
          reason: `上游节点排期晚于本任务 ${dep.type}${dep.lagDays ? `+${dep.lagDays}d` : ""} 约束`,
        });
        continue;
      }
    }

    if (pe && pe.getTime() < today.getTime()) {
      risks.push({
        dependencyId: dep.id,
        successorTaskId: succ.id,
        successorWbsCode: succ.wbsCode,
        successorTitle: succ.title,
        predecessorTask: pred,
        severity: "BLOCKED",
        reason: `上游节点已逾期（计划完成 ${pe.toISOString().slice(0, 10)}）`,
      });
      continue;
    }

    if (pred.project.ragStatus === "RED") {
      risks.push({
        dependencyId: dep.id,
        successorTaskId: succ.id,
        successorWbsCode: succ.wbsCode,
        successorTitle: succ.title,
        predecessorTask: pred,
        severity: "WARNING",
        reason: `上游项目 ${pred.project.code} 健康度处于风险（RED）`,
      });
      continue;
    }

    risks.push({
      dependencyId: dep.id,
      successorTaskId: succ.id,
      successorWbsCode: succ.wbsCode,
      successorTitle: succ.title,
      predecessorTask: pred,
      severity: "OK",
      reason: "上游节点正常推进中",
    });
  }

  return risks;
}
