"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  Clock,
  Lock,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  BUDGET_CATEGORY_LABELS,
  BUDGET_TYPE_LABELS,
  EVM_HEALTH_LABELS,
  EVM_HEALTH_STYLES,
  type BudgetCategory,
  type BudgetLineDTO,
  type BudgetType,
  type CostEntryDTO,
  type EvmMetricsDTO,
  type EvmSnapshotDTO,
  type ProjectStatus,
  type RaidItemDTO,
} from "@/types/domain";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CostEditDialog } from "@/components/projects/cost-edit-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface ProjectFinanceViewProps {
  projectId: string;
  projectStatus: ProjectStatus;
  autoLaborCosting: boolean;
  changeRaidItems: RaidItemDTO[];
  initialBudgetLines: BudgetLineDTO[];
  initialCostEntries: CostEntryDTO[];
  initialSnapshots: EvmSnapshotDTO[];
  initialEvm: EvmMetricsDTO;
  canEdit: boolean;
  canManagePortfolio: boolean;
}

function fmtMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

function fmtWan(amount: number): string {
  if (Math.abs(amount) >= 10000) return `¥${(amount / 10000).toFixed(1)}万`;
  return fmtMoney(amount);
}

function ratioTone(val: number): string {
  if (val < 0.85) return "text-[var(--status-danger)]";
  if (val < 0.95) return "text-[var(--status-warning)]";
  return "text-[var(--status-success)]";
}

