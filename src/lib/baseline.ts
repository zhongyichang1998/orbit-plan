import { differenceInCalendarDays, startOfDay } from "date-fns";
import type { BaselineSnapshotDTO, BaselineTaskVarianceDTO } from "@/types/domain";
import { selectTrueLeafTasks } from "@/lib/project-governance";

export interface BaselineCompareTask {
  id: string;
  startDate: string | Date | null;
  endDate: string | Date | null;
  progress: number;
}

export interface BaselineComparisonResult {
  byTaskId: Record<string, BaselineTaskVarianceDTO>;
  summary: {
    delayedCount: number;
    aheadCount: number;
    onTrackCount: number;
    maxDelayDays: number;
  };
}

function toDay(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : startOfDay(d);
}

/**
 * Compare current task dates & progress against a saved baseline snapshot.
 * Positive endVarianceDays means the task finishes later than baseline (DELAYED).
 */
export function computeBaselineComparison(
  tasks: BaselineCompareTask[],
  snapshots: BaselineSnapshotDTO[]
): BaselineComparisonResult {
  const snapMap = new Map<string, BaselineSnapshotDTO>();
  for (const s of snapshots) snapMap.set(s.taskId, s);

  const byTaskId: Record<string, BaselineTaskVarianceDTO> = {};
  let delayedCount = 0;
  let aheadCount = 0;
  let onTrackCount = 0;
  let maxDelayDays = 0;

  for (const task of tasks) {
    const snap = snapMap.get(task.id);
    if (!snap) {
      byTaskId[task.id] = {
        taskId: task.id,
        baselineStart: null,
        baselineEnd: null,
        baselineProgress: 0,
        startVarianceDays: null,
        endVarianceDays: null,
        progressVariance: 0,
        varianceStatus: "UNBASELINED",
      };
      continue;
    }

    const curStart = toDay(task.startDate);
    const curEnd = toDay(task.endDate);
    const baseStart = toDay(snap.startDate);
    const baseEnd = toDay(snap.endDate);

    const startVarianceDays =
      curStart && baseStart ? differenceInCalendarDays(curStart, baseStart) : null;
    const endVarianceDays =
      curEnd && baseEnd ? differenceInCalendarDays(curEnd, baseEnd) : null;
    const progressVariance = task.progress - snap.progress;

    let varianceStatus: BaselineTaskVarianceDTO["varianceStatus"] = "ON_TRACK";
    if (endVarianceDays !== null && endVarianceDays > 0) {
      varianceStatus = "DELAYED";
      delayedCount += 1;
      if (endVarianceDays > maxDelayDays) maxDelayDays = endVarianceDays;
    } else if (
      (endVarianceDays === null || endVarianceDays === 0) &&
      progressVariance < -10
    ) {
      varianceStatus = "DELAYED";
      delayedCount += 1;
    } else if (endVarianceDays !== null && endVarianceDays < 0) {
      varianceStatus = "AHEAD";
      aheadCount += 1;
    } else {
      onTrackCount += 1;
    }

    byTaskId[task.id] = {
      taskId: task.id,
      baselineStart: snap.startDate,
      baselineEnd: snap.endDate,
      baselineProgress: snap.progress,
      startVarianceDays,
      endVarianceDays,
      progressVariance,
      varianceStatus,
    };
  }

  return {
    byTaskId,
    summary: { delayedCount, aheadCount, onTrackCount, maxDelayDays },
  };
}

export interface BaselineStructureDriftSnapshot {
  taskId: string;
  wbsCode?: string | null;
  isLeaf?: boolean | null;
}

export interface BaselineStructureDriftTask {
  id: string;
  parentId?: string | null;
  type: string;
}

export interface BaselineStructureDriftResult {
  addedTaskCount: number;
  removedTaskCount: number;
  leafRoleChangedCount: number;
  totalDriftCount: number;
}

/**
 * Compare a baseline snapshot's structure (task set + leaf roles) with current WBS tasks.
 * Legacy snapshots without isLeaf fall back to wbsCode prefix nesting.
 */
export function detectBaselineStructureDrift(
  snapshots: BaselineStructureDriftSnapshot[],
  currentTasks: BaselineStructureDriftTask[]
): BaselineStructureDriftResult {
  const snapshotIds = new Set(snapshots.map((s) => s.taskId));
  const currentIds = new Set(currentTasks.map((t) => t.id));

  const hasExplicitLeaf = snapshots.some((s) => typeof s.isLeaf === "boolean");
  const snapshotLeaf = new Map<string, boolean>();
  if (hasExplicitLeaf) {
    for (const s of snapshots) snapshotLeaf.set(s.taskId, s.isLeaf === true);
  } else {
    const codes = snapshots.map((s) => ({ id: s.taskId, code: s.wbsCode?.trim() ?? "" }));
    for (const s of codes) {
      const hasNestedChild =
        s.code.length > 0 &&
        codes.some((other) => other.id !== s.id && other.code.startsWith(`${s.code}.`));
      snapshotLeaf.set(s.id, !hasNestedChild);
    }
  }

  const currentLeafIds = new Set(selectTrueLeafTasks(currentTasks).map((t) => t.id));

  let addedTaskCount = 0;
  for (const id of currentIds) {
    if (!snapshotIds.has(id)) addedTaskCount += 1;
  }
  let removedTaskCount = 0;
  for (const id of snapshotIds) {
    if (!currentIds.has(id)) removedTaskCount += 1;
  }
  let leafRoleChangedCount = 0;
  for (const id of currentIds) {
    if (!snapshotIds.has(id)) continue;
    const before = snapshotLeaf.get(id) === true;
    const after = currentLeafIds.has(id);
    if (before !== after) leafRoleChangedCount += 1;
  }

  return {
    addedTaskCount,
    removedTaskCount,
    leafRoleChangedCount,
    totalDriftCount: addedTaskCount + removedTaskCount + leafRoleChangedCount,
  };
}
