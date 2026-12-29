import { prisma } from "@/lib/db";
import { selectTrueLeafTasks } from "@/lib/project-governance";

export interface ProjectClosureSnapshot {
  incompleteLeafTaskCount: number;
  unapprovedMilestoneDeliverableCount: number;
  openCriticalRaidCount: number;
  incompleteLeafTaskSamples: string[];
  unapprovedMilestoneDeliverableSamples: string[];
  openCriticalRaidSamples: string[];
  blockers: string[];
}

function formatSample(items: string[], max = 5): string[] {
  return items.slice(0, max);
}

/**
 * Collect the hard closure snapshot for -> COMPLETED transitions (ENTERPRISE):
 * 1) incomplete true leaf tasks (excludes PHASE and parent nodes)
 * 2) deliverables linked to MILESTONE tasks that are not APPROVED
 * 3) OPEN/IN_PROGRESS CRITICAL RAID items
 */
export async function collectProjectClosureSnapshot(
  projectId: string
): Promise<ProjectClosureSnapshot> {
  const [tasksRaw, deliverables, raids] = await Promise.all([
    prisma.wbsTask.findMany({
      where: { projectId, type: { not: "PHASE" } },
      select: { id: true, parentId: true, type: true, status: true, wbsCode: true, title: true },
      orderBy: [{ wbsCode: "asc" }],
    }),
    prisma.deliverable.findMany({
      where: {
        projectId,
        task: { type: "MILESTONE" },
        status: { not: "APPROVED" },
      },
      select: { id: true, name: true, status: true },
      orderBy: [{ name: "asc" }],
    }),
    prisma.raidItem.findMany({
      where: {
        projectId,
        severity: "CRITICAL",
        status: { in: ["OPEN", "IN_PROGRESS"] },
      },
      select: { id: true, code: true, title: true, status: true },
      orderBy: [{ code: "asc" }],
    }),
  ]);

  const incompleteLeaves = selectTrueLeafTasks(tasksRaw).filter((t) => t.status !== "DONE");
  const incompleteLeafTaskSamples = formatSample(
    incompleteLeaves.map((t) => `${t.wbsCode} ${t.title}`)
  );
  const unapprovedMilestoneDeliverableSamples = formatSample(
    deliverables.map((d) => `${d.name}（${d.status}）`)
  );
  const openCriticalRaidSamples = formatSample(
    raids.map((r) => `${r.code} ${r.title}（${r.status}）`)
  );

  const blockers: string[] = [];
  if (incompleteLeaves.length > 0) {
    blockers.push(
      `未完成真叶子任务 ${incompleteLeaves.length} 项：${incompleteLeafTaskSamples.join("、")}`
    );
  }
  if (deliverables.length > 0) {
    blockers.push(
      `里程碑关联交付物未获 APPROVED ${deliverables.length} 项：${unapprovedMilestoneDeliverableSamples.join("、")}`
    );
  }
  if (raids.length > 0) {
    blockers.push(
      `未关闭的 CRITICAL 级 RAID ${raids.length} 项：${openCriticalRaidSamples.join("、")}`
    );
  }

  return {
    incompleteLeafTaskCount: incompleteLeaves.length,
    unapprovedMilestoneDeliverableCount: deliverables.length,
    openCriticalRaidCount: raids.length,
    incompleteLeafTaskSamples,
    unapprovedMilestoneDeliverableSamples,
    openCriticalRaidSamples,
    blockers,
  };
}

export interface ProjectDeletionReferenceCounts {
  timesheetEntries: number;
  costEntries: number;
  budgetLines: number;
  baselines: number;
  raidItems: number;
  deliverables: number;
  statusReports: number;
}

/**
 * Count business records attached to a project before physical deletion.
 * Any non-zero count blocks deletion (use CANCELLED/ARCHIVED stop-loss instead).
 */
export async function countProjectDeletionReferences(
  projectId: string
): Promise<ProjectDeletionReferenceCounts> {
  const [
    timesheetEntries,
    costEntries,
    budgetLines,
    baselines,
    raidItems,
    deliverables,
    statusReports,
  ] = await Promise.all([
    prisma.timesheetEntry.count({ where: { projectId } }),
    prisma.costEntry.count({ where: { projectId } }),
    prisma.budgetLine.count({ where: { projectId } }),
    prisma.projectBaseline.count({ where: { projectId } }),
    prisma.raidItem.count({ where: { projectId } }),
    prisma.deliverable.count({ where: { projectId } }),
    prisma.statusReport.count({ where: { projectId } }),
  ]);

  return {
    timesheetEntries,
    costEntries,
    budgetLines,
    baselines,
    raidItems,
    deliverables,
    statusReports,
  };
}

export function hasProjectDeletionReferences(
  counts: ProjectDeletionReferenceCounts
): boolean {
  return Object.values(counts).some((count) => count > 0);
}
