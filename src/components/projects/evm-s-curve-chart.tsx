"use client";

import type { EvmMetricsDTO, EvmSnapshotDTO } from "@/types/domain";
import { formatMoney, formatWan } from "@/components/projects/finance-evm-cards";

export function EvmSCurveChart({
  snapshots,
  liveEvm,
}: {
  snapshots: EvmSnapshotDTO[];
  liveEvm: EvmMetricsDTO;
}) {
  const points = [
    ...snapshots.map((s) => ({
      label: s.label.replace(/\s*周快照$/, ""),
      pv: s.pv,
      ev: s.ev,
      ac: s.ac,
      bac: s.bac,
    })),
    { label: "当前", pv: liveEvm.pv, ev: liveEvm.ev, ac: liveEvm.ac, bac: liveEvm.bac },
  ];

  const width = 760;
  const height = 240;
  const pad = { top: 28, right: 28, bottom: 38, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const usesBaselineBac = liveEvm.baselineBac != null;
  const pvSourceText = usesBaselineBac
    ? `PV 来源：冻结基线 BAC（${formatMoney(liveEvm.baselineBac ?? 0)}）${
        liveEvm.baselinePv != null ? ` · 基线口径 PV ${formatMoney(liveEvm.baselinePv)}` : ""
      }${
        liveEvm.budgetDeltaFromBaseline != null
          ? ` · 预算较基线 ${liveEvm.budgetDeltaFromBaseline >= 0 ? "+" : ""}${formatMoney(liveEvm.budgetDeltaFromBaseline)}`
          : ""
      }`
    : "PV 来源：实时 BAC";
  const autoLaborOffText = liveEvm.autoLaborCosting === false ? " · 自动工时计价已关闭（工时成本不计入 AC）" : "";

  const maxY = Math.max(10000, liveEvm.bac, ...points.flatMap((p) => [p.pv, p.ev, p.ac])) * 1.12;
  const xPos = (i: number) =>
    points.length === 1
      ? pad.left + plotW / 2
      : pad.left + (i / (points.length - 1)) * plotW;
  const yPos = (v: number) => pad.top + plotH - (v / maxY) * plotH;
  const buildPolyline = (getter: (p: (typeof points)[number]) => number) =>
    points.map((p, i) => `${xPos(i)},${yPos(getter(p))}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="EVM 挣值 S 曲线">
      <text x={pad.left} y={12} fontSize={10} fill="var(--muted-foreground)">
        {pvSourceText}{autoLaborOffText}
      </text>

      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const val = maxY * f;
        const y = yPos(val);
        return (
          <g key={f}>
            <line x1={pad.left} y1={y} x2={pad.left + plotW} y2={y} stroke="var(--border)" strokeWidth={1} />
            <text x={pad.left - 8} y={y + 3} textAnchor="end" fontSize={10} fill="var(--muted-foreground)">
              {formatWan(val)}
            </text>
          </g>
        );
      })}

      {liveEvm.bac > 0 ? (
        <g>
          <line
            x1={pad.left}
            y1={yPos(liveEvm.bac)}
            x2={pad.left + plotW}
            y2={yPos(liveEvm.bac)}
            stroke="var(--border-strong)"
            strokeDasharray="6 4"
            strokeWidth={1}
          />
          <text x={pad.left + 4} y={yPos(liveEvm.bac) - 5} fontSize={10} fill="var(--muted-foreground)">
            BAC 总预算 {formatWan(liveEvm.bac)}
          </text>
        </g>
      ) : null}

      {points.map((p, i) => (
        <text
          key={`${p.label}-${i}`}
          x={xPos(i)}
          y={pad.top + plotH + 18}
          textAnchor="middle"
          fontSize={10}
          fill={i === points.length - 1 ? "var(--foreground)" : "var(--muted-foreground)"}
          fontWeight={i === points.length - 1 ? 600 : 400}
        >
          {p.label}
        </text>
      ))}

      {points.length > 1 ? (
        <>
          <polyline fill="none" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="5 3" points={buildPolyline((p) => p.pv)} />
          <polyline fill="none" stroke="var(--status-success)" strokeWidth={2.5} points={buildPolyline((p) => p.ev)} />
          <polyline fill="none" stroke="var(--primary)" strokeWidth={2.5} points={buildPolyline((p) => p.ac)} />
        </>
      ) : null}

      {points.map((p, i) => (
        <g key={`dots-${i}`}>
          <circle cx={xPos(i)} cy={yPos(p.pv)} r={3.5} fill="var(--muted-foreground)">
            <title>{`${p.label} PV: ${formatMoney(p.pv)}`}</title>
          </circle>
          <circle cx={xPos(i)} cy={yPos(p.ev)} r={4} fill="var(--status-success)">
            <title>{`${p.label} EV: ${formatMoney(p.ev)}`}</title>
          </circle>
          <circle cx={xPos(i)} cy={yPos(p.ac)} r={4} fill="var(--primary)">
            <title>{`${p.label} AC: ${formatMoney(p.ac)}`}</title>
          </circle>
        </g>
      ))}

      <g transform={`translate(${pad.left + plotW - 292}, 8)`}>
        <line x1={0} y1={0} x2={16} y2={0} stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="4 2" />
        <text x={20} y={3} fontSize={10} fill="var(--muted-foreground)">
          {usesBaselineBac ? "PV（冻结基准）" : "PV（实时 BAC）"}
        </text>
        <line x1={124} y1={0} x2={140} y2={0} stroke="var(--status-success)" strokeWidth={2.5} />
        <text x={144} y={3} fontSize={10} fill="var(--status-success)">EV 挣值</text>
        <line x1={192} y1={0} x2={208} y2={0} stroke="var(--primary)" strokeWidth={2.5} />
        <text x={212} y={3} fontSize={10} fill="var(--primary)">AC 实际</text>
      </g>
    </svg>
  );
}

export function EvmSnapshotHistory({ snapshots }: { snapshots: EvmSnapshotDTO[] }) {
  if (snapshots.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
      <span className="text-[11px] font-medium text-[var(--muted-foreground)]">历史快照：</span>
      {snapshots.slice(-8).map((s) => (
        <span
          key={s.id}
          title={`BAC ${formatMoney(s.bac)} · PV ${formatMoney(s.pv)} · EV ${formatMoney(s.ev)} · AC ${formatMoney(s.ac)}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-0.5 text-[10px] tabular-nums text-[var(--foreground)]"
        >
          <span className="font-medium">{s.label}</span>
          {s.isAuto ? (
            <span className="rounded bg-[var(--status-success-bg)] px-1 py-0.2 text-[9px] font-medium text-[var(--status-success)]">自动</span>
          ) : null}
          <span className="text-[var(--muted-foreground)]">CPI {s.cpi.toFixed(2)} / SPI {s.spi.toFixed(2)}</span>
        </span>
      ))}
    </div>
  );
}
