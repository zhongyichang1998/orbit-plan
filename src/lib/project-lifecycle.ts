import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { GovernanceEventInput } from "@/lib/governance";
import { ensureProjectMember } from "@/lib/project-access";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import {
  evaluateReportRagOverride,
  selectTrueLeafTasks,
  validateProjectStatusTransition,
} from "@/lib/project-governance";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import { addUtcDays, diffUtcDays, toUtcDay } from "@/lib/work-calendar";
import type { ProjectStatus } from "@/types/domain";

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


export interface ProjectAuditMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export type ProjectTransitionGateResult =
  | {
      ok: true;
      isEnterpriseCompletion: boolean;
      closureSnapshot: ProjectClosureSnapshot | null;
    }
  | { ok: false; status: number; error: string; blockers?: string[] };

/**
 * Two-phase project lifecycle transition gate:
 * Phase 1 runs the zero-side-effect transition matrix/role/reopen/demand precheck.
 * Only a legal -> COMPLETED transition (ENTERPRISE) triggers the 3 closure snapshot queries.
 */
export async function evaluateProjectStatusTransitionGate(params: {
  projectId: string;
  workspaceId: string;
  workspaceType: "PERSONAL" | "ENTERPRISE";
  canManagePortfolio: boolean;
  currentStatus: ProjectStatus;
  nextStatus: ProjectStatus;
  hasSourceDemand: boolean;
  closureSummary?: string | null;
  closureExceptionReason?: string | null;
  reopenReason?: string | null;
}): Promise<ProjectTransitionGateResult> {
  const {
    projectId,
    workspaceId,
    workspaceType,
    canManagePortfolio,
    currentStatus,
    nextStatus,
    hasSourceDemand,
    closureSummary,
    closureExceptionReason,
    reopenReason,
  } = params;

  let enforceDemandIntake = false;
  if (workspaceType === "ENTERPRISE" && nextStatus !== currentStatus) {
    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { enforceDemandIntake: true },
    });
    enforceDemandIntake = Boolean(ws?.enforceDemandIntake);
  }

  const baseInput = {
    workspaceType,
    enforceDemandIntake,
    canManagePortfolio,
    currentStatus,
    nextStatus,
    hasSourceDemand,
    reopenReason,
  };

  // Phase 1: matrix / role / reopen-reason / demand-intake precheck without any closure queries.
  const precheck = validateProjectStatusTransition({
    ...baseInput,
    closureSummary: "precheck",
    closureBlockers: [],
  });
  if (!precheck.ok) return precheck;

  const isEnterpriseCompletion =
    workspaceType === "ENTERPRISE" &&
    nextStatus === "COMPLETED" &&
    currentStatus !== "COMPLETED";
  if (!isEnterpriseCompletion) {
    return { ok: true, isEnterpriseCompletion: false, closureSnapshot: null };
  }

  // Phase 2: only now collect the closure snapshot and enforce the hard closure gate.
  const closureSnapshot = await collectProjectClosureSnapshot(projectId);
  const finalCheck = validateProjectStatusTransition({
    ...baseInput,
    closureSummary,
    closureExceptionReason,
    closureBlockers: closureSnapshot.blockers,
  });
  if (!finalCheck.ok) return finalCheck;

  return { ok: true, isEnterpriseCompletion: true, closureSnapshot };
}

export interface ProjectRagOverrideAudit {
  ragOverrideReason: string;
  evmHealth: string | null;
  healthWithPending: string | null;
  cpi: number | null;
  spi: number | null;
  cpiWithPending: number | null;
}

export type ProjectRagOverrideGateResult =
  | { ok: true; ragOverride: ProjectRagOverrideAudit | null }
  | {
      ok: false;
      status: 400;
      code: "ANTI_WATERMELON_OVERRIDE_REQUIRED";
      error: string;
    };

/**
 * AUDIT-P1-02 anti-watermelon gate for directly setting Project.ragStatus to GREEN
 * (PATCH /api/v1/projects/[projectId]). ENTERPRISE only; PERSONAL workspaces stay exempt.
 * Reuses the dual-caliber (approved + pending-inclusive) report override check so the
 * header health dropdown cannot "wash green" past the weekly-report gate.
 * Returns an audit payload (override reason + dual-caliber CPI/SPI) when a compliant
 * reason is supplied, so the caller can record it in governance metadata/summary.
 */
