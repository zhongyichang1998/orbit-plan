"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  EVM_HEALTH_LABELS,
  EVM_HEALTH_STYLES,
  type ProjectFinancialSummaryDTO,
} from "@/types/domain";
import { EmptyState } from "@/components/ui/empty-state";
import { fmtMoney, fmtWan, ratioTone } from "@/components/ppm/ppm-formatters";

interface EvmQuadrantChartProps {
  items: ProjectFinancialSummaryDTO[];
  selectedProjectId: string | null;
  onSelectProject: (projectId: string | null) => void;
}

export function EvmQuadrantChart({
  items,
  selectedProjectId,
  onSelectProject,
}: EvmQuadrantChartProps) {
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  if (items.length === 0) {
    return (
      <EmptyState
        compact
        title="暂无可分析的活跃项目"
        description="录入项目预算或 WBS 任务后将自动生成 EVM 绩效象限分布。"
      />
    );
  }

  const width = 500;
  const height = 278;
  const pad = { top: 26, right: 24, bottom: 40, left: 50 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minVal = 0.45;
  const maxVal = 1.75;
  const clamp = (v: number) => Math.max(0.54, Math.min(1.62, v));
  const xPos = (val: number) => pad.left + ((val - minVal) / (maxVal - minVal)) * plotW;
  const yPos = (val: number) =>
    pad.top + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

  const midX = xPos(1.0);
  const midY = yPos(1.0);
  const maxBac = Math.max(1, ...items.map((i) => i.evm.bac));

  const hoveredItem = hoveredId ? items.find((i) => i.project.id === hoveredId) ?? null : null;
  const selectedItem = selectedProjectId
    ? items.find((i) => i.project.id === selectedProjectId) ?? null
    : null;

  const hoveredCoords = hoveredItem
    ? {
        xPct: (xPos(clamp(hoveredItem.evm.spi)) / width) * 100,
        yPct: (yPos(clamp(hoveredItem.evm.cpi)) / height) * 100,
      }
    : null;

  return (
    <div className="space-y-2.5">
      {selectedItem ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--primary)]/25 bg-[var(--secondary)] px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]" />
            <span className="font-mono font-semibold text-[var(--secondary-foreground)]">
              {selectedItem.project.code}
            </span>
            <span className="truncate font-medium text-[var(--foreground)]">
              {selectedItem.project.name}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <Link
              href={`/projects/${selectedItem.project.id}`}
              className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
            >
              进入项目
              <ArrowRight className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={() => onSelectProject(null)}
              className="inline-flex items-center gap-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <X className="h-3 w-3" />
              清除
            </button>
          </div>
        </div>
      ) : null}

      <div className="relative w-full">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none">
          {/* Theme-adaptive Quadrant Tints */}
          <rect
            x={midX}
            y={pad.top}
            width={pad.left + plotW - midX}
            height={midY - pad.top}
            fill="var(--status-success-bg)"
            rx={6}
          />
          <rect
            x={pad.left}
            y={midY}
            width={midX - pad.left}
            height={pad.top + plotH - midY}
            fill="var(--status-danger-bg)"
            rx={6}
          />
          <rect
            x={pad.left}
            y={pad.top}
            width={midX - pad.left}
            height={midY - pad.top}
            fill="var(--status-warning-bg)"
            opacity={0.75}
            rx={6}
          />
          <rect
            x={midX}
            y={midY}
            width={pad.left + plotW - midX}
            height={pad.top + plotH - midY}
            fill="var(--status-warning-bg)"
            opacity={0.75}
            rx={6}
          />

          {/* Subtle Gridlines */}
          {[0.6, 0.8, 1.0, 1.2, 1.4, 1.6].map((t) => (
            <g key={`grid-${t}`}>
              <line
                x1={xPos(t)}
                y1={pad.top}
                x2={xPos(t)}
                y2={pad.top + plotH}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <line
                x1={pad.left}
                y1={yPos(t)}
                x2={pad.left + plotW}
                y2={yPos(t)}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <text
                x={xPos(t)}
                y={height - 20}
                textAnchor="middle"
                fontSize={11}
                fill="var(--subtle-foreground)"
                className="font-mono"
              >
                {t.toFixed(1)}
              </text>
              <text
                x={pad.left - 8}
                y={yPos(t) + 4}
                textAnchor="end"
                fontSize={11}
                fill="var(--subtle-foreground)"
                className="font-mono"
              >
                {t.toFixed(1)}
              </text>
            </g>
          ))}

          {/* Outer hairline frame */}
          <rect
            x={pad.left}
            y={pad.top}
            width={plotW}
            height={plotH}
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth={1}
            rx={6}
          />

          {/* 1.0 Baseline Crosshairs */}
          <line
            x1={midX}
            y1={pad.top}
            x2={midX}
            y2={pad.top + plotH}
            stroke="var(--subtle-foreground)"
            strokeDasharray="4 4"
            strokeWidth={1.1}
            opacity={0.7}
          />
          <line
            x1={pad.left}
            y1={midY}
            x2={pad.left + plotW}
            y2={midY}
            stroke="var(--subtle-foreground)"
            strokeDasharray="4 4"
            strokeWidth={1.1}
            opacity={0.7}
          />

          {/* Quadrant Guides */}
          <text
            x={pad.left + 8}
            y={pad.top + 16}
            fontSize={11}
            fill="var(--status-warning)"
            fontWeight={500}
          >
            滞后省钱
          </text>
          <text
            x={pad.left + plotW - 8}
            y={pad.top + 16}
            textAnchor="end"
            fontSize={11}
            fill="var(--status-success)"
            fontWeight={600}
          >
            超前省钱
          </text>
          <text
            x={pad.left + 8}
            y={pad.top + plotH - 8}
            fontSize={11}
            fill="var(--status-danger)"
            fontWeight={600}
          >
            滞后超支
          </text>
          <text
            x={pad.left + plotW - 8}
            y={pad.top + plotH - 8}
            textAnchor="end"
            fontSize={11}
            fill="var(--status-warning)"
            fontWeight={500}
          >
            超前超支
          </text>

          {/* Axis Labels */}
          <text
            x={pad.left + plotW / 2}
            y={height - 4}
            textAnchor="middle"
            fontSize={11}
            fill="var(--muted-foreground)"
            fontWeight={500}
          >
            SPI 进度绩效指数
          </text>
          <text
            x={14}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            fontSize={11}
            fill="var(--muted-foreground)"
            fontWeight={500}
            transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
          >
            CPI 成本绩效指数
          </text>

          {/* Project Bubbles */}
          {items.map((item) => {
            const cx = xPos(clamp(item.evm.spi));
            const cy = yPos(clamp(item.evm.cpi));
            const r = Math.max(9, Math.min(20, 9 + Math.sqrt(item.evm.bac / maxBac) * 11));
            const labelY = cy - r - 12 < pad.top ? cy + r + 14 : cy - r - 6;
            const color =
              item.evm.health === "CRITICAL"
                ? "var(--status-danger)"
                : item.evm.health === "WATCH"
                  ? "var(--status-warning)"
                  : "var(--status-success)";
            const isSelected = selectedProjectId === item.project.id;
            const isHovered = hoveredId === item.project.id;
            const dimmed =
              Boolean(selectedProjectId) && !isSelected && !isHovered;

            return (
              <g
                key={item.project.id}
                role="button"
                tabIndex={0}
                aria-label={`${item.project.code} ${item.project.name} CPI ${item.evm.cpi.toFixed(2)} SPI ${item.evm.spi.toFixed(2)}`}
                className="cursor-pointer focus:outline-none"
                style={{
                  opacity: dimmed ? 0.32 : 1,
                  transition: "opacity 180ms ease",
                }}
                onMouseEnter={() => setHoveredId(item.project.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(item.project.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => onSelectProject(isSelected ? null : item.project.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectProject(isSelected ? null : item.project.id);
                  }
                }}
              >
                {isSelected ? (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r + 5.5}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    strokeDasharray="3 2.5"
                    style={{ pointerEvents: "none" }}
                  />
                ) : null}
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={color}
                  fillOpacity={isHovered || isSelected ? 0.42 : 0.28}
                  stroke={color}
                  strokeWidth={isHovered || isSelected ? 2.4 : 1.8}
                  style={{ transition: "fill-opacity 160ms ease, stroke-width 160ms ease" }}
                />
                <text
                  x={cx}
                  y={labelY}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--foreground)"
                  fontWeight={600}
                  className="font-mono"
                  style={{ pointerEvents: "none" }}
                >
                  {item.project.code.replace(/^PRJ-\d{4}-/, "#")}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Frosted Interactive Tooltip */}
        {hoveredItem && hoveredCoords ? (
          <div
            className="pointer-events-none absolute z-20 w-56 rounded-xl border border-[var(--border-strong)] bg-[var(--card-elevated)] p-3 text-xs shadow-[var(--shadow-float)] backdrop-blur-xl"
            style={{
              left: hoveredCoords.xPct > 55 ? "auto" : `calc(${hoveredCoords.xPct}% + 12px)`,
              right:
                hoveredCoords.xPct > 55
                  ? `calc(${100 - hoveredCoords.xPct}% + 12px)`
                  : "auto",
              top: `clamp(6px, calc(${hoveredCoords.yPct}% - 44px), 128px)`,
            }}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-[var(--foreground)]">
                {hoveredItem.project.code}
              </span>
              <span
                className={cn(
                  "rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                  EVM_HEALTH_STYLES[hoveredItem.evm.health]
                )}
              >
                {EVM_HEALTH_LABELS[hoveredItem.evm.health]}
              </span>
            </div>
            <div className="mb-2 truncate font-semibold text-[var(--foreground)]">
              {hoveredItem.project.name}
            </div>
            <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)] pt-2 font-mono text-[11px]">
              <div className="text-[var(--muted-foreground)]">
                CPI{" "}
                <strong className={cn("font-semibold", ratioTone(hoveredItem.evm.cpi))}>
                  {hoveredItem.evm.cpi.toFixed(2)}
                </strong>
              </div>
              <div className="text-right text-[var(--muted-foreground)]">
                SPI{" "}
                <strong className={cn("font-semibold", ratioTone(hoveredItem.evm.spi))}>
                  {hoveredItem.evm.spi.toFixed(2)}
                </strong>
              </div>
              <div className="text-[var(--subtle-foreground)]">
                BAC {fmtWan(hoveredItem.evm.bac)}
              </div>
              <div
                className="text-right text-[var(--subtle-foreground)]"
                title={fmtMoney(hoveredItem.evm.ac)}
              >
                AC {fmtWan(hoveredItem.evm.ac)}
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-[var(--subtle-foreground)]">
              <span>{hoveredItem.evm.pvFrozen ? "暂停 · PV 冻结" : "EV " + fmtWan(hoveredItem.evm.ev)}</span>
              <span>点击联动台账</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
