import type { Prisma } from "@prisma/client";
import { buildWbsCode, calculateWeightedProgress } from "@/lib/wbs";
import type { TaskStatus, TaskType } from "@/types/domain";

export interface RollupInputTask {
  id: string;
  parentId: string | null;
  wbsCode: string;
  sortOrder: number;
  type: TaskType;
  status?: TaskStatus;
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
  status: TaskStatus;
  progress: number;
  estimatedHours: number | null;
  startDate: Date | null;
  endDate: Date | null;
  changed: boolean;
}

export interface RollupResult {
  updates: ComputedTaskRollup[];
  orderedIds: string[];
  projectProgress: number;
  projectStartDate: Date | null;
  projectEndDate: Date | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function sameDate(a: Date | null, b: Date | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return a.getTime() === b.getTime();
}

function sameHours(a: number | null, b: number | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return Math.abs(a - b) < 1e-6;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function deriveParentStatus(children: ComputedTaskRollup[], progress: number): TaskStatus {
  if (children.every((c) => c.status === "DONE")) return "DONE";
  if (children.every((c) => c.status === "TODO") && progress === 0) return "TODO";
  if (
    children.some((c) => c.status === "IN_REVIEW") &&
    children.every((c) => c.status === "IN_REVIEW" || c.status === "DONE")
  ) {
    return "IN_REVIEW";
  }
  return "IN_PROGRESS";
}

/**
 * Compute deterministic WBS codes, sibling sort orders, recursively summed estimatedHours,
 * subtree-weighted progress, parent status convergence, parent date envelopes, and project-level envelope & progress.
 */
export function computeWbsRollups(tasks: RollupInputTask[]): RollupResult {
  if (tasks.length === 0) {
    return {
      updates: [],
      orderedIds: [],
      projectProgress: 0,
      projectStartDate: null,
      projectEndDate: null,
    };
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

  const visit = (
    node: RollupInputTask,
    parentCode: string | null,
    index: number
  ): ComputedTaskRollup => {
    const wbsCode = buildWbsCode(parentCode, index);
    const sortOrder = index;
    orderedIds.push(node.id);

    const children = childrenMap.get(node.id) ?? [];
    const childRollups = children.map((child, idx) => visit(child, wbsCode, idx + 1));

    let status: TaskStatus = node.status ?? (clampProgress(node.progress) === 100 ? "DONE" : clampProgress(node.progress) === 0 ? "TODO" : "IN_PROGRESS");
    let progress = clampProgress(node.progress);
    let estimatedHours =
      typeof node.estimatedHours === "number" && Number.isFinite(node.estimatedHours)
        ? round1(Math.max(0, node.estimatedHours))
        : null;
    let startDate = node.startDate;
    let endDate = node.endDate;

    if (childRollups.length > 0) {
      estimatedHours = round1(
        childRollups.reduce((sum, child) => sum + (child.estimatedHours ?? 0), 0)
      );

      progress = calculateWeightedProgress(
        childRollups.map((child) => ({
          progress: child.progress,
          weight: child.estimatedHours && child.estimatedHours > 0 ? child.estimatedHours : 1,
        }))
      );

      status = deriveParentStatus(childRollups, progress);
      if (status === "DONE") {
        progress = 100;
      }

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

    const changed =
      node.wbsCode !== wbsCode ||
      node.sortOrder !== sortOrder ||
      (node.status !== undefined && node.status !== status) ||
      node.progress !== progress ||
      !sameHours(node.estimatedHours, estimatedHours) ||
      !sameDate(node.startDate, startDate) ||
      !sameDate(node.endDate, endDate);

    const result: ComputedTaskRollup = {
      id: node.id,
      wbsCode,
      sortOrder,
      status,
      progress,
      estimatedHours,
      startDate,
      endDate,
      changed,
    };

    updates.push(result);
    return result;
  };

  const roots = childrenMap.get(null) ?? [];
  const rootRollups = roots.map((root, idx) => visit(root, null, idx + 1));

  const projectProgress = calculateWeightedProgress(
    rootRollups.map((root) => ({
      progress: root.progress,
      weight: root.estimatedHours && root.estimatedHours > 0 ? root.estimatedHours : 1,
    }))
  );

  const allStarts = updates
    .map((u) => u.startDate)
    .filter((d): d is Date => d instanceof Date);
  const allEnds = updates
    .map((u) => u.endDate)
    .filter((d): d is Date => d instanceof Date);

  const projectStartDate =
    allStarts.length > 0 ? new Date(Math.min(...allStarts.map((d) => d.getTime()))) : null;
  const projectEndDate =
    allEnds.length > 0 ? new Date(Math.max(...allEnds.map((d) => d.getTime()))) : null;

  return { updates, orderedIds, projectProgress, projectStartDate, projectEndDate };
}

/**
 * Recompute and persist WBS rollups (including recursive estimatedHours and parent status convergence),
 * Project.progress, and (when autoScheduleDates is enabled) Project.startDate / endDate inside a transaction.
 */
export async function recalculateProjectRollups(
  tx: Prisma.TransactionClient,
  projectId: string
): Promise<number> {
  const [project, tasks] = await Promise.all([
    tx.project.findUnique({
      where: { id: projectId },
      select: { autoScheduleDates: true },
    }),
    tx.wbsTask.findMany({
      where: { projectId },
      select: {
        id: true,
        parentId: true,
        wbsCode: true,
        sortOrder: true,
        type: true,
        status: true,
        progress: true,
        estimatedHours: true,
        startDate: true,
        endDate: true,
        createdAt: true,
      },
    }),
  ]);

  const { updates, projectProgress, projectStartDate, projectEndDate } = computeWbsRollups(tasks);

  for (const update of updates) {
    if (!update.changed) continue;
    await tx.wbsTask.update({
      where: { id: update.id },
      data: {
        wbsCode: update.wbsCode,
        sortOrder: update.sortOrder,
        status: update.status,
        progress: update.progress,
        estimatedHours: update.estimatedHours,
        startDate: update.startDate,
        endDate: update.endDate,
      },
    });
  }

  const projectUpdate: Prisma.ProjectUpdateInput = {
    progress: projectProgress,
  };
  if (project?.autoScheduleDates ?? true) {
    if (projectStartDate) projectUpdate.startDate = projectStartDate;
    if (projectEndDate) projectUpdate.endDate = projectEndDate;
  }

  await tx.project.update({
    where: { id: projectId },
    data: projectUpdate,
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
