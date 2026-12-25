import type {
  BudgetCategory,
  BudgetType,
  EvmCategoryBreakdownDTO,
  EvmHealth,
  EvmMetricsDTO,
  TimesheetStatus,
} from "@/types/domain";

const ALL_CATEGORIES: BudgetCategory[] = [
  "LABOR",
  "HARDWARE",
  "SOFTWARE",
  "VENDOR",
  "TRAVEL",
  "OTHER",
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundRatio(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function classifyEvmHealth(cpi: number, spi: number): EvmHealth {
  if (cpi < 0.85 || spi < 0.85) return "CRITICAL";
  if (cpi < 0.95 || spi < 0.95) return "WATCH";
  return "HEALTHY";
}

/**
 * Aggregate approved and pending labor costs from timesheet entries using effective hourly rates.
 * Rejected timesheet entries are excluded.
 */
export function computeProjectLaborCosts(
  entries: Array<{ userId: string; hours: number; status: TimesheetStatus }>,
  rateByUserId: Map<string, number> | Record<string, number>
): { approvedLaborCost: number; pendingLaborCost: number } {
  let approvedLaborCost = 0;
  let pendingLaborCost = 0;

  for (const entry of entries) {
    if (entry.status === "REJECTED") continue;
    const rate =
      rateByUserId instanceof Map
        ? rateByUserId.get(entry.userId) ?? 0
        : rateByUserId[entry.userId] ?? 0;
    const cost = Math.max(0, entry.hours) * Math.max(0, rate);
    if (entry.status === "APPROVED") approvedLaborCost += cost;
    else pendingLaborCost += cost;
  }

  return {
    approvedLaborCost: round2(approvedLaborCost),
    pendingLaborCost: round2(pendingLaborCost),
  };
}

/**
 * Compute linear elapsed schedule fraction (0..1) between startDate and endDate as of asOfDate.
 */
export function computeSchedulePlannedPct(
  startDate: Date | string | null | undefined,
  endDate: Date | string | null | undefined,
  asOfDate: Date | string = new Date()
): number {
  if (!startDate || !endDate) return 0;
  const startMs = new Date(startDate).getTime();
  const endMs = new Date(endDate).getTime();
  const asOfMs = new Date(asOfDate).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || Number.isNaN(asOfMs)) return 0;
  if (endMs <= startMs) return asOfMs >= endMs ? 1 : 0;
  const fraction = (asOfMs - startMs) / (endMs - startMs);
  return Math.max(0, Math.min(1, roundRatio(fraction)));
}

/**
 * Compute Earned Value Management (EVM) metrics for a project from budget lines,
 * manual cost entries, and approved labor cost derived from Phase 3 timesheets.
 */
export function computeProjectEvm(input: {
  budgetLines: Array<{ type: BudgetType; category: BudgetCategory; plannedAmount: number }>;
  manualCosts: Array<{ type: BudgetType; category: BudgetCategory; amount: number }>;
  approvedLaborCost: number;
  pendingLaborCost?: number;
  progressPct: number;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  asOfDate?: Date | string;
}): EvmMetricsDTO {
  let capexPlanned = 0;
  let opexPlanned = 0;
  let capexActual = 0;
  let opexActual = 0;
  let manualCostTotal = 0;

  const plannedByCat = new Map<BudgetCategory, number>();
  const actualByCat = new Map<BudgetCategory, number>();

  for (const line of input.budgetLines) {
    const amt = Math.max(0, line.plannedAmount);
    if (line.type === "CAPEX") capexPlanned += amt;
    else opexPlanned += amt;
    plannedByCat.set(line.category, (plannedByCat.get(line.category) ?? 0) + amt);
  }

  for (const cost of input.manualCosts) {
    const amt = Math.max(0, cost.amount);
    manualCostTotal += amt;
    if (cost.type === "CAPEX") capexActual += amt;
    else opexActual += amt;
    actualByCat.set(cost.category, (actualByCat.get(cost.category) ?? 0) + amt);
  }

  const approvedLaborCost = Math.max(0, input.approvedLaborCost);
  const pendingLaborCost = Math.max(0, input.pendingLaborCost ?? 0);

  // Approved timesheet labor costs count as OPEX / LABOR
  opexActual += approvedLaborCost;
  actualByCat.set("LABOR", (actualByCat.get("LABOR") ?? 0) + approvedLaborCost);

  const bac = round2(capexPlanned + opexPlanned);
  const ac = round2(capexActual + opexActual);
  const schedulePlannedPct = computeSchedulePlannedPct(
    input.startDate,
    input.endDate,
    input.asOfDate
  );
  const clampedProgress = Math.max(0, Math.min(100, input.progressPct)) / 100;

  const pv = round2(bac * schedulePlannedPct);
  const ev = round2(bac * clampedProgress);
  const cv = round2(ev - ac);
  const sv = round2(ev - pv);

  const cpi = ac === 0 ? 1 : roundRatio(ev / ac);
  const spi = pv === 0 ? 1 : roundRatio(ev / pv);

  const eac = ac === 0 || cpi <= 0 ? bac : round2(bac / cpi);
  const etc = round2(Math.max(0, eac - ac));
  const vac = round2(bac - eac);
  const remainingFunds = bac - ac;
  const tcpi = remainingFunds > 0 ? roundRatio((bac - ev) / remainingFunds) : null;
  const budgetBurnPct = bac > 0 ? Math.round((ac / bac) * 100) : 0;

  const health = classifyEvmHealth(cpi, spi);

  const byCategory: EvmCategoryBreakdownDTO[] = ALL_CATEGORIES.map((category) => {
    const planned = round2(plannedByCat.get(category) ?? 0);
    const actual = round2(actualByCat.get(category) ?? 0);
    return {
      category,
      planned,
      actual,
      burnPct: planned > 0 ? Math.round((actual / planned) * 100) : actual > 0 ? 100 : 0,
    };
  }).filter((item) => item.planned > 0 || item.actual > 0);

  return {
    bac,
    capexPlanned: round2(capexPlanned),
    opexPlanned: round2(opexPlanned),
    capexActual: round2(capexActual),
    opexActual: round2(opexActual),
    approvedLaborCost: round2(approvedLaborCost),
    pendingLaborCost: round2(pendingLaborCost),
    manualCostTotal: round2(manualCostTotal),
    schedulePlannedPct,
    pv,
    ev,
    ac,
    cv,
    sv,
    cpi,
    spi,
    eac,
    etc,
    vac,
    tcpi,
    budgetBurnPct,
    health,
    byCategory,
  };
}