export async function evaluateProjectRagOverrideGate(params: {
  workspaceId: string;
  projectId: string;
  workspaceType: "PERSONAL" | "ENTERPRISE";
  requestedRagStatus?: "GREEN" | "AMBER" | "RED";
  previousRagStatus?: string | null;
  ragOverrideReason?: string | null;
}): Promise<ProjectRagOverrideGateResult> {
  // 同值 GREEN 重放（全量表单/API 重试）不重复触发门禁
  if (
    params.workspaceType === "PERSONAL" ||
    params.requestedRagStatus !== "GREEN" ||
    params.previousRagStatus === "GREEN"
  ) {
    return { ok: true, ragOverride: null };
  }

  const bundle = await loadProjectFinanceBundle(params.workspaceId, params.projectId);
  const evm = bundle?.evm ?? null;
  const ragOverrideReason = params.ragOverrideReason?.trim() || null;
  const ragCheck = evaluateReportRagOverride({
    evmHealth: evm?.health,
    cpi: evm?.cpi,
    spi: evm?.spi,
    healthWithPending: evm?.healthWithPending,
    cpiWithPending: evm?.cpiWithPending,
    overallRag: "GREEN",
    ragOverrideReason,
  });
  if (!ragCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: "ANTI_WATERMELON_OVERRIDE_REQUIRED",
      error: `直改项目健康度为 GREEN 触发反西瓜门禁：${ragCheck.error}`,
    };
  }

  // 仅当客观指标确为严重偏差（靠理由放行）时才记「洗绿偏差」审计，指标健康时不误记
  const deviated = evm?.health === "CRITICAL" || evm?.healthWithPending === "CRITICAL";
  return {
    ok: true,
    ragOverride:
      deviated && ragOverrideReason
        ? {
            ragOverrideReason,
            evmHealth: evm?.health ?? null,
            healthWithPending: evm?.healthWithPending ?? null,
            cpi: evm?.cpi ?? null,
            spi: evm?.spi ?? null,
            cpiWithPending: evm?.cpiWithPending ?? null,
          }
        : null,
  };
}

export async function prepareProjectUpdateLifecycleFields(params: {
  workspaceId: string;
  projectId: string;
  existing: {
    status: ProjectStatus;
    pausedAt: Date | null;
    cancelledAt: Date | null;
    cancelReason: string | null;
    releasedBudget: number;
  };
  requestedStatus?: ProjectStatus;
  requestedCancelReason?: string | null;
  requestedRagStatus?: "GREEN" | "AMBER" | "RED";
  nextStatus: ProjectStatus;
  now: Date;
}) {
  const {
    workspaceId,
    projectId,
    existing,
    requestedStatus,
    requestedCancelReason,
    requestedRagStatus,
    nextStatus,
    now,
  } = params;

  let releasedBudgetUpdate: number | undefined;
  let pausedAtUpdate: Date | null | undefined;
  let cancelledAtUpdate: Date | null | undefined;
  let cancelReasonUpdate: string | null | undefined =
    requestedCancelReason !== undefined ? requestedCancelReason || null : undefined;
  let ragStatusUpdate = requestedRagStatus;

  if (requestedStatus === "ON_HOLD" && existing.status !== "ON_HOLD") {
    pausedAtUpdate = now;
  } else if (requestedStatus === "ACTIVE" && existing.status === "ON_HOLD") {
    pausedAtUpdate = null;
  }

  const isReactivatingFromCancelled =
    existing.status === "CANCELLED" &&
    (nextStatus === "ACTIVE" || nextStatus === "PLANNING");
  const isCancelled = requestedStatus === "CANCELLED" && existing.status !== "CANCELLED";

  if (isCancelled) {
    const bundle = await loadProjectFinanceBundle(workspaceId, projectId);
    const bac = bundle?.evm.bac ?? 0;
    const ac = bundle?.evm.ac ?? 0;
    releasedBudgetUpdate = Math.max(0, Math.round((bac - ac) * 100) / 100);
    cancelledAtUpdate = now;
    ragStatusUpdate = "RED";
  } else if (isReactivatingFromCancelled) {
    cancelledAtUpdate = null;
    cancelReasonUpdate = null;
    releasedBudgetUpdate = 0;
  }

  const isResuming = existing.status === "ON_HOLD" && requestedStatus === "ACTIVE";

  return {
    isCancelled,
    isReactivatingFromCancelled,
    isResuming,
    releasedBudgetUpdate,
    pausedAtUpdate,
    cancelledAtUpdate,
    cancelReasonUpdate,
    ragStatusUpdate,
  };
}

