import { describe, expect, it } from "vitest";
import {
  dedupeWeeklyAutoSnapshots,
  formatAutoWeeklySnapshotLabel,
  getUtcIsoWeekParts,
} from "@/lib/evm-snapshot-utils";
import { computeUtcOverdueDays } from "@/lib/date-key";
import { summarizeInvestorDecisions, summarizePmoRedlines } from "@/lib/dashboard-role";
import { evaluateKillCriteria } from "@/lib/ppm";
import type {
  EvmMetricsDTO,
  PortfolioRollupDTO,
  ProjectFinancialSummaryDTO,
} from "@/types/domain";

function makeFinancial(input: {
  id: string;
  status?: string;
  cpi?: number;
  cpiWithPending?: number;
  health?: "HEALTHY" | "WATCH" | "CRITICAL";
  healthWithPending?: "HEALTHY" | "WATCH" | "CRITICAL";
  baselineBac?: number | null;
  pvBasis?: "BASELINE" | "WBS" | "LINEAR" | "FROZEN";
  hasActiveBaseline?: boolean;
  needsKillReview?: boolean;
  killReviewReasons?: string[];
}): ProjectFinancialSummaryDTO {
  return {
    project: {
      id: input.id,
      code: `PRJ-${input.id}`,
      name: `项目 ${input.id}`,
      status: input.status ?? "ACTIVE",
    },
    evm: {
      ac: 100,
      cpi: input.cpi ?? 1,
      cpiWithPending: input.cpiWithPending,
      health: input.health ?? "HEALTHY",
      healthWithPending: input.healthWithPending,
      unestimatedLeafCount: 0,
      baselineBac: input.baselineBac === undefined ? 1000 : input.baselineBac,
      pvBasis: input.pvBasis,
    },
    highRaidCount: 0,
    hasActiveBaseline: input.hasActiveBaseline,
    needsKillReview: input.needsKillReview,
    killReviewReasons: input.killReviewReasons,
  } as unknown as ProjectFinancialSummaryDTO;
}

const baseSummary = { totalBac: 1000, totalAc: 500, overallCpi: 0.92, overallHealth: "WATCH" as const };

describe("v1.3.1 EVM 自动周快照：纯 UTC ISO 周号与标签", () => {
  it("跨年 ISO 周号与 date-fns getISOWeek 语义一致（纯 UTC）", () => {
    expect(getUtcIsoWeekParts(new Date("2025-12-29T00:00:00.000Z"))).toEqual({ isoYear: 2026, isoWeek: 1 });
    expect(getUtcIsoWeekParts(new Date("2026-12-28T00:00:00.000Z"))).toEqual({ isoYear: 2026, isoWeek: 53 });
    expect(getUtcIsoWeekParts(new Date("2027-01-01T12:00:00.000Z"))).toEqual({ isoYear: 2026, isoWeek: 53 });
    expect(getUtcIsoWeekParts(new Date("2027-01-04T00:00:00.000Z"))).toEqual({ isoYear: 2027, isoWeek: 1 });
  });

  it("同一 UTC 时刻经不同时区偏移构造，周号保持稳定", () => {
    const mondayFromPst = new Date("2027-01-03T23:30:00-08:00"); // 2027-01-04T07:30Z
    const mondayFromUtc = new Date("2027-01-04T07:30:00.000Z");
    expect(getUtcIsoWeekParts(mondayFromPst)).toEqual(getUtcIsoWeekParts(mondayFromUtc));
    expect(getUtcIsoWeekParts(mondayFromPst)).toEqual({ isoYear: 2027, isoWeek: 1 });

    const yearEndFromCst = new Date("2026-12-31T23:30:00+08:00"); // 2026-12-31T15:30Z
    expect(getUtcIsoWeekParts(yearEndFromCst)).toEqual({ isoYear: 2026, isoWeek: 53 });
  });

  it("自动周快照标签格式稳定为 YYYY-Www 自动周快照", () => {
    expect(formatAutoWeeklySnapshotLabel(new Date("2027-01-04T00:00:00.000Z"))).toBe("2027-W01 自动周快照");
    expect(formatAutoWeeklySnapshotLabel(new Date("2026-12-28T00:00:00.000Z"))).toBe("2026-W53 自动周快照");
  });
});

describe("v1.3.1 读层折叠同周自动快照（dedupeWeeklyAutoSnapshots）", () => {
  it("手工/种子快照全部保留，同周多条自动快照仅保留最新 1 条且整体维持原升序", () => {
    const snapshots = [
      { id: "manual-1", isAuto: false, weekKey: "2026-01-05", label: "2026-W02 手工快照", snapshotDate: "2026-01-06T00:00:00.000Z" },
      { id: "auto-old", isAuto: true, weekKey: "2026-01-12", label: "2026-W03 自动周快照", snapshotDate: "2026-01-12T01:00:00.000Z" },
      { id: "manual-2", isAuto: false, weekKey: "2026-01-12", label: "2026-W03 自动周快照", snapshotDate: "2026-01-13T00:00:00.000Z" },
      { id: "auto-new", isAuto: true, weekKey: "2026-01-12", label: "2026-W03 自动周快照", snapshotDate: "2026-01-14T01:00:00.000Z" },
      { id: "auto-w4", isAuto: true, weekKey: "2026-01-19", label: "2026-W04 自动周快照", snapshotDate: "2026-01-19T01:00:00.000Z" },
    ];
    const result = dedupeWeeklyAutoSnapshots(snapshots);
    expect(result.map((s) => s.id)).toEqual(["manual-1", "manual-2", "auto-new", "auto-w4"]);
  });

  it("weekKey 缺失时按 label 归并同周自动快照，以 createdAt 较新者为准", () => {
    const snapshots = [
      { id: "m", isAuto: null, label: "手工基线", createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "a1", isAuto: true, weekKey: null, label: "2026-W03 自动周快照", createdAt: "2026-01-12T01:00:00.000Z" },
      { id: "a2", isAuto: true, weekKey: null, label: "2026-W03 自动周快照", createdAt: "2026-01-12T02:00:00.000Z" },
    ];
    expect(dedupeWeeklyAutoSnapshots(snapshots).map((s) => s.id)).toEqual(["m", "a2"]);
  });
});

