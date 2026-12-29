import type { Prisma } from "@prisma/client";
import { buildWbsCode, compareWbsCodes } from "@/lib/wbs";
import { addUtcDays, toUtcDay } from "@/lib/work-calendar";
import { buildTemplateTasks, type WbsPlanTemplateKey } from "@/lib/project-templates";
import type { Priority, TaskType } from "@/types/domain";

export interface WbsImportTreeNode {
  title: string;
  description: string | null;
  type: TaskType;
  priority: Priority;
  estimatedHours: number | null;
  startDate: Date | null;
  endDate: Date | null;
  children: WbsImportTreeNode[];
}

export interface SourceWbsTaskRow {
  id: string;
  parentId: string | null;
  wbsCode: string;
  title: string;
  type: TaskType;
  priority: Priority;
  estimatedHours: number | null;
  startDate: Date | null;
  endDate: Date | null;
}

function normalizeDateBoundary(start: Date | null, end: Date | null, type: TaskType): {
  startDate: Date | null;
  endDate: Date | null;
} {
  if (!start && !end) return { startDate: null, endDate: null };
  const startDate = toUtcDay(start ?? end!)!;
  if (type === "MILESTONE") return { startDate, endDate: startDate };
  const rawEnd = toUtcDay(end ?? start!)!;
  return {
    startDate,
    endDate: rawEnd.getTime() < startDate.getTime() ? startDate : rawEnd,
  };
}

/**
 * Convert an existing project's flat WBS tasks into a clean template tree.
 * Only hierarchy, title, type, priority, estimatedHours and relative date offsets are copied.
 * Progress, status, assignee, actual hours, and deliverables are intentionally discarded.
 */
export function buildProjectPlanCloneTree(
  sourceTasks: SourceWbsTaskRow[],
  baseStartDate: Date
): WbsImportTreeNode[] {
  if (sourceTasks.length === 0) return [];
  const anchor = toUtcDay(baseStartDate)!;
  const byId = new Map(sourceTasks.map((t) => [t.id, t]));
  const datedStarts = sourceTasks
    .map((t) => t.startDate)
    .filter((d): d is Date => d instanceof Date);
  const sourceFolderStart = datedStarts.length > 0
    ? toUtcDay(new Date(Math.min(...datedStarts.map((d) => d.getTime()))))!
    : anchor;

  const childrenByParent = new Map<string | null, SourceWbsTaskRow[]>();
  for (const task of sourceTasks) {
    const parentKey =
      task.parentId && byId.has(task.parentId) ? task.parentId : null;
    const list = childrenByParent.get(parentKey) ?? [];
    list.push(task);
    childrenByParent.set(parentKey, list);
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode));
  }

  const buildChildren = (parentId: string | null, seen: Set<string>): WbsImportTreeNode[] => {
    const rows = childrenByParent.get(parentId) ?? [];
    return rows
      .filter((row) => !seen.has(row.id))
      .map((row) => {
        const nextSeen = new Set(seen);
        nextSeen.add(row.id);
        const startOffset = row.startDate
          ? Math.round((toUtcDay(row.startDate)!.getTime() - sourceFolderStart.getTime()) / 86400000)
          : null;
        const endOffset = row.endDate
          ? Math.round((toUtcDay(row.endDate)!.getTime() - sourceFolderStart.getTime()) / 86400000)
          : null;
        const startDate = startOffset === null ? null : addUtcDays(anchor, startOffset);
        const endDate =
          row.type === "MILESTONE" && startDate
            ? startDate
            : endOffset === null
              ? startDate
              : addUtcDays(anchor, endOffset);
        const bounds = normalizeDateBoundary(startDate, endDate, row.type);
        return {
          title: row.title,
          description: null,
          type: row.type,
          priority: row.priority,
          estimatedHours: row.estimatedHours,
          startDate: bounds.startDate,
          endDate: bounds.endDate,
          children: buildChildren(row.id, nextSeen),
        };
      });
  };

  return buildChildren(null, new Set());
}

export function buildBuiltinPlanTree(
  templateKey: WbsPlanTemplateKey,
  baseStartDate: Date
): WbsImportTreeNode[] {
  const nodes = buildTemplateTasks(templateKey, toUtcDay(baseStartDate)!);
  return nodes.map((node) => ({
    title: node.title,
    description: node.description ?? null,
    type: node.type,
    priority: node.priority ?? "MEDIUM",
    estimatedHours: node.estimatedHours,
    startDate: node.startDate,
    endDate: node.endDate,
    children: node.children.map((child) => ({
      title: child.title,
      description: child.description ?? null,
      type: child.type,
      priority: child.priority ?? "MEDIUM",
      estimatedHours: child.estimatedHours,
      startDate: child.startDate,
      endDate: child.endDate,
      children: [],
    })),
  }));
}

/**
 * Atomically create the imported tree under parentId (or project root).
 * All nodes start as TODO/0% with no assignee; rollups recompute WBS codes afterwards.
 */
export async function createImportedWbsTree(
  tx: Prisma.TransactionClient,
  params: {
    projectId: string;
    parentId: string | null;
    nodes: WbsImportTreeNode[];
  }
): Promise<number> {
  const { projectId, parentId, nodes } = params;
  if (nodes.length === 0) return 0;

  const existingSiblings = await tx.wbsTask.count({
    where: { projectId, parentId },
  });
  const parentTask = parentId
    ? await tx.wbsTask.findFirst({
        where: { id: parentId, projectId },
        select: { wbsCode: true },
      })
    : null;
  const parentCode = parentTask?.wbsCode ?? null;
  let createdCount = 0;

  const createSiblings = async (
    items: WbsImportTreeNode[],
    siblingsParentId: string | null,
    parentWbsCode: string | null,
    sortOffset: number
  ): Promise<void> => {
    for (let i = 0; i < items.length; i += 1) {
      const node = items[i];
      const sortOrder = sortOffset + i + 1;
      const bounds = normalizeDateBoundary(node.startDate, node.endDate, node.type);
      const created = await tx.wbsTask.create({
        data: {
          projectId,
          parentId: siblingsParentId,
          wbsCode: buildWbsCode(parentWbsCode, sortOrder),
          sortOrder,
          title: node.title,
          description: node.description,
          type: node.type,
          status: "TODO",
          priority: node.priority,
          assigneeId: null,
          startDate: bounds.startDate,
          endDate: bounds.endDate,
          estimatedHours: node.estimatedHours,
          progress: 0,
        },
        select: { id: true, wbsCode: true },
      });
      createdCount += 1;
      if (node.children.length > 0) {
        await createSiblings(node.children, created.id, created.wbsCode, 0);
      }
    }
  };

  await createSiblings(nodes, parentId, parentCode, existingSiblings);
  return createdCount;
}