export function buildProjectUpdatedGovernanceEvent(params: {
  workspaceId: string;
  actorId: string;
  hydrated: {
    id: string;
    code: string;
    name: string;
    status: string;
    ragStatus: string;
    priority: string;
    cancelReason: string | null;
  };
  existing: {
    cancelledAt: Date | null;
    cancelReason: string | null;
    releasedBudget: number;
  };
  lifecycle: {
    isCancelled: boolean;
    isReactivatingFromCancelled: boolean;
    isResuming: boolean;
    releasedBudgetUpdate?: number;
  };
  shiftedTaskCount: number;
  shiftDays: number;
  rebindCapWarnings: string[];
  rebindCapOverrideReason: string | null;
  isEnterpriseCompletion: boolean;
  closureSnapshot: ProjectClosureSnapshot | null;
  closureSummary?: string | null;
  closureExceptionReason?: string | null;
  reopenReason?: string | null;
  ragOverride?: ProjectRagOverrideAudit | null;
  auditMeta: ProjectAuditMeta;
}): GovernanceEventInput {
  const {
    hydrated,
    existing,
    lifecycle,
    shiftedTaskCount,
    shiftDays,
    rebindCapWarnings,
    rebindCapOverrideReason,
    isEnterpriseCompletion,
    closureSnapshot,
    closureSummary,
    closureExceptionReason,
    reopenReason,
    ragOverride,
    ...root
  } = params;
  const { isCancelled, isReactivatingFromCancelled, isResuming, releasedBudgetUpdate } =
    lifecycle;
  const fmtRatio = (v: number | null) => (typeof v === "number" ? v.toFixed(2) : "--");

  return {
    audit: {
      workspaceId: root.workspaceId,
      actorId: root.actorId,
      action: isCancelled
        ? "PROJECT_CANCELLED"
        : isResuming && shiftedTaskCount > 0
          ? "PROJECT_RESUMED"
          : "PROJECT_UPDATED",
      entityType: "PROJECT",
      entityId: hydrated.id,
      entityLabel: hydrated.code,
      summary: `${
        isCancelled
          ? `止损终止项目「${hydrated.name}」，释放剩余预算 ¥${(releasedBudgetUpdate ?? 0).toLocaleString("zh-CN")} 并回收未来资源分配`
          : isReactivatingFromCancelled
            ? `重启已终止项目「${hydrated.name}」（状态：${hydrated.status}，已清空止损状态字段并保留原止损记录于审计日志）`
            : isResuming && shiftedTaskCount > 0
              ? `恢复项目「${hydrated.name}」，批量顺延 ${shiftedTaskCount} 项未完成任务排期 +${shiftDays} 天`
              : `更新项目「${hydrated.name}」（状态：${hydrated.status}，健康度：${hydrated.ragStatus}）`
      }${rebindCapOverrideReason ? `（超帽特批：${rebindCapOverrideReason}）` : ""}${
        ragOverride
          ? `（健康度洗绿偏差解释：${ragOverride.ragOverrideReason}；当时双口径绩效 已批 CPI ${fmtRatio(ragOverride.cpi)} / SPI ${fmtRatio(ragOverride.spi)}，含待批 CPI ${fmtRatio(ragOverride.cpiWithPending)}）`
          : ""
      }`,
      metadata: {
        code: hydrated.code,
        status: hydrated.status,
        ragStatus: hydrated.ragStatus,
        priority: hydrated.priority,
        ...(isCancelled
          ? {
              releasedBudget: releasedBudgetUpdate ?? 0,
              cancelReason: hydrated.cancelReason,
            }
          : {}),
        ...(isReactivatingFromCancelled
          ? {
              previousCancelledAt: existing.cancelledAt?.toISOString() ?? null,
              previousCancelReason: existing.cancelReason ?? null,
              previousReleasedBudget: existing.releasedBudget ?? 0,
            }
          : {}),
        ...(isResuming && shiftedTaskCount > 0 ? { shiftDays, shiftedTaskCount } : {}),
        ...(rebindCapWarnings.length > 0
          ? {
              budgetCapWarnings: rebindCapWarnings,
              budgetCapOverrideReason: rebindCapOverrideReason,
            }
          : {}),
        ...(isEnterpriseCompletion && closureSnapshot
          ? {
              closureSummary: closureSummary?.trim() ?? null,
              closureExceptionReason: closureExceptionReason?.trim() || null,
              closureSnapshot: {
                incompleteLeafTaskCount: closureSnapshot.incompleteLeafTaskCount,
                unapprovedMilestoneDeliverableCount:
                  closureSnapshot.unapprovedMilestoneDeliverableCount,
                openCriticalRaidCount: closureSnapshot.openCriticalRaidCount,
                incompleteLeafTaskSamples: closureSnapshot.incompleteLeafTaskSamples,
                unapprovedMilestoneDeliverableSamples:
                  closureSnapshot.unapprovedMilestoneDeliverableSamples,
                openCriticalRaidSamples: closureSnapshot.openCriticalRaidSamples,
              },
            }
          : {}),
        ...(reopenReason ? { reopenReason: reopenReason.trim() } : {}),
        ...(ragOverride
          ? {
              ragOverrideReason: ragOverride.ragOverrideReason,
              ragOverrideEvmHealth: ragOverride.evmHealth,
              ragOverrideHealthWithPending: ragOverride.healthWithPending,
              ragOverrideCpi: ragOverride.cpi,
              ragOverrideSpi: ragOverride.spi,
              ragOverrideCpiWithPending: ragOverride.cpiWithPending,
            }
          : {}),
      },
      ...root.auditMeta,
    },
    webhook: {
      event: "project.updated",
      data: {
        projectId: hydrated.id,
        code: hydrated.code,
        name: hydrated.name,
        status: hydrated.status,
        ragStatus: hydrated.ragStatus,
      },
    },
  };
}

