"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  EVM_HEALTH_LABELS,
  EVM_HEALTH_STYLES,
  RAG_DOT_STYLES,
  RAG_LABELS,
  type ExecutiveSummaryDTO,
} from "@/types/domain";
import { Card } from "@/components/ui/card";
import { fmtWan, ratioTone } from "@/components/ppm/ppm-formatters";

const RING_RADIUS = 36;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function clampRatioGauge(val: number): number {
  return Math.max(8, Math.min(100, (val / 1.4) * 100));
}

export function CockpitKpiStrip({
  summary,
  burnPct,
}: {
  summary: ExecutiveSummaryDTO;
  burnPct: number;
}) {
  const avgPct = Math.max(0, Math.min(100, Math.round(summary.avgProgress)));
  const ringOffset = RING_CIRCUMFERENCE * (1 - avgPct / 100);
  const clampedBurn = Math.max(0, Math.min(100, burnPct));

  return (
    <div className="orbit-stagger grid gap-[var(--density-gap)] lg:grid-cols-12">
      {/* Asymmetric Hero Health Ring */}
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
                style={{ transition: "stroke-dashoffset 600ms var(--ease-spring)" }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center font-mono text-lg font-bold tracking-tight text-[var(--foreground)]">
              {avgPct}%
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                组合加权完成度
              </span>
              <span
                className={cn(
                  "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                  EVM_HEALTH_STYLES[summary.overallHealth]
                )}
              >
                {EVM_HEALTH_LABELS[summary.overallHealth]}
              </span>
              {(summary.killReviewCount ?? 0) > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-danger)]">
                  <AlertTriangle className="h-3 w-3" />
                  建议止损 {summary.killReviewCount}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-[var(--muted-foreground)]">
              {(["GREEN", "AMBER", "RED"] as const).map((rag) => (
                <span key={rag} className="inline-flex items-center gap-1.5">
                  <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[rag])} />
                  <span>{RAG_LABELS[rag]}</span>
                  <span className="font-mono font-semibold text-[var(--foreground)]">
                    {summary.ragCounts[rag] ?? 0}
                  </span>
                </span>
              ))}
            </div>

            <div className="text-xs text-[var(--subtle-foreground)]">
              {summary.portfolioCount} 组合 · {summary.projectCount} 项目
              {(summary.onHoldProjectCount ?? 0) > 0 ? ` · 暂停 ${summary.onHoldProjectCount}` : ""}
              {(summary.excludedProjectCount ?? 0) > 0
                ? `（已排除 ${summary.excludedProjectCount}）`
                : ""}
            </div>
          </div>
        </div>
      </Card>

      {/* 3 Refined Compact Metric Cards */}
      <div className="grid gap-[var(--density-gap)] sm:grid-cols-3 lg:col-span-7">
        <Card interactive className="flex flex-col justify-between p-[var(--density-pad)]">
          <div className="text-xs font-medium text-[var(--muted-foreground)]">组合总预算 (BAC)</div>
          <div className="mt-2 font-mono text-[24px] font-bold leading-none tracking-tight text-[var(--foreground)]">
            {fmtWan(summary.totalBac)}
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--muted)]">
              <div
                className="h-full rounded-full bg-[var(--primary)] transition-all duration-500"
                style={{ width: `${clampedBurn}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--subtle-foreground)]">
              <span>AC {fmtWan(summary.totalAc)}</span>
              <span>执行 {burnPct}%</span>
            </div>
          </div>
        </Card>

        <Card interactive className="flex flex-col justify-between p-[var(--density-pad)]">
          <div className="text-xs font-medium text-[var(--muted-foreground)]">综合成本绩效 (CPI)</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={cn(
                "font-mono text-[26px] font-bold leading-none tracking-tight",
                ratioTone(summary.overallCpi)
              )}
            >
              {summary.overallCpi.toFixed(2)}
            </span>
            <span className="text-xs text-[var(--subtle-foreground)]">
              {summary.overallCpi >= 1 ? "节约受控" : "超支风险"}
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--muted)]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${clampRatioGauge(summary.overallCpi)}%`,
                  backgroundColor:
                    summary.overallCpi < 0.85
                      ? "var(--status-danger)"
                      : summary.overallCpi < 0.95
                        ? "var(--status-warning)"
                        : "var(--status-success)",
                }}
              />
              <span
                aria-hidden="true"
                className="absolute bottom-0 top-0 w-px bg-[var(--foreground)]/50"
                style={{ left: `${(1.0 / 1.4) * 100}%` }}
              />
            </div>
            <div className="font-mono text-[11px] text-[var(--subtle-foreground)]">
              基准线 1.00 · EV {fmtWan(summary.totalEv)}
            </div>
          </div>
        </Card>

        <Card interactive className="flex flex-col justify-between p-[var(--density-pad)]">
          <div className="text-xs font-medium text-[var(--muted-foreground)]">综合进度绩效 (SPI)</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={cn(
                "font-mono text-[26px] font-bold leading-none tracking-tight",
                ratioTone(summary.overallSpi)
              )}
            >
              {summary.overallSpi.toFixed(2)}
            </span>
            <span className="text-xs text-[var(--subtle-foreground)]">
              {summary.overallSpi >= 1 ? "按期推进" : "滞后风险"}
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--muted)]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${clampRatioGauge(summary.overallSpi)}%`,
                  backgroundColor:
                    summary.overallSpi < 0.85
                      ? "var(--status-danger)"
                      : summary.overallSpi < 0.95
                        ? "var(--status-warning)"
                        : "var(--status-success)",
                }}
              />
              <span
                aria-hidden="true"
                className="absolute bottom-0 top-0 w-px bg-[var(--foreground)]/50"
                style={{ left: `${(1.0 / 1.4) * 100}%` }}
              />
            </div>
            <div className="font-mono text-[11px] text-[var(--subtle-foreground)]">
              基准线 1.00 · PV {fmtWan(summary.totalPv)}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
