import { describe, expect, it } from "vitest";
import {
  classifyEvmHealth,
  computeProjectEvm,
  computeProjectLaborCosts,
  computeSchedulePlannedPct,
  computeTimePhasedPlannedPct,
} from "@/lib/evm";

describe("evm financial engine", () => {
  it("computes approved and pending labor costs while excluding rejected timesheets", () => {
    const rateMap = new Map<string, number>([
      ["u-arch", 600],
      ["u-dev", 380],
    ]);
    const result = computeProjectLaborCosts(
      [
        { userId: "u-arch", hours: 10, status: "APPROVED" }, // 6000
        { userId: "u-dev", hours: 8, status: "APPROVED" }, // 3040
        { userId: "u-dev", hours: 5, status: "SUBMITTED" }, // 1900
        { userId: "u-arch", hours: 4, status: "DRAFT" }, // 2400
        { userId: "u-dev", hours: 12, status: "REJECTED" }, // excluded
        { userId: "u-unknown", hours: 6, status: "APPROVED" }, // 0 rate
      ],
      rateMap
    );

    expect(result.approvedLaborCost).toBe(9040);
    expect(result.pendingLaborCost).toBe(4300);
  });

  it("uses frozen unitRateSnapshot on APPROVED entries and tracks CAPEX/OPEX and billable splits", () => {
    const updatedRateMap = new Map<string, number>([
      ["u-arch", 900], // rate increased after approval
      ["u-dev", 500],
    ]);
    const result = computeProjectLaborCosts(
      [
        {
          userId: "u-arch",
          hours: 10,
          status: "APPROVED",
          unitRateSnapshot: 600,
          costType: "CAPEX",
          billable: true,
        }, // 6000 frozen (NOT 9000)
        {
          userId: "u-dev",
          hours: 8,
          status: "APPROVED",
          unitRateSnapshot: 400,
          costType: "OPEX",
          billable: false,
        }, // 3200 frozen non-billable OPEX
        {
          userId: "u-arch",
          hours: 4,
          status: "SUBMITTED",
          unitRateSnapshot: 600, // ignored because not APPROVED
          costType: "OPEX",
        }, // 4 * 900 = 3600 pending
      ],
      updatedRateMap
    );

    expect(result.approvedLaborCost).toBe(9200);
    expect(result.approvedCapexLaborCost).toBe(6000);
    expect(result.approvedOpexLaborCost).toBe(3200);
    expect(result.billableLaborCost).toBe(6000);
    expect(result.nonBillableLaborCost).toBe(3200);
    expect(result.pendingLaborCost).toBe(3600);
  });

  it("classifies EVM health thresholds accurately", () => {
    expect(classifyEvmHealth(1.05, 0.98)).toBe("HEALTHY");
    expect(classifyEvmHealth(0.95, 0.95)).toBe("HEALTHY");
    expect(classifyEvmHealth(0.9, 1.0)).toBe("WATCH");
    expect(classifyEvmHealth(1.0, 0.88)).toBe("WATCH");
    expect(classifyEvmHealth(0.84, 1.0)).toBe("CRITICAL");
    expect(classifyEvmHealth(1.0, 0.8)).toBe("CRITICAL");
  });

  it("clamps elapsed schedule percentage cleanly", () => {
    expect(computeSchedulePlannedPct("2026-12-01", "2026-12-11", "2026-11-25")).toBe(0);
    expect(computeSchedulePlannedPct("2026-12-01", "2026-12-11", "2026-12-06")).toBe(0.5);
    expect(computeSchedulePlannedPct("2026-12-01", "2026-12-11", "2026-12-20")).toBe(1);
    expect(computeSchedulePlannedPct(null, "2026-12-11", "2026-12-06")).toBe(0);
  });

  it("computes time-phased planned pct weighted by estimatedHours", () => {
    // Task A (80h): 100% done by 12-11; Task B (20h): 0% elapsed by 12-11 -> 0.8
    expect(
      computeTimePhasedPlannedPct(
        [
          { startDate: "2026-12-01", endDate: "2026-12-10", estimatedHours: 80 },
          { startDate: "2026-12-15", endDate: "2026-12-25", estimatedHours: 20 },
        ],
        "2026-12-11"
      )
    ).toBe(0.8);
    expect(computeTimePhasedPlannedPct([{ startDate: null, endDate: null }], "2026-12-11")).toBeNull();
  });

  it("prioritizes BASELINE -> WBS -> LINEAR for PV and freezes PV when ON_HOLD", () => {
    const baseInput = {
      budgetLines: [{ type: "OPEX" as const, category: "LABOR" as const, plannedAmount: 100000 }],
      manualCosts: [],
      approvedLaborCost: 20000,
      progressPct: 50,
      startDate: "2026-12-01",
      endDate: "2026-12-21",
      asOfDate: "2026-12-11", // LINEAR = 0.5
    };

    const withBaseline = computeProjectEvm({
      ...baseInput,
      baselineTasks: [{ startDate: "2026-12-01", endDate: "2026-12-11", estimatedHours: 40 }], // 1.0
      wbsTasks: [{ startDate: "2026-12-20", endDate: "2026-12-30", estimatedHours: 40 }], // 0.0
    });
    expect(withBaseline.pvBasis).toBe("BASELINE");
    expect(withBaseline.pv).toBe(100000);
    expect(withBaseline.pvFrozen).toBe(false);

    const withWbs = computeProjectEvm({
      ...baseInput,
      wbsTasks: [{ startDate: "2026-12-01", endDate: "2026-12-05", estimatedHours: 20 }], // 1.0
    });
    expect(withWbs.pvBasis).toBe("WBS");
    expect(withWbs.pv).toBe(100000);

    const withLinear = computeProjectEvm(baseInput);
    expect(withLinear.pvBasis).toBe("LINEAR");
    expect(withLinear.pv).toBe(50000);

    const frozen = computeProjectEvm({
      ...baseInput,
      isOnHold: true,
      pausedAt: "2026-12-06", // 5/20 = 0.25 elapsed
      asOfDate: "2026-12-21", // would be 1.0 if not frozen
    });
    expect(frozen.pvBasis).toBe("FROZEN");
    expect(frozen.pvFrozen).toBe(true);
    expect(frozen.pv).toBe(25000);

    // Missing pausedAt falls back to fallbackPausedAt (e.g. updatedAt) instead of drifting with asOfDate
    const frozenFallback = computeProjectEvm({
      ...baseInput,
      isOnHold: true,
      pausedAt: null,
      fallbackPausedAt: "2026-12-05", // 4/20 = 0.20 elapsed
      asOfDate: "2026-12-21",
    });
    expect(frozenFallback.pvBasis).toBe("FROZEN");
    expect(frozenFallback.pvFrozen).toBe(true);
    expect(frozenFallback.pv).toBe(20000);

    // Missing both pausedAt and fallbackPausedAt falls back to startDate (0% elapsed)
    const frozenStart = computeProjectEvm({
      ...baseInput,
      isOnHold: true,
      pausedAt: null,
      fallbackPausedAt: null,
      asOfDate: "2026-12-21",
    });
    expect(frozenStart.pvFrozen).toBe(true);
    expect(frozenStart.pv).toBe(0);
  });

  it("computes BAC, CAPEX/OPEX breakdown with approved labor, and EVM indicators", () => {
    const evm = computeProjectEvm({
      budgetLines: [
        { type: "CAPEX", category: "HARDWARE", plannedAmount: 200000 },
        { type: "OPEX", category: "LABOR", plannedAmount: 300000 },
      ],
      manualCosts: [
        { type: "CAPEX", category: "HARDWARE", amount: 150000 },
        { type: "OPEX", category: "VENDOR", amount: 50000 },
      ],
      approvedLaborCost: 50000,
      approvedCapexLaborCost: 20000,
      approvedOpexLaborCost: 30000,
      billableLaborCost: 40000,
      nonBillableLaborCost: 10000,
      pendingLaborCost: 12000,
      progressPct: 60,
      startDate: "2026-12-01",
      endDate: "2026-12-21",
      asOfDate: "2026-12-11", // exactly 50% elapsed
    });

    expect(evm.bac).toBe(500000);
    expect(evm.capexPlanned).toBe(200000);
    expect(evm.opexPlanned).toBe(300000);
    expect(evm.capexActual).toBe(170000); // 150k hardware + 20k CAPEX labor
    expect(evm.opexActual).toBe(80000); // 50k vendor + 30k OPEX labor
    expect(evm.ac).toBe(250000);
    expect(evm.pv).toBe(250000);
    expect(evm.ev).toBe(300000);
    expect(evm.cv).toBe(50000);
    expect(evm.sv).toBe(50000);
    expect(evm.cpi).toBe(1.2);
    expect(evm.spi).toBe(1.2);
    expect(evm.eac).toBe(416666.67);
    expect(evm.etc).toBe(166666.67);
    expect(evm.vac).toBe(83333.33);
    expect(evm.tcpi).toBe(0.8);
    expect(evm.budgetBurnPct).toBe(50);
    expect(evm.health).toBe("HEALTHY");
    expect(evm.pendingLaborCost).toBe(12000);
    expect(evm.billableLaborCost).toBe(40000);
    expect(evm.nonBillableLaborCost).toBe(10000);

    const laborRow = evm.byCategory.find((c) => c.category === "LABOR");
    expect(laborRow).toMatchObject({ planned: 300000, actual: 50000, burnPct: 17 });
  });

  it("handles zero AC, zero PV, and exhausted BAC denominators safely", () => {
    const empty = computeProjectEvm({
      budgetLines: [],
      manualCosts: [],
      approvedLaborCost: 0,
      progressPct: 0,
      startDate: null,
      endDate: null,
    });

    expect(empty.bac).toBe(0);
    expect(empty.cpi).toBe(1);
    expect(empty.spi).toBe(1);
    expect(empty.eac).toBe(0);
    expect(empty.tcpi).toBeNull();
    expect(empty.health).toBe("HEALTHY");

    const overBudget = computeProjectEvm({
      budgetLines: [{ type: "OPEX", category: "VENDOR", plannedAmount: 100000 }],
      manualCosts: [{ type: "OPEX", category: "VENDOR", amount: 120000 }],
      approvedLaborCost: 0,
      progressPct: 50,
    });
    expect(overBudget.tcpi).toBeNull(); // remainingFunds <= 0
    expect(overBudget.cpi).toBeCloseTo(0.417, 3);
    expect(overBudget.health).toBe("CRITICAL");
  });

  it("computes pending-labor dual metrics, baseline BAC PV, and leaf estimate coverage", () => {
    const evm = computeProjectEvm({
      budgetLines: [{ type: "OPEX", category: "LABOR", plannedAmount: 100000 }],
      manualCosts: [],
      approvedLaborCost: 100000,
      pendingLaborCost: 60000,
      progressPct: 100,
      baselineBac: 120000,
      baselineTasks: [{ startDate: "2026-12-01", endDate: "2026-12-11", estimatedHours: 10 }],
      wbsTasks: [
        { startDate: "2026-12-01", endDate: "2026-12-11", estimatedHours: 10 },
        { startDate: "2026-12-01", endDate: "2026-12-11", estimatedHours: null },
        { startDate: "2026-12-01", endDate: "2026-12-11", estimatedHours: 0 },
      ],
      asOfDate: "2026-12-06",
    });

    expect(evm.baselineBac).toBe(120000);
    // PV/EV 统一实时 BAC 口径，基线 BAC 只作只读对比
    expect(evm.pvBacSource).toBe("LIVE_BAC");
    expect(evm.pv).toBe(50000);
    expect(evm.baselinePv).toBe(60000);
    expect(evm.baselineEv).toBe(120000);
    expect(evm.budgetDeltaFromBaseline).toBe(-20000);
    expect(evm.bac).toBe(100000);
    expect(evm.ev).toBe(100000);
    expect(evm.ac).toBe(100000);
    expect(evm.cpi).toBe(1);
    expect(evm.health).toBe("HEALTHY");
    expect(evm.acWithPending).toBe(160000);
    expect(evm.cpiWithPending).toBe(0.625);
    expect(evm.cvWithPending).toBe(-60000);
    expect(evm.pendingLaborSharePct).toBe(60);
    expect(evm.healthWithPending).toBe("CRITICAL");
    expect(evm.leafTaskCount).toBe(3);
    expect(evm.unestimatedLeafCount).toBe(2);
    expect(evm.estimateCoveragePct).toBe(33);

    const live = computeProjectEvm({
      budgetLines: [{ type: "OPEX", category: "VENDOR", plannedAmount: 100000 }],
      manualCosts: [],
      approvedLaborCost: 0,
      pendingLaborCost: 0,
      progressPct: 0,
      asOfDate: "2026-12-11",
      startDate: "2026-12-01",
      endDate: "2026-12-21",
    });
    expect(live.baselineBac).toBeNull();
    expect(live.pvBacSource).toBe("LIVE_BAC");
    expect(live.baselinePv).toBeNull();
    expect(live.baselineEv).toBeNull();
    expect(live.budgetDeltaFromBaseline).toBeNull();
    expect(live.pendingLaborSharePct).toBe(0);
    expect(live.estimateCoveragePct).toBe(100);
  });

  it("keeps labor statistics out of AC when autoLaborCosting = false", () => {
    const base = {
      budgetLines: [{ type: "OPEX" as const, category: "LABOR" as const, plannedAmount: 300000 }],
      manualCosts: [{ type: "CAPEX" as const, category: "HARDWARE" as const, amount: 50000 }],
      approvedLaborCost: 100000,
      approvedCapexLaborCost: 40000,
      approvedOpexLaborCost: 60000,
      billableLaborCost: 70000,
      nonBillableLaborCost: 30000,
      pendingLaborCost: 20000,
      progressPct: 50,
      startDate: "2026-12-01",
      endDate: "2026-12-21",
      asOfDate: "2026-12-11",
    };

    const auto = computeProjectEvm({ ...base, autoLaborCosting: true });
    expect(auto.autoLaborCosting).toBe(true);
    expect(auto.capexActual).toBe(90000); // 50k hardware + 40k CAPEX labor
    expect(auto.opexActual).toBe(60000);
    expect(auto.ac).toBe(150000);
    expect(auto.acWithPending).toBe(170000);
    expect(auto.byCategory.find((c) => c.category === "LABOR")?.actual).toBe(100000);

    const manual = computeProjectEvm({ ...base, autoLaborCosting: false });
    expect(manual.autoLaborCosting).toBe(false);
    // 人工成本仍如实计算并返回供统计展示
    expect(manual.approvedLaborCost).toBe(100000);
    expect(manual.approvedCapexLaborCost).toBe(40000);
    expect(manual.approvedOpexLaborCost).toBe(60000);
    expect(manual.billableLaborCost).toBe(70000);
    expect(manual.nonBillableLaborCost).toBe(30000);
    expect(manual.pendingLaborCost).toBe(20000);
    // 但不累加进 capexActual / opexActual / actualByCat.LABOR / ac
    expect(manual.capexActual).toBe(50000);
    expect(manual.opexActual).toBe(0);
    expect(manual.ac).toBe(50000);
    expect(manual.byCategory.find((c) => c.category === "LABOR")?.actual).toBe(0);
    // 待批工时也不再叠加，避免外包/总包项目被未批工时误触熔断
    expect(manual.acWithPending).toBe(50000);
  });

  it("keeps SPI = progress / schedulePlannedPct after budget top-up without re-baselining", () => {
    const budgetTopUp = {
      budgetLines: [{ type: "OPEX" as const, category: "VENDOR" as const, plannedAmount: 200000 }],
      manualCosts: [],
      approvedLaborCost: 0,
      baselineBac: 100000,
      startDate: "2026-12-01",
      endDate: "2026-12-21",
    };

    const mid = computeProjectEvm({
      ...budgetTopUp,
      progressPct: 50,
      asOfDate: "2026-12-11", // schedulePlannedPct = 0.5
    });
    expect(mid.bac).toBe(200000);
    expect(mid.pv).toBe(100000);
    expect(mid.ev).toBe(100000);
    expect(mid.spi).toBe(1); // 0.5 / 0.5，追加预算不扭曲 SPI
    expect(mid.budgetDeltaFromBaseline).toBe(100000);
    expect(mid.baselinePv).toBe(50000);

    const done = computeProjectEvm({
      ...budgetTopUp,
      progressPct: 100,
      asOfDate: "2026-12-31", // schedulePlannedPct = 1
    });
    expect(done.pv).toBe(200000);
    expect(done.ev).toBe(200000);
    expect(done.spi).toBe(1);
    expect(done.sv).toBe(0);
  });

  it("exposes zero-progress overspend via PMBOK EAC/VAC fallback", () => {
    const stuck = computeProjectEvm({
      budgetLines: [{ type: "OPEX" as const, category: "VENDOR" as const, plannedAmount: 100000 }],
      manualCosts: [{ type: "OPEX" as const, category: "VENDOR" as const, amount: 30000 }],
      approvedLaborCost: 0,
      progressPct: 0,
    });
    expect(stuck.ev).toBe(0);
    expect(stuck.ac).toBe(30000);
    expect(stuck.cpi).toBe(0);
    expect(stuck.eac).toBe(130000); // AC + (BAC - EV)
    expect(stuck.etc).toBe(100000);
    expect(stuck.vac).toBe(-30000); // 如实暴露穿仓而不是 vac = 0
    expect(stuck.health).toBe("CRITICAL");

    const zeroSpend = computeProjectEvm({
      budgetLines: [{ type: "OPEX" as const, category: "VENDOR" as const, plannedAmount: 100000 }],
      manualCosts: [],
      approvedLaborCost: 0,
      progressPct: 0,
    });
    expect(zeroSpend.ac).toBe(0);
    expect(zeroSpend.eac).toBe(100000); // ac = 0 -> eac = bac
    expect(zeroSpend.etc).toBe(100000);
    expect(zeroSpend.vac).toBe(0);
  });
});
