import type { TaskStatus, TaskType } from "@/types/domain";

export function resolveTaskLeafStatusProgress(params: {
  existingStatus: TaskStatus;
  existingProgress: number;
  requestedStatus?: TaskStatus;
  requestedProgress?: number;
}): { nextStatus: TaskStatus; nextProgress: number | undefined } {
  const { existingStatus, existingProgress, requestedStatus, requestedProgress } = params;
  let nextStatus: TaskStatus = requestedStatus ?? existingStatus;
  let nextProgress = requestedProgress;

  if (requestedStatus !== undefined && requestedProgress === undefined) {
    if (requestedStatus === "DONE") nextProgress = 100;
    else if (requestedStatus === "TODO") nextProgress = 0;
    else if (
      requestedStatus === "IN_PROGRESS" &&
      (existingProgress === 0 || existingProgress === 100)
    ) {
      nextProgress = 50;
    } else if (
      requestedStatus === "IN_REVIEW" &&
      (existingProgress < 80 || existingProgress === 100)
    ) {
      nextProgress = 85;
    }
  } else if (requestedProgress !== undefined && requestedStatus === undefined) {
    if (requestedProgress === 100) nextStatus = "DONE";
    else if (requestedProgress === 0) nextStatus = "TODO";
    else if (existingStatus === "TODO" || existingStatus === "DONE") {
      nextStatus = "IN_PROGRESS";
    }
  } else if (requestedStatus !== undefined && requestedProgress !== undefined) {
    if (requestedProgress === 100) nextStatus = "DONE";
    else if (requestedProgress === 0) nextStatus = "TODO";
    else if (requestedStatus === "DONE") nextProgress = 100;
    else if (requestedStatus === "TODO") nextProgress = 0;
  }

  return { nextStatus, nextProgress };
}

export function getTaskTypeChangeError(params: {
  existingType: TaskType;
  nextType: TaskType;
  childCount: number;
  deliverableCount: number;
}): string | null {
  const { existingType, nextType, childCount, deliverableCount } = params;
  if (existingType === nextType) return null;
  if (existingType === "MILESTONE" && nextType !== "MILESTONE" && deliverableCount > 0) {
    return `该里程碑仍关联 ${deliverableCount} 项交付物，请先解除交付物关联后再切换类型`;
  }
  if (nextType === "MILESTONE" && childCount > 0) {
    return "包含子节点的节点不能切换为里程碑，请先调整子节点层级";
  }
  return null;
}
