import type {
  DemandRequestDTO, DemandStatus, EvmHealth, ExecutiveSummaryDTO,
  PortfolioRollupDTO, ProjectFinancialSummaryDTO, WorkspaceRole,
} from "@/types/domain";

export type DashboardPerspective = "investor" | "pmo" | "pm" | "member";

const PERSPECTIVES_BY_ROLE: Record<WorkspaceRole, DashboardPerspective[]> = {
  OWNER: ["investor", "pmo", "pm"],
  ADMIN: ["investor", "pmo", "pm"],
  PMO: ["pmo", "investor", "pm"],
  PROJECT_MANAGER: ["pm"],
  MEMBER: ["member"],
  VIEWER: ["member"],
};

export function resolveDefaultDashboardPerspective(role: WorkspaceRole): DashboardPerspective {
  return PERSPECTIVES_BY_ROLE[role]?.[0] ?? "member";
}

export function getAvailableDashboardPerspectives(role: WorkspaceRole): DashboardPerspective[] {
  return [...(PERSPECTIVES_BY_ROLE[role] ?? ["member"])];
}

export const KILL_CPI_THRESHOLD = 0.75;
const PENDING_DEMAND_STATUSES: DemandStatus[] = ["SUBMITTED", "REVIEWING"];
const EXCLUDED_PROJECT_STATUSES = new Set(["ARCHIVED", "CANCELLED"]);

function isActiveFinancial(pf: ProjectFinancialSummaryDTO): boolean {
  return !EXCLUDED_PROJECT_STATUSES.has(pf.project.status);
}

function effectiveCpiWithPending(pf: ProjectFinancialSummaryDTO): number {
  return pf.evm.cpiWithPending ?? pf.evm.cpi;
}

function isCritical(pf: ProjectFinancialSummaryDTO): boolean {
  return effectiveCpiWithPending(pf) < KILL_CPI_THRESHOLD || pf.evm.health === "CRITICAL" || pf.evm.healthWithPending === "CRITICAL";
}

function isInFlight(pf: ProjectFinancialSummaryDTO): boolean {
  return pf.project.status === "ACTIVE" || pf.project.status === "ON_HOLD";
}

function isKillReviewCandidate(pf: ProjectFinancialSummaryDTO): boolean {
  return Boolean(pf.needsKillReview) || isCritical(pf);
}

export interface InvestorKillListItem {
  projectId: string; code: string; name: string; cpiWithPending: number;
  health: EvmHealth; healthWithPending?: EvmHealth; reasons: string[];
}

export interface InvestorDecisionSummary {
  pendingDemandCount: number; pendingDemandBudget: number; totalBac: number; totalAc: number;
  totalAcWithPending: number; pendingAcDelta: number; overallCpi: number;
  overallHealth: EvmHealth; killList: InvestorKillListItem[];
}

export function isPendingDemandStatus(status: DemandStatus): boolean {
  return PENDING_DEMAND_STATUSES.includes(status);
}

export function summarizeInvestorDecisions(input: {
  pendingDemands: Array<Pick<DemandRequestDTO, "status" | "estimatedBudget">>;
  summary: Pick<ExecutiveSummaryDTO, "totalBac" | "totalAc" | "overallCpi" | "overallHealth"> & { pendingDemandCount?: number };
  projectFinancials: ProjectFinancialSummaryDTO[];
  pendingDemandBudgetTotal?: number;
}): InvestorDecisionSummary {
  const pending = input.pendingDemands.filter((d) => isPendingDemandStatus(d.status));
  const active = input.projectFinancials.filter(isActiveFinancial);
  const totalAcWithPending = active.reduce((sum, pf) => sum + (pf.evm.acWithPending ?? pf.evm.ac), 0);
  const killList: InvestorKillListItem[] = active.filter((pf) => isInFlight(pf) && isKillReviewCandidate(pf)).map((pf) => {
    const cpiWithPending = effectiveCpiWithPending(pf);
    const reasons: string[] = [...(pf.killReviewReasons ?? [])];
    if (cpiWithPending < KILL_CPI_THRESHOLD) reasons.push(`含待批 CPI ${cpiWithPending.toFixed(2)} < ${KILL_CPI_THRESHOLD}`);
    if (pf.evm.health === "CRITICAL" || pf.evm.healthWithPending === "CRITICAL") reasons.push("健康度严重偏差");
    return {
      projectId: pf.project.id, code: pf.project.code, name: pf.project.name, cpiWithPending,
      health: pf.evm.health, healthWithPending: pf.evm.healthWithPending, reasons,
    };
  }).sort((a, b) => a.cpiWithPending - b.cpiWithPending);

  return {
    pendingDemandCount: input.summary.pendingDemandCount ?? pending.length,
    pendingDemandBudget: input.pendingDemandBudgetTotal ?? pending.reduce((sum, d) => sum + Math.max(0, d.estimatedBudget ?? 0), 0),
    totalBac: input.summary.totalBac,
    totalAc: input.summary.totalAc,
    totalAcWithPending,
    pendingAcDelta: Math.max(0, totalAcWithPending - input.summary.totalAc),
    overallCpi: input.summary.overallCpi,
    overallHealth: input.summary.overallHealth,
    killList,
  };
}

export interface PmoRiskSummary {
  pendingChangeCount: number;
  missingEstimateProjects: Array<{ projectId: string; code: string; name: string; unestimatedLeafCount: number }>;
  missingBaselineProjects: Array<{ projectId: string; code: string; name: string }>;
  overBudgetPortfolios: Array<{ portfolioId: string; code: string; name: string; budgetCapUsagePct: number | null }>;
  criticalProjects: Array<{ projectId: string; code: string; name: string; cpiWithPending: number; health: EvmHealth }>;
}

export function summarizePmoRedlines(input: {
  pendingChangeCount: number;
  projectFinancials: ProjectFinancialSummaryDTO[];
  portfolios: PortfolioRollupDTO[];
}): PmoRiskSummary {
  const active = input.projectFinancials.filter(isActiveFinancial);
  return {
    pendingChangeCount: input.pendingChangeCount,
    missingEstimateProjects: active
      .filter((pf) => (pf.evm.unestimatedLeafCount ?? 0) > 0)
      .map((pf) => ({ projectId: pf.project.id, code: pf.project.code, name: pf.project.name, unestimatedLeafCount: pf.evm.unestimatedLeafCount ?? 0 })),
    missingBaselineProjects: active
      .filter((pf) => pf.evm.baselineBac == null)
      .map((pf) => ({ projectId: pf.project.id, code: pf.project.code, name: pf.project.name })),
    overBudgetPortfolios: input.portfolios
      .filter((rollup) => rollup.isOverBudgetCap)
      .map((rollup) => ({
        portfolioId: rollup.portfolio.id, code: rollup.portfolio.code, name: rollup.portfolio.name,
        budgetCapUsagePct: rollup.budgetCapUsagePct ?? null,
      })),
    criticalProjects: active.filter(isCritical).map((pf) => ({
      projectId: pf.project.id, code: pf.project.code, name: pf.project.name,
      cpiWithPending: effectiveCpiWithPending(pf), health: pf.evm.health,
    })),
  };
}
