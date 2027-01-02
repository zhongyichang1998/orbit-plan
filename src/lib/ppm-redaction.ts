import type { BaselineBudgetSnapshotDTO, DemandRequestDTO, EvmMetricsDTO, ExecutiveSummaryDTO } from "@/types/domain";
import type { ProjectFinanceBundle } from "@/lib/project-finance";

type ReviewerScoreFields = Pick<DemandRequestDTO, "reviewerStrategicScore" | "reviewerValueScore" | "reviewerUrgencyScore" | "reviewerRiskScore" | "reviewerWeightedScore">;
type BaselineBudgetFields = { bacSnapshot?: number | null; budgetSnapshots?: BaselineBudgetSnapshotDTO[] };

/** 非 PMO 视图脱敏需求评审校准分（API 与 SSR 共用同一真相）。 */
export function redactDemandForNonPmo<T extends ReviewerScoreFields>(demand: T): T {
  return {
    ...demand,
    reviewerStrategicScore: null, reviewerValueScore: null, reviewerUrgencyScore: null,
    reviewerRiskScore: null, reviewerWeightedScore: null,
  };
}

/** 非项目管理者隐藏冻结基线预算（API 与 SSR 共用同一真相）。 */
export function redactBaselineBudgetForNonManager<T extends BaselineBudgetFields>(baseline: T): T {
  return { ...baseline, bacSnapshot: null, budgetSnapshots: [] };
}

export function createEmptyExecutiveSummary(): ExecutiveSummaryDTO {
  return {
    portfolioCount: 0, programCount: 0, projectCount: 0, activeProjectCount: 0, avgProgress: 0,
    onHoldProjectCount: 0, excludedProjectCount: 0, killReviewCount: 0,
    totalBac: 0, totalPv: 0, totalEv: 0, totalAc: 0, overallCpi: 0, overallSpi: 0, overallHealth: "HEALTHY",
    capexPlanned: 0, opexPlanned: 0, capexActual: 0, opexActual: 0,
    ragCounts: { GREEN: 0, AMBER: 0, RED: 0 }, pendingDemandCount: 0, highRaidCount: 0,
    portfolios: [], unassignedProjects: [],
  };
}

function createZeroEvmMetrics(): EvmMetricsDTO {
  return {
    bac: 0, capexPlanned: 0, opexPlanned: 0, capexActual: 0, opexActual: 0,
    approvedLaborCost: 0, pendingLaborCost: 0, manualCostTotal: 0, schedulePlannedPct: 0,
    pv: 0, ev: 0, ac: 0, cv: 0, sv: 0, cpi: 0, spi: 0, eac: 0, etc: 0, vac: 0, tcpi: null,
    budgetBurnPct: 0, health: "HEALTHY", byCategory: [],
  };
}

export function createRedactedFinanceBundle(): ProjectFinanceBundle {
  return { budgetLines: [], costEntries: [], evmSnapshots: [], evm: createZeroEvmMetrics() };
}
