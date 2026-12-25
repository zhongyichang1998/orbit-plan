import { differenceInCalendarDays, startOfDay } from "date-fns";
import type { BaselineSnapshotDTO, BaselineTaskVarianceDTO } from "@/types/domain";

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
    if (endVarianceDays !== null) {
      if (endVarianceDays > 0) {
        varianceStatus = "DELAYED";
        delayedCount += 1;
        if (endVarianceDays > maxDelayDays) maxDelayDays = endVarianceDays;
      } else if (endVarianceDays < 0) {
        varianceStatus = "AHEAD";
        aheadCount += 1;
      } else {
        onTrackCount += 1;
      }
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