export type ProjectDeletionGateResult =
  | { ok: true; referenceCounts: ProjectDeletionReferenceCounts }
  | {
      ok: false;
      status: number;
      error: string;
      counts?: ProjectDeletionReferenceCounts;
    };

/**
 * Delete protection gate: permission boundary (ENTERPRISE PMO+/ADMIN+, PERSONAL legacy)
 * followed by business-record reference counting; only empty shell projects can be deleted.
 */
export async function evaluateProjectDeletionGate(params: {
  projectId: string;
  workspaceType: "PERSONAL" | "ENTERPRISE";
  canManagePortfolio: boolean;
  canManageWorkspace: boolean;
  canCreateProject: boolean;
  userId: string;
  ownerId: string | null;
}): Promise<ProjectDeletionGateResult> {
  const {
    projectId,
    workspaceType,
    canManagePortfolio,
    canManageWorkspace,
    canCreateProject,
    userId,
    ownerId,
  } = params;

  const canDelete =
    workspaceType === "ENTERPRISE"
      ? canManagePortfolio || canManageWorkspace
      : canManageWorkspace || (canCreateProject && ownerId === userId);

  if (!canDelete) {
    return {
      ok: false,
      status: 403,
      error:
        workspaceType === "ENTERPRISE"
          ? "仅 PMO 及以上角色或空间管理员可删除项目"
          : "仅空间管理员或项目负责人可删除项目",
    };
  }

  const referenceCounts = await countProjectDeletionReferences(projectId);
  if (hasProjectDeletionReferences(referenceCounts)) {
    return {
      ok: false,
      status: 409,
      error:
        "该项目仍关联业务数据（工时/费用/预算/基线/RAID/交付物/周报），禁止物理删除，请改用「终止并归档」保留历史与审计记录",
      counts: referenceCounts,
    };
  }
  return { ok: true, referenceCounts };
}

