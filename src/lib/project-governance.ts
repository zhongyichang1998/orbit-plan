import type { ProjectStatus, RagStatus } from "@/types/domain";
import { formatUtcDayKey, toUtcDay } from "@/lib/work-calendar";

export type GovernanceCheckResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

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
 * Guard project status transitions against demand-intake bypasses (e.g. PLANNING -> ON_HOLD -> ACTIVE)
 * and budget-lock rollbacks (e.g. ACTIVE/ON_HOLD -> PLANNING).
 */
export function validateProjectStatusTransition(input: {
  workspaceType: "PERSONAL" | "ENTERPRISE";
  enforceDemandIntake: boolean;
  canManagePortfolio: boolean;
  currentStatus: ProjectStatus;
  nextStatus: ProjectStatus;
  hasSourceDemand: boolean;
}): GovernanceCheckResult {
  if (input.currentStatus === input.nextStatus) {
    return { ok: true };
  }

  if (input.workspaceType === "PERSONAL" || input.canManagePortfolio) {
    return { ok: true };
  }

  if (
    input.nextStatus === "ACTIVE" &&
    input.currentStatus !== "ACTIVE" &&
    !input.hasSourceDemand &&
    input.enforceDemandIntake
  ) {
    return {
      ok: false,
      status: 403,
      error:
        "已启用立项需求门禁，非 PMO 角色不可将未关联已批准需求的项目切换为「进行中（ACTIVE）」",
    };
  }

  if (input.currentStatus !== "PLANNING" && input.nextStatus === "PLANNING") {
    return {
      ok: false,
      status: 403,
      error: "项目离开规划阶段后不可由非 PMO 角色退回「规划中（PLANNING）」，以防止绕过预算锁",
    };
  }

  if (input.nextStatus === "CANCELLED" && input.currentStatus !== "CANCELLED") {
    return {
      ok: false,
      status: 403,
      error: "仅 PMO 及以上角色可执行项目止损终止操作",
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
  overallRag: RagStatus;
  ragOverrideReason?: string | null;
}): GovernanceCheckResult {
  const overrideReason = input.ragOverrideReason?.trim() || null;
  if (input.evmHealth === "CRITICAL" && input.overallRag === "GREEN" && !overrideReason) {
    const cpiText = typeof input.cpi === "number" ? input.cpi.toFixed(2) : "--";
    const spiText = typeof input.spi === "number" ? input.spi.toFixed(2) : "--";
    return {
      ok: false,
      status: 400,
      error: `客观 EVM 绩效为严重偏差（CPI ${cpiText} / SPI ${spiText}），将整体健康灯设为 GREEN 必须填写偏差解释（Override Reason）`,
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
