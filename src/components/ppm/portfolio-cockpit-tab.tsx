"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import type { ExecutiveSummaryDTO, ProjectFinancialSummaryDTO } from "@/types/domain";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CockpitKpiStrip } from "@/components/ppm/cockpit-kpi-strip";
import { EvmQuadrantChart } from "@/components/ppm/evm-quadrant-chart";
import { CapexOpexChart } from "@/components/ppm/capex-opex-chart";
import { PortfolioRollupTable } from "@/components/ppm/portfolio-rollup-table";

interface PortfolioCockpitTabProps {
  summary: ExecutiveSummaryDTO;
  activeProjectFinancials: ProjectFinancialSummaryDTO[];
  selectedProjectId: string | null;
  selectedProjectSummary: ProjectFinancialSummaryDTO | null;
  collapsedPortfolios: Set<string>;
  collapsedPrograms: Set<string>;
  canManagePortfolio: boolean;
  initialKillOnly?: boolean;
  onSelectProject: (projectId: string | null) => void;
  onTogglePortfolio: (portfolioId: string) => void;
  onToggleProgram: (programId: string) => void;
  onRequestKill: (project: ProjectFinancialSummaryDTO) => void;
}

export function PortfolioCockpitTab({
  summary,
  activeProjectFinancials,
  selectedProjectId,
  selectedProjectSummary,
  collapsedPortfolios,
  collapsedPrograms,
  canManagePortfolio,
  initialKillOnly = false,
  onSelectProject,
  onTogglePortfolio,
  onToggleProgram,
  onRequestKill,
}: PortfolioCockpitTabProps) {
  const [killOnly, setKillOnly] = React.useState(initialKillOnly);
  React.useEffect(() => {
    setKillOnly(initialKillOnly);
  }, [initialKillOnly]);

  const burnPct = summary.totalBac > 0 ? Math.round((summary.totalAc / summary.totalBac) * 100) : 0;
  const killProjects = React.useMemo(
    () => activeProjectFinancials.filter((pf) => Boolean(pf.needsKillReview)),
    [activeProjectFinancials]
  );

  const killFocusCard = (killOnly || killProjects.length > 0) && (
    <Card className={killOnly ? "border-[var(--status-danger-border)]" : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-[var(--density-pad)] py-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
          <span className="text-[13px] font-semibold text-[var(--foreground)]">止损复核聚焦</span>
          <span className="rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-danger)]">
            建议止损 {killProjects.length}
          </span>
        </div>
        {killOnly ? (
          <button
            type="button"
            onClick={() => setKillOnly(false)}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--card-solid)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
          >
            查看全部组合
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setKillOnly(true)}
            className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-danger)] transition-colors hover:opacity-85"
          >
            仅看建议止损 ({killProjects.length})
          </button>
        )}
      </div>
      {killOnly ? (
        <div className="space-y-2 border-t border-[var(--border)] px-[var(--density-pad)] py-3">
          {killProjects.length === 0 ? (
            <div className="rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-4 text-xs text-[var(--status-success)]">
              当前无触发止损红线（CPI/SPI &lt; 0.75 或未关闭严重级 RAID）的在途项目
            </div>
          ) : (
            killProjects.map((pf) => {
              const reasons = pf.killReviewReasons ?? [];
              const reasonText = reasons.length > 0 ? reasons.join("；") : "绩效严重偏差，建议止损复审";
              return (
                <div
                  key={pf.project.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/60 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-[var(--foreground)]">
                        {pf.project.name}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--subtle-foreground)]">
                        {pf.project.code}
                      </span>
                    </div>
                    <div
                      className="mt-0.5 line-clamp-2 text-[11px] text-[var(--status-danger)]"
                      title={reasonText}
                    >
                      触发原因：{reasonText}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--muted-foreground)]">
                      <span>CPI {pf.evm.cpi.toFixed(2)}</span>
                      <span>SPI {pf.evm.spi.toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      href={`/projects/${pf.project.id}?tab=finance`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--card-solid)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
                    >
                      项目财务 <ArrowRight className="h-3 w-3" />
                    </Link>
                    {canManagePortfolio ? (
                      <button
                        type="button"
                        onClick={() => onRequestKill(pf)}
                        className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--card-solid)] px-2.5 py-1 text-xs font-medium text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-bg)]"
                      >
                        止损终止
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}
    </Card>
  );
  if (killOnly) {
    return (
      <div key="cockpit" className="orbit-panel-in space-y-[var(--density-gap)]">
        {killFocusCard}
      </div>
    );
  }
  return (
    <div key="cockpit" className="orbit-panel-in space-y-[var(--density-gap)]">
      {killFocusCard}
      <CockpitKpiStrip summary={summary} burnPct={burnPct} />
      <div className="grid gap-[var(--density-gap)] lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="p-[var(--density-pad)] pb-2">
            <CardTitle>EVM 绩效象限图 (SPI × CPI)</CardTitle>
            <CardDescription>
              气泡面积代表项目预算 BAC；悬停查看明细，点击气泡与下方三级台账双向联动
            </CardDescription>
          </CardHeader>
          <CardContent className="p-[var(--density-pad)] pt-1">
            <EvmQuadrantChart
              items={activeProjectFinancials}
              selectedProjectId={selectedProjectId}
              onSelectProject={onSelectProject}
            />
          </CardContent>
        </Card>
        <Card className="lg:col-span-5">
          <CardHeader className="p-[var(--density-pad)] pb-2">
            <CardTitle>CAPEX vs OPEX 预算与执行对比</CardTitle>
            <CardDescription>
              按工时批准时的固化费率快照与 CAPEX/OPEX 归属自动核算
            </CardDescription>
          </CardHeader>
          <CardContent className="p-[var(--density-pad)] pt-1">
            <CapexOpexChart
              capexPlanned={summary.capexPlanned}
              capexActual={summary.capexActual}
              opexPlanned={summary.opexPlanned}
              opexActual={summary.opexActual}
            />
          </CardContent>
        </Card>
      </div>

      <PortfolioRollupTable
        summary={summary}
        selectedProjectId={selectedProjectId}
        selectedProjectSummary={selectedProjectSummary}
        collapsedPortfolios={collapsedPortfolios}
        collapsedPrograms={collapsedPrograms}
        canManagePortfolio={canManagePortfolio}
        onSelectProject={onSelectProject}
        onTogglePortfolio={onTogglePortfolio}
        onToggleProgram={onToggleProgram}
        onRequestKill={onRequestKill}
      />
    </div>
  );
}