function EvmSCurveChart({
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
  const pad = { top: 24, right: 28, bottom: 38, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxY = Math.max(
    10000,
    liveEvm.bac,
    ...points.flatMap((p) => [p.pv, p.ev, p.ac])
  ) * 1.12;

  const xPos = (i: number) =>
    points.length === 1
      ? pad.left + plotW / 2
      : pad.left + (i / (points.length - 1)) * plotW;
  const yPos = (v: number) => pad.top + plotH - (v / maxY) * plotH;

  const buildPolyline = (getter: (p: (typeof points)[number]) => number) =>
    points.map((p, i) => `${xPos(i)},${yPos(getter(p))}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
      {/* Horizontal grid */}
      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const val = maxY * f;
        const y = yPos(val);
        return (
          <g key={f}>
            <line x1={pad.left} y1={y} x2={pad.left + plotW} y2={y} stroke="var(--border)" strokeWidth={1} />
            <text x={pad.left - 8} y={y + 3} textAnchor="end" fontSize={10} fill="var(--muted-foreground)">
              {fmtWan(val)}
            </text>
          </g>
        );
      })}

      {/* BAC ceiling line */}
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
          <text
            x={pad.left + 4}
            y={yPos(liveEvm.bac) - 5}
            fontSize={10}
            fill="var(--muted-foreground)"
          >
            BAC 总预算 {fmtWan(liveEvm.bac)}
          </text>
        </g>
      ) : null}

      {/* X axis labels */}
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

      {/* Lines */}
      {points.length > 1 ? (
        <>
          <polyline fill="none" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="5 3" points={buildPolyline((p) => p.pv)} />
          <polyline fill="none" stroke="var(--status-success)" strokeWidth={2.5} points={buildPolyline((p) => p.ev)} />
          <polyline fill="none" stroke="var(--primary)" strokeWidth={2.5} points={buildPolyline((p) => p.ac)} />
        </>
      ) : null}

      {/* Dots */}
      {points.map((p, i) => (
        <g key={`dots-${i}`}>
          <circle cx={xPos(i)} cy={yPos(p.pv)} r={3.5} fill="var(--muted-foreground)">
            <title>{`${p.label} PV: ${fmtMoney(p.pv)}`}</title>
          </circle>
          <circle cx={xPos(i)} cy={yPos(p.ev)} r={4} fill="var(--status-success)">
            <title>{`${p.label} EV: ${fmtMoney(p.ev)}`}</title>
          </circle>
          <circle cx={xPos(i)} cy={yPos(p.ac)} r={4} fill="var(--primary)">
            <title>{`${p.label} AC: ${fmtMoney(p.ac)}`}</title>
          </circle>
        </g>
      ))}

      {/* Legend */}
      <g transform={`translate(${pad.left + plotW - 210}, 12)`}>
        <line x1={0} y1={0} x2={16} y2={0} stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="4 2" />
        <text x={20} y={3} fontSize={10} fill="var(--muted-foreground)">PV 计划值</text>
        <line x1={74} y1={0} x2={90} y2={0} stroke="var(--status-success)" strokeWidth={2.5} />
        <text x={94} y={3} fontSize={10} fill="var(--status-success)">EV 挣值</text>
        <line x1={142} y1={0} x2={158} y2={0} stroke="var(--primary)" strokeWidth={2.5} />
        <text x={162} y={3} fontSize={10} fill="var(--primary)">AC 实际</text>
      </g>
    </svg>
  );
}

const PV_BASIS_LABELS: Record<string, string> = {
  BASELINE: "激活基线",
  WBS: "WBS 排期",
  LINEAR: "线性工期",
  FROZEN: "暂停冻结",
};

export function ProjectFinanceView({
  projectId,
  projectStatus,
  autoLaborCosting,
  changeRaidItems,
  initialBudgetLines,
  initialCostEntries,
  initialSnapshots,
  initialEvm,
  canEdit,
  canManagePortfolio,
}: ProjectFinanceViewProps) {
  const budgetLocked = projectStatus !== "PLANNING" && !canManagePortfolio;
  const canEditBudget = canEdit && !budgetLocked;
  const [budgetLines, setBudgetLines] = React.useState<BudgetLineDTO[]>(initialBudgetLines);
  const [costEntries, setCostEntries] = React.useState<CostEntryDTO[]>(initialCostEntries);
  const [snapshots, setSnapshots] = React.useState<EvmSnapshotDTO[]>(initialSnapshots);
  const [evm, setEvm] = React.useState<EvmMetricsDTO>(initialEvm);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  React.useEffect(() => {
    if (!feedback) return;
    if (feedback.type === "ok") toast.success(feedback.text);
    else toast.error(feedback.text);
    setFeedback(null);
  }, [feedback]);

  React.useEffect(() => {
    setBudgetLines(initialBudgetLines);
  }, [initialBudgetLines]);

  React.useEffect(() => {
    setCostEntries(initialCostEntries);
  }, [initialCostEntries]);

  React.useEffect(() => {
    setSnapshots(initialSnapshots);
  }, [initialSnapshots]);

  React.useEffect(() => {
    setEvm(initialEvm);
  }, [initialEvm]);

  // Budget dialog
  const [budgetModalOpen, setBudgetModalOpen] = React.useState(false);
  const [editingBudget, setEditingBudget] = React.useState<BudgetLineDTO | null>(null);
  const [bName, setBName] = React.useState("");
  const [bType, setBType] = React.useState<BudgetType>("OPEX");
  const [bCat, setBCat] = React.useState<BudgetCategory>("LABOR");
  const [bAmount, setBAmount] = React.useState("100000");
  const [bChangeRaidId, setBChangeRaidId] = React.useState("");
  const [bNotes, setBNotes] = React.useState("");
  const [bCapWarningsPending, setBCapWarningsPending] = React.useState<string[]>([]);
  const [bCapOverrideReason, setBCapOverrideReason] = React.useState("");
  const [capWarnings, setCapWarnings] = React.useState<string[]>([]);
  const [savingBudget, setSavingBudget] = React.useState(false);

  // Cost dialog
  const [costModalOpen, setCostModalOpen] = React.useState(false);
  const [cTitle, setCTitle] = React.useState("");
  const [cBudgetId, setCBudgetId] = React.useState("");
  const [cType, setCType] = React.useState<BudgetType>("OPEX");
  const [cCat, setCCat] = React.useState<BudgetCategory>("VENDOR");
  const [cAmount, setCAmount] = React.useState("25000");
  const [cDate, setCDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [cVendor, setCVendor] = React.useState("");
  const [cNotes, setCNotes] = React.useState("");
  const [savingCost, setSavingCost] = React.useState(false);
  const [editingCost, setEditingCost] = React.useState<CostEntryDTO | null>(null);

  // Snapshot dialog
  const [snapModalOpen, setSnapModalOpen] = React.useState(false);
  const [snapLabel, setSnapLabel] = React.useState("");
  const [snapNotes, setSnapNotes] = React.useState("");
  const [savingSnap, setSavingSnap] = React.useState(false);
  const [backfillingSnap, setBackfillingSnap] = React.useState(false);

  const reloadBundle = async () => {
    const res = await fetch(`/api/v1/projects/${projectId}/finance/budgets`);
    if (res.ok) {
      const data = await res.json();
      setBudgetLines(data.budgetLines as BudgetLineDTO[]);
      setCostEntries(data.costEntries as CostEntryDTO[]);
      setSnapshots(data.evmSnapshots as EvmSnapshotDTO[]);
      setEvm(data.evm as EvmMetricsDTO);
    }
  };

  const handleAutoBackfillSnapshot = async () => {
    setBackfillingSnap(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/finance/evm-snapshots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "AUTO_BACKFILL" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "自动补拍本周快照失败" });
        return;
      }
      await reloadBundle();
      setFeedback({
        type: "ok",
        text: data.created
          ? `已自动补拍本周快照（${data.snapshot?.label ?? "当前周"}）`
          : "本周自动快照已存在，无需重复生成",
      });
    } finally {
      setBackfillingSnap(false);
    }
  };

  const openBudgetModal = (line?: BudgetLineDTO) => {
    setEditingBudget(line ?? null);
    setBName(line?.name ?? "");
    setBType(line?.type ?? "OPEX");
    setBCat(line?.category ?? "LABOR");
    setBAmount(line ? String(line.plannedAmount) : "100000");
    setBChangeRaidId(line?.changeRaidItemId ?? "");
    setBNotes(line?.notes ?? "");
    setBCapWarningsPending([]);
    setBCapOverrideReason("");
    setBudgetModalOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBudget(true);
    setFeedback(null);
    try {
      const url = editingBudget
        ? `/api/v1/projects/${projectId}/finance/budgets/${editingBudget.id}`
        : `/api/v1/projects/${projectId}/finance/budgets`;
      const res = await fetch(url, {
        method: editingBudget ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: bName,
          type: bType,
          category: bCat,
          plannedAmount: Number(bAmount),
          changeRaidItemId: bChangeRaidId || null,
          notes: bNotes || null,
          budgetCapOverrideReason: bCapOverrideReason.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
          setBCapWarningsPending(Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : []);
          return;
        }
        setFeedback({ type: "err", text: data.error ?? "保存预算科目失败" });
        return;
      }
      setCapWarnings(Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : []);
      setBCapWarningsPending([]);
      setBCapOverrideReason("");
      setBudgetModalOpen(false);
      await reloadBundle();
      setFeedback({ type: "ok", text: editingBudget ? "预算科目已更新" : "已新增预算科目" });
    } finally {
      setSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (line: BudgetLineDTO) => {
    if (!window.confirm(`确定删除预算科目「${line.name}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${projectId}/finance/budgets/${line.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await reloadBundle();
      setFeedback({ type: "ok", text: "预算科目已删除" });
    } else {
      const data = await res.json();
      setFeedback({ type: "err", text: data.error ?? "删除失败" });
    }
  };

  const handleSaveCost = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCost(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/finance/costs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cTitle,
          budgetLineId: cBudgetId || null,
          type: cType,
          category: cCat,
          amount: Number(cAmount),
          incurredDate: cDate,
          vendor: cVendor || null,
          notes: cNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "录入费用失败" });
        return;
      }
      setCostModalOpen(false);
      setCTitle("");
      setCVendor("");
      setCNotes("");
      await reloadBundle();
      setFeedback({ type: "ok", text: "费用已入账，EVM 指标已实时重算" });
    } finally {
      setSavingCost(false);
    }
  };

  const handleDeleteCost = async (entry: CostEntryDTO) => {
    if (!window.confirm(`确定删除费用记录「${entry.title}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${projectId}/finance/costs/${entry.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await reloadBundle();
      setFeedback({ type: "ok", text: "费用记录已删除" });
    }
  };

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSnap(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/finance/evm-snapshots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: snapLabel, notes: snapNotes || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "固化快照失败" });
        return;
      }
      setSnapModalOpen(false);
      setSnapLabel("");
      setSnapNotes("");
      await reloadBundle();
      setFeedback({ type: "ok", text: "已固化当前 EVM 快照" });
    } finally {
      setSavingSnap(false);
    }
  };

  return (
    <div className="space-y-5">
      {capWarnings.length > 0 ? (
        <div className="space-y-1 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2.5 text-xs text-[var(--status-warning)]">
          {capWarnings.map((w, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Top EVM Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--muted-foreground)]">BAC 总预算</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{fmtMoney(evm.bac)}</div>
            <div className="mt-0.5 text-[10px] text-[var(--muted-foreground)]">
              CAPEX {fmtWan(evm.capexPlanned)} · OPEX {fmtWan(evm.opexPlanned)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--muted-foreground)]">PV / EV</div>
            <div className="mt-1 text-lg font-bold tabular-nums">
              {fmtWan(evm.pv)} <span className="text-xs font-normal text-[var(--muted-foreground)]">/</span>{" "}
              <span className="text-[var(--status-success)]">{fmtWan(evm.ev)}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums text-[var(--muted-foreground)]">
              <span>SV {evm.sv >= 0 ? "+" : ""}{fmtWan(evm.sv)}</span>
              {evm.pvBasis ? (
                <span className={cn("rounded px-1 py-0.2", evm.pvFrozen ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]" : "bg-[var(--muted)] text-[var(--muted-foreground)]")}>
                  PV口径:{PV_BASIS_LABELS[evm.pvBasis] ?? evm.pvBasis}
                </span>
              ) : null}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--muted-foreground)]">AC 实际成本</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[var(--secondary-foreground)]">
              {fmtMoney(evm.ac)}
            </div>
            <div className="mt-0.5 text-[10px] tabular-nums text-[var(--muted-foreground)]">
              已批人力 {fmtWan(evm.approvedLaborCost)}（可计费 {fmtWan(evm.billableLaborCost ?? evm.approvedLaborCost)}）· 消耗 {evm.budgetBurnPct}%
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
              <span>CPI / SPI</span>
              <span className={cn("rounded-full border px-1.5 py-0.2 text-[10px] font-medium", EVM_HEALTH_STYLES[evm.health])}>
                {EVM_HEALTH_LABELS[evm.health]}
              </span>
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums">
              <span className={ratioTone(evm.cpi)}>{evm.cpi.toFixed(2)}</span>
              <span className="mx-1.5 text-xs font-normal text-[var(--muted-foreground)]">/</span>
              <span className={ratioTone(evm.spi)}>{evm.spi.toFixed(2)}</span>
            </div>
            <div className="mt-0.5 text-[10px] tabular-nums text-[var(--muted-foreground)]">
              TCPI：{evm.tcpi === null ? "—" : evm.tcpi.toFixed(2)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--muted-foreground)]">EAC 完工估算 / VAC</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{fmtWan(evm.eac)}</div>
            <div className={cn("mt-0.5 text-[10px] font-medium tabular-nums", evm.vac >= 0 ? "text-[var(--status-success)]" : "text-[var(--status-danger)]")}>
              VAC {evm.vac >= 0 ? "+" : ""}{fmtWan(evm.vac)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* S-Curve Chart */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-[var(--status-success)]" />
              EVM 挣值 S 曲线 (PV / EV / AC)
            </CardTitle>
            <CardDescription>汇总历史固化快照与当前实时核算值，支持随时留存周度成本基线</CardDescription>
          </div>
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={backfillingSnap}
                onClick={() => void handleAutoBackfillSnapshot()}
              >
                <Clock className="h-3.5 w-3.5" />
                {backfillingSnap ? "补拍中…" : "自动补拍本周"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSnapLabel(`快照 ${new Date().toISOString().slice(5, 10)}`);
                  setSnapNotes("");
                  setSnapModalOpen(true);
                }}
              >
                <Camera className="h-3.5 w-3.5" />
                固化当前 EVM 快照
              </Button>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          <EvmSCurveChart snapshots={snapshots} liveEvm={evm} />
          {snapshots.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
              <span className="text-[11px] font-medium text-[var(--muted-foreground)]">历史快照：</span>
              {snapshots.slice(-8).map((s) => (
                <span
                  key={s.id}
                  title={`BAC ${fmtMoney(s.bac)} · PV ${fmtMoney(s.pv)} · EV ${fmtMoney(s.ev)} · AC ${fmtMoney(s.ac)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-0.5 text-[10px] tabular-nums text-[var(--foreground)]"
                >
                  <span className="font-medium">{s.label}</span>
                  {s.isAuto ? (
                    <span className="rounded bg-[var(--status-success-bg)] px-1 py-0.2 text-[9px] font-medium text-[var(--status-success)]">
                      自动
                    </span>
                  ) : null}
                  <span className="text-[var(--muted-foreground)]">
                    CPI {s.cpi.toFixed(2)} / SPI {s.spi.toFixed(2)}
                  </span>
                </span>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Budget Lines & Category Breakdown */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="h-4 w-4 text-[var(--primary)]" />
                预算科目（CAPEX / OPEX）
                {projectStatus !== "PLANNING" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-warning)]">
                    <Lock className="h-2.5 w-2.5" />
                    {canManagePortfolio ? "执行期变更留痕" : "执行期已锁定"}
                  </span>
                ) : null}
              </CardTitle>
              <CardDescription>所有科目合计即为项目完工预算 BAC（进入 ACTIVE 后仅 PMO+ 可调整）</CardDescription>
            </div>
            {canEditBudget ? (
              <Button size="sm" onClick={() => openBudgetModal()}>
                <Plus className="h-3.5 w-3.5" />
                新增预算科目
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">科目名称</th>
                    <th className="px-3 py-2.5 font-medium">类型</th>
                    <th className="px-3 py-2.5 font-medium">类别</th>
                    <th className="px-3 py-2.5 text-right font-medium">计划金额</th>
                    {canEditBudget ? <th className="px-4 py-2.5 text-right font-medium">操作</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {budgetLines.length === 0 ? (
                    <tr>
                      <td colSpan={canEditBudget ? 5 : 4} className="p-4">
                        <EmptyState compact title="暂未配置预算科目" description="新增预算科目后将自动汇总为项目 BAC" />
                      </td>
                    </tr>
                  ) : (
                    budgetLines.map((line) => (
                      <tr key={line.id} className="hover:bg-[var(--muted)]">
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium text-[var(--foreground)]">
                            <span>{line.name}</span>
                            {line.changeRaidItem ? (
                              <span className="rounded bg-[var(--status-violet-bg)] px-1.5 py-0.2 font-mono text-[10px] text-[var(--status-violet)]">
                                {line.changeRaidItem.code}
                              </span>
                            ) : null}
                          </div>
                          {line.notes ? <div className="text-[11px] text-[var(--muted-foreground)]">{line.notes}</div> : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-medium", line.type === "CAPEX" ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]" : "bg-[var(--muted)] text-[var(--foreground)]")}>
                            {line.type}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[var(--muted-foreground)]">
                          {BUDGET_CATEGORY_LABELS[line.category]}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                          {fmtMoney(line.plannedAmount)}
                        </td>
                        {canEditBudget ? (
                          <td className="whitespace-nowrap px-4 py-2.5 text-right">
                            <button
                              type="button"
                              aria-label="编辑预算"
                              onClick={() => openBudgetModal(line)}
                              className="mr-1 rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="删除预算"
                              onClick={() => handleDeleteBudget(line)}
                              className="rounded p-1 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">分类消耗比例</CardTitle>
            <CardDescription>人力成本已自动汇入已批准工时</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3.5">
            {evm.byCategory.length === 0 ? (
              <EmptyState compact title="暂无分类数据" />
            ) : (
              evm.byCategory.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[var(--foreground)]">
                      {BUDGET_CATEGORY_LABELS[cat.category]}
                    </span>
                    <span className={cn("tabular-nums", cat.burnPct > 100 ? "font-semibold text-[var(--status-danger)]" : "text-[var(--muted-foreground)]")}>
                      {fmtWan(cat.actual)} / {fmtWan(cat.planned)} ({cat.burnPct}%)
                    </span>
                  </div>
                  <Progress value={Math.min(100, cat.burnPct)} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Actual Cost Entries */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">实际费用台账</CardTitle>
            <CardDescription>包含工时审批自动归集的人力成本与手工录入的采购/外包费用</CardDescription>
          </div>
          {canEdit ? (
            <Button size="sm" onClick={() => setCostModalOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              录入费用
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-y border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">费用摘要 / 供应商</th>
                  <th className="px-3 py-2.5 font-medium">类型 / 类别</th>
                  <th className="px-3 py-2.5 font-medium">发生日期</th>
                  <th className="px-3 py-2.5 text-right font-medium">金额</th>
                  {canEdit ? <th className="px-4 py-2.5 text-right font-medium">操作</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {/* Auto-linked approved labor cost row */}
                <tr className="bg-[var(--status-success-bg)]">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--status-success)]">
                      <Clock className="h-3.5 w-3.5 text-[var(--status-success)]" />
                      <span>已批准工时自动归集人力成本</span>
                      <Link href="/timesheets" className="ml-1 text-[11px] font-normal text-[var(--primary)] hover:underline">
                        查看工时单 →
                      </Link>
                    </div>
                    {evm.pendingLaborCost > 0 ? (
                      <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                        另有待审批/草稿预估人力成本 {fmtMoney(evm.pendingLaborCost)}（获批后自动计入 AC）
                      </div>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {(evm.approvedCapexLaborCost ?? 0) > 0
                      ? `CAPEX ${fmtWan(evm.approvedCapexLaborCost ?? 0)} / OPEX ${fmtWan(evm.approvedOpexLaborCost ?? evm.approvedLaborCost)}`
                      : "OPEX · 人力成本"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[var(--muted-foreground)]">实时汇总</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--status-success)]">
                    {fmtMoney(evm.approvedLaborCost)}
                  </td>
                  {canEdit ? <td className="px-4 py-2.5 text-right text-[11px] text-[var(--muted-foreground)]">系统自动</td> : null}
                </tr>

                {costEntries.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 5 : 4} className="px-4 py-6 text-center text-[11px] text-[var(--muted-foreground)]">
                      暂无手工录入费用{canEdit ? "，点击右上角「录入费用」添加" : ""}
                    </td>
                  </tr>
                ) : null}
                {costEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[var(--muted)]">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-[var(--foreground)]">{entry.title}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {entry.vendor ?? "—"}
                        {entry.budgetLine ? ` · 对应科目：${entry.budgetLine.name}` : ""}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {entry.type} · {BUDGET_CATEGORY_LABELS[entry.category]}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[var(--muted-foreground)]">
                      {entry.incurredDate.slice(0, 10)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                      {fmtMoney(entry.amount)}
                    </td>
                    {canEdit ? (
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <button
                          type="button"
                          aria-label="编辑费用"
                          title="编辑费用"
                          onClick={() => setEditingCost(entry)}
                          className="mr-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="删除费用"
                          title="删除费用"
                          onClick={() => handleDeleteCost(entry)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-bg)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <CostEditDialog
        projectId={projectId}
        entry={editingCost}
        budgetLines={budgetLines}
        autoLaborCosting={autoLaborCosting}
        onClose={() => setEditingCost(null)}
        onSaved={(cost, nextEvm) => {
          setCostEntries((prev) => prev.map((c) => (c.id === cost.id ? { ...c, ...cost } : c)));
          if (nextEvm) setEvm(nextEvm);
          setEditingCost(null);
        }}
      />

      {/* Budget Modal */}
      <Dialog open={budgetModalOpen} onClose={() => setBudgetModalOpen(false)} title={editingBudget ? "编辑预算科目" : "新增预算科目"}>
        <form onSubmit={handleSaveBudget} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">科目名称</label>
            <Input value={bName} onChange={(e) => setBName(e.target.value)} required placeholder="例如：云服务器与带宽采购" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">支出性质</label>
              <Select value={bType} onChange={(e) => setBType(e.target.value as BudgetType)}>
                {(Object.keys(BUDGET_TYPE_LABELS) as BudgetType[]).map((t) => (
                  <option key={t} value={t}>{BUDGET_TYPE_LABELS[t]}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">费用类别</label>
              <Select value={bCat} onChange={(e) => setBCat(e.target.value as BudgetCategory)}>
                {(Object.keys(BUDGET_CATEGORY_LABELS) as BudgetCategory[]).map((c) => (
                  <option key={c} value={c}>{BUDGET_CATEGORY_LABELS[c]}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">计划预算金额 (CNY)</label>
            <Input type="number" min={0} step={100} value={bAmount} onChange={(e) => setBAmount(e.target.value)} required />
          </div>
          {changeRaidItems.length > 0 ? (
            <div className="space-y-1.5">
              <label className="text-xs font-medium">关联变更单（CHANGE RAID，推荐）</label>
              <Select value={bChangeRaidId} onChange={(e) => setBChangeRaidId(e.target.value)}>
                <option value="">不关联变更单</option>
                {changeRaidItems.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} · {r.title}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">备注（可选）</label>
            <Textarea value={bNotes} onChange={(e) => setBNotes(e.target.value)} />
          </div>
          {bCapWarningsPending.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
                <span>触发预算帽超限预警，需填写特批理由后二次确认</span>
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--status-danger)]">
                {bCapWarningsPending.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
              <Textarea
                value={bCapOverrideReason}
                onChange={(e) => setBCapOverrideReason(e.target.value)}
                placeholder="必填：说明本次超预算帽的特批依据（将写入审计日志）"
                required
              />
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBudgetModalOpen(false)}>取消</Button>
            <Button
              type="submit"
              disabled={savingBudget || (bCapWarningsPending.length > 0 && !bCapOverrideReason.trim())}
            >
              {savingBudget
                ? "保存中…"
                : bCapWarningsPending.length > 0
                  ? "确认超帽特批保存"
                  : "保存"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Cost Modal */}
      <Dialog open={costModalOpen} onClose={() => setCostModalOpen(false)} title="录入实际费用">
        <form onSubmit={handleSaveCost} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">费用摘要</label>
            <Input value={cTitle} onChange={(e) => setCTitle(e.target.value)} required placeholder="例如：压测集群月度账单" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">关联预算科目（可选）</label>
              <Select value={cBudgetId} onChange={(e) => setCBudgetId(e.target.value)}>
                <option value="">不关联</option>
                {budgetLines.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">发生日期</label>
              <Input type="date" value={cDate} onChange={(e) => setCDate(e.target.value)} required />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">性质</label>
              <Select value={cType} onChange={(e) => setCType(e.target.value as BudgetType)}>
                <option value="CAPEX">CAPEX</option>
                <option value="OPEX">OPEX</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">类别</label>
              <Select value={cCat} onChange={(e) => setCCat(e.target.value as BudgetCategory)}>
                {(Object.keys(BUDGET_CATEGORY_LABELS) as BudgetCategory[])
                  .filter((c) => !(autoLaborCosting && c === "LABOR"))
                  .map((c) => (
                    <option key={c} value={c}>{BUDGET_CATEGORY_LABELS[c]}</option>
                  ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">金额 (¥)</label>
              <Input type="number" min={0.01} step={0.01} value={cAmount} onChange={(e) => setCAmount(e.target.value)} required />
            </div>
          </div>
          {autoLaborCosting ? (
            <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-2 text-[11px] text-[var(--status-success)]">
              当前项目已开启工时自动核算人力成本，已屏蔽手工「人力成本 (LABOR)」入账以防双计；外包费用请选择「外包/供应商」。
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">供应商（可选）</label>
            <Input value={cVendor} onChange={(e) => setCVendor(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">备注（可选）</label>
            <Textarea value={cNotes} onChange={(e) => setCNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCostModalOpen(false)}>取消</Button>
            <Button type="submit" disabled={savingCost}>{savingCost ? "保存中…" : "确认入账"}</Button>
          </div>
        </form>
      </Dialog>

      {/* Snapshot Modal */}
      <Dialog open={snapModalOpen} onClose={() => setSnapModalOpen(false)} title="固化当前 EVM 快照">
        <form onSubmit={handleSaveSnapshot} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">快照标签</label>
            <Input value={snapLabel} onChange={(e) => setSnapLabel(e.target.value)} required placeholder="例如：W52 周快照" />
          </div>
          <div className="rounded-lg bg-[var(--muted)] p-3 text-xs tabular-nums text-[var(--foreground)]">
            将保存当前指标：BAC {fmtMoney(evm.bac)} · PV {fmtMoney(evm.pv)} · EV {fmtMoney(evm.ev)} · AC {fmtMoney(evm.ac)} · CPI {evm.cpi.toFixed(2)} · SPI {evm.spi.toFixed(2)}
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">说明（可选）</label>
            <Textarea value={snapNotes} onChange={(e) => setSnapNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSnapModalOpen(false)}>取消</Button>
            <Button type="submit" disabled={savingSnap}>{savingSnap ? "保存中…" : "保存快照"}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
