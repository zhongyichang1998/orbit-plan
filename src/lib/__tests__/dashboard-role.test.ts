import { describe, expect, it } from "vitest";
import {
  getAvailableDashboardPerspectives,
  resolveDefaultDashboardPerspective,
  summarizeInvestorDecisions,
  summarizePmoRedlines,
  type PmoRiskSummary,
} from "@/lib/dashboard-role";
import type {
  DemandRequestDTO,
  PortfolioRollupDTO,
  ProjectFinancialSummaryDTO,
  WorkspaceRole,
} from "@/types/domain";

function makeFinancial(input: {
  id: string;
  status?: string;
  ac?: number;
  acWithPending?: number;
  cpi?: number;
  cpiWithPending?: number;
  health?: "HEALTHY" | "WATCH" | "CRITICAL";
  healthWithPending?: "HEALTHY" | "WATCH" | "CRITICAL";
  unestimatedLeafCount?: number;
  baselineBac?: number | null;
}): ProjectFinancialSummaryDTO {
  return {
    project: {
      id: input.id,
      code: `PRJ-${input.id}`,
      name: `项目 ${input.id}`,
      status: input.status ?? "ACTIVE",
    },
    evm: {
      ac: input.ac ?? 100,
      acWithPending: input.acWithPending,
      cpi: input.cpi ?? 1,
      cpiWithPending: input.cpiWithPending,
      health: input.health ?? "HEALTHY",
      healthWithPending: input.healthWithPending,
      unestimatedLeafCount: input.unestimatedLeafCount ?? 0,
      baselineBac: input.baselineBac === undefined ? 1000 : input.baselineBac,
    },
    highRaidCount: 0,
  } as unknown as ProjectFinancialSummaryDTO;
}

function makeDemand(
  status: DemandRequestDTO["status"],
  estimatedBudget: number
): Pick<DemandRequestDTO, "status" | "estimatedBudget"> {
  return { status, estimatedBudget };
}

const baseSummary = {
  totalBac: 1000,
  totalAc: 500,
  overallCpi: 0.92,
  overallHealth: "WATCH" as const,
};

describe("v1.3-3 角色工作台视角解析", () => {
  it("默认视角按角色映射：OWNER/ADMIN→investor、PMO→pmo、PM→pm、MEMBER/VIEWER→member", () => {
    const expected: Record<WorkspaceRole, ReturnType<typeof resolveDefaultDashboardPerspective>> = {
      OWNER: "investor",
      ADMIN: "investor",
      PMO: "pmo",
      PROJECT_MANAGER: "pm",
      MEMBER: "member",
      VIEWER: "member",
    };
    for (const [role, perspective] of Object.entries(expected) as Array<[WorkspaceRole, typeof expected.OWNER]>) {
      expect(resolveDefaultDashboardPerspective(role)).toBe(perspective);
    }
  });

  it("允许切换视角边界：高权限三角色互切，PM 与 MEMBER/VIEWER 不可越权切换", () => {
    expect(getAvailableDashboardPerspectives("OWNER")).toEqual(["investor", "pmo", "pm"]);
    expect(getAvailableDashboardPerspectives("ADMIN")).toEqual(["investor", "pmo", "pm"]);
    expect(getAvailableDashboardPerspectives("PMO")).toEqual(["pmo", "investor", "pm"]);
    expect(getAvailableDashboardPerspectives("PROJECT_MANAGER")).toEqual(["pm"]);
    expect(getAvailableDashboardPerspectives("MEMBER")).toEqual(["member"]);
    expect(getAvailableDashboardPerspectives("VIEWER")).toEqual(["member"]);
    expect(getAvailableDashboardPerspectives("PROJECT_MANAGER")).not.toContain("investor");
    expect(getAvailableDashboardPerspectives("MEMBER")).not.toContain("pmo");
    expect(getAvailableDashboardPerspectives("OWNER")).not.toContain("member");
  });
});

