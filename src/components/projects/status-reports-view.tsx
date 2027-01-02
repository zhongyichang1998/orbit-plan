"use client";

import * as React from "react";
import { formatUtcDateKey } from "@/lib/date-key";
import { AlertTriangle, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { BaselineComparisonResult } from "@/lib/baseline";
import {
  EVM_HEALTH_LABELS, EVM_HEALTH_STYLES, RAG_BADGE_STYLES, RAG_DOT_STYLES, RAG_LABELS,
  type EvmMetricsDTO, type ProjectDTO, type RagStatus, type RaidItemDTO, type StatusReportDTO, type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { ReportCreateDialog } from "./report-create-dialog";
import { ReportEditDialog } from "./report-edit-dialog";

interface StatusReportsViewProps {
  project: ProjectDTO;
  tasks: WbsTaskDTO[];
  raidItems: RaidItemDTO[];
  reports: StatusReportDTO[];
  evm: EvmMetricsDTO | null;
  canViewFinance?: boolean;
  baselineComparison: BaselineComparisonResult | null;
  canCreate: boolean;
  onReportsChange: (reports: StatusReportDTO[], syncedRag?: RagStatus) => void;
}

function formatMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

export function StatusReportsView({
  project, tasks, raidItems, reports, evm, canViewFinance = Boolean(evm), baselineComparison, canCreate, onReportsChange,
}: StatusReportsViewProps) {
  const [selectedId, setSelectedId] = React.useState<string | null>(reports[0]?.id ?? null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingReport, setEditingReport] = React.useState<StatusReportDTO | null>(null);

  const activeReport = reports.find((r) => r.id === selectedId) ?? reports[0] ?? null;
  const hasPublishedSnapshot =
    activeReport != null &&
    (canViewFinance
      ? activeReport.approvedLaborCostSnapshot != null ||
        activeReport.pendingLaborCostSnapshot != null ||
        activeReport.cpiWithPendingSnapshot != null ||
        activeReport.unestimatedLeafCountSnapshot != null
      : activeReport.unestimatedLeafCountSnapshot != null);
  const snapshotItems = activeReport
    ? [
        ...(canViewFinance
          ? [
              { label: "已批人工", value: activeReport.approvedLaborCostSnapshot != null ? formatMoney(activeReport.approvedLaborCostSnapshot) : "—" },
              { label: "待批人工", value: activeReport.pendingLaborCostSnapshot != null ? formatMoney(activeReport.pendingLaborCostSnapshot) : "—" },
              { label: "含待批 CPI", value: activeReport.cpiWithPendingSnapshot != null ? activeReport.cpiWithPendingSnapshot.toFixed(2) : "—" },
            ]
          : []),
        ...(canViewFinance || activeReport.unestimatedLeafCountSnapshot != null
          ? [{ label: "缺估算叶子任务数", value: activeReport.unestimatedLeafCountSnapshot != null ? `${activeReport.unestimatedLeafCountSnapshot} 项` : "—" }]
          : []),
      ]
    : [];

  const handleDelete = async (report: StatusReportDTO) => {
    if (!window.confirm(`确定删除周报「${report.periodLabel}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${project.id}/reports/${report.id}`, { method: "DELETE" });
    if (res.ok) {
      const next = reports.filter((r) => r.id !== report.id);
      onReportsChange(next);
      setSelectedId(next[0]?.id ?? null);
      toast.success("周报已删除");
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error ?? "删除周报失败");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <span>客观 EVM 快照：</span>
          {canViewFinance && evm ? (
            <>
              <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums", EVM_HEALTH_STYLES[evm.health])}>
                CPI {evm.cpi.toFixed(2)} · SPI {evm.spi.toFixed(2)} · 燃烧率 {evm.budgetBurnPct}%（{EVM_HEALTH_LABELS[evm.health]}）
              </span>
              {evm.pendingLaborCost > 0 && evm.cpiWithPending != null ? (
                <span
                  className={cn(
                    "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums",
                    evm.healthWithPending === "CRITICAL"
                      ? EVM_HEALTH_STYLES.CRITICAL
                      : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                  )}
                  title="将待审批工时计入实际成本后的 CPI 口径"
                >
                  含待批工时 CPI {evm.cpiWithPending.toFixed(2)}（待批人工 {formatMoney(evm.pendingLaborCost)}）
                </span>
              ) : null}
            </>
          ) : (
            <span className="inline-flex rounded-full border border-[var(--border)] bg-[var(--muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
              财务指标仅项目管理者可见
            </span>
          )}
        </div>
        {canCreate ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            发布周报
          </Button>
        ) : null}
      </div>

      {reports.length === 0 ? (
        <EmptyState compact title="暂无历史周报" description="点击右上角「发布周报」生成第一份项目健康度报告。" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* History List */}
          <div className="space-y-2 lg:col-span-4">
            {reports.map((report) => {
              const active = activeReport?.id === report.id;
              return (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedId(report.id)}
                  className={cn(
                    "w-full rounded-xl border p-3.5 text-left transition-all",
                    active
                      ? "border-[var(--primary)] bg-[var(--secondary)]/50 shadow-sm"
                      : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-strong)]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--foreground)]">{report.periodLabel}</span>
                    <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", RAG_DOT_STYLES[report.overallRag])} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                    <span>{formatUtcDateKey(report.reportDate)}</span>
                    <span className="font-medium tabular-nums">进度快照 {report.progressSnapshot}%</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail View */}
          {activeReport ? (
            <Card className="lg:col-span-8">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="h-4 w-4 text-[var(--primary)]" />
                      <CardTitle className="text-base">{activeReport.periodLabel}</CardTitle>
                      {activeReport.evmHealthSnapshot ? (
                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium", EVM_HEALTH_STYLES[activeReport.evmHealthSnapshot])}>
                          EVM {EVM_HEALTH_LABELS[activeReport.evmHealthSnapshot]}
                          {activeReport.cpiSnapshot != null ? ` · CPI ${activeReport.cpiSnapshot.toFixed(2)}` : ""}
                          {activeReport.spiSnapshot != null ? ` · SPI ${activeReport.spiSnapshot.toFixed(2)}` : ""}
                        </span>
                      ) : null}
                    </div>
                    <CardDescription className="mt-1">
                      汇报人：{activeReport.author?.name ?? "—"} · 发布于 {formatUtcDateKey(activeReport.reportDate)}
                    </CardDescription>
                  </div>
                  {canCreate ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label="编辑周报"
                        title="编辑周报"
                        onClick={() => setEditingReport(activeReport)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="删除周报"
                        title="删除周报"
                        onClick={() => handleDelete(activeReport)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {activeReport.ragOverrideReason ? (
                  <div className="flex items-start gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" />
                    <div>
                      <div className="font-semibold">PMO 防粉饰记录 · 偏差覆盖说明</div>
                      <div className="mt-0.5">{activeReport.ragOverrideReason}</div>
                    </div>
                  </div>
                ) : null}

                {/* 4 RAG Dimensions */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: "整体健康度", rag: activeReport.overallRag },
                    { label: "进度状态", rag: activeReport.scheduleRag },
                    { label: "范围控制", rag: activeReport.scopeRag },
                    { label: "风险水位", rag: activeReport.riskRag },
                  ].map((dim) => (
                    <div key={dim.label} className={cn("rounded-lg border px-3 py-2", RAG_BADGE_STYLES[dim.rag])}>
                      <div className="text-[11px] opacity-80">{dim.label}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold">
                        <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[dim.rag])} />
                        {RAG_LABELS[dim.rag]}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 rounded-lg bg-[var(--muted)] p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted-foreground)]">发布时项目进度快照</span>
                    <span className="font-semibold tabular-nums">{activeReport.progressSnapshot}%</span>
                  </div>
                  <Progress value={activeReport.progressSnapshot} />
                </div>

                {hasPublishedSnapshot ? (
                  <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
                    <div className="text-xs font-semibold text-[var(--muted-foreground)]">发布时成本与数据质量快照</div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {snapshotItems.map((item) => (
                        <div key={item.label} className="rounded-lg bg-[var(--muted)] px-2.5 py-2">
                          <div className="text-[11px] text-[var(--muted-foreground)]">{item.label}</div>
                          <div className="mt-0.5 text-xs font-semibold tabular-nums text-[var(--foreground)]">{item.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">总体概述</h4>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--foreground)]">{activeReport.summary}</p>
                </div>

                {activeReport.accomplishments ? (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--status-success)]">本周完成重点</h4>
                    <p className="whitespace-pre-line rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3 text-sm leading-relaxed text-[var(--foreground)]">
                      {activeReport.accomplishments}
                    </p>
                  </div>
                ) : null}

                {activeReport.nextWeekPlan ? (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--secondary-foreground)]">下周计划</h4>
                    <p className="whitespace-pre-line rounded-lg border border-[var(--primary)]/15 bg-[var(--secondary)]/40 p-3 text-sm leading-relaxed text-[var(--foreground)]">
                      {activeReport.nextWeekPlan}
                    </p>
                  </div>
                ) : null}

                {activeReport.blockers ? (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--status-danger)]">需协调与阻塞项（含基线延期）</h4>
                    <p className="whitespace-pre-line rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-sm leading-relaxed text-[var(--foreground)]">
                      {activeReport.blockers}
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      {canCreate && evm ? (
        <>
          <ReportCreateDialog
            project={project}
            tasks={tasks}
            raidItems={raidItems}
            evm={evm}
            baselineComparison={baselineComparison}
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onCreated={(created, projectRagStatus) => {
              onReportsChange([created, ...reports], projectRagStatus);
              setSelectedId(created.id);
              setCreateOpen(false);
            }}
          />

          <ReportEditDialog
            projectId={project.id}
            report={editingReport}
            evm={evm}
            onClose={() => setEditingReport(null)}
            onSaved={(updated, projectRagStatus, synced) => {
              onReportsChange(
                reports.map((r) => (r.id === updated.id ? updated : r)),
                synced ? projectRagStatus : undefined
              );
              setEditingReport(null);
            }}
          />
        </>
      ) : null}
    </div>
  );
}