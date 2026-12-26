"use client";

import * as React from "react";
import { fmtMoney, fmtWan } from "@/components/ppm/ppm-formatters";

interface CapexOpexChartProps {
  capexPlanned: number;
  capexActual: number;
  opexPlanned: number;
  opexActual: number;
}

export function CapexOpexChart({
  capexPlanned,
  capexActual,
  opexPlanned,
  opexActual,
}: CapexOpexChartProps) {
  const [hoveredKey, setHoveredKey] = React.useState<"capex" | "opex" | null>(null);

  const width = 460;
  const height = 224;
  const pad = { top: 26, right: 20, bottom: 38, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal =
    Math.max(10000, capexPlanned, capexActual, opexPlanned, opexActual) * 1.18;
  const yPos = (v: number) => pad.top + plotH - (v / maxVal) * plotH;
  const barH = (v: number) => Math.max(2, (v / maxVal) * plotH);

  const groups = [
    {
      key: "capex" as const,
      label: "CAPEX · 资本性",
      short: "CAPEX",
      planned: capexPlanned,
      actual: capexActual,
      cx: pad.left + plotW * 0.28,
    },
    {
      key: "opex" as const,
      label: "OPEX · 运营性",
      short: "OPEX",
      planned: opexPlanned,
      actual: opexActual,
      cx: pad.left + plotW * 0.72,
    },
  ];

  const hoveredGroup = hoveredKey ? groups.find((g) => g.key === hoveredKey) ?? null : null;

  return (
    <div className="space-y-3">
      <div className="relative w-full">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none">
          {/* Gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const val = maxVal * f;
            const y = yPos(val);
            return (
              <g key={f}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={pad.left + plotW}
                  y2={y}
                  stroke="var(--border)"
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--subtle-foreground)"
                  className="font-mono"
                >
                  {fmtWan(val)}
                </text>
              </g>
            );
          })}
          <line
            x1={pad.left}
            y1={pad.top + plotH}
            x2={pad.left + plotW}
            y2={pad.top + plotH}
            stroke="var(--border-strong)"
            strokeWidth={1}
          />

          {/* Bars */}
          {groups.map((g) => {
            const isHovered = hoveredKey === g.key;
            const dimmed = hoveredKey !== null && !isHovered;
            return (
              <g
                key={g.key}
                className="cursor-pointer"
                style={{ opacity: dimmed ? 0.45 : 1, transition: "opacity 160ms ease" }}
                onMouseEnter={() => setHoveredKey(g.key)}
                onMouseLeave={() => setHoveredKey(null)}
              >
                <rect
                  x={g.cx - 52}
                  y={pad.top}
                  width={104}
                  height={plotH}
                  rx={10}
                  fill={isHovered ? "var(--muted)" : "transparent"}
                  opacity={0.55}
                />
                <rect
                  x={g.cx - 38}
                  y={yPos(g.planned)}
                  width={32}
                  height={barH(g.planned)}
                  rx={6}
                  fill="var(--muted-hover)"
                  stroke="var(--border-strong)"
                  strokeWidth={1}
                />
                <text
                  x={g.cx - 22}
                  y={yPos(g.planned) - 6}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--muted-foreground)"
                  className="font-mono"
                >
                  {fmtWan(g.planned)}
                </text>

                <rect
                  x={g.cx + 6}
                  y={yPos(g.actual)}
                  width={32}
                  height={barH(g.actual)}
                  rx={6}
                  fill="var(--primary)"
                />
                <text
                  x={g.cx + 22}
                  y={yPos(g.actual) - 6}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--primary)"
                  fontWeight={600}
                  className="font-mono"
                >
                  {fmtWan(g.actual)}
                </text>

                <text
                  x={g.cx}
                  y={pad.top + plotH + 22}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--foreground)"
                  fontWeight={500}
                >
                  {g.label}
                </text>
              </g>
            );
          })}
        </svg>

        {hoveredGroup ? (
          <div
            className="pointer-events-none absolute top-2 z-20 w-52 rounded-xl border border-[var(--border-strong)] bg-[var(--card-elevated)] p-2.5 text-xs shadow-[var(--shadow-float)] backdrop-blur-xl"
            style={{
              left: hoveredGroup.key === "capex" ? "auto" : "16px",
              right: hoveredGroup.key === "capex" ? "16px" : "auto",
            }}
          >
            <div className="mb-1.5 font-semibold text-[var(--foreground)]">
              {hoveredGroup.label}
            </div>
            <div className="space-y-1 font-mono text-[11px]">
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>计划预算</span>
                <span>{fmtMoney(hoveredGroup.planned)}</span>
              </div>
              <div className="flex justify-between font-semibold text-[var(--primary)]">
                <span>实际发生</span>
                <span>{fmtMoney(hoveredGroup.actual)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border)] pt-1 text-[var(--subtle-foreground)]">
                <span>剩余可用</span>
                <span>{fmtMoney(hoveredGroup.planned - hoveredGroup.actual)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Horizontal Execution Ratio Bars + Legend */}
      <div className="space-y-2 border-t border-[var(--border)] pt-3 text-xs">
        {groups.map((g) => {
          const pct = g.planned > 0 ? Math.round((g.actual / g.planned) * 100) : 0;
          const over = pct > 100;
          return (
            <div key={g.key} className="flex items-center gap-3">
              <span className="w-12 shrink-0 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                {g.short}
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--muted)]">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, pct)}%`,
                    backgroundColor: over ? "var(--status-danger)" : "var(--primary)",
                  }}
                />
              </div>
              <span
                className="w-24 shrink-0 text-right font-mono text-[11px]"
                style={{ color: over ? "var(--status-danger)" : "var(--foreground)" }}
              >
                {fmtWan(g.actual)} · {pct}%
              </span>
            </div>
          );
        })}
        <div className="flex items-center justify-end gap-4 pt-1 text-[11px] text-[var(--subtle-foreground)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--muted-hover)]" />
            计划预算
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--primary)]" />
            实际发生
          </span>
        </div>
      </div>
    </div>
  );
}
