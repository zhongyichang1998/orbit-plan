import type { TaskType } from "@/types/domain";

export type WbsStructureOperation = "move_up" | "move_down" | "indent" | "outdent";

export interface WbsStructureTask {
  id: string;
  parentId: string | null;
  sortOrder: number;
  type: TaskType;
  createdAt?: Date | null;
}

export interface WbsStructureUpdate {
  id: string;
  parentId?: string | null;
  sortOrder: number;
}

export type WbsStructurePlan =
  | { ok: true; updates: WbsStructureUpdate[] }
  | { ok: false; status: 400; error: string };

function sortSiblings(a: WbsStructureTask, b: WbsStructureTask): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  const timeA = a.createdAt?.getTime() ?? 0;
  const timeB = b.createdAt?.getTime() ?? 0;
  if (timeA !== timeB) return timeA - timeB;
  return a.id.localeCompare(b.id);
}

function getSiblings(tasks: WbsStructureTask[], parentId: string | null): WbsStructureTask[] {
  return tasks.filter((t) => t.parentId === parentId).sort(sortSiblings);
}

function isDescendant(
  tasks: WbsStructureTask[],
  ancestorId: string,
  candidateId: string
): boolean {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let cursor: string | null | undefined = candidateId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === ancestorId) return true;
    if (seen.has(cursor)) return false;
    seen.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

/**
 * Pure planner for inline WBS row structure operations.
 * Callers persist the returned parentId/sortOrder updates and then run recalculateProjectRollups
 * in the same transaction so wbsCode is atomically renumbered.
 */
export function planWbsStructureMove(
  tasks: WbsStructureTask[],
  taskId: string,
  operation: WbsStructureOperation
): WbsStructurePlan {
  const target = tasks.find((t) => t.id === taskId);
  if (!target) return { ok: false, status: 400, error: "任务不存在" };

  if (operation === "move_up" || operation === "move_down") {
    const siblings = getSiblings(tasks, target.parentId);
    const index = siblings.findIndex((t) => t.id === taskId);
    const swapIndex = operation === "move_up" ? index - 1 : index + 1;
    if (index < 0 || swapIndex < 0 || swapIndex >= siblings.length) {
      return {
        ok: false,
        status: 400,
        error: operation === "move_up" ? "已是同级最前节点" : "已是同级最后节点",
      };
    }
    const swapWith = siblings[swapIndex];
    return {
      ok: true,
      updates: [
        { id: target.id, sortOrder: swapIndex + 1 },
        { id: swapWith.id, sortOrder: index + 1 },
      ],
    };
  }

  if (operation === "indent") {
    const siblings = getSiblings(tasks, target.parentId);
    const index = siblings.findIndex((t) => t.id === taskId);
    const previous = index > 0 ? siblings[index - 1] : null;
    if (!previous) {
      return { ok: false, status: 400, error: "前面没有同级节点，无法缩进为子级" };
    }
    if (previous.type === "MILESTONE") {
      return { ok: false, status: 400, error: "里程碑节点不能包含子节点，无法缩进挂载" };
    }
    if (isDescendant(tasks, taskId, previous.id)) {
      return { ok: false, status: 400, error: "不能将节点移动到自身或子节点下" };
    }
    const existingChildren = tasks.filter((t) => t.parentId === previous.id).length;
    return {
      ok: true,
      updates: [
        { id: target.id, parentId: previous.id, sortOrder: existingChildren + 1 },
      ],
    };
  }

  // outdent
  if (!target.parentId) {
    return { ok: false, status: 400, error: "已是根节点，无法再升级层级" };
  }
  const parent = tasks.find((t) => t.id === target.parentId);
  if (!parent) {
    return { ok: false, status: 400, error: "父级节点不存在" };
  }
  const oldSiblings = getSiblings(tasks, parent.id).filter((t) => t.id !== target.id);
  const newParentId = parent.parentId;
  const newSiblings = getSiblings(tasks, newParentId).filter((t) => t.id !== target.id);
  const parentIndex = newSiblings.findIndex((t) => t.id === parent.id);
  const insertAt = parentIndex >= 0 ? parentIndex + 1 : newSiblings.length;
  const reordered = [
    ...newSiblings.slice(0, insertAt),
    target,
    ...newSiblings.slice(insertAt),
  ];
  const updateMap = new Map<string, WbsStructureUpdate>();
  reordered.forEach((t, i) => {
    updateMap.set(t.id, {
      id: t.id,
      ...(t.id === target.id ? { parentId: newParentId } : {}),
      sortOrder: i + 1,
    });
  });
  oldSiblings.forEach((t, i) => {
    if (!updateMap.has(t.id)) {
      updateMap.set(t.id, { id: t.id, sortOrder: i + 1 });
    }
  });
  return { ok: true, updates: Array.from(updateMap.values()) };
}