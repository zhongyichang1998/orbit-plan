import type { BaselineBudgetSnapshotDTO, DemandRequestDTO, ExecutiveSummaryDTO, StatusReportDTO } from "@/types/domain";

type ReviewerScoreFields = Pick<DemandRequestDTO, "reviewerStrategicScore" | "reviewerValueScore" | "reviewerUrgencyScore" | "reviewerRiskScore" | "reviewerWeightedScore">;
type BaselineBudgetFields = { bacSnapshot?: number | null; budgetSnapshots?: BaselineBudgetSnapshotDTO[] };
type StatusReportCostFields = Pick<StatusReportDTO, "approvedLaborCostSnapshot" | "pendingLaborCostSnapshot" | "cpiWithPendingSnapshot">;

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

/** 非项目管理者隐藏周报成本/待批 CPI 快照（API 与 SSR 共用同一真相）。 */
export function redactStatusReportForNonManager<T extends StatusReportCostFields>(report: T): T {
  return {
    ...report,
    approvedLaborCostSnapshot: null,
    pendingLaborCostSnapshot: null,
    cpiWithPendingSnapshot: null,
  };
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
