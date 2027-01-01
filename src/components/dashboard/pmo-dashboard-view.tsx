"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle, ArrowRight, ClipboardCheck, Clock, Diamond, FileCheck2, Gauge, PieChart, ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { computeUtcOverdueDays, formatUtcMonthDayLocalized } from "@/lib/date-key";
import { summarizePmoRedlines } from "@/lib/dashboard-role";
import { IMPACT_STYLES } from "@/types/domain";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWan, type DashboardViewProps } from "@/components/dashboard/dashboard-types";

export function PmoDashboardView(props: DashboardViewProps) {
  const {
    summary, projectFinancials, pendingDemands, pendingChanges, pendingChangeCount,
    pendingTimesheetCount, overloadedResourceCount, avgUtilizationPct,
    highRaidItems, upcomingMilestones, todayUtcKey,
  } = props;
  const locale = useLocale();
  const tDomain = useTranslations("domain");
  const redlines = React.useMemo(
    () => summarizePmoRedlines({ pendingChangeCount, projectFinancials, portfolios: summary.portfolios }),
    [pendingChangeCount, projectFinancials, summary.portfolios]
  );

  const stats = [
    {
      key: "demands", label: "待审需求", count: summary.pendingDemandCount, href: "/portfolios?tab=demands",
      hint: "提交 / 评审中的立项申请", icon: ClipboardCheck,
    },
    {
      key: "changes", label: "待批变更单", count: pendingChangeCount, href: "/projects",
      hint: "影响工期与预算的 CHANGE 待拍板", icon: FileCheck2,
    },
    {
      key: "timesheets", label: "全空间待审工时", count: pendingTimesheetCount, href: "/timesheets",
      hint: "待当前审批人处理的周工时单", icon: Clock,
    },
    {
      key: "resources", label: "超载冲突人数", count: overloadedResourceCount, href: "/resources",
      hint: `本周资源池平均负载 ${avgUtilizationPct}%`, icon: Gauge,
    },
  ];
  const reminderCount =
    redlines.missingEstimateProjects.length +
    redlines.missingBaselineProjects.length +
    redlines.overBudgetPortfolios.length;

  return (
    <div className="space-y-[var(--density-gap)]">
      <div className="orbit-stagger grid gap-[var(--density-gap)] sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          const alert = stat.count > 0;
          return (
            <Link
              key={stat.key}
              href={stat.href}
              className="surface-interactive group flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-[var(--density-pad)] shadow-[var(--shadow-card)] hover:border-[var(--border-strong)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--muted-foreground)]">{stat.label}</span>
                <Icon className={cn("h-4 w-4", alert ? "text-[var(--status-warning)]" : "text-[var(--subtle-foreground)]")} />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className={cn("font-mono text-[26px] font-bold leading-none tracking-tight", alert ? "text-[var(--foreground)]" : "text-[var(--subtle-foreground)]")}>
                  {stat.count}
                </span>
                <ArrowRight className="h-4 w-4 text-[var(--subtle-foreground)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
              </div>
              <div className="mt-2 truncate text-[11px] text-[var(--subtle-foreground)]">{stat.hint}</div>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-[var(--density-gap)] lg:grid-cols-12">
        {/* 左栏：PMO 治理审批收件箱 */}
        <Card className="p-[var(--density-pad)] lg:col-span-7">
          <CardHeader className="p-0 pb-3">
            <CardTitle>PMO 治理审批收件箱</CardTitle>
            <CardDescription>待批变更、待审需求与估算 / 基线缺口集中处理</CardDescription>
          </CardHeader>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--foreground)]">待批变更单 ({pendingChangeCount})</h3>
              <span className="flex items-center gap-2">
                {pendingChangeCount > pendingChanges.length ? (
                  <span className="text-[11px] text-[var(--subtle-foreground)]">显示最近 {pendingChanges.length} 条</span>
                ) : null}
                <Link href="/projects" className="text-xs font-medium text-[var(--primary)] hover:underline">进入项目</Link>
              </span>
            </div>
            {pendingChanges.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-2.5 text-xs text-[var(--muted-foreground)]">
                当前没有待审批的变更单
              </p>
            ) : pendingChanges.map((change) => (
              <Link
                key={change.id}
                href={`/projects/${change.projectId}?tab=raid`}
                className="block rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3.5 py-2.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-medium text-[var(--foreground)]">
                    <span className="mr-1.5 font-mono text-xs text-[var(--primary)]">{change.code}</span>
                    {change.title}
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--subtle-foreground)]">{change.project?.name}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                  <span>影响工期 {change.impactScheduleDays != null ? `${change.impactScheduleDays > 0 ? "+" : ""}${change.impactScheduleDays} 天` : "未评估"}</span>
                  <span>影响预算 {change.impactBudget != null ? formatWan(change.impactBudget) : "未评估"}</span>
                </div>
              </Link>
            ))}
          </section>

          <section className="mt-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--foreground)]">待审需求 ({summary.pendingDemandCount})</h3>
              <Link href="/portfolios?tab=demands" className="text-xs font-medium text-[var(--primary)] hover:underline">需求池</Link>
            </div>
            {pendingDemands.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-2.5 text-xs text-[var(--muted-foreground)]">
                当前没有待评审的立项需求
              </p>
            ) : pendingDemands.slice(0, 4).map((demand) => (
              <Link
                key={demand.id}
                href={`/portfolios?tab=demands&demandId=${demand.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3.5 py-2 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
              >
                <span className="min-w-0 truncate text-[13px] font-medium text-[var(--foreground)]">
                  <span className="mr-1.5 font-mono text-xs text-[var(--primary)]">{demand.code}</span>
                  {demand.title}
                </span>
                <span className="shrink-0 font-mono text-xs text-[var(--muted-foreground)]">申请 {formatWan(demand.estimatedBudget)}</span>
              </Link>
            ))}
          </section>

          <section className="mt-5 space-y-2">
            <h3 className="text-xs font-semibold text-[var(--foreground)]">缺估算 / 基线 / 超帽提醒 ({reminderCount})</h3>
            {reminderCount === 0 ? (
              <p className="rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-2.5 text-xs text-[var(--status-success)]">
                无缺估算、未设基线或超预算帽的组合
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {redlines.missingEstimateProjects.slice(0, 3).map((item) => (
                  <Link key={`est-${item.projectId}`} href={`/projects/${item.projectId}?tab=wbs`} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-xs">
                    <span className="truncate font-medium text-[var(--foreground)]">{item.name}</span>
                    <span className="shrink-0 font-mono text-[var(--status-warning)]">缺估算 {item.unestimatedLeafCount} 项</span>
                  </Link>
                ))}
                {redlines.missingBaselineProjects.slice(0, 3).map((item) => (
                  <Link key={`base-${item.projectId}`} href={`/projects/${item.projectId}?tab=wbs`} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2 text-xs">
                    <span className="truncate font-medium text-[var(--foreground)]">{item.name}</span>
                    <span className="shrink-0 text-[var(--muted-foreground)]">未设生效基线</span>
                  </Link>
                ))}
                {redlines.overBudgetPortfolios.slice(0, 3).map((item) => (
                  <Link key={`cap-${item.portfolioId}`} href="/portfolios" className="flex items-center justify-between gap-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs sm:col-span-2">
                    <span className="truncate font-medium text-[var(--foreground)]">组合「{item.name}」</span>
                    <span className="shrink-0 font-mono text-[var(--status-danger)]">
                      超预算帽{item.budgetCapUsagePct != null ? ` ${Math.round(item.budgetCapUsagePct)}%` : ""}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </Card>

        {/* 右栏：跨项目风控与汇报准备 */}
        <Card className="p-[var(--density-pad)] lg:col-span-5">
          <CardHeader className="p-0 pb-3">
            <CardTitle>跨项目风控与汇报准备</CardTitle>
            <CardDescription>高危 RAID、即将到期与逾期未达成里程碑及汇报直达入口</CardDescription>
          </CardHeader>

          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
              <AlertTriangle className="h-3.5 w-3.5 text-[var(--status-danger)]" />
              高危 RAID ({highRaidItems.length})
            </div>
            {highRaidItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--muted-foreground)]">暂无高优风险与问题</p>
            ) : highRaidItems.slice(0, 4).map((item) => (
              <Link
                key={item.id}
                href={`/projects/${item.projectId}?tab=raid`}
                className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2 transition-colors hover:border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)]"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-[var(--foreground)]">{item.title}</div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--subtle-foreground)]">
                    {item.code} · {item.project?.name}
                  </div>
                </div>
                <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", IMPACT_STYLES[item.severity])}>
                  {tDomain(`impactLevels.${item.severity}`)}
                </span>
              </Link>
            ))}
          </section>

          <section className="mt-5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
              <Diamond className="h-3.5 w-3.5 text-[var(--status-warning)]" />
              即将到期 / 逾期未达成里程碑
            </div>
            {upcomingMilestones.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--muted-foreground)]">暂无即将到期或逾期未达成里程碑</p>
            ) : upcomingMilestones.slice(0, 4).map((ms) => {
              const overdueDays = ms.status !== "DONE" ? computeUtcOverdueDays(ms.endDate, todayUtcKey) : 0;
              return (
                <Link
                  key={ms.id}
                  href={`/projects/${ms.projectId}?taskId=${ms.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-[var(--foreground)]">{ms.title}</div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--subtle-foreground)]">
                      {ms.project?.name} · {ms.wbsCode}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {overdueDays > 0 ? (
                      <span className="rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]">
                        已逾期 {overdueDays} 天
                      </span>
                    ) : null}
                    <span className="font-mono text-xs text-[var(--muted-foreground)]">
                      {ms.endDate ? formatUtcMonthDayLocalized(ms.endDate, locale, "short") : "待定"}
                    </span>
                  </div>
                </Link>
              );
            })}
          </section>

          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-4">
            {[
              { href: "/portfolios", label: "组合驾驶舱", icon: PieChart },
              { href: "/governance", label: "治理与审计", icon: ShieldCheck },
              { href: "/timesheets", label: "工时审批", icon: Clock },
            ].map((link) => {
              const Icon = link.icon;
              return (
                <Link key={link.href} href={link.href} className="flex flex-col items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-2 py-2.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--primary)]">
                  <Icon className="h-4 w-4" />
                  {link.label}
                </Link>
              );
            })}
          </div>
        </Card>
      </div>

      {summary.overallHealth === "CRITICAL" ? (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            组合整体健康度为严重偏差（CPI {summary.overallCpi.toFixed(2)} / SPI {summary.overallSpi.toFixed(2)}），请优先复核 {redlines.criticalProjects.length} 个高危项目与待批变更。
          </span>
        </div>
      ) : null}
    </div>
  );
}
