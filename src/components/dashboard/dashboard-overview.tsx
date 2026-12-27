"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { enUS, zhCN } from "date-fns/locale";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Diamond,
  Gauge,
  PieChart,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  EVM_HEALTH_STYLES,
  IMPACT_STYLES,
  PROJECT_STATUS_STYLES,
  RAG_DOT_STYLES,
  TASK_STATUS_STYLES,
  type EvmHealth,
  type ProjectDTO,
  type RagStatus,
  type RaidItemDTO,
  type WbsTaskDTO,
} from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";

export interface DashboardOverviewProps {
  workspaceName: string;
  projects: ProjectDTO[];
  activeProjectCount: number;
  allTasksCount: number;
  avgProgress: number;
  upcomingMilestones: WbsTaskDTO[];
  myTasks: WbsTaskDTO[];
  highRaidItems: RaidItemDTO[];
  pendingTimesheetCount: number;
  canApproveTimesheet: boolean;
  avgUtilizationPct: number;
  overloadedResourceCount: number;
  ppmSummary: {
    overallCpi: number;
    overallSpi: number;
    overallHealth: EvmHealth;
    pendingDemandCount: number;
    portfolioCount: number;
    ragCounts: Record<RagStatus, number>;
  };
}

const RING_RADIUS = 36;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function ratioTone(val: number): string {
  if (val < 0.85) return "text-[var(--status-danger)]";
  if (val < 0.95) return "text-[var(--status-warning)]";
  return "text-[var(--status-success)]";
}

