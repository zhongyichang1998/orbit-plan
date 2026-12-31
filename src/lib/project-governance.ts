import type { ProjectStatus, RagStatus } from "@/types/domain";
import { formatUtcDayKey, toUtcDay } from "@/lib/work-calendar";

export type GovernanceCheckResult =
  | { ok: true }
  | { ok: false; status: number; error: string; blockers?: string[] };

export type BudgetCapGateResult =
  | { ok: true; overrideReason: string | null }
  | {
      ok: false;
      status: 409;
      code: "BUDGET_CAP_EXCEEDED";
      error: string;
      budgetCapWarnings: string[];
    };

/**
 * Guard project creation status when enterprise demand intake governance is enabled.
 */
export function validateProjectCreateStatus(input: {
  workspaceType: "PERSONAL" | "ENTERPRISE";
  enforceDemandIntake: boolean;
  canManagePortfolio: boolean;
  status: ProjectStatus;
}): GovernanceCheckResult {
  if (input.workspaceType === "PERSONAL" || input.canManagePortfolio) {
    return { ok: true };
  }

  if (input.enforceDemandIntake && input.status !== "PLANNING") {
    return {
      ok: false,
      status: 403,
      error:
        "当前企业空间已启用立项需求门禁，非 PMO 角色新建项目仅允许「规划中（PLANNING）」状态，禁止直接创建进行中/暂停/已完成等状态项目",
    };
  }

  if (input.status === "CANCELLED") {
    return {
      ok: false,
      status: 403,
      error: "仅 PMO 及以上角色可创建或执行止损终止状态项目",
    };
  }

  return { ok: true };
}

/**
 * Explicit ENTERPRISE project lifecycle transition matrix.
 * Same-status updates are always allowed (handled before lookup).
 */
export const PROJECT_STATUS_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  PLANNING: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["ON_HOLD", "COMPLETED", "CANCELLED"],
  ON_HOLD: ["ACTIVE", "CANCELLED"],
  COMPLETED: ["ARCHIVED", "ACTIVE"], // ACTIVE = controlled reopen (PMO+ + reason)
  ARCHIVED: ["ACTIVE", "PLANNING"], // PMO+ only
  CANCELLED: ["ACTIVE", "PLANNING", "ARCHIVED"], // PMO+ only
};

/**
 * Guard project status transitions for ENTERPRISE workspaces:
 * - explicit lifecycle matrix (no PLANNING/ACTIVE/ON_HOLD -> ARCHIVED bypass, no PLANNING -> COMPLETED)
 * - PMO+ requirements for CANCELLED, reactivation from ARCHIVED/CANCELLED, CANCELLED -> ARCHIVED,
 *   and COMPLETED -> ACTIVE reopen (with mandatory reopenReason)
 * - demand-intake gate for non-PMO entering ACTIVE without an approved source demand
 * - hard closure gate for -> COMPLETED (blockers + mandatory closureSummary)
 * PERSONAL workspaces remain fully exempt.
 */