describe("v1.3.1 PMO 基线单一事实源（summarizePmoRedlines）", () => {
  it("hasActiveBaseline 为 true 且 baselineBac 为 null 时不误报缺基线", () => {
    const result = summarizePmoRedlines({
      pendingChangeCount: 0,
      projectFinancials: [makeFinancial({ id: "hasBase", baselineBac: null, hasActiveBaseline: true })],
      portfolios: [] as unknown as PortfolioRollupDTO[],
    });
    expect(result.missingBaselineProjects).toEqual([]);
  });

  it("hasActiveBaseline 为 false 时即使 baselineBac 非空也报缺基线", () => {
    const result = summarizePmoRedlines({
      pendingChangeCount: 0,
      projectFinancials: [makeFinancial({ id: "noBaseFlag", baselineBac: 800, hasActiveBaseline: false })],
      portfolios: [] as unknown as PortfolioRollupDTO[],
    });
    expect(result.missingBaselineProjects.map((p) => p.projectId)).toEqual(["noBaseFlag"]);
  });

  it("COMPLETED 项目不参与缺基线误报，undefined 字段回退旧口径", () => {
    const result = summarizePmoRedlines({
      pendingChangeCount: 0,
      projectFinancials: [
        makeFinancial({ id: "done", status: "COMPLETED", baselineBac: null, hasActiveBaseline: false }),
        makeFinancial({ id: "legacyNoBase", baselineBac: null, pvBasis: "WBS" }),
        makeFinancial({ id: "baselineBasis", baselineBac: null, pvBasis: "BASELINE" }),
      ],
      portfolios: [] as unknown as PortfolioRollupDTO[],
    });
    expect(result.missingBaselineProjects.map((p) => p.projectId)).toEqual(["legacyNoBase"]);
  });
});

describe("v1.3.1 投资人止损口径与严重偏差分离（summarizeInvestorDecisions）", () => {
  it("killList 严格仅纳 needsKillReview，且与 severeDeviationCount 互斥统计", () => {
    const result = summarizeInvestorDecisions({
      pendingDemands: [],
      summary: baseSummary,
      projectFinancials: [
        makeFinancial({ id: "lowCpi", cpiWithPending: 0.7, health: "HEALTHY" }),
        makeFinancial({ id: "crit", cpiWithPending: 0.9, health: "CRITICAL" }),
        makeFinancial({ id: "pendingCrit", cpiWithPending: 0.8, health: "WATCH", healthWithPending: "CRITICAL" }),
        makeFinancial({ id: "boundary", cpiWithPending: 0.75, health: "HEALTHY" }),
        makeFinancial({ id: "done", status: "COMPLETED", cpiWithPending: 0.5, health: "CRITICAL" }),
        makeFinancial({ id: "kill", cpiWithPending: 0.65, health: "CRITICAL", needsKillReview: true, killReviewReasons: ["CPI 0.65 < 0.75（成本严重超支）", "SPI 0.60 < 0.75（进度严重滞后）"] }),
      ],
    });
    expect(result.killList.map((item) => item.projectId)).toEqual(["kill"]);
    expect(result.killList[0].reasons).toEqual([
      "CPI 0.65 < 0.75（成本严重超支）",
      "SPI 0.60 < 0.75（进度严重滞后）",
    ]);
    expect(result.severeDeviationCount).toBe(3);
  });
});

describe("v1.3.1 里程碑逾期天数纯 UTC 计算（computeUtcOverdueDays）", () => {
  it("未来/当天返回 0，过去返回正整数天数，空值返回 0", () => {
    expect(computeUtcOverdueDays("2027-01-11", "2027-01-10")).toBe(0);
    expect(computeUtcOverdueDays("2027-01-10", "2027-01-10")).toBe(0);
    expect(computeUtcOverdueDays("2027-01-01", "2027-01-10")).toBe(9);
    expect(computeUtcOverdueDays("2026-12-31T23:59:59.000Z", "2027-01-02")).toBe(2);
    expect(computeUtcOverdueDays(null, "2027-01-10")).toBe(0);
    expect(computeUtcOverdueDays(undefined, "2027-01-10")).toBe(0);
    expect(computeUtcOverdueDays("", "2027-01-10")).toBe(0);
  });
});

describe("v1.3.1 止损原因移除英文枚举", () => {
  it("未关闭严重级 RAID 原因不含 (CRITICAL)", () => {
    const evm = {
      ac: 100,
      pv: 100,
      cpi: 0.95,
      spi: 0.95,
      health: "HEALTHY",
    } as EvmMetricsDTO;
    const result = evaluateKillCriteria(evm, 2, "ACTIVE");
    expect(result.needsKillReview).toBe(true);
    expect(result.killReviewReasons).toEqual(["存在 2 项未关闭严重级风险/问题"]);
    expect(result.killReviewReasons.join(" ")).not.toMatch(/CRITICAL/);
  });
});
