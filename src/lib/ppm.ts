import type {
  DemandAction,
  DemandStatus,
  ExecutiveSummaryDTO,
  PortfolioDTO,
  PortfolioRollupDTO,
  ProgramDTO,
  ProgramRollupDTO,
  ProjectFinancialSummaryDTO,
  RagStatus,
} from "@/types/domain";
import { classifyEvmHealth } from "@/lib/evm";

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundRatio(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clampScore(score: number): number {
  if (!Number.isFinite(score)) return 3;
  return Math.max(1, Math.min(5, Math.round(score)));
}

/**
 * Compute weighted demand priority score (0..100).
 * Weights: strategic 35%, value 30%, urgency 20%, inverted risk (6 - risk) 15%.
 */
export function computeDemandWeightedScore(scores: {
  strategicScore: number;
  valueScore: number;
  urgencyScore: number;
  riskScore: number;
}): number {
  const s = clampScore(scores.strategicScore);
  const v = clampScore(scores.valueScore);
  const u = clampScore(scores.urgencyScore);
  const invRisk = 6 - clampScore(scores.riskScore);
  const weighted1to5 = s * 0.35 + v * 0.3 + u * 0.2 + invRisk * 0.15;
  return round1((weighted1to5 / 5) * 100);
}

/**
 * Compute ROI percentage ((benefit - budget) / budget * 100). Returns null if budget <= 0.
 */
export function computeDemandRoiPct(
  estimatedBudget: number,
  expectedBenefit: number
): number | null {
  if (!Number.isFinite(estimatedBudget) || estimatedBudget <= 0) return null;
  const benefit = Number.isFinite(expectedBenefit) ? expectedBenefit : 0;
  return Math.round(((benefit - estimatedBudget) / estimatedBudget) * 100);
}

export type DemandTransitionResult =
  | { ok: true; nextStatus: DemandStatus }
  | { ok: false; error: string; httpStatus: number };

/**
 * Guard demand intake state machine transitions with ownership and PMO RBAC checks.
 */
export function validateDemandTransition(
  currentStatus: DemandStatus,
  action: DemandAction,
  ctx: {
    isRequester: boolean;
    canManagePortfolio: boolean;
    reviewNotes?: string | null;
    alreadyConverted?: boolean;
  }
): DemandTransitionResult {
  if (action === "SUBMIT") {
    if (!ctx.isRequester && !ctx.canManagePortfolio) {
      return { ok: false, error: "仅需求发起人或 PMO 及以上角色可提交评审", httpStatus: 403 };
    }
    if (currentStatus !== "DRAFT" && currentStatus !== "REJECTED") {
      return { ok: false, error: "仅草稿或已驳回的需求可提交评审", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "SUBMITTED" };
  }

  if (action === "START_REVIEW") {
    if (!ctx.canManagePortfolio) {
      return { ok: false, error: "仅 PMO 及以上角色可发起立项评审", httpStatus: 403 };
    }
    if (currentStatus !== "SUBMITTED") {
      return { ok: false, error: "仅待评审状态的需求可进入评审中", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "REVIEWING" };
  }

  if (action === "APPROVE") {
    if (!ctx.canManagePortfolio) {
      return { ok: false, error: "仅 PMO 及以上角色可批准立项需求", httpStatus: 403 };
    }
    if (currentStatus !== "SUBMITTED" && currentStatus !== "REVIEWING") {
      return { ok: false, error: "仅待评审或评审中的需求可执行批准", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "APPROVED" };
  }

  if (action === "REJECT") {
    if (!ctx.canManagePortfolio) {
      return { ok: false, error: "仅 PMO 及以上角色可驳回立项需求", httpStatus: 403 };
    }
    if (currentStatus !== "SUBMITTED" && currentStatus !== "REVIEWING") {
      return { ok: false, error: "仅待评审或评审中的需求可执行驳回", httpStatus: 400 };
    }
    if (!ctx.reviewNotes || !ctx.reviewNotes.trim()) {
      return { ok: false, error: "驳回需求必须填写评审意见", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "REJECTED" };
  }

  if (action === "CONVERT") {
    if (!ctx.canManagePortfolio) {
      return { ok: false, error: "仅 PMO 及以上角色可将需求转为正式项目", httpStatus: 403 };
    }
    if (ctx.alreadyConverted || currentStatus === "CONVERTED") {
      return { ok: false, error: "该需求已转化为项目，请勿重复立项", httpStatus: 400 };
    }
    if (currentStatus !== "APPROVED") {
      return { ok: false, error: "仅已批准的需求才可转化为正式项目", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "CONVERTED" };
  }

  return { ok: false, error: "不支持的需求动作", httpStatus: 400 };
}

function aggregateMetrics(items: ProjectFinancialSummaryDTO[]) {
  const unique = new Map<string, ProjectFinancialSummaryDTO>();
  for (const item of items) {
    unique.set(item.project.id, item);
  }
  const list = Array.from(unique.values());
  let bac = 0;
  let pv = 0;
  let ev = 0;
  let ac = 0;
  let capexPlanned = 0;
  let opexPlanned = 0;
  let capexActual = 0;
  let opexActual = 0;
  let progressSum = 0;
  let highRaidCount = 0;

  for (const item of list) {
    bac += item.evm.bac;
    pv += item.evm.pv;
    ev += item.evm.ev;
    ac += item.evm.ac;
    capexPlanned += item.evm.capexPlanned;
    opexPlanned += item.evm.opexPlanned;
    capexActual += item.evm.capexActual;
    opexActual += item.evm.opexActual;
    progressSum += item.project.progress;
    highRaidCount += item.highRaidCount;
  }

  const cpi = ac === 0 ? 1 : roundRatio(ev / ac);
  const spi = pv === 0 ? 1 : roundRatio(ev / pv);

  return {
    projectCount: list.length,
    avgProgress: list.length > 0 ? Math.round(progressSum / list.length) : 0,
    bac: round2(bac),
    pv: round2(pv),
    ev: round2(ev),
    ac: round2(ac),
    cpi,
    spi,
    health: classifyEvmHealth(cpi, spi),
    capexPlanned: round2(capexPlanned),
    opexPlanned: round2(opexPlanned),
    capexActual: round2(capexActual),
    opexActual: round2(opexActual),
    highRaidCount,
  };
}

/**
 * Roll up Project financials into Program -> Portfolio -> ExecutiveSummary.
 * Deduplicates projects by project.id inside each portfolio so projects attached
 * to both a program and its parent portfolio are never double-counted.
 */
export function computePortfolioRollups(
  portfolios: PortfolioDTO[],
  programs: ProgramDTO[],
  projectFinancials: ProjectFinancialSummaryDTO[],
  pendingDemandCount: number,
  totalHighRaidCount?: number
): ExecutiveSummaryDTO {
  const programById = new Map(programs.map((p) => [p.id, p]));
  const programsByPortfolioId = new Map<string, ProgramDTO[]>();

  for (const prog of programs) {
    if (!prog.portfolioId) continue;
    const list = programsByPortfolioId.get(prog.portfolioId) ?? [];
    list.push(prog);
    programsByPortfolioId.set(prog.portfolioId, list);
  }

  const projectsByProgramId = new Map<string, ProjectFinancialSummaryDTO[]>();
  const directByPortfolioId = new Map<string, ProjectFinancialSummaryDTO[]>();
  const unassignedProjects: ProjectFinancialSummaryDTO[] = [];

  for (const pf of projectFinancials) {
    const progId = pf.project.programId ?? null;
    const portId = pf.project.portfolioId ?? null;
    const linkedProgram = progId ? programById.get(progId) : undefined;

    if (linkedProgram) {
      const list = projectsByProgramId.get(linkedProgram.id) ?? [];
      list.push(pf);
      projectsByProgramId.set(linkedProgram.id, list);
      continue;
    }

    if (portId) {
      const list = directByPortfolioId.get(portId) ?? [];
      list.push(pf);
      directByPortfolioId.set(portId, list);
      continue;
    }

    unassignedProjects.push(pf);
  }

  const portfolioRollups: PortfolioRollupDTO[] = portfolios.map((portfolio) => {
    const childPrograms = programsByPortfolioId.get(portfolio.id) ?? [];
    const programRollups: ProgramRollupDTO[] = childPrograms.map((program) => {
      const progProjects = projectsByProgramId.get(program.id) ?? [];
      const agg = aggregateMetrics(progProjects);
      return {
        program,
        ...agg,
        projects: progProjects,
      };
    });

    const directProjects = directByPortfolioId.get(portfolio.id) ?? [];
    const allPortfolioProjects = [
      ...programRollups.flatMap((r) => r.projects),
      ...directProjects,
    ];
    const portfolioAgg = aggregateMetrics(allPortfolioProjects);

    return {
      portfolio,
      programCount: childPrograms.length,
      ...portfolioAgg,
      programs: programRollups,
      directProjects,
    };
  });

  // Also keep projects belonging to orphan programs (no portfolioId) in unassignedProjects
  for (const prog of programs) {
    if (prog.portfolioId && portfolios.some((pt) => pt.id === prog.portfolioId)) continue;
    const orphanProjects = projectsByProgramId.get(prog.id) ?? [];
    for (const op of orphanProjects) {
      unassignedProjects.push(op);
    }
  }

  const grand = aggregateMetrics(projectFinancials);
  const ragCounts: Record<RagStatus, number> = { GREEN: 0, AMBER: 0, RED: 0 };
  let activeProjectCount = 0;

  for (const pf of projectFinancials) {
    ragCounts[pf.project.ragStatus] += 1;
    if (pf.project.status === "ACTIVE") activeProjectCount += 1;
  }

  return {
    portfolioCount: portfolios.length,
    programCount: programs.length,
    projectCount: projectFinancials.length,
    activeProjectCount,
    totalBac: grand.bac,
    totalPv: grand.pv,
    totalEv: grand.ev,
    totalAc: grand.ac,
    overallCpi: grand.cpi,
    overallSpi: grand.spi,
    overallHealth: grand.health,
    capexPlanned: grand.capexPlanned,
    opexPlanned: grand.opexPlanned,
    capexActual: grand.capexActual,
    opexActual: grand.opexActual,
    ragCounts,
    pendingDemandCount,
    highRaidCount: totalHighRaidCount ?? grand.highRaidCount,
    portfolios: portfolioRollups,
    unassignedProjects,
  };
}
