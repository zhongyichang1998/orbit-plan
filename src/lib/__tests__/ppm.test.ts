import { describe, expect, it } from "vitest";
import { computeProjectEvm } from "@/lib/evm";
import {
  computeDemandRoiPct,
  computeDemandWeightedScore,
  computePortfolioRollups,
  validateDemandTransition,
} from "@/lib/ppm";
import type { PortfolioDTO, ProgramDTO, ProjectDTO, ProjectFinancialSummaryDTO } from "@/types/domain";

function makePortfolio(id: string, code: string): PortfolioDTO {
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
  };
}

function makeProgram(id: string, code: string, portfolioId: string | null): ProgramDTO {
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
  };
}

function makeProjectSummary(
  id: string,
  portfolioId: string | null,
  programId: string | null,
  bac: number,
  ac: number,
  progress: number,
  highRaidCount = 0
): ProjectFinancialSummaryDTO {
  const project: ProjectDTO = {
    id,
    workspaceId: "ws-1",
    portfolioId,
    programId,
    code: id.toUpperCase(),
    name: `项目 ${id}`,
    description: null,
    status: "ACTIVE",
    ragStatus: "GREEN",
    priority: "HIGH",
    ownerId: null,
    owner: null,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-21T00:00:00.000Z",
    progress,
    taskCount: 4,
    doneTaskCount: 2,
    milestoneCount: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };

  const evm = computeProjectEvm({
    budgetLines: [{ type: "OPEX", category: "LABOR", plannedAmount: bac }],
    manualCosts: [{ type: "OPEX", category: "VENDOR", amount: ac }],
    approvedLaborCost: 0,
    progressPct: progress,
    startDate: "2026-12-01",
    endDate: "2026-12-21",
    asOfDate: "2026-12-11",
  });

  return { project, evm, highRaidCount };
}

describe("ppm helpers", () => {
  it("computes weighted demand score with inverse risk and clamping", () => {
    // All best: 5,5,5,risk=1 -> (5*0.35 + 5*0.3 + 5*0.2 + 5*0.15) / 5 * 100 = 100
    expect(
      computeDemandWeightedScore({ strategicScore: 5, valueScore: 5, urgencyScore: 5, riskScore: 1 })
    ).toBe(100);

    // Clamping + worst: 9->5, 0->1, ...
    expect(
      computeDemandWeightedScore({ strategicScore: 1, valueScore: 1, urgencyScore: 1, riskScore: 5 })
    ).toBe(20);

    // Mixed: (4*0.35 + 5*0.3 + 3*0.2 + (6-2)*0.15) / 5 * 100 = (1.4+1.5+0.6+0.6)/5*100 = 82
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

  it("rolls up 3-tier Portfolio -> Program -> Project totals without double counting", () => {
    const ptf = makePortfolio("ptf-1", "PTF-1");
    const prg = makeProgram("prg-1", "PRG-1", "ptf-1");

    const projectFinancials = [
      // Linked to BOTH portfolio AND program inside it -> must count ONCE
      makeProjectSummary("prj-1", "ptf-1", "prg-1", 400000, 200000, 50, 2),
      // Direct portfolio project (no program)
      makeProjectSummary("prj-2", "ptf-1", null, 200000, 100000, 100, 1),
      // Unassigned project
      makeProjectSummary("prj-3", null, null, 100000, 50000, 0, 0),
    ];

    const summary = computePortfolioRollups([ptf], [prg], projectFinancials, 3);

    expect(summary.portfolioCount).toBe(1);
    expect(summary.programCount).toBe(1);
    expect(summary.projectCount).toBe(3);
    expect(summary.totalBac).toBe(700000);
    expect(summary.totalAc).toBe(350000);
    expect(summary.pendingDemandCount).toBe(3);
    expect(summary.highRaidCount).toBe(3);

    const ptfRoll = summary.portfolios[0];
    expect(ptfRoll.projectCount).toBe(2);
    expect(ptfRoll.bac).toBe(600000); // 400k + 200k (NOT 1000k!)
    expect(ptfRoll.ac).toBe(300000);
    expect(ptfRoll.programs[0].bac).toBe(400000);
    expect(ptfRoll.directProjects).toHaveLength(1);
    expect(ptfRoll.highRaidCount).toBe(3);

    expect(summary.unassignedProjects).toHaveLength(1);
    expect(summary.unassignedProjects[0].project.id).toBe("prj-3");
  });
});
