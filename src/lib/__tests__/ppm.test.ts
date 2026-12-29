import { describe, expect, it } from "vitest";
import { computeProjectEvm } from "@/lib/evm";
import {
  computeDemandRoiPct,
  computeDemandWeightedScore,
  computePortfolioRollups,
  deriveGroupRag,
  evaluateKillCriteria,
  validateDemandTransition,
} from "@/lib/ppm";
import type {
  EvmMetricsDTO,
  PortfolioDTO,
  ProgramDTO,
  ProjectDTO,
  ProjectFinancialSummaryDTO,
  ProjectStatus,
  RagStatus,
} from "@/types/domain";

function makePortfolio(
  id: string,
  code: string,
  overrides: Partial<PortfolioDTO> = {}
): PortfolioDTO {
  return {
    id,
    workspaceId: "ws-1",
    code,
    name: `组合 ${code}`,
    description: null,
    strategicTheme: null,
    status: "ACTIVE",
    ragStatus: "GREEN",
    ownerId: null,
    fiscalYear: 2026,
    budgetCap: 1000000,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeProgram(
  id: string,
  code: string,
  portfolioId: string | null,
  overrides: Partial<ProgramDTO> = {}
): ProgramDTO {
  return {
    id,
    workspaceId: "ws-1",
    portfolioId,
    code,
    name: `项目群 ${code}`,
    description: null,
    status: "ACTIVE",
    ragStatus: "GREEN",
    managerId: null,
    budgetCap: 600000,
    startDate: null,
    endDate: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeProjectSummary(
  id: string,
  portfolioId: string | null,
  programId: string | null,
  bac: number,
  ac: number,
  progress: number,
  highRaidCount = 0,
  opts: {
    status?: ProjectStatus;
    ragStatus?: RagStatus;
    totalEstimatedHours?: number;
    criticalRaidCount?: number;
  } = {}
): ProjectFinancialSummaryDTO {
  const project: ProjectDTO = {
    id,
    workspaceId: "ws-1",
    portfolioId,
    programId,
    code: id.toUpperCase(),
    name: `项目 ${id}`,
    description: null,
    status: opts.status ?? "ACTIVE",
    ragStatus: opts.ragStatus ?? "GREEN",
    priority: "HIGH",
    ownerId: null,
    owner: null,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-21T00:00:00.000Z",
    progress,
    taskCount: 4,
    totalTaskCount: 5,
    doneTaskCount: 2,
    milestoneCount: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };

  const evm = computeProjectEvm({
    budgetLines: bac > 0 ? [{ type: "OPEX", category: "LABOR", plannedAmount: bac }] : [],
    manualCosts: ac > 0 ? [{ type: "OPEX", category: "VENDOR", amount: ac }] : [],
    approvedLaborCost: 0,
    progressPct: progress,
    startDate: "2026-12-01",
    endDate: "2026-12-21",
    asOfDate: "2026-12-11",
    isOnHold: opts.status === "ON_HOLD",
    pausedAt: opts.status === "ON_HOLD" ? "2026-12-06" : null,
  });

  const kill = evaluateKillCriteria(evm, opts.criticalRaidCount ?? 0, project.status);

  return {
    project,
    evm,
    highRaidCount,
    criticalRaidCount: opts.criticalRaidCount ?? 0,
    totalEstimatedHours: opts.totalEstimatedHours,
    isOnHold: project.status === "ON_HOLD",
    needsKillReview: kill.needsKillReview,
    killReviewReasons: kill.killReviewReasons,
  };
}

describe("ppm helpers", () => {
  it("computes weighted demand score with inverse risk and clamping", () => {
    expect(
      computeDemandWeightedScore({ strategicScore: 5, valueScore: 5, urgencyScore: 5, riskScore: 1 })
    ).toBe(100);
    expect(
      computeDemandWeightedScore({ strategicScore: 1, valueScore: 1, urgencyScore: 1, riskScore: 5 })
    ).toBe(20);
    expect(
      computeDemandWeightedScore({ strategicScore: 4, valueScore: 5, urgencyScore: 3, riskScore: 2 })
    ).toBe(82);
  });

  it("computes demand ROI percentage safely", () => {
    expect(computeDemandRoiPct(0, 100000)).toBeNull();
    expect(computeDemandRoiPct(200000, 500000)).toBe(150);
    expect(computeDemandRoiPct(200000, 150000)).toBe(-25);
  });

  it("guards all demand workflow transitions and RBAC", () => {
    expect(
      validateDemandTransition("DRAFT", "SUBMIT", { isRequester: false, canManagePortfolio: false })
    ).toMatchObject({ ok: false, httpStatus: 403 });
    expect(
      validateDemandTransition("DRAFT", "SUBMIT", { isRequester: true, canManagePortfolio: false })
    ).toEqual({ ok: true, nextStatus: "SUBMITTED" });
    expect(
      validateDemandTransition("SUBMITTED", "START_REVIEW", {
        isRequester: true,
        canManagePortfolio: false,
      })
    ).toMatchObject({ ok: false, httpStatus: 403 });
    expect(
      validateDemandTransition("SUBMITTED", "START_REVIEW", {
        isRequester: false,
        canManagePortfolio: true,
      })
    ).toEqual({ ok: true, nextStatus: "REVIEWING" });
    expect(
      validateDemandTransition("REVIEWING", "REJECT", {
        isRequester: false,
        canManagePortfolio: true,
        reviewNotes: "   ",
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });
    expect(
      validateDemandTransition("REVIEWING", "REJECT", {
        isRequester: false,
        canManagePortfolio: true,
        reviewNotes: "与现有项目重复",
      })
    ).toEqual({ ok: true, nextStatus: "REJECTED" });
    expect(
      validateDemandTransition("REVIEWING", "APPROVE", {
        isRequester: false,
        canManagePortfolio: true,
      })
    ).toEqual({ ok: true, nextStatus: "APPROVED" });
    expect(
      validateDemandTransition("SUBMITTED", "CONVERT", {
        isRequester: false,
        canManagePortfolio: true,
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });
    expect(
      validateDemandTransition("APPROVED", "CONVERT", {
        isRequester: false,
        canManagePortfolio: true,
        alreadyConverted: true,
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });
    expect(
      validateDemandTransition("APPROVED", "CONVERT", {
        isRequester: false,
        canManagePortfolio: true,
      })
    ).toEqual({ ok: true, nextStatus: "CONVERTED" });
  });

  it("evaluates stop-loss kill criteria only for ACTIVE and ON_HOLD projects", () => {
    const badCpiEvm = computeProjectEvm({
      budgetLines: [{ type: "OPEX", category: "VENDOR", plannedAmount: 100000 }],
      manualCosts: [{ type: "OPEX", category: "VENDOR", amount: 80000 }],
      approvedLaborCost: 0,
      progressPct: 30, // EV=30k, AC=80k -> CPI=0.375
      startDate: "2026-12-01",
      endDate: "2026-12-21",
      asOfDate: "2026-12-11", // PV=50k -> SPI=0.6
    });

    const activeKill = evaluateKillCriteria(badCpiEvm, 1, "ACTIVE");
    expect(activeKill.needsKillReview).toBe(true);
    expect(activeKill.killReviewReasons.length).toBe(3);

    const cancelledKill = evaluateKillCriteria(badCpiEvm, 2, "CANCELLED");
    expect(cancelledKill.needsKillReview).toBe(false);
    expect(cancelledKill.killReviewReasons).toEqual([]);
  });

  it("rolls up 3-tier totals excluding ARCHIVED/CANCELLED, weights progress by BAC/hours, derives RAG and checks budget caps", () => {
    const ptf = makePortfolio("ptf-1", "PTF-1", {
      budgetCap: 500000,
      ragStatus: "GREEN",
      ragOverrideReason: "委员会已批准短期冲刺计划",
    });
    const prg = makeProgram("prg-1", "PRG-1", "ptf-1", { budgetCap: 450000 });
    const hoursOnlyPtf = makePortfolio("ptf-2", "PTF-2", { budgetCap: 0 });
    const unattachedPrg = makeProgram("prg-orphan", "PRG-ORPHAN", null);

    const projectFinancials = [
      // Linked to BOTH portfolio AND program inside it -> must count ONCE
      makeProjectSummary("prj-1", "ptf-1", "prg-1", 400000, 200000, 50, 2),
      // Direct portfolio project (RED child + pushes portfolio BAC 600k > cap 500k)
      makeProjectSummary("prj-2", "ptf-1", null, 200000, 100000, 100, 1, { ragStatus: "RED" }),
      // Excluded ARCHIVED and CANCELLED projects
      makeProjectSummary("prj-arch", "ptf-1", "prg-1", 999999, 500000, 10, 5, {
        status: "ARCHIVED",
      }),
      makeProjectSummary("prj-canc", "ptf-1", null, 888888, 400000, 5, 3, {
        status: "CANCELLED",
      }),
      // ON_HOLD project under unattached program -> must still appear in executive rollup
      makeProjectSummary("prj-3", null, "prg-orphan", 100000, 50000, 0, 0, {
        status: "ON_HOLD",
      }),
      // Zero-BAC projects weighted by totalEstimatedHours: (100*80 + 0*20) / 100 = 80%
      makeProjectSummary("prj-h1", "ptf-2", null, 0, 0, 100, 0, { totalEstimatedHours: 80 }),
      makeProjectSummary("prj-h2", "ptf-2", null, 0, 0, 0, 0, { totalEstimatedHours: 20 }),
    ];

    const summary = computePortfolioRollups(
      [ptf, hoursOnlyPtf],
      [prg, unattachedPrg],
      projectFinancials,
      3
    );

    expect(summary.portfolioCount).toBe(2);
    expect(summary.projectCount).toBe(5);
    expect(summary.excludedProjectCount).toBe(2);
    expect(summary.onHoldProjectCount).toBe(1);
    expect(summary.totalBac).toBe(700000);
    expect(summary.totalAc).toBe(350000);
    // BAC-weighted across active/planning/on-hold projects (excluding ARCHIVED/CANCELLED & 0-BAC):
    // (50*400k + 100*200k + 0*100k) / 700k = 57.14 -> 57
    expect(summary.avgProgress).toBe(57);
    expect(summary.pendingDemandCount).toBe(3);
    expect(summary.highRaidCount).toBe(3);

    const ptfRoll = summary.portfolios[0];
    expect(ptfRoll.projectCount).toBe(2);
    expect(ptfRoll.bac).toBe(600000);
    // BAC-weighted progress: (50*400k + 100*200k) / 600k = 66.67 -> 67
    expect(ptfRoll.avgProgress).toBe(67);
    expect(ptfRoll.budgetCapUsagePct).toBe(120);
    expect(ptfRoll.isOverBudgetCap).toBe(true);
    expect(ptfRoll.derivedRagStatus).toBe("RED");
    expect(ptfRoll.effectiveRagStatus).toBe("GREEN");
    expect(ptfRoll.ragOverridden).toBe(true);

    // Zero-BAC portfolio falls back to estimated hours weighting
    expect(summary.portfolios[1].avgProgress).toBe(80);

    // Project under unattached program stays visible in unassignedProjects
    expect(summary.unassignedProjects).toHaveLength(1);
    expect(summary.unassignedProjects[0].project.id).toBe("prj-3");

    // Direct deriveGroupRag check
    expect(deriveGroupRag([makeProjectSummary("g", null, null, 100, 50, 50)], 1.0, 0.9)).toBe("AMBER");
  });
});

describe("v1.2-4 kill criteria pending labor signal", () => {
  it("flags pending labor CPI when approved CPI is still above threshold", () => {
    const evm = {
      ac: 80000,
      acWithPending: 130000,
      cpi: 0.8,
      cpiWithPending: 0.615,
      pendingLaborCost: 50000,
      pv: 100000,
      spi: 1,
      health: "WATCH",
      healthWithPending: "CRITICAL",
    } as EvmMetricsDTO;
    const result = evaluateKillCriteria(evm, 0, "ACTIVE");
    expect(result.needsKillReview).toBe(true);
    expect(result.killReviewReasons.some((reason) => reason.includes("待批"))).toBe(true);

    const alreadyCritical = evaluateKillCriteria(
      { ...evm, ac: 80000, cpi: 0.7, acWithPending: 130000, cpiWithPending: 0.615 },
      0,
      "ACTIVE"
    );
    expect(alreadyCritical.killReviewReasons).toHaveLength(1);
  });
});
