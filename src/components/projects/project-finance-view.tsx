"use client";

import * as React from "react";
import Link from "next/link";
import { Camera, Clock, Lock, Pencil, Plus, Trash2, TrendingUp, Wallet } from "lucide-react";
import {
  BUDGET_CATEGORY_LABELS, type BudgetLineDTO, type CostEntryDTO, type EvmMetricsDTO,
  type EvmSnapshotDTO, type ProjectStatus, type RaidItemDTO,
} from "@/types/domain";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CostEditDialog } from "@/components/projects/cost-edit-dialog";
import { BudgetDialog, CostDialog, SnapshotDialog } from "@/components/projects/finance-dialogs";
import {
  EvmSummaryCards, FinanceCategoryBreakdown, FinanceGovernanceBanners, formatMoney, formatWan,
} from "@/components/projects/finance-evm-cards";
import { EvmSCurveChart, EvmSnapshotHistory } from "@/components/projects/evm-s-curve-chart";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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
  isPersonal?: boolean;
}

export function ProjectFinanceView({
  projectId, projectStatus, autoLaborCosting, changeRaidItems, initialBudgetLines,
  initialCostEntries, initialSnapshots, initialEvm, canEdit, canManagePortfolio, isPersonal = false,
}: ProjectFinanceViewProps) {
  const terminal = projectStatus === "COMPLETED" || projectStatus === "ARCHIVED" || projectStatus === "CANCELLED";
  const budgetLocked = terminal || (!isPersonal && projectStatus !== "PLANNING" && !canManagePortfolio);
  const costLocked = !isPersonal && projectStatus !== "ACTIVE";
  const canEditBudget = canEdit && !budgetLocked;
  const canEditCost = canEdit && !costLocked;
  const [budgetLines, setBudgetLines] = React.useState<BudgetLineDTO[]>(initialBudgetLines);
  const [costEntries, setCostEntries] = React.useState<CostEntryDTO[]>(initialCostEntries);
  const [snapshots, setSnapshots] = React.useState<EvmSnapshotDTO[]>(initialSnapshots);
  const [evm, setEvm] = React.useState<EvmMetricsDTO>(initialEvm);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [capWarnings, setCapWarnings] = React.useState<string[]>([]);
  const [budgetModalOpen, setBudgetModalOpen] = React.useState(false);
  const [editingBudget, setEditingBudget] = React.useState<BudgetLineDTO | null>(null);
  const [costModalOpen, setCostModalOpen] = React.useState(false);
  const [editingCost, setEditingCost] = React.useState<CostEntryDTO | null>(null);
  const [snapModalOpen, setSnapModalOpen] = React.useState(false);
  const [backfillingSnap, setBackfillingSnap] = React.useState(false);

  React.useEffect(() => {
    setBudgetLines(initialBudgetLines);
    setCostEntries(initialCostEntries);
    setSnapshots(initialSnapshots);
    setEvm(initialEvm);
  }, [initialBudgetLines, initialCostEntries, initialSnapshots, initialEvm]);

  React.useEffect(() => {
    if (!feedback) return;
    if (feedback.type === "ok") toast.success(feedback.text);
    else toast.error(feedback.text);
    setFeedback(null);
  }, [feedback]);

  const reloadBundle = async () => {
    const res = await fetch(`/api/v1/projects/${projectId}/finance/budgets`);
    if (!res.ok) return;
    const data = await res.json();
    setBudgetLines(data.budgetLines as BudgetLineDTO[]);
    setCostEntries(data.costEntries as CostEntryDTO[]);
    setSnapshots(data.evmSnapshots as EvmSnapshotDTO[]);
    setEvm(data.evm as EvmMetricsDTO);
  };

  const handleAutoBackfillSnapshot = async () => {
    setBackfillingSnap(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/finance/evm-snapshots`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "AUTO_BACKFILL" }),
      });
      const data = await res.json();
      if (!res.ok) { setFeedback({ type: "err", text: data.error ?? "自动补拍本周快照失败" }); return; }
      await reloadBundle();
      setFeedback({
        type: "ok",
        text: data.created ? `已自动补拍本周快照（${data.snapshot?.label ?? "当前周"}）` : "本周自动快照已存在，无需重复生成",
      });
    } finally { setBackfillingSnap(false); }
  };

  const handleDeleteBudget = async (line: BudgetLineDTO) => {
    if (!window.confirm(`确定删除预算科目「${line.name}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${projectId}/finance/budgets/${line.id}`, { method: "DELETE" });
    if (res.ok) { await reloadBundle(); setFeedback({ type: "ok", text: "预算科目已删除" }); }
    else { const data = await res.json(); setFeedback({ type: "err", text: data.error ?? "删除失败" }); }
  };

  const handleDeleteCost = async (entry: CostEntryDTO) => {
    if (!window.confirm(`确定删除费用记录「${entry.title}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${projectId}/finance/costs/${entry.id}`, { method: "DELETE" });
    if (res.ok) { await reloadBundle(); setFeedback({ type: "ok", text: "费用记录已删除" }); }
  };

  const handleSaved = async (message: string, warnings?: string[]) => {
    if (warnings) setCapWarnings(warnings);
    await reloadBundle();
    setFeedback({ type: "ok", text: message });
  };

  const showStatusBadge = terminal || (!isPersonal && projectStatus !== "PLANNING");
  const statusBadgeText = terminal ? "终态已锁定" : budgetLocked ? "执行期已锁定" : "执行期变更留痕";

  return (
    <div className="space-y-5">
      <FinanceGovernanceBanners projectStatus={projectStatus} isPersonal={isPersonal} canManagePortfolio={canManagePortfolio} capWarnings={capWarnings} />
      <EvmSummaryCards evm={evm} />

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
              <Button size="sm" variant="outline" disabled={backfillingSnap} onClick={() => void handleAutoBackfillSnapshot()}>
                <Clock className="h-3.5 w-3.5" />{backfillingSnap ? "补拍中…" : "自动补拍本周"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setSnapModalOpen(true)}>
                <Camera className="h-3.5 w-3.5" />固化当前 EVM 快照
              </Button>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          <EvmSCurveChart snapshots={snapshots} liveEvm={evm} />
          <EvmSnapshotHistory snapshots={snapshots} />
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="h-4 w-4 text-[var(--primary)]" />
                预算科目（CAPEX / OPEX）
                {showStatusBadge ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-warning)]">
                    <Lock className="h-2.5 w-2.5" />{statusBadgeText}
                  </span>
                ) : null}
              </CardTitle>
              <CardDescription>所有科目合计即为项目完工预算 BAC（进入执行期后仅 PMO+ 可调整）</CardDescription>
            </div>
            {canEditBudget ? (
              <Button size="sm" onClick={() => { setEditingBudget(null); setBudgetModalOpen(true); }}>
                <Plus className="h-3.5 w-3.5" />新增预算科目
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
                  ) : budgetLines.map((line) => (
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
                      <td className="whitespace-nowrap px-3 py-2.5 text-[var(--muted-foreground)]">{BUDGET_CATEGORY_LABELS[line.category]}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">{formatMoney(line.plannedAmount)}</td>
                      {canEditBudget ? (
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <button type="button" aria-label="编辑预算" onClick={() => { setEditingBudget(line); setBudgetModalOpen(true); }} className="mr-1 rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label="删除预算" onClick={() => void handleDeleteBudget(line)} className="rounded p-1 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]">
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
        <FinanceCategoryBreakdown evm={evm} />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">实际费用台账</CardTitle>
            <CardDescription>包含工时审批自动归集的人力成本与手工录入的采购/外包费用</CardDescription>
          </div>
          {canEditCost ? (
            <Button size="sm" onClick={() => setCostModalOpen(true)}>
              <Plus className="h-3.5 w-3.5" />录入费用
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
                  {canEditCost ? <th className="px-4 py-2.5 text-right font-medium">操作</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                <tr className="bg-[var(--status-success-bg)]">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--status-success)]">
                      <Clock className="h-3.5 w-3.5" />
                      <span>已批准工时自动归集人力成本</span>
                      <Link href="/timesheets" className="ml-1 text-[11px] font-normal text-[var(--primary)] hover:underline">查看工时单 →</Link>
                    </div>
                    {evm.pendingLaborCost > 0 ? (
                      <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                        另有待审批/草稿预估人力成本 {formatMoney(evm.pendingLaborCost)}（获批后自动计入 AC）
                      </div>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {(evm.approvedCapexLaborCost ?? 0) > 0
                      ? `CAPEX ${formatWan(evm.approvedCapexLaborCost ?? 0)} / OPEX ${formatWan(evm.approvedOpexLaborCost ?? evm.approvedLaborCost)}`
                      : "OPEX · 人力成本"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[var(--muted-foreground)]">实时汇总</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--status-success)]">{formatMoney(evm.approvedLaborCost)}</td>
                  {canEditCost ? <td className="px-4 py-2.5 text-right text-[11px] text-[var(--muted-foreground)]">系统自动</td> : null}
                </tr>
                {costEntries.length === 0 ? (
                  <tr>
                    <td colSpan={canEditCost ? 5 : 4} className="px-4 py-6 text-center text-[11px] text-[var(--muted-foreground)]">
                      暂无手工录入费用{canEditCost ? "，点击右上角「录入费用」添加" : ""}
                    </td>
                  </tr>
                ) : null}
                {costEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[var(--muted)]">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-[var(--foreground)]">{entry.title}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {entry.vendor ?? "—"}{entry.budgetLine ? ` · 对应科目：${entry.budgetLine.name}` : ""}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">{entry.type} · {BUDGET_CATEGORY_LABELS[entry.category]}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[var(--muted-foreground)]">{entry.incurredDate.slice(0, 10)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">{formatMoney(entry.amount)}</td>
                    {canEditCost ? (
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <button type="button" aria-label="编辑费用" title="编辑费用" onClick={() => setEditingCost(entry)} className="mr-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" aria-label="删除费用" title="删除费用" onClick={() => void handleDeleteCost(entry)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-bg)]">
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
      <BudgetDialog
        open={budgetModalOpen}
        projectId={projectId}
        editingBudget={editingBudget}
        changeRaidItems={changeRaidItems}
        isEnterprise={!isPersonal}
        onClose={() => setBudgetModalOpen(false)}
        onError={(text) => setFeedback({ type: "err", text })}
        onSaved={handleSaved}
      />
      <CostDialog
        open={costModalOpen}
        projectId={projectId}
        budgetLines={budgetLines}
        autoLaborCosting={autoLaborCosting}
        onClose={() => setCostModalOpen(false)}
        onError={(text) => setFeedback({ type: "err", text })}
        onSaved={(message) => handleSaved(message)}
      />
      <SnapshotDialog
        open={snapModalOpen}
        projectId={projectId}
        evm={evm}
        onClose={() => setSnapModalOpen(false)}
        onError={(text) => setFeedback({ type: "err", text })}
        onSaved={(message) => handleSaved(message)}
      />
    </div>
  );
}