export function validateProjectStatusTransition(input: {
  workspaceType: "PERSONAL" | "ENTERPRISE";
  enforceDemandIntake: boolean;
  canManagePortfolio: boolean;
  currentStatus: ProjectStatus;
  nextStatus: ProjectStatus;
  hasSourceDemand: boolean;
  closureSummary?: string | null;
  closureExceptionReason?: string | null;
  closureBlockers?: string[];
  reopenReason?: string | null;
}): GovernanceCheckResult {
  if (input.currentStatus === input.nextStatus) {
    return { ok: true };
  }

  if (input.workspaceType === "PERSONAL") {
    return { ok: true };
  }

  const allowedNext = PROJECT_STATUS_TRANSITIONS[input.currentStatus] ?? [];
  if (!allowedNext.includes(input.nextStatus)) {
    return {
      ok: false,
      status: 403,
      error: `不支持的项目状态迁移：${input.currentStatus} → ${input.nextStatus}，请遵循项目生命周期状态矩阵`,
    };
  }

  const requiresPmoPlus =
    input.nextStatus === "CANCELLED" ||
    ((input.currentStatus === "ARCHIVED" || input.currentStatus === "CANCELLED") &&
      (input.nextStatus === "ACTIVE" ||
        input.nextStatus === "PLANNING" ||
        input.nextStatus === "ARCHIVED")) ||
    (input.currentStatus === "COMPLETED" && input.nextStatus === "ACTIVE");

  if (requiresPmoPlus && !input.canManagePortfolio) {
    if (input.nextStatus === "CANCELLED") {
      return {
        ok: false,
        status: 403,
        error: "仅 PMO 及以上角色可执行项目止损终止操作",
      };
    }
    if (input.currentStatus === "COMPLETED" && input.nextStatus === "ACTIVE") {
      return {
        ok: false,
        status: 403,
        error: "仅 PMO 及以上角色可将已完成项目重开为「进行中（ACTIVE）」",
      };
    }
    return {
      ok: false,
      status: 403,
      error: "仅 PMO 及以上角色可重激活或归档已归档/已终止项目",
    };
  }

  if (
    input.currentStatus === "COMPLETED" &&
    input.nextStatus === "ACTIVE" &&
    !input.reopenReason?.trim()
  ) {
    return {
      ok: false,
      status: 400,
      error: "从已完成状态重开项目必须填写重开理由（reopenReason）",
    };
  }

  if (
    input.nextStatus === "ACTIVE" &&
    input.currentStatus !== "ACTIVE" &&
    !input.hasSourceDemand &&
    input.enforceDemandIntake &&
    !input.canManagePortfolio
  ) {
    return {
      ok: false,
      status: 403,
      error:
        "已启用立项需求门禁，非 PMO 角色不可将未关联已批准需求的项目切换为「进行中（ACTIVE）」",
    };
  }

  if (input.nextStatus === "COMPLETED") {
    const blockers = (input.closureBlockers ?? []).filter(Boolean);
    if (blockers.length > 0) {
      return {
        ok: false,
        status: 400,
        error: "项目收尾门禁未通过：仍存在未关闭的收尾阻塞项，请先完成阻塞项后再结项",
        blockers,
      };
    }
    if (!input.closureSummary?.trim()) {
      return {
        ok: false,
        status: 400,
        error: "项目结项必须填写非空的结项说明（closureSummary）",
        blockers: [],
      };
    }
  }

  return { ok: true };
}

/**
 * Lifecycle financial write lock.
 * - COST_*: ENTERPRISE only allows ACTIVE projects (all other statuses 403); PERSONAL exempt.
 * - BUDGET_*: COMPLETED/ARCHIVED/CANCELLED terminal states always rejected (403);
 *   PLANNING/ACTIVE/ON_HOLD keep the existing budget lock (ENTERPRISE non-PMO only in PLANNING).
 */
export type FinancialWriteAction =
  | "COST_CREATE"
  | "COST_UPDATE"
  | "COST_DELETE"
  | "BUDGET_CREATE"
  | "BUDGET_UPDATE"
  | "BUDGET_DELETE";

export function assertProjectFinancialWritable(
  project: {
    workspaceType: "PERSONAL" | "ENTERPRISE";
    status: ProjectStatus;
    canManagePortfolio?: boolean;
  },
  action: FinancialWriteAction
): GovernanceCheckResult {
  if (action.startsWith("COST_")) {
    if (project.workspaceType === "ENTERPRISE" && project.status !== "ACTIVE") {
      return {
        ok: false,
        status: 403,
        error: `项目当前状态（${project.status}）不允许新增、修改或删除费用，仅进行中（ACTIVE）项目可写入费用`,
      };
    }
    return { ok: true };
  }

  const terminalStatuses: ProjectStatus[] = ["COMPLETED", "ARCHIVED", "CANCELLED"];
  if (terminalStatuses.includes(project.status)) {
    return {
      ok: false,
      status: 403,
      error: `项目已处于终态（${project.status}），预算科目已永久锁定，禁止新增、修改或删除预算`,
    };
  }

  if (
    project.workspaceType === "ENTERPRISE" &&
    project.status !== "PLANNING" &&
    !project.canManagePortfolio
  ) {
    return {
      ok: false,
      status: 403,
      error: "项目已进入执行阶段，预算科目已锁定，仅 PMO 及以上角色可调整预算",
    };
  }

  return { ok: true };
}

