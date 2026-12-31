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

export interface LaborCostSummary {
  approvedLaborCost: number;
  approvedCapexLaborCost: number;
  approvedOpexLaborCost: number;
  billableLaborCost: number;
  nonBillableLaborCost: number;
  pendingLaborCost: number;
}

/**
 * Aggregate approved and pending labor costs from timesheet entries.
 * Approved entries use their frozen `unitRateSnapshot` when available so later
 * job-role rate edits never rewrite historical project AC/CPI.
 * Rejected entries are excluded.
 */
export function computeProjectLaborCosts(
  entries: Array<{
    userId: string;
    hours: number;
    status: TimesheetStatus;
    unitRateSnapshot?: number | null;
    costType?: BudgetType;
    billable?: boolean;
  }>,
  rateByUserId: Map<string, number> | Record<string, number>
): LaborCostSummary {
  let approvedLaborCost = 0;
  let approvedCapexLaborCost = 0;
  let approvedOpexLaborCost = 0;
  let billableLaborCost = 0;
  let nonBillableLaborCost = 0;
  let pendingLaborCost = 0;

  for (const entry of entries) {
    if (entry.status === "REJECTED") continue;
    const fallbackRate =
      rateByUserId instanceof Map
        ? rateByUserId.get(entry.userId) ?? 0
        : rateByUserId[entry.userId] ?? 0;
    const rate =
      entry.status === "APPROVED" &&
      typeof entry.unitRateSnapshot === "number" &&
      Number.isFinite(entry.unitRateSnapshot)
        ? entry.unitRateSnapshot
        : fallbackRate;
    const cost = Math.max(0, entry.hours) * Math.max(0, rate);

    if (entry.status === "APPROVED") {
      approvedLaborCost += cost;
      if (entry.costType === "CAPEX") approvedCapexLaborCost += cost;
      else approvedOpexLaborCost += cost;

      if (entry.billable === false) nonBillableLaborCost += cost;
      else billableLaborCost += cost;
    } else {
      pendingLaborCost += cost;
    }
  }

  return {
    approvedLaborCost: round2(approvedLaborCost),
    approvedCapexLaborCost: round2(approvedCapexLaborCost),
    approvedOpexLaborCost: round2(approvedOpexLaborCost),
    billableLaborCost: round2(billableLaborCost),
    nonBillableLaborCost: round2(nonBillableLaborCost),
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
 * Compute time-phased planned completion percentage weighted by each task's estimatedHours
 * across active baseline snapshots or leaf WBS task schedules. Returns null if no scheduled tasks exist.
 */
export function computeTimePhasedPlannedPct(
  items: Array<{
    startDate?: Date | string | null;
    endDate?: Date | string | null;
    estimatedHours?: number | null;
  }>,
  asOfDate: Date | string = new Date()
): number | null {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const item of items) {
    if (!item.startDate || !item.endDate) continue;
    const startMs = new Date(item.startDate).getTime();
    const endMs = new Date(item.endDate).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;
    const weight =
      typeof item.estimatedHours === "number" && item.estimatedHours > 0
        ? item.estimatedHours
        : 1;
    const pct = computeSchedulePlannedPct(item.startDate, item.endDate, asOfDate);
    weightedSum += pct * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) return null;
  return roundRatio(weightedSum / totalWeight);
}

/**
 * Compute Earned Value Management (EVM) metrics for a project from budget lines,
 * manual cost entries, and approved labor cost derived from timesheets.
 * PV priority: Active Baseline tasks -> Leaf WBS schedule -> Project start/end linear.
 * When `isOnHold` is true, PV accrual freezes at `pausedAt`.
 *
 * - PV/EV share the same live BAC basis (`pvBacSource = "LIVE_BAC"`); `baselineBac`
 *   is kept read-only for comparison (`baselinePv` / `baselineEv` / `budgetDeltaFromBaseline`).
 * - `autoLaborCosting = false` keeps labor cost statistics out of AC (outsourced projects).
 * - EAC follows PMBOK fallbacks: `ac = 0 -> bac`; `ev = 0 && ac > 0 -> ac + bac`;
 *   otherwise `bac / cpi`.
 */
export function computeProjectEvm(input: {
  budgetLines: Array<{ type: BudgetType; category: BudgetCategory; plannedAmount: number }>;
  manualCosts: Array<{ type: BudgetType; category: BudgetCategory; amount: number }>;
  approvedLaborCost: number;
  approvedCapexLaborCost?: number;
  approvedOpexLaborCost?: number;
  billableLaborCost?: number;
  nonBillableLaborCost?: number;
  pendingLaborCost?: number;
  /** 关闭自动人工计价（外包/总包项目）时传 false：人工成本仅统计展示，不计入 AC，默认 true */
  autoLaborCosting?: boolean;
  progressPct: number;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  baselineTasks?: Array<{
    startDate?: Date | string | null;
    endDate?: Date | string | null;
    estimatedHours?: number | null;
  }>;
  wbsTasks?: Array<{
    startDate?: Date | string | null;
    endDate?: Date | string | null;
    estimatedHours?: number | null;
  }>;
  baselineBac?: number | null;
  isOnHold?: boolean;
  pausedAt?: Date | string | null;
  fallbackPausedAt?: Date | string | null;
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
  const approvedCapexLaborCost = Math.max(
    0,
    Math.min(approvedLaborCost, input.approvedCapexLaborCost ?? 0)
  );
  const approvedOpexLaborCost = Math.max(
    0,
    input.approvedOpexLaborCost ?? round2(approvedLaborCost - approvedCapexLaborCost)
  );
  const billableLaborCost = Math.max(0, input.billableLaborCost ?? approvedLaborCost);
  const nonBillableLaborCost = Math.max(0, input.nonBillableLaborCost ?? 0);
  const pendingLaborCost = Math.max(0, input.pendingLaborCost ?? 0);
  const autoLaborCosting = input.autoLaborCosting !== false;

  if (autoLaborCosting) {
    capexActual += approvedCapexLaborCost;
    opexActual += approvedOpexLaborCost;
    actualByCat.set("LABOR", (actualByCat.get("LABOR") ?? 0) + approvedLaborCost);
  }

  const effectiveAsOf = input.isOnHold
    ? (input.pausedAt ?? input.fallbackPausedAt ?? input.startDate ?? input.asOfDate ?? new Date())
    : (input.asOfDate ?? new Date());

  const baselinePct = input.baselineTasks
    ? computeTimePhasedPlannedPct(input.baselineTasks, effectiveAsOf)
    : null;
  const wbsPct =
    baselinePct === null && input.wbsTasks
      ? computeTimePhasedPlannedPct(input.wbsTasks, effectiveAsOf)
      : null;

  let schedulePlannedPct: number;
  let pvBasis: "BASELINE" | "WBS" | "LINEAR" | "FROZEN";

  if (baselinePct !== null) {
    schedulePlannedPct = baselinePct;
    pvBasis = input.isOnHold ? "FROZEN" : "BASELINE";
  } else if (wbsPct !== null) {
    schedulePlannedPct = wbsPct;
    pvBasis = input.isOnHold ? "FROZEN" : "WBS";
  } else {
    schedulePlannedPct = computeSchedulePlannedPct(input.startDate, input.endDate, effectiveAsOf);
    pvBasis = input.isOnHold ? "FROZEN" : "LINEAR";
  }

  const bac = round2(capexPlanned + opexPlanned);
  const baselineBac =
    typeof input.baselineBac === "number" && input.baselineBac > 0
      ? round2(input.baselineBac)
      : null;
  // PV 与 EV 严格使用同一实时 BAC 口径，追加预算后未重设基线时 SPI 仍等于 progress / schedulePlannedPct
  const pvBacSource: "BASELINE_BAC" | "LIVE_BAC" = "LIVE_BAC";
  const ac = round2(capexActual + opexActual);
  const clampedProgress = Math.max(0, Math.min(100, input.progressPct)) / 100;

  const pv = round2(bac * schedulePlannedPct);
  const ev = round2(bac * clampedProgress);
  const cv = round2(ev - ac);
  const sv = round2(ev - pv);

  const baselinePv = baselineBac !== null ? round2(baselineBac * schedulePlannedPct) : null;
  const baselineEv = baselineBac !== null ? round2(baselineBac * clampedProgress) : null;
  const budgetDeltaFromBaseline = baselineBac !== null ? round2(bac - baselineBac) : null;

  const cpi = ac === 0 ? 1 : roundRatio(ev / ac);
  const spi = pv === 0 ? 1 : roundRatio(ev / pv);
  const acWithPending = autoLaborCosting ? round2(ac + pendingLaborCost) : ac;
  const cpiWithPending = acWithPending === 0 ? 1 : roundRatio(ev / acWithPending);
  const cvWithPending = round2(ev - acWithPending);
  const pendingLaborSharePct =
    bac > 0
      ? Math.round((pendingLaborCost / bac) * 100)
      : pendingLaborCost > 0
        ? 100
        : 0;

  // PMBOK 兜底：ac === 0 时 eac = bac；零进度已支出（ev === 0 且 ac > 0）时
  // eac = AC + (BAC - EV) = ac + bac，如实暴露穿仓（vac = -ac），而不是掩盖成 vac = 0
  const eac = ac === 0 ? bac : ev === 0 ? round2(ac + bac) : round2(bac / cpi);
  const etc = round2(Math.max(0, eac - ac));
  const vac = round2(bac - eac);
  const remainingFunds = bac - ac;
  const tcpi = remainingFunds > 0 ? roundRatio((bac - ev) / remainingFunds) : null;
  const budgetBurnPct = bac > 0 ? Math.round((ac / bac) * 100) : 0;

  const health = classifyEvmHealth(cpi, spi);
  const healthWithPending = classifyEvmHealth(cpiWithPending, spi);
  const leafTaskCount = input.wbsTasks ? input.wbsTasks.length : 0;
  const unestimatedLeafCount = input.wbsTasks
    ? input.wbsTasks.filter(
        (task) =>
          task.estimatedHours === null ||
          task.estimatedHours === undefined ||
          task.estimatedHours <= 0
      ).length
    : 0;
  const estimateCoveragePct =
    leafTaskCount > 0
      ? Math.round(((leafTaskCount - unestimatedLeafCount) / leafTaskCount) * 100)
      : 100;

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
    approvedCapexLaborCost: round2(approvedCapexLaborCost),
    approvedOpexLaborCost: round2(approvedOpexLaborCost),
    billableLaborCost: round2(billableLaborCost),
    nonBillableLaborCost: round2(nonBillableLaborCost),
    pendingLaborCost: round2(pendingLaborCost),
    pendingLaborSharePct,
    manualCostTotal: round2(manualCostTotal),
    autoLaborCosting,
    schedulePlannedPct,
    pvBasis,
    pvFrozen: Boolean(input.isOnHold),
    baselineBac,
    pvBacSource,
    baselinePv,
    baselineEv,
    budgetDeltaFromBaseline,
    pv,
    ev,
    ac,
    acWithPending,
    cpiWithPending,
    cv,
    sv,
    cpi,
    spi,
    eac,
    etc,
    vac,
    tcpi,
    cvWithPending,
    budgetBurnPct,
    health,
    healthWithPending,
    leafTaskCount,
    unestimatedLeafCount,
    estimateCoveragePct,
    byCategory,
  };
}
