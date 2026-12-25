import type { Prisma } from "@prisma/client";
import { buildWbsCode, calculateWeightedProgress } from "@/lib/wbs";
import type { TaskType } from "@/types/domain";

export interface RollupInputTask {
  id: string;
  parentId: string | null;
  wbsCode: string;
  sortOrder: number;
  type: TaskType;
  progress: number;
  estimatedHours: number | null;
  startDate: Date | null;
  endDate: Date | null;
  createdAt?: Date;
}

export interface ComputedTaskRollup {
  id: string;
  wbsCode: string;
  sortOrder: number;
  progress: number;
  startDate: Date | null;
  endDate: Date | null;
  changed: boolean;
}

export interface RollupResult {
  updates: ComputedTaskRollup[];
  orderedIds: string[];
  projectProgress: number;
}

function sameDate(a: Date | null, b: Date | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return a.getTime() === b.getTime();
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * Compute deterministic WBS codes, sibling sort orders, rolled-up parent progress,
 * parent PHASE date envelopes, and overall project progress without side effects.
 */
export function computeWbsRollups(tasks: RollupInputTask[]): RollupResult {
  if (tasks.length === 0) {
    return { updates: [], orderedIds: [], projectProgress: 0 };
  }

  const byId = new Map<string, RollupInputTask>();
  for (const task of tasks) {
    byId.set(task.id, task);
  }

  const childrenMap = new Map<string | null, RollupInputTask[]>();
  for (const task of tasks) {
    const parentKey = task.parentId && byId.has(task.parentId) ? task.parentId : null;
    const list = childrenMap.get(parentKey) ?? [];
    list.push(task);
    childrenMap.set(parentKey, list);
  }

  for (const list of childrenMap.values()) {
    list.sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      const timeA = a.createdAt?.getTime() ?? 0;
      const timeB = b.createdAt?.getTime() ?? 0;
      if (timeA !== timeB) return timeA - timeB;
      return a.id.localeCompare(b.id);
    });
  }

  const updates: ComputedTaskRollup[] = [];
  const orderedIds: string[] = [];
  const computedMap = new Map<string, ComputedTaskRollup>();

  const visit = (node: RollupInputTask, parentCode: string | null, index: number): ComputedTaskRollup => {
    const wbsCode = buildWbsCode(parentCode, index);
    const sortOrder = index;
    orderedIds.push(node.id);

    const children = childrenMap.get(node.id) ?? [];
    const childRollups = children.map((child, idx) => visit(child, wbsCode, idx + 1));

    let progress = clampProgress(node.progress);
    let startDate = node.startDate;
    let endDate = node.endDate;

    if (childRollups.length > 0) {
      progress = calculateWeightedProgress(
        children.map((child, idx) => ({
          progress: childRollups[idx].progress,
          weight: child.estimatedHours && child.estimatedHours > 0 ? child.estimatedHours : 1,
        }))
      );

      if (node.type === "PHASE") {
        const starts = childRollups
          .map((c) => c.startDate)
          .filter((d): d is Date => d instanceof Date);
        const ends = childRollups
          .map((c) => c.endDate)
          .filter((d): d is Date => d instanceof Date);

        if (starts.length > 0) {
          startDate = new Date(Math.min(...starts.map((d) => d.getTime())));
        }
        if (ends.length > 0) {
          endDate = new Date(Math.max(...ends.map((d) => d.getTime())));
        }
      }
    }

    const changed =
      node.wbsCode !== wbsCode ||
      node.sortOrder !== sortOrder ||
      node.progress !== progress ||
      !sameDate(node.startDate, startDate) ||
      !sameDate(node.endDate, endDate);

    const result: ComputedTaskRollup = {
      id: node.id,
      wbsCode,
      sortOrder,
      progress,
      startDate,
      endDate,
      changed,
    };

    computedMap.set(node.id, result);
    updates.push(result);
    return result;
  };

  const roots = childrenMap.get(null) ?? [];
  const rootRollups = roots.map((root, idx) => visit(root, null, idx + 1));

  const projectProgress = calculateWeightedProgress(
    roots.map((root, idx) => ({
      progress: rootRollups[idx].progress,
      weight: root.estimatedHours && root.estimatedHours > 0 ? root.estimatedHours : 1,
    }))
  );

  return { updates, orderedIds, projectProgress };
}

/**
 * Recompute and persist WBS rollups and Project.progress inside a Prisma client/transaction.
 */
export async function recalculateProjectRollups(
  tx: Prisma.TransactionClient,
  projectId: string
): Promise<number> {
  const tasks = await tx.wbsTask.findMany({
    where: { projectId },
    select: {
      id: true,
      parentId: true,
      wbsCode: true,
      sortOrder: true,
      type: true,
      progress: true,
      estimatedHours: true,
      startDate: true,
      endDate: true,
      createdAt: true,
    },
  });

  const { updates, projectProgress } = computeWbsRollups(tasks);

  for (const update of updates) {
    if (!update.changed) continue;
    await tx.wbsTask.update({
      where: { id: update.id },
      data: {
        wbsCode: update.wbsCode,
        sortOrder: update.sortOrder,
        progress: update.progress,
        startDate: update.startDate,
        endDate: update.endDate,
      },
    });
  }

  await tx.project.update({
    where: { id: projectId },
    data: { progress: projectProgress },
  });

  return projectProgress;
}

/**
 * Detect whether setting candidateParentId as parent of taskId would create a cycle.
 */
export function wouldCreateCycle(
  tasks: Array<{ id: string; parentId: string | null }>,
  taskId: string,
  candidateParentId: string | null
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === taskId) return true;

  const parentMap = new Map<string, string | null>();
  for (const task of tasks) {
    parentMap.set(task.id, task.parentId);
  }

  let current: string | null = candidateParentId;
  const visited = new Set<string>();
  while (current) {
    if (current === taskId) return true;
    if (visited.has(current)) return true;
    visited.add(current);
    current = parentMap.get(current) ?? null;
  }

  return false;
}