/**
 * Terminal-state write lock for WBS tasks / dependencies / deliverables.
 * COMPLETED / CANCELLED / ARCHIVED projects must go through the reopen
 * governance flow (reopenReason) before task-structure writes are allowed.
 */
export function evaluateProjectTaskWriteLock(status: ProjectStatus): GovernanceCheckResult {
  if (status === "COMPLETED" || status === "CANCELLED" || status === "ARCHIVED") {
    return {
      ok: false,
      status: 403,
      error: "项目处于终态（已完成/已终止/已归档），禁止新增或修改任务、依赖与交付物；如需调整请先重启项目",
    };
  }
  return { ok: true };
}

/**
 * Pure project-level management authorization check.
 * PERSONAL workspaces allow access; ENTERPRISE allows PMO+, project owner, or ProjectMember.role === "PM".
 */
export function evaluateProjectManageAccess(input: {
  workspaceType: "PERSONAL" | "ENTERPRISE";
  canManagePortfolio: boolean;
  canEditTask: boolean;
  userId: string;
  projectOwnerId: string | null;
  projectMemberRole?: string | null;
}): GovernanceCheckResult {
  if (input.workspaceType === "PERSONAL" || input.canManagePortfolio) {
    return { ok: true };
  }

  if (!input.canEditTask) {
    return {
      ok: false,
      status: 403,
      error: "当前只读角色无权执行项目管理操作",
    };
  }

  if (input.projectOwnerId === input.userId || input.projectMemberRole === "PM") {
    return { ok: true };
  }

  return {
    ok: false,
    status: 403,
    error: "仅该项目负责人、项目 PM 或 PMO 及以上角色可执行此管理操作",
  };
}

/**
 * Resolve initial autoScheduleDates so explicitly specified endDate values are not overwritten
 * by template rollups unless the caller explicitly requests autoScheduleDates: true.
 */
export function resolveInitialAutoScheduleDates(
  hasExplicitEndDate: boolean,
  explicitAutoScheduleDates?: boolean
): boolean {
  return explicitAutoScheduleDates !== undefined
    ? explicitAutoScheduleDates
    : !hasExplicitEndDate;
}

/**
 * Select true leaf tasks only: excludes PHASE nodes and any TASK/node that has child rows.
 * Prevents double-counting parent TASK + child TASK rows in effort, PV weights, and heatmaps.
 */
export function selectTrueLeafTasks<
  T extends { id: string; parentId?: string | null; type: string },
>(tasks: T[]): T[] {
  const parentIds = new Set(
    tasks.map((t) => t.parentId).filter((id): id is string => Boolean(id))
  );
  return tasks.filter((t) => !parentIds.has(t.id) && t.type !== "PHASE");
}

/**
 * Require an explicit override reason whenever an action breaches a Program/Portfolio budgetCap.
 */
export function evaluateBudgetCapGate(
  budgetCapWarnings: string[],
  budgetCapOverrideReason?: string | null
): BudgetCapGateResult {
  const overrideReason = budgetCapOverrideReason?.trim() || null;
  if (budgetCapWarnings.length > 0 && !overrideReason) {
    return {
      ok: false,
      status: 409,
      code: "BUDGET_CAP_EXCEEDED",
      error: "预算将超出所属项目组合/项目群预算帽，请填写特批理由后二次确认提交",
      budgetCapWarnings,
    };
  }
  return { ok: true, overrideReason };
}

