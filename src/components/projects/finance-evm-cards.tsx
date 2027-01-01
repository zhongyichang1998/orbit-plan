"use client";

import { AlertTriangle, Lock } from "lucide-react";
import {
  BUDGET_CATEGORY_LABELS,
  EVM_HEALTH_LABELS,
  EVM_HEALTH_STYLES,
  PROJECT_STATUS_LABELS,
  type BudgetCategory,
  type EvmMetricsDTO,
  type ProjectStatus,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";

export function formatMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

export function formatWan(amount: number): string {
  if (Math.abs(amount) >= 10000) return `¥${(amount / 10000).toFixed(1)}万`;
  return formatMoney(amount);
}

export function formatSignedWan(amount: number): string {
  return `${amount >= 0 ? "+" : "-"}${formatWan(Math.abs(amount))}`;
}

export function ratioTone(val: number): string {
  if (val < 0.85) return "text-[var(--status-danger)]";
  if (val < 0.95) return "text-[var(--status-warning)]";
  return "text-[var(--status-success)]";
}

const PV_BASIS_LABELS: Record<string, string> = {
  BASELINE: "激活基线",
  WBS: "WBS 排期",
  LINEAR: "线性工期",
  FROZEN: "暂停冻结",
};

export function FinanceGovernanceBanners({
  projectStatus,
  isPersonal,
  canManagePortfolio,
  capWarnings,
}: {
  projectStatus: ProjectStatus;
  isPersonal: boolean;
  canManagePortfolio: boolean;
  capWarnings: string[];
}) {
  const statusLabel = PROJECT_STATUS_LABELS[projectStatus] ?? projectStatus;
  const terminal = projectStatus === "COMPLETED" || projectStatus === "ARCHIVED" || projectStatus === "CANCELLED";
  const costWarning = !isPersonal && !terminal && projectStatus !== "ACTIVE";
  return (
    <>
      {terminal ? (
        <div className="flex items-start gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning)]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {isPersonal
              ? "项目已处于终态，预算科目已永久锁定，不可新增、修改或删除；个人空间费用记录仍可维护。"
              : `项目已处于终态（${statusLabel}），预算与费用已只读锁定，禁止新增、修改或删除。`}
          </span>
        </div>
      ) : costWarning ? (
        <div className="flex items-start gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning)]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {projectStatus === "PLANNING"
              ? `项目处于规划阶段（${PROJECT_STATUS_LABELS.PLANNING}）：预算科目可编辑，但禁止录入或修改实际费用，需进入进行中（${PROJECT_STATUS_LABELS.ACTIVE}）后方可入账。`
              : `项目当前状态（${statusLabel}）禁止录入或修改实际费用；预算科目${canManagePortfolio ? "仅 PMO 及以上角色可调整（当前具备调整权限并留痕）" : "仅 PMO 及以上角色可调整"}。`}
          </span>
        </div>
      ) : null}
      {capWarnings.length > 0 ? (
        <div className="space-y-1 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2.5 text-xs text-[var(--status-warning)]">
          {capWarnings.map((w, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

export function EvmSummaryCards({ evm }: { evm: EvmMetricsDTO }) {
  const hasBaselineBac = evm.baselineBac != null;
  const autoLaborOff = evm.autoLaborCosting === false;
  const pendingLaborCost = evm.pendingLaborCost ?? 0;
  const acWithPending = evm.acWithPending ?? evm.ac + pendingLaborCost;
  const cpiWithPending = evm.cpiWithPending ?? evm.cpi;
  const pendingShare = evm.pendingLaborSharePct ?? 0;
  const healthWithPending = evm.healthWithPending ?? evm.health;
  const healthChanged = healthWithPending !== evm.health;
  const hasLeafTasks = Boolean(evm.leafTaskCount && evm.leafTaskCount > 0);
  const coveragePct = evm.estimateCoveragePct ?? 100;
  const unestimated = evm.unestimatedLeafCount ?? 0;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--muted-foreground)]">BAC 总预算</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(evm.bac)}</div>
            <div className="mt-0.5 text-[10px] text-[var(--muted-foreground)]">
              CAPEX {formatWan(evm.capexPlanned)} · OPEX {formatWan(evm.opexPlanned)}
            </div>
            {hasBaselineBac ? (
              <span className="mt-1 inline-flex rounded border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-info)]">
                冻结基线 BAC {formatWan(evm.baselineBac ?? 0)}
                {evm.budgetDeltaFromBaseline != null
                  ? `（较基线 ${formatSignedWan(evm.budgetDeltaFromBaseline)}）`
                  : ""}
              </span>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
              <span>PV / EV</span>
              <span className="rounded border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.2 text-[9px]">
                {evm.pvBacSource === "BASELINE_BAC" ? "PV 口径：冻结基线 BAC" : "PV 口径：实时 BAC"}
              </span>
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums">
              {formatWan(evm.pv)} <span className="text-xs font-normal text-[var(--muted-foreground)]">/</span>{" "}
              <span className="text-[var(--status-success)]">{formatWan(evm.ev)}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums text-[var(--muted-foreground)]">
              <span>SV {evm.sv >= 0 ? "+" : ""}{formatWan(evm.sv)}</span>
              {evm.pvBasis ? (
                <span
                  className={cn(
                    "rounded px-1 py-0.2",
                    evm.pvFrozen
                      ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                      : "bg-[var(--muted)] text-[var(--muted-foreground)]"
                  )}
                >
                  计划进度来源：{PV_BASIS_LABELS[evm.pvBasis] ?? evm.pvBasis}
                </span>
              ) : null}
            </div>
            {hasBaselineBac ? (
              <div className="mt-1 text-[10px] font-medium tabular-nums text-[var(--status-info)]">
                基线口径 PV {evm.baselinePv != null ? formatMoney(evm.baselinePv) : "—"}（冻结基线 BAC {formatMoney(evm.baselineBac ?? 0)}）
              </div>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--muted-foreground)]">AC 实际成本</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[var(--secondary-foreground)]">
              {formatMoney(evm.ac)}
            </div>
            <div className="mt-0.5 text-[10px] tabular-nums text-[var(--muted-foreground)]">
              已批人力 {formatWan(evm.approvedLaborCost)}（可计费 {formatWan(evm.billableLaborCost ?? evm.approvedLaborCost)}）· 消耗 {evm.budgetBurnPct}%
            </div>
            {autoLaborOff ? (
              <div className="mt-1 text-[10px] font-medium text-[var(--status-warning)]">
                自动工时计价已关闭，工时成本不计入 AC
              </div>
            ) : null}
            {pendingLaborCost > 0 ? (
              <div className="mt-1 text-[10px] font-medium tabular-nums text-[var(--status-warning)]">
                另有待批人工 {formatMoney(pendingLaborCost)} 未入账
              </div>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
              <span>CPI / SPI</span>
              <span className={cn("rounded-full border px-1.5 py-0.2 text-[10px] font-medium", EVM_HEALTH_STYLES[evm.health])}>
                {EVM_HEALTH_LABELS[evm.health]}
              </span>
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums">
              <span className={ratioTone(evm.cpi)}>{evm.cpi.toFixed(2)}</span>
              <span className="mx-1.5 text-xs font-normal text-[var(--muted-foreground)]">/</span>
              <span className={ratioTone(evm.spi)}>{evm.spi.toFixed(2)}</span>
            </div>
            <div className="mt-0.5 text-[10px] tabular-nums text-[var(--muted-foreground)]">
              TCPI：{evm.tcpi === null ? "—" : evm.tcpi.toFixed(2)}
            </div>
            {pendingLaborCost > 0 ? (
              <div className="mt-1 text-[10px] font-medium tabular-nums text-[var(--status-warning)]">
                含待批 CPI {cpiWithPending.toFixed(2)}
              </div>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--muted-foreground)]">EAC 完工估算 / VAC</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{formatWan(evm.eac)}</div>
            <div className={cn("mt-0.5 text-[10px] font-medium tabular-nums", evm.vac >= 0 ? "text-[var(--status-success)]" : "text-[var(--status-danger)]")}>
              VAC {evm.vac >= 0 ? "+" : ""}{formatWan(evm.vac)}
            </div>
          </CardContent>
        </Card>
      </div>

      {pendingLaborCost > 0 ? (
        <div
          className={cn(
            "space-y-2 rounded-xl border px-4 py-3 text-xs",
            healthChanged
              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
          )}
        >
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>含待批工时风险提示条：仍有 {formatMoney(pendingLaborCost)} 待审批人工未计入 AC</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-[var(--card-solid)] px-3 py-2">
              <div className="text-[10px] opacity-80">含待批 AC</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums">{formatMoney(acWithPending)}</div>
            </div>
            <div className="rounded-lg bg-[var(--card-solid)] px-3 py-2">
              <div className="text-[10px] opacity-80">含待批 CPI</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums">{cpiWithPending.toFixed(2)}</div>
            </div>
            <div className="rounded-lg bg-[var(--card-solid)] px-3 py-2">
              <div className="text-[10px] opacity-80">{autoLaborOff ? "计价模式" : "待批人工占比"}</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums">
                {autoLaborOff ? (
                  <span className="text-[11px] font-medium">已关闭（不计入 AC）</span>
                ) : (
                  `${pendingShare.toFixed(1)}%`
                )}
              </div>
            </div>
            <div className="rounded-lg bg-[var(--card-solid)] px-3 py-2">
              <div className="text-[10px] opacity-80">含待批健康度</div>
              <div className="mt-0.5">
                <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", EVM_HEALTH_STYLES[healthWithPending])}>
                  {EVM_HEALTH_LABELS[healthWithPending]}
                </span>
              </div>
            </div>
          </div>
          {healthChanged ? (
            <div className="text-[11px] font-medium">
              预警：含待批口径健康度（{EVM_HEALTH_LABELS[healthWithPending]}）与已批口径（{EVM_HEALTH_LABELS[evm.health]}）不一致，请警惕审批滞后导致成本绩效“洗绿”。
            </div>
          ) : (
            <div className="text-[11px] opacity-90">待批工时获批后将自动计入 AC，建议加快工时审批节奏。</div>
          )}
        </div>
      ) : null}

      {hasLeafTasks ? (
        <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--muted)] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--foreground)]">
              估算覆盖率 {coveragePct}%（缺估算 {unestimated} / {evm.leafTaskCount} 项）
            </span>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                coveragePct >= 80
                  ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                  : coveragePct >= 50
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              )}
            >
              {coveragePct >= 80 ? "估算覆盖良好" : coveragePct >= 50 ? "估算有待补齐" : "估算严重缺失"}
            </span>
          </div>
          <Progress value={coveragePct} />
          <div className="text-[10px] text-[var(--muted-foreground)]">
            叶节点任务未填估算工时会影响 PV/EV 加权进度精度，请尽快补齐「待估算」任务工时。
          </div>
        </div>
      ) : null}
    </>
  );
}

export function FinanceCategoryBreakdown({ evm }: { evm: EvmMetricsDTO }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">分类消耗比例</CardTitle>
        <CardDescription>人力成本已自动汇入已批准工时</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3.5">
        {evm.byCategory.length === 0 ? (
          <EmptyState compact title="暂无分类数据" />
        ) : (
          evm.byCategory.map((cat) => {
            const noBudgetOverspend = cat.planned <= 0 && cat.actual > 0;
            const overspend = noBudgetOverspend || cat.burnPct > 100;
            return (
              <div key={cat.category} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[var(--foreground)]">
                    {BUDGET_CATEGORY_LABELS[cat.category as BudgetCategory] ?? cat.category}
                  </span>
                  <span className={cn("tabular-nums", overspend ? "font-semibold text-[var(--status-danger)]" : "text-[var(--muted-foreground)]")}>
                    {noBudgetOverspend
                      ? `${formatWan(cat.actual)} / 无预算（超支）`
                      : `${formatWan(cat.actual)} / ${formatWan(cat.planned)} (${cat.burnPct}%)`}
                  </span>
                </div>
                <Progress
                  value={noBudgetOverspend ? 100 : Math.min(100, cat.burnPct)}
                  barClassName={overspend ? "bg-[var(--status-danger)]" : undefined}
                />
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}