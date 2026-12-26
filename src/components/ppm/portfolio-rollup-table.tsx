"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Layers,
  PieChart,
  X,
} from "lucide-react";
import {
  PROJECT_STATUS_LABELS,
  RAG_DOT_STYLES,
  RAG_LABELS,
  type ExecutiveSummaryDTO,
  type ProjectFinancialSummaryDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { fmtWan, ratioTone } from "@/components/ppm/ppm-formatters";

interface PortfolioRollupTableProps {
  summary: ExecutiveSummaryDTO;
  selectedProjectId: string | null;
  selectedProjectSummary: ProjectFinancialSummaryDTO | null;
  collapsedPortfolios: Set<string>;
  collapsedPrograms: Set<string>;
  canManagePortfolio: boolean;
  onSelectProject: (projectId: string | null) => void;
  onTogglePortfolio: (portfolioId: string) => void;
  onToggleProgram: (programId: string) => void;
  onRequestKill: (project: ProjectFinancialSummaryDTO) => void;
}

export function PortfolioRollupTable({
  summary,
  selectedProjectId,
  selectedProjectSummary,
  collapsedPortfolios,
  collapsedPrograms,
  canManagePortfolio,
  onSelectProject,
  onTogglePortfolio,
  onToggleProgram,
  onRequestKill,
}: PortfolioRollupTableProps) {
  const renderProjectRow = (pf: ProjectFinancialSummaryDTO, indentPx: number) => {
    const isSelected = selectedProjectId === pf.project.id;
    return (
      <tr
        key={pf.project.id}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest("a") || target.closest("button")) return;
          onSelectProject(isSelected ? null : pf.project.id);
        }}
        className={cn(
          "h-[var(--density-row-h)] cursor-pointer transition-colors",
          isSelected
            ? "bg-[var(--secondary)] shadow-[inset_3px_0_0_var(--primary)]"
            : "hover:bg-[var(--muted)]/50"
        )}
      >
        <td className="px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5" style={{ paddingLeft: indentPx }}>
            <FolderKanban className="h-3.5 w-3.5 shrink-0 text-[var(--subtle-foreground)]" />
            <Link
              href={`/projects/${pf.project.id}`}
              className="truncate font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
            >
              {pf.project.name}
            </Link>
            <span className="shrink-0 font-mono text-[11px] text-[var(--subtle-foreground)]">
              {pf.project.code}
            </span>
            {pf.isOnHold || pf.evm.pvFrozen ? (
              <span
                className="rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-warning)]"
                title="项目处于暂停状态，PV 已冻结计提"
              >
                {PROJECT_STATUS_LABELS.ON_HOLD} · PV冻结
              </span>
            ) : null}
            {pf.needsKillReview ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]"
                title={(pf.killReviewReasons ?? []).join("；") || "绩效严重偏差，建议止损复审"}
              >
                <AlertTriangle className="h-2.5 w-2.5" />
                建议止损复审
              </span>
            ) : null}
            {pf.needsKillReview && canManagePortfolio ? (
              <button
                type="button"
                onClick={() => onRequestKill(pf)}
                className="rounded border border-[var(--status-danger-border)] bg-[var(--card-solid)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-bg)]"
              >
                止损终止
              </button>
            ) : null}
          </div>
        </td>
        <td className="whitespace-nowrap px-3 py-2">
          <span className="inline-flex items-center gap-1.5 text-xs">
            <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[pf.project.ragStatus])} />
            {RAG_LABELS[pf.project.ragStatus]}
          </span>
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-2">
            <Progress value={pf.project.progress} className="w-16" />
            <span className="w-9 font-mono text-xs">{pf.project.progress}%</span>
          </div>
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
          {fmtWan(pf.evm.bac)}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
          {fmtWan(pf.evm.ac)}
        </td>
        <td
          className={cn(
            "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-semibold",
            ratioTone(pf.evm.cpi)
          )}
        >
          {pf.evm.cpi.toFixed(2)}
        </td>
        <td
          className={cn(
            "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-semibold",
            ratioTone(pf.evm.spi)
          )}
        >
          {pf.evm.spi.toFixed(2)}
        </td>
        <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs">
          {pf.highRaidCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-danger)]">
              <AlertTriangle className="h-3 w-3" />
              {pf.highRaidCount}
            </span>
          ) : (
            <span className="text-[var(--subtle-foreground)]">—</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-col gap-2 p-[var(--density-pad)] pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>战略组合三级聚合视图</CardTitle>
          <CardDescription className="mt-1">
            按 BAC（无预算时按总工时）加权聚合进度，默认排除已归档与已终止项目；ON_HOLD 冻结 PV 计提
          </CardDescription>
        </div>
        {selectedProjectSummary ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-full border border-[var(--primary)]/25 bg-[var(--secondary)] px-3 py-1 text-xs">
            <span className="font-medium text-[var(--secondary-foreground)]">
              已锁定：
              <span className="ml-1 font-mono font-semibold">
                {selectedProjectSummary.project.code}
              </span>
            </span>
            <Link
              href={`/projects/${selectedProjectSummary.project.id}`}
              className="inline-flex items-center gap-0.5 font-medium text-[var(--primary)] hover:underline"
            >
              打开
              <ArrowRight className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={() => onSelectProject(null)}
              aria-label="清除项目联动锁定"
              className="rounded-full p-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : null}
      </CardHeader>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-[13px]">
          <thead className="border-y border-[var(--border)] bg-[var(--muted)]/60 text-xs text-[var(--subtle-foreground)]">
            <tr>
              <th className="min-w-[300px] whitespace-nowrap px-4 py-2.5 font-medium">
                层级 / 名称
              </th>
              <th className="w-28 whitespace-nowrap px-3 py-2.5 font-medium">健康度</th>
              <th className="w-32 whitespace-nowrap px-3 py-2.5 font-medium">加权进度</th>
              <th className="w-28 whitespace-nowrap px-3 py-2.5 text-right font-medium">
                预算 BAC
              </th>
              <th className="w-24 whitespace-nowrap px-3 py-2.5 text-right font-medium">
                实际 AC
              </th>
              <th className="w-16 whitespace-nowrap px-3 py-2.5 text-right font-medium">CPI</th>
              <th className="w-16 whitespace-nowrap px-3 py-2.5 text-right font-medium">SPI</th>
              <th className="w-20 whitespace-nowrap px-4 py-2.5 text-right font-medium">
                高优RAID
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {summary.portfolios.map((ptfRoll) => {
              const ptfCollapsed = collapsedPortfolios.has(ptfRoll.portfolio.id);
              const ptfEffRag = ptfRoll.effectiveRagStatus ?? ptfRoll.portfolio.ragStatus;
              const ptfTip = ptfRoll.ragOverridden
                ? `自动派生：${RAG_LABELS[ptfRoll.derivedRagStatus ?? ptfEffRag]}；人工覆盖原因：${ptfRoll.portfolio.ragOverrideReason ?? "未填写"}`
                : undefined;
              return (
                <React.Fragment key={ptfRoll.portfolio.id}>
                  <tr className="h-[var(--density-row-h)] bg-[var(--secondary)]/55 font-semibold">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onTogglePortfolio(ptfRoll.portfolio.id)}
                        className="flex flex-wrap items-center gap-2 text-left"
                      >
                        {ptfCollapsed ? (
                          <ChevronRight className="h-4 w-4 text-[var(--primary)]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[var(--primary)]" />
                        )}
                        <PieChart className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                        <span className="text-[var(--foreground)]">{ptfRoll.portfolio.name}</span>
                        <span className="font-mono text-[11px] font-normal text-[var(--subtle-foreground)]">
                          {ptfRoll.portfolio.code}
                        </span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs font-normal" title={ptfTip}>
                      <span className="inline-flex items-center gap-1.5">
                        <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[ptfEffRag])} />
                        {RAG_LABELS[ptfEffRag]}
                        {ptfRoll.ragOverridden ? (
                          <span className="rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1 py-0.5 text-[10px] text-[var(--status-warning)]">
                            人工覆盖
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <Progress value={ptfRoll.avgProgress} className="w-16" />
                        <span className="w-9 font-mono text-xs">{ptfRoll.avgProgress}%</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs">
                      <div>{fmtWan(ptfRoll.bac)}</div>
                      {ptfRoll.budgetCapUsagePct != null ? (
                        <div
                          className={cn(
                            "mt-0.5 text-[10px] font-normal",
                            ptfRoll.isOverBudgetCap
                              ? "font-semibold text-[var(--status-danger)]"
                              : "text-[var(--subtle-foreground)]"
                          )}
                          title={`预算上限 ${fmtWan(ptfRoll.portfolio.budgetCap)}`}
                        >
                          帽用 {ptfRoll.budgetCapUsagePct}%
                          {ptfRoll.isOverBudgetCap ? " 超帽" : ""}
                        </div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs">
                      {fmtWan(ptfRoll.ac)}
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs",
                        ratioTone(ptfRoll.cpi)
                      )}
                    >
                      {ptfRoll.cpi.toFixed(2)}
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs",
                        ratioTone(ptfRoll.spi)
                      )}
                    >
                      {ptfRoll.spi.toFixed(2)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-xs">
                      {ptfRoll.highRaidCount || "—"}
                    </td>
                  </tr>

                  {!ptfCollapsed
                    ? ptfRoll.programs.map((prgRoll) => {
                        const prgCollapsed = collapsedPrograms.has(prgRoll.program.id);
                        const prgEffRag = prgRoll.effectiveRagStatus ?? prgRoll.program.ragStatus;
                        const prgTip = prgRoll.ragOverridden
                          ? `自动派生：${RAG_LABELS[prgRoll.derivedRagStatus ?? prgEffRag]}；人工覆盖原因：${prgRoll.program.ragOverrideReason ?? "未填写"}`
                          : undefined;
                        return (
                          <React.Fragment key={prgRoll.program.id}>
                            <tr className="h-[var(--density-row-h)] bg-[var(--muted)]/55">
                              <td className="px-4 py-2">
                                <button
                                  type="button"
                                  style={{ paddingLeft: 20 }}
                                  onClick={() => onToggleProgram(prgRoll.program.id)}
                                  className="flex flex-wrap items-center gap-2 text-left text-xs font-semibold text-[var(--foreground)]"
                                >
                                  {prgCollapsed ? (
                                    <ChevronRight className="h-3.5 w-3.5 text-[var(--subtle-foreground)]" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5 text-[var(--subtle-foreground)]" />
                                  )}
                                  <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
                                  <span>{prgRoll.program.name}</span>
                                  <span className="font-mono text-[11px] font-normal text-[var(--subtle-foreground)]">
                                    {prgRoll.program.code}
                                  </span>
                                </button>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-xs" title={prgTip}>
                                <span className="inline-flex items-center gap-1.5">
                                  <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[prgEffRag])} />
                                  {RAG_LABELS[prgEffRag]}
                                  {prgRoll.ragOverridden ? (
                                    <span className="rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1 py-0.5 text-[10px] text-[var(--status-warning)]">
                                      覆盖
                                    </span>
                                  ) : null}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-2">
                                  <Progress value={prgRoll.avgProgress} className="w-16" />
                                  <span className="w-9 font-mono text-xs">{prgRoll.avgProgress}%</span>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
                                <div>{fmtWan(prgRoll.bac)}</div>
                                {prgRoll.budgetCapUsagePct != null ? (
                                  <div
                                    className={cn(
                                      "mt-0.5 text-[10px]",
                                      prgRoll.isOverBudgetCap
                                        ? "font-semibold text-[var(--status-danger)]"
                                        : "text-[var(--subtle-foreground)]"
                                    )}
                                    title={`预算上限 ${fmtWan(prgRoll.program.budgetCap)}`}
                                  >
                                    帽用 {prgRoll.budgetCapUsagePct}%
                                    {prgRoll.isOverBudgetCap ? " 超帽" : ""}
                                  </div>
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
                                {fmtWan(prgRoll.ac)}
                              </td>
                              <td
                                className={cn(
                                  "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-medium",
                                  ratioTone(prgRoll.cpi)
                                )}
                              >
                                {prgRoll.cpi.toFixed(2)}
                              </td>
                              <td
                                className={cn(
                                  "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-medium",
                                  ratioTone(prgRoll.spi)
                                )}
                              >
                                {prgRoll.spi.toFixed(2)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs">
                                {prgRoll.highRaidCount || "—"}
                              </td>
                            </tr>
                            {!prgCollapsed
                              ? prgRoll.projects.map((pf) => renderProjectRow(pf, 48))
                              : null}
                          </React.Fragment>
                        );
                      })
                    : null}

                  {!ptfCollapsed
                    ? ptfRoll.directProjects.map((pf) => renderProjectRow(pf, 24))
                    : null}
                </React.Fragment>
              );
            })}

            {summary.unassignedProjects.length > 0 ? (
              <>
                <tr className="bg-[var(--muted)]/70 text-xs font-semibold text-[var(--muted-foreground)]">
                  <td colSpan={8} className="px-4 py-2">
                    未归属组合的独立项目（{summary.unassignedProjects.length}）
                  </td>
                </tr>
                {summary.unassignedProjects.map((pf) => renderProjectRow(pf, 20))}
              </>
            ) : null}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