/**
 * Anti-watermelon guard: disallow setting a status report overallRag to GREEN
 * when objective EVM health is CRITICAL without a non-empty override reason.
 */
export function evaluateReportRagOverride(input: {
  evmHealth: string | null | undefined;
  cpi?: number | null;
  spi?: number | null;
  healthWithPending?: string | null;
  cpiWithPending?: number | null;
  overallRag: RagStatus;
  ragOverrideReason?: string | null;
}): GovernanceCheckResult {
  const overrideReason = input.ragOverrideReason?.trim() || null;
  const criticalByApproved = input.evmHealth === "CRITICAL";
  const criticalByPending = input.healthWithPending === "CRITICAL";
  if ((criticalByApproved || criticalByPending) && input.overallRag === "GREEN" && !overrideReason) {
    const cpiText = typeof input.cpi === "number" ? input.cpi.toFixed(2) : "--";
    const spiText = typeof input.spi === "number" ? input.spi.toFixed(2) : "--";
    const pendingText =
      !criticalByApproved && criticalByPending
        ? `（含待批工时 CPI ${typeof input.cpiWithPending === "number" ? input.cpiWithPending.toFixed(2) : "--"}）`
        : "";
    return {
      ok: false,
      status: 400,
      error: `客观 EVM 绩效为严重偏差${pendingText}（CPI ${cpiText} / SPI ${spiText}），将整体健康灯设为 GREEN 必须填写偏差解释（Override Reason）`,
    };
  }
  return { ok: true };
}

/**
 * Financial closed period lock (UTC day comparison).
 * Blocks creating, updating, or deleting manual CostEntry records on or before financialClosedThrough.
 */
export function checkFinancialClosedPeriod(
  targetDate: Date,
  financialClosedThrough: Date | null | undefined
): GovernanceCheckResult {
  if (!financialClosedThrough) return { ok: true };
  const targetDay = toUtcDay(targetDate);
  const closedDay = toUtcDay(financialClosedThrough);
  if (!targetDay || !closedDay) return { ok: true };

  if (targetDay.getTime() <= closedDay.getTime()) {
    return {
      ok: false,
      status: 403,
      error: `该费用日期处于已财务关账期间（截止 ${formatUtcDayKey(closedDay)}），禁止新增、修改或删除`,
    };
  }
  return { ok: true };
}

/**
 * Determine which Portfolio/Program budget caps must be validated on project PATCH:
 * - Reactivating from ARCHIVED/CANCELLED to any active/planning/on-hold/completed state checks the effective hierarchy.
 * - Normal updates check only newly bound portfolioId/programId targets.
 */
export function resolveBudgetCapCheckTargets(input: {
  previousStatus: ProjectStatus;
  nextStatus: ProjectStatus;
  previousPortfolioId: string | null;
  previousProgramId: string | null;
  resolvedPortfolioId: string | null;
  resolvedProgramId: string | null;
}): { portfolioId: string | null; programId: string | null } | null {
  const isInactive = (status: ProjectStatus) =>
    status === "ARCHIVED" || status === "CANCELLED";

  if (isInactive(input.nextStatus)) {
    return null;
  }

  const isReactivating = isInactive(input.previousStatus) && !isInactive(input.nextStatus);

  const portfolioId = isReactivating
    ? input.resolvedPortfolioId
    : input.resolvedPortfolioId && input.resolvedPortfolioId !== input.previousPortfolioId
      ? input.resolvedPortfolioId
      : null;

  const programId = isReactivating
    ? input.resolvedProgramId
    : input.resolvedProgramId && input.resolvedProgramId !== input.previousProgramId
      ? input.resolvedProgramId
      : null;

  if (!portfolioId && !programId) {
    return null;
  }

  return { portfolioId, programId };
}
