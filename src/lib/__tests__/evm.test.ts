import { describe, expect, it } from "vitest";
import {
  classifyEvmHealth,
  computeProjectEvm,
  computeProjectLaborCosts,
  computeSchedulePlannedPct,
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
      pendingLaborCost: 12000,
      progressPct: 60,
      startDate: "2026-12-01",
      endDate: "2026-12-21",
      asOfDate: "2026-12-11", // exactly 50% elapsed
    });

    expect(evm.bac).toBe(500000);
    expect(evm.capexPlanned).toBe(200000);
    expect(evm.opexPlanned).toBe(300000);
    expect(evm.capexActual).toBe(150000);
    expect(evm.opexActual).toBe(100000); // 50k vendor + 50k approved labor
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
});
