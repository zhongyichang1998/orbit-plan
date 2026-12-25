import { differenceInCalendarDays, startOfDay } from "date-fns";
import type {
  CpmResultDTO,
  CpmTaskMetricDTO,
  DependencyType,
  TaskType,
} from "@/types/domain";

export interface CpmInputTask {
  id: string;
  parentId: string | null;
  type: TaskType;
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

function toDay(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : startOfDay(d);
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

  // If successorId can reach predecessorId, adding predecessorId -> successorId forms a cycle.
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

function computeTaskDuration(task: CpmInputTask): number {
  if (task.type === "MILESTONE") return 0;
  const s = toDay(task.startDate);
  const e = toDay(task.endDate);
  if (!s || !e) return 1;
  return Math.max(1, differenceInCalendarDays(e, s) + 1);
}

/**
 * Compute Critical Path Method (CPM) metrics, critical task/edge IDs, and date violations.
 * Pure function safe for both server and client bundles.
 */
export function computeCriticalPath(
  tasks: CpmInputTask[],
  dependencies: CpmInputDependency[]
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

  const taskMap = new Map<string, CpmInputTask>();
  const parentSet = new Set<string>();
  for (const t of tasks) {
    taskMap.set(t.id, t);
    if (t.parentId) parentSet.add(t.parentId);
  }

  // Executable leaf tasks (or non-PHASE tasks without children)
  const executableTasks = tasks.filter((t) => !(t.type === "PHASE" && parentSet.has(t.id)));
  const execIds = new Set(executableTasks.map((t) => t.id));

  // Detect violated dependencies using actual scheduled dates (across any task pair with dates)
  const violatedDependencyIds: string[] = [];
  for (const dep of dependencies) {
    const pred = taskMap.get(dep.predecessorId);
    const succ = taskMap.get(dep.successorId);
    if (!pred || !succ) continue;
    const ps = toDay(pred.startDate);
    const pe = toDay(pred.endDate) ?? ps;
    const ss = toDay(succ.startDate);
    const se = toDay(succ.endDate) ?? ss;
    if (!ps || !pe || !ss || !se) continue;

    // For FS, classic inclusive calendar finish->start means successor should start >= predEnd + lag
    // (or for milestones, predDate + lag). We use inclusive day arithmetic matching bar lengths.
    const predStartMs = ps.getTime();
    const predEndMs = pe.getTime();
    const succStartMs = ss.getTime();
    const succEndMs = se.getTime();
    const lagMs = dep.lagDays * 86400000;

    let violated = false;
    if (dep.type === "FS") {
      violated = succStartMs < predEndMs + lagMs;
    } else if (dep.type === "SS") {
      violated = succStartMs < predStartMs + lagMs;
    } else if (dep.type === "FF") {
      violated = succEndMs < predEndMs + lagMs;
    } else if (dep.type === "SF") {
      violated = succEndMs < predStartMs + lagMs;
    }
    if (violated) violatedDependencyIds.push(dep.id);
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

  // Filter dependencies to executable graph nodes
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
    .map((t) => toDay(t.startDate)?.getTime())
    .filter((ts): ts is number => typeof ts === "number");
  const originDate =
    startTimestamps.length > 0 ? new Date(Math.min(...startTimestamps)) : startOfDay(new Date());

  const durationMap = new Map<string, number>();
  const esMap = new Map<string, number>();
  const efMap = new Map<string, number>();

  for (const t of executableTasks) {
    const dur = computeTaskDuration(t);
    durationMap.set(t.id, dur);
    const start = toDay(t.startDate);
    const scheduledOffset = start ? Math.max(0, differenceInCalendarDays(start, originDate)) : 0;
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

  // Critical dependency edges: both ends critical and constraint is tight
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

  // Propagate critical flag up to ancestor PHASE tasks so tree/Gantt highlights cleanly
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