describe("v1.3-3 投资人三件事汇总（投不投 / 投多少 / 是否接着投）", () => {
  it("汇总待拍板需求申请总预算并仅统计 SUBMITTED / REVIEWING", () => {
    const result = summarizeInvestorDecisions({
      pendingDemands: [
        makeDemand("SUBMITTED", 120000),
        makeDemand("REVIEWING", 80000),
        makeDemand("DRAFT", 500000),
        makeDemand("APPROVED", 300000),
        makeDemand("REJECTED", 200000),
      ],
      summary: baseSummary,
      projectFinancials: [],
    });
    expect(result.pendingDemandCount).toBe(2);
    expect(result.pendingDemandBudget).toBe(200000);
  });

  it("优先使用全量待拍板预算与 summary 待拍板总数", () => {
    const result = summarizeInvestorDecisions({
      pendingDemands: [makeDemand("SUBMITTED", 100000)],
      pendingDemandBudgetTotal: 660000,
      summary: { ...baseSummary, pendingDemandCount: 4 },
      projectFinancials: [],
    });
    expect(result.pendingDemandCount).toBe(4);
    expect(result.pendingDemandBudget).toBe(660000);
  });

  it("双口径总投入：累加 acWithPending 并回退 ac，剔除归档与取消项目", () => {
    const result = summarizeInvestorDecisions({
      pendingDemands: [],
      summary: { ...baseSummary, totalAc: 500 },
      projectFinancials: [
        makeFinancial({ id: "a", ac: 100, acWithPending: 160 }),
        makeFinancial({ id: "b", ac: 200 }),
        makeFinancial({ id: "c", ac: 300, acWithPending: 350, status: "ARCHIVED" }),
        makeFinancial({ id: "d", ac: 400, acWithPending: 450, status: "CANCELLED" }),
      ],
    });
    expect(result.totalAc).toBe(500);
    expect(result.totalAcWithPending).toBe(360);
    expect(result.pendingAcDelta).toBe(0);
  });

  it("高危熔断清单：cpiWithPending < 0.75 或 health / healthWithPending 为 CRITICAL，按 CPI 升序", () => {
    const result = summarizeInvestorDecisions({
      pendingDemands: [],
      summary: baseSummary,
      projectFinancials: [
        makeFinancial({ id: "healthy", cpiWithPending: 0.98, health: "HEALTHY" }),
        makeFinancial({ id: "lowCpi", cpiWithPending: 0.7, health: "HEALTHY" }),
        makeFinancial({ id: "boundary", cpiWithPending: 0.75, health: "HEALTHY" }),
        makeFinancial({ id: "crit", cpiWithPending: 0.9, health: "CRITICAL" }),
        makeFinancial({ id: "pendingCrit", cpiWithPending: 0.8, health: "WATCH", healthWithPending: "CRITICAL" }),
        makeFinancial({ id: "archived", cpiWithPending: 0.5, health: "CRITICAL", status: "ARCHIVED" }),
      ],
    });
    expect(result.killList.map((item) => item.projectId)).toEqual(["lowCpi", "pendingCrit", "crit"]);
    expect(result.killList[0].reasons).toContain("含待批 CPI 0.70 < 0.75");
    expect(result.killList[0].health).toBe("HEALTHY");
    expect(result.killList[1].healthWithPending).toBe("CRITICAL");
    expect(result.killList[2].reasons).toContain("健康度严重偏差");
  });
});

describe("v1.3-3 PMO 治理红线清单", () => {
  it("识别缺估算项目、未设基线项目、超预算帽组合与高危项目", () => {
    const portfolios = [
      {
        portfolio: { id: "p1", code: "PF-01", name: "核心组合" },
        isOverBudgetCap: true,
        budgetCapUsagePct: 112,
      },
      {
        portfolio: { id: "p2", code: "PF-02", name: "健康组合" },
        isOverBudgetCap: false,
        budgetCapUsagePct: 60,
      },
    ] as unknown as PortfolioRollupDTO[];
    const result: PmoRiskSummary = summarizePmoRedlines({
      pendingChangeCount: 4,
      projectFinancials: [
        makeFinancial({ id: "est", unestimatedLeafCount: 3 }),
        makeFinancial({ id: "noBase", baselineBac: null }),
        makeFinancial({ id: "kill", cpiWithPending: 0.68 }),
        makeFinancial({ id: "crit", health: "CRITICAL", cpiWithPending: 0.9 }),
        makeFinancial({ id: "ok", unestimatedLeafCount: 0, baselineBac: 800 }),
        makeFinancial({ id: "archived", unestimatedLeafCount: 9, baselineBac: null, status: "ARCHIVED" }),
      ],
      portfolios,
    });
    expect(result.pendingChangeCount).toBe(4);
    expect(result.missingEstimateProjects).toEqual([
      { projectId: "est", code: "PRJ-est", name: "项目 est", unestimatedLeafCount: 3 },
    ]);
    expect(result.missingBaselineProjects.map((item) => item.projectId)).toEqual(["noBase"]);
    expect(result.overBudgetPortfolios).toEqual([
      { portfolioId: "p1", code: "PF-01", name: "核心组合", budgetCapUsagePct: 112 },
    ]);
    expect(result.criticalProjects.map((item) => item.projectId)).toEqual(["kill", "crit"]);
  });

  it("治理红线为 0 时返回空集合", () => {
    const result = summarizePmoRedlines({
      pendingChangeCount: 0,
      projectFinancials: [makeFinancial({ id: "ok" })],
      portfolios: [
        { portfolio: { id: "p1", code: "PF-01", name: "健康组合" }, isOverBudgetCap: false } as unknown as PortfolioRollupDTO,
      ],
    });
    expect(result.missingEstimateProjects).toEqual([]);
    expect(result.missingBaselineProjects).toEqual([]);
    expect(result.overBudgetPortfolios).toEqual([]);
    expect(result.criticalProjects).toEqual([]);
  });
});