export function buildProjectDeletedGovernanceEvent(params: {
  workspaceId: string;
  actorId: string;
  existing: { id: string; code: string; name: string };
  referenceCounts: ProjectDeletionReferenceCounts;
  auditMeta: ProjectAuditMeta;
}): GovernanceEventInput {
  const { workspaceId, actorId, existing, referenceCounts, auditMeta } = params;
  return {
    audit: {
      workspaceId,
      actorId,
      action: "PROJECT_DELETED",
      entityType: "PROJECT",
      entityId: existing.id,
      entityLabel: existing.code,
      summary: `删除空壳项目「${existing.name}」（${existing.code}）`,
      metadata: {
        code: existing.code,
        name: existing.name,
        referenceCounts,
      },
      ...auditMeta,
    },
    webhook: {
      event: "project.deleted",
      data: {
        projectId: existing.id,
        code: existing.code,
        name: existing.name,
      },
    },
  };
}


export interface ProjectUpdateParsedData {
  name?: string;
  description?: string | null;
  status?: ProjectStatus;
  priority?: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  ownerId?: string | null;
  portfolioId?: string | null;
  programId?: string | null;
  autoScheduleDates?: boolean;
  autoLaborCosting?: boolean;
  endDate?: string | null;
  shiftIncompleteTasks?: boolean;
  resumeShiftDays?: number;
}

export interface PreparedProjectLifecycleFields {
  isCancelled: boolean;
  isReactivatingFromCancelled: boolean;
  isResuming: boolean;
  releasedBudgetUpdate?: number;
  pausedAtUpdate?: Date | null;
  cancelledAtUpdate?: Date | null;
  cancelReasonUpdate?: string | null;
  ragStatusUpdate?: "GREEN" | "AMBER" | "RED";
}

/**
 * Execute the project PATCH transaction: update scalar fields, stop-loss cleanup,
 * pause/resume task shifting, auto-schedule rollups, and return the hydrated project row.
 */