export function DashboardOverview({
  workspaceName,
  projects,
  activeProjectCount,
  allTasksCount,
  avgProgress,
  upcomingMilestones,
  myTasks,
  highRaidItems,
  pendingTimesheetCount,
  canApproveTimesheet,
  avgUtilizationPct,
  overloadedResourceCount,
  ppmSummary,
}: DashboardOverviewProps) {
  const locale = useLocale();
  const t = useTranslations("dashboard");
  const tDomain = useTranslations("domain");
  const dateLocale = locale === "en-US" ? enUS : zhCN;

  const clampedProgress = Math.max(0, Math.min(100, Math.round(avgProgress)));
  const ringOffset = RING_CIRCUMFERENCE * (1 - clampedProgress / 100);
  const activeRatio =
    projects.length > 0 ? Math.round((activeProjectCount / projects.length) * 100) : 0;
  const nextMilestoneDate = upcomingMilestones[0]?.endDate
    ? format(new Date(upcomingMilestones[0].endDate), locale === "en-US" ? "MMM d" : "M月d日", {
        locale: dateLocale,
      })
    : null;

  return (
    <div className="space-y-[var(--density-gap)]">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1 text-xs font-medium text-[var(--subtle-foreground)]">
            {t("workspaceOverview", { workspace: workspaceName })}
          </div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[var(--foreground)]">
            {t("title")}
          </h1>
          <p className="mt-1 text-[13px] text-[var(--muted-foreground)]">
            {t("subtitle")}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            href="/governance"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3.5 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
          >
            <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
            {t("governanceLink")}
          </Link>
          <Link
            href="/projects"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all hover:-translate-y-px hover:bg-[var(--primary-hover)]"
          >
            {t("projectsLink")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Asymmetric Executive Bento Row */}
      <div className="orbit-stagger grid gap-[var(--density-gap)] lg:grid-cols-12">
        {/* Hero Progress & Health Ring */}
        <Card interactive className="flex flex-col justify-center p-[var(--density-pad)] lg:col-span-5">
          <div className="flex items-center gap-5">
            <div className="relative h-[88px] w-[88px] shrink-0">
              <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="44"
                  cy="44"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--border-strong)"
                  strokeWidth="7"
                />
                <circle
                  cx="44"
                  cy="44"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                  style={{
                    transition: "stroke-dashoffset 600ms var(--ease-spring)",
                  }}
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center font-mono text-lg font-bold tracking-tight text-[var(--foreground)]">
                {clampedProgress}%
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                  {t("portfolioHealthTitle")}
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    EVM_HEALTH_STYLES[ppmSummary.overallHealth]
                  )}
                >
                  {tDomain(`evmHealth.${ppmSummary.overallHealth}`)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-[var(--muted-foreground)]">
                {(["GREEN", "AMBER", "RED"] as const).map((rag) => (
                  <span key={rag} className="inline-flex items-center gap-1.5">
                    <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[rag])} />
                    <span>{tDomain(`rag.${rag}`)}</span>
                    <span className="font-mono font-semibold text-[var(--foreground)]">
                      {ppmSummary.ragCounts[rag] ?? 0}
                    </span>
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--muted)]/60 px-2 py-0.5 font-mono text-xs text-[var(--muted-foreground)]">
                  CPI
                  <strong className={cn("font-semibold", ratioTone(ppmSummary.overallCpi))}>
                    {ppmSummary.overallCpi.toFixed(2)}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--muted)]/60 px-2 py-0.5 font-mono text-xs text-[var(--muted-foreground)]">
                  SPI
                  <strong className={cn("font-semibold", ratioTone(ppmSummary.overallSpi))}>
                    {ppmSummary.overallSpi.toFixed(2)}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        </Card>

        {/* 3 Refined Compact KPI Cards (Data-first, no chunky icon boxes) */}
        <div className="grid gap-[var(--density-gap)] sm:grid-cols-3 lg:col-span-7">
          <Card interactive className="flex flex-col justify-between p-[var(--density-pad)]">
            <div className="text-xs font-medium text-[var(--muted-foreground)]">
              {t("kpiActiveProjects")}
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-mono text-[26px] font-bold leading-none tracking-tight text-[var(--foreground)]">
                {activeProjectCount}
              </span>
              <span className="font-mono text-xs text-[var(--subtle-foreground)]">
                {t("kpiTotalProjects", { count: projects.length })}
              </span>
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--muted)]">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-500"
                  style={{ width: `${activeRatio}%` }}
                />
              </div>
              <div className="font-mono text-[11px] text-[var(--subtle-foreground)]">
                {t("kpiActiveRatio", { ratio: activeRatio })}
              </div>
            </div>
          </Card>

          <Card interactive className="flex flex-col justify-between p-[var(--density-pad)]">
            <div className="text-xs font-medium text-[var(--muted-foreground)]">
              {t("kpiTotalTasks")}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono text-[26px] font-bold leading-none tracking-tight text-[var(--foreground)]">
                {allTasksCount}
              </span>
              <span className="text-xs text-[var(--subtle-foreground)]">
                {t("kpiIncludingMilestones")}
              </span>
            </div>
            <svg
              viewBox="0 0 120 26"
              className="mt-2.5 h-[26px] w-full"
              aria-hidden="true"
            >
              <path
                d="M2 22 C24 19, 36 17, 56 13 C78 9, 96 11, 118 4"
                fill="none"
                stroke="var(--primary)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="118" cy="4" r="2.8" fill="var(--primary)" />
            </svg>
          </Card>

          <Card interactive className="flex flex-col justify-between p-[var(--density-pad)]">
            <div className="text-xs font-medium text-[var(--muted-foreground)]">
              {t("kpiPendingMilestones")}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono text-[26px] font-bold leading-none tracking-tight text-[var(--foreground)]">
                {upcomingMilestones.length}
              </span>
              <span className="font-mono text-xs text-[var(--status-warning)]">
                {nextMilestoneDate
                  ? t("kpiNextMilestone", { date: nextMilestoneDate })
                  : t("kpiNoSchedule")}
              </span>
            </div>
            <svg
              viewBox="0 0 120 26"
              className="mt-2.5 h-[26px] w-full"
              aria-hidden="true"
            >
              <path
                d="M2 20 C26 21, 44 12, 68 14 C88 15, 102 8, 118 6"
                fill="none"
                stroke="var(--status-warning)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="118" cy="6" r="2.8" fill="var(--status-warning)" />
            </svg>
          </Card>
        </div>
      </div>

      {/* 3-Column Operational Pulse Strip */}
      <div className="orbit-stagger grid gap-[var(--density-gap)] md:grid-cols-3">
        <Link
          href="/resources"
          className="surface-interactive group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] hover:border-[var(--border-strong)]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                overloadedResourceCount > 0
                  ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                  : "bg-[var(--secondary)] text-[var(--primary)]"
              )}
            >
              <Gauge className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)]">
                {t("pulseResourceTitle")}
              </div>
              <div className="mt-0.5 truncate font-mono text-xs text-[var(--muted-foreground)]">
                {t("pulseAvgUtilization", { pct: avgUtilizationPct })} ·{" "}
                {overloadedResourceCount > 0 ? (
                  <span className="font-semibold text-[var(--status-danger)]">
                    {t("pulseOverloadedCount", { count: overloadedResourceCount })}
                  </span>
                ) : (
                  <span>{t("pulseCapacityHealthy")}</span>
                )}
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[var(--subtle-foreground)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
        </Link>

        <Link
          href="/timesheets"
          className="surface-interactive group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] hover:border-[var(--border-strong)]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                pendingTimesheetCount > 0
                  ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                  : "bg-[var(--status-success-bg)] text-[var(--status-success)]"
              )}
            >
              <Clock className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)]">
                {canApproveTimesheet
                  ? t("pulseTimesheetApprovalTitle")
                  : t("pulseMyTimesheetTitle")}
              </div>
              <div className="mt-0.5 truncate text-xs text-[var(--muted-foreground)]">
                {canApproveTimesheet ? (
                  pendingTimesheetCount > 0 ? (
                    <span className="font-medium text-[var(--status-warning)]">
                      {t("pulsePendingTimesheets", { count: pendingTimesheetCount })}
                    </span>
                  ) : (
                    <span>{t("pulseNoPendingTimesheets")}</span>
                  )
                ) : (
                  <span>{t("pulseTimesheetHint")}</span>
                )}
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[var(--subtle-foreground)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
        </Link>

        <Link
          href="/portfolios"
          className="surface-interactive group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] hover:border-[var(--border-strong)]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                ppmSummary.overallHealth === "CRITICAL"
                  ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                  : ppmSummary.overallHealth === "WATCH"
                    ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    : "bg-[var(--secondary)] text-[var(--primary)]"
              )}
            >
              <PieChart className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)]">
                {t("pulsePpmTitle")}
              </div>
              <div className="mt-0.5 truncate font-mono text-xs text-[var(--muted-foreground)]">
                CPI {ppmSummary.overallCpi.toFixed(2)} · SPI {ppmSummary.overallSpi.toFixed(2)} ·{" "}
                {ppmSummary.pendingDemandCount > 0 ? (
                  <span className="font-sans font-medium text-[var(--status-warning)]">
                    {t("pulsePendingDemands", { count: ppmSummary.pendingDemandCount })}
                  </span>
                ) : (
                  <span className="font-sans">
                    {t("pulseActivePortfolios", { count: ppmSummary.portfolioCount })}
                  </span>
                )}
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[var(--subtle-foreground)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
        </Link>
      </div>

      {/* Primary Workspace Grid: Project Table (8) + Milestones Rail (4) */}
      <div className="grid gap-[var(--density-gap)] lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-3 p-[var(--density-pad)] pb-3">
            <div>
              <CardTitle>{t("projectOverviewTitle")}</CardTitle>
              <CardDescription>{t("projectOverviewDesc")}</CardDescription>
            </div>
            <Link
              href="/projects"
              className="shrink-0 text-xs font-medium text-[var(--primary)] hover:underline"
            >
              {t("viewAll")}
            </Link>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {projects.length === 0 ? (
              <div className="p-5 pt-2">
                <EmptyState
                  compact
                  title={t("emptyProjectsTitle")}
                  description={t("emptyProjectsDesc")}
                />
              </div>
            ) : (
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead className="border-y border-[var(--border)] bg-[var(--muted)]/60 text-xs text-[var(--subtle-foreground)]">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">{t("colProject")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("colStatus")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("colHealth")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("colOwner")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("colProgress")}</th>
                    <th className="px-5 py-2.5 text-right font-medium">{t("colCompletedTasks")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {projects.map((project) => (
                    <tr
                      key={project.id}
                      className="h-[var(--density-row-h)] transition-colors hover:bg-[var(--muted)]/50"
                    >
                      <td className="px-5 py-2">
                        <Link
                          href={`/projects/${project.id}`}
                          className="font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                        >
                          {project.name}
                        </Link>
                        <div className="font-mono text-xs text-[var(--subtle-foreground)]">
                          {project.code}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium",
                            PROJECT_STATUS_STYLES[project.status]
                          )}
                        >
                          {tDomain(`projectStatus.${project.status}`)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--foreground)]">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full",
                              RAG_DOT_STYLES[project.ragStatus]
                            )}
                          />
                          {tDomain(`rag.${project.ragStatus}`)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-[var(--muted-foreground)]">
                        {project.owner?.name ?? t("unassigned")}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2.5">
                          <Progress value={project.progress} className="w-20" />
                          <span className="w-9 font-mono text-xs font-medium text-[var(--foreground)]">
                            {project.progress}%
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2 text-right font-mono text-xs text-[var(--muted-foreground)]">
                        {project.doneTaskCount} / {project.taskCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        {/* Upcoming Milestones Rail */}
        <Card className="p-[var(--density-pad)] lg:col-span-4">
          <div className="mb-4 flex flex-col gap-1">
            <CardTitle>{t("milestonesTitle")}</CardTitle>
            <CardDescription>{t("milestonesDesc")}</CardDescription>
          </div>

          {upcomingMilestones.length === 0 ? (
            <EmptyState compact title={t("emptyMilestonesTitle")} />
          ) : (
            <div className="relative space-y-2.5 pl-4 before:absolute before:bottom-3 before:left-[6px] before:top-3 before:w-px before:bg-[var(--border-strong)]">
              {upcomingMilestones.map((ms) => (
                <Link
                  key={ms.id}
                  href={`/projects/${ms.projectId}`}
                  className="group relative flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[15px] flex h-3 w-3 items-center justify-center rounded-[3px] border border-[var(--status-warning-border)] bg-[var(--card-solid)] rotate-45"
                  >
                    <span className="h-1.5 w-1.5 bg-[var(--status-warning)]" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-[var(--foreground)] group-hover:text-[var(--primary)]">
                      {ms.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[var(--subtle-foreground)]">
                      <Diamond className="h-3 w-3 shrink-0 text-[var(--status-warning)]" />
                      <span className="truncate">{ms.project?.name}</span>
                      <span className="font-mono">{ms.wbsCode}</span>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-[var(--muted-foreground)]">
                    {ms.endDate
                      ? format(new Date(ms.endDate), locale === "en-US" ? "MMM d" : "M/d", {
                          locale: dateLocale,
                        })
                      : t("tbd")}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Bottom Split: High RAID Warnings & My Tasks */}
      <div
        className={cn(
          "grid gap-[var(--density-gap)]",
          highRaidItems.length > 0 ? "lg:grid-cols-2" : "grid-cols-1"
        )}
      >
        {highRaidItems.length > 0 ? (
          <Card className="border-[var(--status-danger-border)] p-[var(--density-pad)]">
            <div className="mb-3.5 flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-[var(--status-danger)]" />
                  <CardTitle>{t("raidWarningsTitle")}</CardTitle>
                  <Badge variant="danger" className="font-mono">
                    {highRaidItems.length}
                  </Badge>
                </div>
                <CardDescription className="mt-1">{t("raidWarningsDesc")}</CardDescription>
              </div>
            </div>
            <div className="space-y-2">
              {highRaidItems.map((item) => (
                <Link
                  key={item.id}
                  href={`/projects/${item.projectId}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-3.5 py-2.5 transition-colors hover:border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                      <span className="font-mono font-semibold text-[var(--status-danger)]">
                        {item.code}
                      </span>
                      <span>·</span>
                      <span>{tDomain(`raidTypes.${item.type}`)}</span>
                      <span>·</span>
                      <span className="truncate">{item.project?.name}</span>
                    </div>
                    <div className="mt-1 truncate text-[13px] font-medium text-[var(--foreground)]">
                      {item.title}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      IMPACT_STYLES[item.severity]
                    )}
                  >
                    {tDomain(`impactLevels.${item.severity}`)}
                  </span>
                </Link>
              ))}
            </div>
          </Card>
        ) : null}

        <Card className="p-[var(--density-pad)]">
          <div className="mb-3.5 flex items-start justify-between gap-2">
            <div>
              <CardTitle>{t("myTasksTitle")}</CardTitle>
              <CardDescription className="mt-1">{t("myTasksDesc")}</CardDescription>
            </div>
            <Link
              href="/my-tasks"
              className="shrink-0 text-xs font-medium text-[var(--primary)] hover:underline"
            >
              {t("allTasks")}
            </Link>
          </div>
          {myTasks.length === 0 ? (
            <EmptyState compact title={t("emptyMyTasksTitle")} />
          ) : (
            <div className="space-y-2">
              {myTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/projects/${task.projectId}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3.5 py-2.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-[var(--foreground)]">
                      {task.title}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-xs text-[var(--subtle-foreground)]">
                      {task.project?.code} · {task.wbsCode} ·{" "}
                      {t("taskProgress", { progress: task.progress })}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium",
                      TASK_STATUS_STYLES[task.status]
                    )}
                  >
                    {tDomain(`taskStatus.${task.status}`)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
