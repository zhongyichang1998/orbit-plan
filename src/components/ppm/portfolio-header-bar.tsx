"use client";

import { FileSpreadsheet, Layers, Lightbulb, PieChart, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedTabs } from "@/components/ui/animated-tabs";

export type PpmTab = "cockpit" | "demands" | "manage";

interface PortfolioHeaderBarProps {
  activeTab: PpmTab;
  onTabChange: (tab: PpmTab) => void;
  pendingDemandCount: number;
  portfolioCount: number;
  canCreateDemand: boolean;
  canManagePortfolio: boolean;
  onCreateDemand: () => void;
}

export function PortfolioHeaderBar({
  activeTab,
  onTabChange,
  pendingDemandCount,
  portfolioCount,
  canCreateDemand,
  canManagePortfolio,
  onCreateDemand,
}: PortfolioHeaderBarProps) {
  return (
    <>
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1 text-xs font-medium text-[var(--subtle-foreground)]">
            组合治理 · Portfolio & EVM
          </div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[var(--foreground)]">
            项目组合管理 (PPM) 与挣值驾驶舱
          </h1>
          <p className="mt-1 text-[13px] text-[var(--muted-foreground)]">
            打通需求立项打分、Portfolio → Program → Project 三级聚合、CAPEX/OPEX 预算与 EVM 绩效监控
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a
            href="/api/v1/exports?dataset=ppm-pack&format=xls"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3.5 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[var(--status-success)]" />
            导出 PPM 报表
          </a>
          {canCreateDemand ? (
            <Button onClick={onCreateDemand}>
              <Plus className="h-4 w-4" />
              提交立项需求
            </Button>
          ) : null}
        </div>
      </div>

      {/* Tabs */}
      <AnimatedTabs<PpmTab>
        variant="underline"
        ariaLabel="PPM 视图切换"
        value={activeTab}
        onChange={onTabChange}
        items={[
          ...(canManagePortfolio
            ? [{ value: "cockpit" as const, label: "高管驾驶舱", icon: PieChart }]
            : []),
          {
            value: "demands",
            label: "需求池与立项评审",
            icon: Lightbulb,
            badge: pendingDemandCount,
            badgeTone: "danger",
          },
          ...(canManagePortfolio
            ? [{ value: "manage" as const, label: "组合与项目群管理", icon: Layers, badge: portfolioCount }]
            : []),
        ]}
      />
    </>
  );
}
