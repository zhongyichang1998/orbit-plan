"use client";

import * as React from "react";
import { Layers, Pencil, PieChart, Plus, Trash2 } from "lucide-react";
import {
  PORTFOLIO_STATUS_LABELS,
  PORTFOLIO_STATUS_STYLES,
  type PortfolioDTO,
  type ProgramDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { fmtWan } from "@/components/ppm/ppm-formatters";

interface PortfolioManageTabProps {
  portfolios: PortfolioDTO[];
  programs: ProgramDTO[];
  canManagePortfolio: boolean;
  onOpenPtfModal: (ptf?: PortfolioDTO) => void;
  onDeletePtf: (ptf: PortfolioDTO) => void;
  onOpenPrgModal: (prg?: ProgramDTO) => void;
  onDeletePrg: (prg: ProgramDTO) => void;
}

export function PortfolioManageTab({
  portfolios,
  programs,
  canManagePortfolio,
  onOpenPtfModal,
  onDeletePtf,
  onOpenPrgModal,
  onDeletePrg,
}: PortfolioManageTabProps) {
  return (
    <div key="manage" className="orbit-panel-in grid gap-[var(--density-gap)] lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between p-[var(--density-pad)] pb-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <PieChart className="h-4 w-4 text-[var(--primary)]" />
              战略项目组合 (Portfolio)
            </CardTitle>
            <CardDescription>统筹年度战略主题与预算封顶</CardDescription>
          </div>
          {canManagePortfolio ? (
            <Button size="sm" onClick={() => onOpenPtfModal()}>
              <Plus className="h-3.5 w-3.5" />
              新建组合
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3 p-[var(--density-pad)] pt-0">
          {portfolios.length === 0 ? (
            <EmptyState compact title="暂无项目组合" />
          ) : (
            portfolios.map((ptf) => (
              <div
                key={ptf.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-4 transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[var(--secondary-foreground)]">
                        {ptf.code}
                      </span>
                      <span className="font-semibold text-[var(--foreground)]">{ptf.name}</span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px]",
                          PORTFOLIO_STATUS_STYLES[ptf.status]
                        )}
                      >
                        {PORTFOLIO_STATUS_LABELS[ptf.status]}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-xs text-[var(--muted-foreground)]">
                      财年 {ptf.fiscalYear} · 预算上限 {fmtWan(ptf.budgetCap)} · 主题：
                      <span className="font-sans">{ptf.strategicTheme ?? "—"}</span>
                    </div>
                    {ptf.ragOverrideReason ? (
                      <div className="mt-1 text-[11px] text-[var(--status-warning)]">
                        健康灯人工覆盖说明：{ptf.ragOverrideReason}
                      </div>
                    ) : null}
                    {ptf.description ? (
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        {ptf.description}
                      </p>
                    ) : null}
                  </div>
                  {canManagePortfolio ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0"
                        aria-label="编辑组合"
                        onClick={() => onOpenPtfModal(ptf)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                        aria-label="删除组合"
                        onClick={() => onDeletePtf(ptf)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between p-[var(--density-pad)] pb-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--status-success)]" />
              项目群 (Program)
            </CardTitle>
            <CardDescription>协同管理存在强依赖与共同业务目标的项目集合</CardDescription>
          </div>
          {canManagePortfolio ? (
            <Button size="sm" onClick={() => onOpenPrgModal()}>
              <Plus className="h-3.5 w-3.5" />
              新建项目群
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3 p-[var(--density-pad)] pt-0">
          {programs.length === 0 ? (
            <EmptyState compact title="暂无项目群" />
          ) : (
            programs.map((prg) => (
              <div
                key={prg.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-4 transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[var(--status-success)]">
                        {prg.code}
                      </span>
                      <span className="font-semibold text-[var(--foreground)]">{prg.name}</span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px]",
                          PORTFOLIO_STATUS_STYLES[prg.status]
                        )}
                      >
                        {PORTFOLIO_STATUS_LABELS[prg.status]}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[var(--muted-foreground)]">
                      所属组合：{prg.portfolio?.name ?? "未绑定"} · 预算上限{" "}
                      <span className="font-mono">{fmtWan(prg.budgetCap)}</span>
                    </div>
                    {prg.ragOverrideReason ? (
                      <div className="mt-1 text-[11px] text-[var(--status-warning)]">
                        健康灯人工覆盖说明：{prg.ragOverrideReason}
                      </div>
                    ) : null}
                    {prg.description ? (
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        {prg.description}
                      </p>
                    ) : null}
                  </div>
                  {canManagePortfolio ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0"
                        aria-label="编辑项目群"
                        onClick={() => onOpenPrgModal(prg)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                        aria-label="删除项目群"
                        onClick={() => onDeletePrg(prg)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
