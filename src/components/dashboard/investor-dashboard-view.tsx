"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, CircleDollarSign, PiggyBank, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { summarizeInvestorDecisions } from "@/lib/dashboard-role";
import {
  DEMAND_STATUS_LABELS, DEMAND_STATUS_STYLES, EVM_HEALTH_STYLES, RAG_DOT_STYLES,
} from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import {
  formatWan, ratioToneClass, type DashboardViewProps,
} from "@/components/dashboard/dashboard-types";

export function InvestorDashboardView(props: DashboardViewProps) {
  const { summary, projectFinancials, pendingDemands, pendingDemandBudgetTotal } = props;
  const t = useTranslations("dashboard");
  const tDomain = useTranslations("domain");
  const decision = React.useMemo(
    () => summarizeInvestorDecisions({ pendingDemands, summary, projectFinancials, pendingDemandBudgetTotal }),
    [pendingDemands, summary, projectFinancials, pendingDemandBudgetTotal]
  );
  const topDemands = pendingDemands.slice(0, 4);
  const killCount = decision.killList.length;
  const hiddenKillCount = Math.max(0, killCount - 4);

  return (
    <div className="space-y-[var(--density-gap)]">
      <div className="orbit-stagger grid gap-[var(--density-gap)] lg:grid-cols-12">
        {/* 投不投 */}
        <Card interactive className="flex flex-col p-[var(--density-pad)] lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-[var(--primary)]">决策一 · 投不投</span>
            <CircleDollarSign className="h-4 w-4 text-[var(--primary)]" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-[30px] font-bold leading-none tracking-tight text-[var(--foreground)]">
              {decision.pendingDemandCount}
            </span>
            <span className="text-xs text-[var(--muted-foreground)]">项待拍板需求</span>
          </div>
          <div className="mt-2 text-xs text-[var(--muted-foreground)]">
            申请总预算 <span className="font-mono font-semibold text-[var(--foreground)]">{formatWan(decision.pendingDemandBudget)}</span>
          </div>
          <div className="mt-4 min-h-0 flex-1 space-y-2">
            {topDemands.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-4 text-center text-xs text-[var(--muted-foreground)]">
                当前没有待评审的需求申请
              </div>
            ) : topDemands.map((demand) => (
              <Link
                key={demand.id}
                href={`/portfolios?tab=demands&demandId=${demand.id}`}
                className="block rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-medium text-[var(--foreground)]">{demand.title}</span>
                  <span className={cn("shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-medium", DEMAND_STATUS_STYLES[demand.status])}>
                    {DEMAND_STATUS_LABELS[demand.status]}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--subtle-foreground)]">
                  <span>{demand.code}</span>
                  <span className="text-[var(--foreground)]">申请 {formatWan(demand.estimatedBudget)}</span>
                </div>
              </Link>
            ))}
          </div>
          <Link href="/portfolios?tab=demands" className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline">
            进入需求评审 <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>

        {/* 投多少 */}
        <Card interactive className="flex flex-col p-[var(--density-pad)] lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-[var(--primary)]">决策二 · 投多少</span>
            <PiggyBank className="h-4 w-4 text-[var(--primary)]" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] text-[var(--muted-foreground)]">已批口径总投入 AC</div>
              <div className="mt-1 font-mono text-lg font-bold text-[var(--foreground)]">{formatWan(decision.totalAc)}</div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--muted-foreground)]">含待批口径 AC′</div>
              <div className="mt-1 font-mono text-lg font-bold text-[var(--status-warning)]">{formatWan(decision.totalAcWithPending)}</div>
            </div>
          </div>
          <div className="mt-3 space-y-1.5 text-xs text-[var(--muted-foreground)]">
            <div className="flex items-center justify-between gap-2">
              <span>预算总额 BAC</span>
              <span className="font-mono font-medium text-[var(--foreground)]">{formatWan(decision.totalBac)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>待批人工成本尚未入账</span>
              <span className="font-mono font-medium text-[var(--status-warning)]">+{formatWan(decision.pendingAcDelta)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>CAPEX / OPEX 计划</span>
              <span className="font-mono font-medium text-[var(--foreground)]">
                {formatWan(summary.capexPlanned)} / {formatWan(summary.opexPlanned)}
              </span>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--muted)]/60 px-2 py-0.5 font-mono text-xs text-[var(--muted-foreground)]">
              组合 CPI <strong className={cn("font-semibold", ratioToneClass(decision.overallCpi))}>{decision.overallCpi.toFixed(2)}</strong>
            </span>
            <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", EVM_HEALTH_STYLES[decision.overallHealth])}>
              {tDomain(`evmHealth.${decision.overallHealth}`)}
            </span>
            <Link href="/portfolios" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline">
              组合驾驶舱 <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>

        {/* 是否接着投 */}
        <Card interactive className={cn("flex flex-col p-[var(--density-pad)] lg:col-span-4", killCount > 0 && "border-[var(--status-danger-border)]")}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-[var(--primary)]">决策三 · 是否接着投</span>
            <ShieldAlert className={cn("h-4 w-4", killCount > 0 ? "text-[var(--status-danger)]" : "text-[var(--status-success)]")} />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className={cn("font-mono text-[30px] font-bold leading-none tracking-tight", killCount > 0 ? "text-[var(--status-danger)]" : "text-[var(--status-success)]")}>
              {killCount}
            </span>
            <span className="text-xs text-[var(--muted-foreground)]">个高危熔断 / 止损复核项目</span>
          </div>
          <div className="mt-4 min-h-0 flex-1 space-y-2">
            {decision.killList.length === 0 ? (
              <div className="rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-4 text-xs text-[var(--status-success)]">
                当前无触发止损红线（CPI/SPI &lt; 0.75 或未关闭严重级 RAID）的在途项目
              </div>
            ) : decision.killList.slice(0, 4).map((item) => (
              <Link
                key={item.projectId}
                href={`/projects/${item.projectId}?tab=finance`}
                className="block rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 transition-opacity hover:opacity-85"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-medium text-[var(--foreground)]">{item.name}</span>
                  <span className="shrink-0 font-mono text-xs font-bold text-[var(--status-danger)]">CPI {item.cpiWithPending.toFixed(2)}</span>
                </div>
                <div
                  className="mt-0.5 line-clamp-2 font-mono text-[11px] text-[var(--subtle-foreground)]"
                  title={`${item.code} · ${item.reasons.join("；")}`}
                >
                  {item.code} · {item.reasons.join("；")}
                </div>
              </Link>
            ))}
            {hiddenKillCount > 0 ? (
              <Link href="/portfolios?filter=kill" className="block rounded-xl border border-dashed border-[var(--status-danger-border)] px-3 py-2 text-xs font-medium text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-bg)]">
                另有 {hiddenKillCount} 项需止损复核，前往组合看板查看全部 →
              </Link>
            ) : null}
          </div>
          {decision.severeDeviationCount > 0 ? (
            <Link
              href="/portfolios"
              className="mt-3 block text-[11px] leading-relaxed text-[var(--muted-foreground)] transition-colors hover:text-[var(--primary)]"
            >
              另有 {decision.severeDeviationCount} 个项目存在严重偏差预警（未达止损红线）→ 组合看板
            </Link>
          ) : null}
          <Link href="/portfolios?filter=kill" className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline">
            复核止损清单 <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>
      </div>

      {/* 组合结果总览 */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-3 p-[var(--density-pad)] pb-3">
          <div>
            <CardTitle>{t("portfolioHealthTitle")}</CardTitle>
            <CardDescription>按项目组合汇总的投入产出与预算帽占用，点击进入组合驾驶舱</CardDescription>
          </div>
          <Link href="/portfolios" className="shrink-0 text-xs font-medium text-[var(--primary)] hover:underline">{t("viewAll")}</Link>
        </CardHeader>
        {summary.portfolios.length === 0 ? (
          <div className="p-5 pt-2">
            <EmptyState compact title="尚未建立项目组合" description="可在「项目组合与立项」中创建组合并归集项目。" />
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-[var(--border)]">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="bg-[var(--muted)]/60 text-xs text-[var(--subtle-foreground)]">
                <tr>
                  <th className="px-5 py-2.5 font-medium">组合</th>
                  <th className="px-3 py-2.5 font-medium">项目数</th>
                  <th className="px-3 py-2.5 font-medium">整体进度</th>
                  <th className="px-3 py-2.5 font-medium">健康度</th>
                  <th className="px-3 py-2.5 text-right font-medium">CPI / SPI</th>
                  <th className="px-3 py-2.5 text-right font-medium">预算帽占用</th>
                  <th className="px-5 py-2.5 text-right font-medium">BAC / AC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {summary.portfolios.map((rollup) => (
                  <tr key={rollup.portfolio.id} className="h-[var(--density-row-h)] hover:bg-[var(--muted)]/50">
                    <td className="px-5 py-2">
                      <Link href="/portfolios" className="font-medium text-[var(--foreground)] hover:text-[var(--primary)]">
                        {rollup.portfolio.name}
                      </Link>
                      <div className="font-mono text-xs text-[var(--subtle-foreground)]">{rollup.portfolio.code}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-[var(--muted-foreground)]">{rollup.projectCount}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <Progress value={rollup.avgProgress} className="w-20" />
                        <span className="w-9 font-mono text-xs text-[var(--foreground)]">{Math.round(rollup.avgProgress)}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--foreground)]">
                        <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[rollup.effectiveRagStatus ?? rollup.derivedRagStatus ?? rollup.portfolio.ragStatus])} />
                        {tDomain(`evmHealth.${rollup.health}`)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs">
                      <span className={ratioToneClass(rollup.cpi)}>{rollup.cpi.toFixed(2)}</span>
                      <span className="text-[var(--subtle-foreground)]"> / </span>
                      <span className={ratioToneClass(rollup.spi)}>{rollup.spi.toFixed(2)}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs">
                      {rollup.isOverBudgetCap ? (
                        <Badge variant="danger">
                          超帽{rollup.budgetCapUsagePct != null ? ` ${Math.round(rollup.budgetCapUsagePct)}%` : ""}
                        </Badge>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">
                          {rollup.budgetCapUsagePct != null ? `${Math.round(rollup.budgetCapUsagePct)}%` : "—"}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-2 text-right font-mono text-xs text-[var(--muted-foreground)]">
                      {formatWan(rollup.bac)} / {formatWan(rollup.ac)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