export async function applyProjectUpdateTransaction(
  tx: Prisma.TransactionClient,
  params: {
    projectId: string;
    parsedData: ProjectUpdateParsedData;
    existing: {
      status: string;
      pausedAt: Date | null;
      autoScheduleDates: boolean;
      createdAt: Date;
    };
    resolvedPortfolioId: string | null;
    resolvedProgramId: string | null;
    startDate: Date | null | undefined;
    endDate: Date | null | undefined;
    lifecycle: PreparedProjectLifecycleFields;
    now: Date;
  }
) {
  const {
    projectId,
    parsedData,
    existing,
    resolvedPortfolioId,
    resolvedProgramId,
    startDate,
    endDate,
    lifecycle,
    now,
  } = params;
  const {
    isCancelled,
    isResuming,
    releasedBudgetUpdate,
    pausedAtUpdate,
    cancelledAtUpdate,
    cancelReasonUpdate,
    ragStatusUpdate,
  } = lifecycle;

  const projectUpdateData: Prisma.ProjectUpdateInput = {
      ...(parsedData.name !== undefined ? { name: parsedData.name } : {}),
      ...(parsedData.description !== undefined
        ? { description: parsedData.description }
        : {}),
      ...(parsedData.status !== undefined ? { status: parsedData.status } : {}),
      ...(ragStatusUpdate !== undefined ? { ragStatus: ragStatusUpdate } : {}),
      ...(parsedData.priority !== undefined ? { priority: parsedData.priority } : {}),
      ...(parsedData.ownerId !== undefined ? { ownerId: parsedData.ownerId } : {}),
      ...(parsedData.portfolioId !== undefined || parsedData.programId !== undefined
        ? { portfolioId: resolvedPortfolioId, programId: resolvedProgramId }
        : {}),
      ...(startDate !== undefined ? { startDate } : {}),
      ...(endDate !== undefined ? { endDate } : {}),
      ...(parsedData.autoScheduleDates !== undefined
        ? { autoScheduleDates: parsedData.autoScheduleDates }
        : {}),
      ...(parsedData.autoLaborCosting !== undefined
        ? { autoLaborCosting: parsedData.autoLaborCosting }
        : {}),
      ...(cancelReasonUpdate !== undefined ? { cancelReason: cancelReasonUpdate } : {}),
      ...(pausedAtUpdate !== undefined ? { pausedAt: pausedAtUpdate } : {}),
      ...(cancelledAtUpdate !== undefined ? { cancelledAt: cancelledAtUpdate } : {}),
      ...(releasedBudgetUpdate !== undefined ? { releasedBudget: releasedBudgetUpdate } : {}),
  };
  await tx.project.update({
    where: { id: projectId },
    data: projectUpdateData,
  });

  if (parsedData.ownerId) {
    await ensureProjectMember(tx, projectId, parsedData.ownerId, "PM");
  }

  // Stop-loss closure: preserve sunk costs/timesheets, release future resource allocations
  if (isCancelled) {
    await tx.resourceAllocation.deleteMany({
      where: { projectId, startDate: { gte: now } },
    });
    await tx.resourceAllocation.updateMany({
      where: { projectId, startDate: { lt: now }, endDate: { gt: now } },
      data: { endDate: now },
    });
  }

  let shiftedTaskCount = 0;
  let shiftDays = 0;
  let shiftedTasksList: Array<Awaited<ReturnType<typeof tx.wbsTask.findMany<{ include: { assignee: { select: { id: true; name: true; email: true } } } }>>>[number]> | null = null;
  if (isResuming && parsedData.shiftIncompleteTasks) {
    const pausedDay = existing.pausedAt ? toUtcDay(existing.pausedAt) : null;
    const todayUtc = toUtcDay(now)!;
    shiftDays =
      parsedData.resumeShiftDays !== undefined
        ? parsedData.resumeShiftDays
        : pausedDay
          ? Math.max(0, diffUtcDays(todayUtc, pausedDay))
          : 0;
    if (shiftDays > 0) {
      const allTasks = await tx.wbsTask.findMany({
        where: { projectId },
        select: { id: true, parentId: true, type: true, status: true, startDate: true, endDate: true },
      });
      const parentIds = new Set(allTasks.map((t) => t.parentId).filter((id): id is string => Boolean(id)));
      for (const t of allTasks) {
        if (t.status === "DONE") continue;
        if (t.type === "PHASE" && parentIds.has(t.id)) continue;
        if (!t.startDate && !t.endDate) continue;
        const ns = t.startDate ? addUtcDays(toUtcDay(t.startDate)!, shiftDays) : null;
        const ne = t.endDate ? addUtcDays(toUtcDay(t.endDate)!, shiftDays) : ns;
        await tx.wbsTask.update({
          where: { id: t.id },
          data: {
            ...(ns ? { startDate: ns } : {}),
            ...(ne ? { endDate: ne } : {}),
          },
        });
        shiftedTaskCount += 1;
      }
      await recalculateProjectRollups(tx, projectId);

      // 未开启自动日期汇总时，项目 endDate 与未完成任务同步顺延 +shiftDays；
      // 请求显式传 endDate（含置空）时以请求为准，不做顺延
      if (
        !existing.autoScheduleDates &&
        parsedData.autoScheduleDates !== true &&
        parsedData.endDate === undefined
      ) {
        const dateRow = await tx.project.findUnique({
          where: { id: projectId },
          select: { endDate: true },
        });
        if (dateRow?.endDate) {
          await tx.project.update({
            where: { id: projectId },
            data: { endDate: addUtcDays(toUtcDay(dateRow.endDate)!, shiftDays) },
          });
        }
      }
    }
    shiftedTasksList = await tx.wbsTask.findMany({
      where: { projectId },
      include: { assignee: { select: { id: true, name: true, email: true } } },
    });
  }

  if (parsedData.autoScheduleDates === true && !existing.autoScheduleDates) {
    await recalculateProjectRollups(tx, projectId);
  }

  const projectRow = await tx.project.findUniqueOrThrow({
    where: { id: projectId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      portfolio: { select: { id: true, code: true, name: true } },
      program: { select: { id: true, code: true, name: true } },
      sourceDemand: { select: { id: true } },
      tasks: { select: { type: true, status: true } },
    },
  });
  return { projectRow, shiftedTaskCount, shiftDays, shiftedTasksList };
}
