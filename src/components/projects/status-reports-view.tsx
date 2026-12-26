"use client";

import * as React from "react";
import { format, getISOWeek, startOfWeek, addDays } from "date-fns";
import { AlertTriangle, FileText, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { BaselineComparisonResult } from "@/lib/baseline";
import {
  EVM_HEALTH_LABELS,
  EVM_HEALTH_STYLES,
  IMPACT_LABELS,
  RAG_BADGE_STYLES,
  RAG_DOT_STYLES,
  RAG_LABELS,
  type EvmMetricsDTO,
  type ProjectDTO,
  type RagStatus,
  type RaidItemDTO,
  type StatusReportDTO,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ReportEditDialog } from "./report-edit-dialog";

interface StatusReportsViewProps {
  project: ProjectDTO;
  tasks: WbsTaskDTO[];
  raidItems: RaidItemDTO[];
  reports: StatusReportDTO[];
  evm: EvmMetricsDTO;
  baselineComparison: BaselineComparisonResult | null;
  canCreate: boolean;
  onReportsChange: (reports: StatusReportDTO[], syncedRag?: RagStatus) => void;
}

function defaultPeriodLabel(): string {
  const now = new Date();
  const mon = startOfWeek(now, { weekStartsOn: 1 });
  const sun = addDays(mon, 6);
  return `${now.getFullYear()}年第${getISOWeek(now)}周（${format(mon, "M/d")}–${format(sun, "M/d")}）`;
}

export function StatusReportsView({
  project,
  tasks,
  raidItems,
  reports,
  evm,
  baselineComparison,
  canCreate,
  onReportsChange,
}: StatusReportsViewProps) {
  const [selectedId, setSelectedId] = React.useState<string | null>(reports[0]?.id ?? null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingReport, setEditingReport] = React.useState<StatusReportDTO | null>(null);

  const [periodLabel, setPeriodLabel] = React.useState(defaultPeriodLabel);
  const [overallRag, setOverallRag] = React.useState<RagStatus>(project.ragStatus);
  const [scheduleRag, setScheduleRag] = React.useState<RagStatus>("GREEN");
  const [scopeRag, setScopeRag] = React.useState<RagStatus>("GREEN");
  const [riskRag, setRiskRag] = React.useState<RagStatus>("GREEN");
  const [summary, setSummary] = React.useState("");
  const [accomplishments, setAccomplishments] = React.useState("");
  const [nextWeekPlan, setNextWeekPlan] = React.useState("");
  const [blockers, setBlockers] = React.useState("");
  const [ragOverrideReason, setRagOverrideReason] = React.useState("");
  const [syncProjectRag, setSyncProjectRag] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const activeReport =
    reports.find((r) => r.id === selectedId) ?? reports[0] ?? null;

  const needsWatermelonReason = evm.health === "CRITICAL" && overallRag === "GREEN";

  const generateDraft = () => {
    const sevenDaysAgoMs = Date.now() - 7 * 86400000;
    const newlyCompleted = tasks.filter(
      (t) =>
        t.type !== "PHASE" &&
        t.status === "DONE" &&
        new Date(t.updatedAt).getTime() >= sevenDaysAgoMs
    );
    const activeOrNext = tasks
      .filter((t) => t.type !== "PHASE" && t.status !== "DONE")
      .slice(0, 6);
    const delayedTasks = tasks
      .filter((t) => {
        const v = baselineComparison?.byTaskId[t.id];
        return t.type !== "PHASE" && v?.varianceStatus === "DELAYED";
      })
      .map((t) => ({
        task: t,
        days: baselineComparison?.byTaskId[t.id]?.endVarianceDays ?? 0,
      }))
      .sort((a, b) => b.days - a.days);

    const openHighRaid = raidItems.filter(
      (i) =>
        (i.status === "OPEN" || i.status === "IN_PROGRESS") &&
        (i.severity === "HIGH" || i.severity === "CRITICAL")
    );

    const accomLines: string[] = [];
    if (newlyCompleted.length > 0) {
      accomLines.push(
        ...newlyCompleted.map((t) => `• [近7天完成] [${t.wbsCode}] ${t.title}`)
      );
    } else {
      accomLines.push("• 近 7 天暂无新标记完成的任务（请核实当前任务状态与排期）");
    }
    setAccomplishments(accomLines.join("\n"));

    setNextWeekPlan(
      activeOrNext.length > 0
        ? activeOrNext.map((t) => `• [${t.wbsCode}] ${t.title}（当前 ${t.progress}%）`).join("\n")
        : "• 跟进收尾与阶段评审"
    );

    const blockerLines: string[] = [];
    if (delayedTasks.length > 0) {
      blockerLines.push(
        ...delayedTasks.map(
          (d) => `• [基线延期 +${d.days}天] [${d.task.wbsCode}] ${d.task.title}`
        )
      );
    }
    if (openHighRaid.length > 0) {
      blockerLines.push(
        ...openHighRaid.map(
          (r) => `• [${IMPACT_LABELS[r.severity]}] ${r.code} ${r.title}`
        )
      );
    }
    setBlockers(blockerLines.length > 0 ? blockerLines.join("\n") : "• 暂无基线延期或高优阻塞项");

    const hasCriticalRaid = openHighRaid.some((r) => r.severity === "CRITICAL");
    const derivedScheduleRag: RagStatus =
      evm.spi < 0.85 || delayedTasks.some((d) => d.days >= 5)
        ? "RED"
        : evm.spi < 0.95 || delayedTasks.length > 0
          ? "AMBER"
          : "GREEN";
    const derivedRiskRag: RagStatus = hasCriticalRaid
      ? "RED"
      : openHighRaid.length > 0
        ? "AMBER"
        : "GREEN";
    const derivedOverallRag: RagStatus =
      evm.health === "CRITICAL" || derivedScheduleRag === "RED" || derivedRiskRag === "RED"
        ? "RED"
        : evm.health === "WATCH" || derivedScheduleRag === "AMBER" || derivedRiskRag === "AMBER"
          ? "AMBER"
          : "GREEN";

    setScheduleRag(derivedScheduleRag);
    setRiskRag(derivedRiskRag);
    setScopeRag(evm.cpi < 0.85 ? "RED" : evm.cpi < 0.95 ? "AMBER" : "GREEN");
    setOverallRag(derivedOverallRag);
    setSummary(
      `当前整体加权进度 ${project.progress}%，本周 EVM：CPI ${evm.cpi.toFixed(2)} / SPI ${evm.spi.toFixed(2)} / 预算燃烧率 ${evm.budgetBurnPct}%（${EVM_HEALTH_LABELS[evm.health]}）；近 7 天新完成 ${newlyCompleted.length} 项任务，基线延期 ${delayedTasks.length} 项，高优/严重 RAID ${openHighRaid.length} 项。`
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsWatermelonReason && !ragOverrideReason.trim()) {
      setFeedback("当前客观 EVM 为严重偏差，整体灯设为绿色时必须填写偏差解释");
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodLabel: periodLabel.trim(),
          overallRag,
          scheduleRag,
          scopeRag,
          riskRag,
          summary: summary.trim(),
          accomplishments: accomplishments.trim() || null,
          nextWeekPlan: nextWeekPlan.trim() || null,
          blockers: blockers.trim() || null,
          ragOverrideReason: ragOverrideReason.trim() || null,
          syncProjectRag,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? "发布周报失败";
        setFeedback(msg);
        toast.error(msg);
        return;
      }
      const created = data.report as StatusReportDTO;
      const nextList = [created, ...reports];
      onReportsChange(nextList, data.projectRagStatus as RagStatus);
      setSelectedId(created.id);
      setCreateOpen(false);
      setSummary("");
      setAccomplishments("");
      setNextWeekPlan("");
      setBlockers("");
      setRagOverrideReason("");
      toast.success("周报已发布");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (report: StatusReportDTO) => {
    if (!window.confirm(`确定删除周报「${report.periodLabel}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${project.id}/reports/${report.id}`, {
      method: "DELETE",
    });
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
          <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums", EVM_HEALTH_STYLES[evm.health])}>
            CPI {evm.cpi.toFixed(2)} · SPI {evm.spi.toFixed(2)} · 燃烧率 {evm.budgetBurnPct}%（{EVM_HEALTH_LABELS[evm.health]}）
          </span>
        </div>
        {canCreate ? (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setPeriodLabel(defaultPeriodLabel());
              setOverallRag(project.ragStatus);
              setRagOverrideReason("");
              setFeedback(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            发布周报
          </Button>
        ) : null}
      </div>

      {reports.length === 0 ? (
        <EmptyState
          compact
          title="暂无历史周报"
          description="点击右上角「发布周报」生成第一份项目健康度报告。"
        />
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
                    <span className="truncate text-sm font-semibold text-[var(--foreground)]">
                      {report.periodLabel}
                    </span>
                    <span
                      className={cn(
                        "h-2.5 w-2.5 shrink-0 rounded-full",
                        RAG_DOT_STYLES[report.overallRag]
                      )}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                    <span>{format(new Date(report.reportDate), "yyyy-MM-dd")}</span>
                    <span className="font-medium tabular-nums">
                      进度快照 {report.progressSnapshot}%
                    </span>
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
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium",
                            EVM_HEALTH_STYLES[activeReport.evmHealthSnapshot]
                          )}
                        >
                          EVM {EVM_HEALTH_LABELS[activeReport.evmHealthSnapshot]}
                          {activeReport.cpiSnapshot != null ? ` · CPI ${activeReport.cpiSnapshot.toFixed(2)}` : ""}
                          {activeReport.spiSnapshot != null ? ` · SPI ${activeReport.spiSnapshot.toFixed(2)}` : ""}
                        </span>
                      ) : null}
                    </div>
                    <CardDescription className="mt-1">
                      汇报人：{activeReport.author?.name ?? "—"} · 发布于{" "}
                      {format(new Date(activeReport.reportDate), "yyyy-MM-dd")}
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
                    <div
                      key={dim.label}
                      className={cn(
                        "rounded-lg border px-3 py-2",
                        RAG_BADGE_STYLES[dim.rag]
                      )}
                    >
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
                    <span className="font-semibold tabular-nums">
                      {activeReport.progressSnapshot}%
                    </span>
                  </div>
                  <Progress value={activeReport.progressSnapshot} />
                </div>

                <div className="space-y-1">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                    总体概述
                  </h4>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--foreground)]">
                    {activeReport.summary}
                  </p>
                </div>

                {activeReport.accomplishments ? (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--status-success)]">
                      本周完成重点
                    </h4>
                    <p className="whitespace-pre-line rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3 text-sm leading-relaxed text-[var(--foreground)]">
                      {activeReport.accomplishments}
                    </p>
                  </div>
                ) : null}

                {activeReport.nextWeekPlan ? (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--secondary-foreground)]">
                      下周计划
                    </h4>
                    <p className="whitespace-pre-line rounded-lg border border-[var(--primary)]/15 bg-[var(--secondary)]/40 p-3 text-sm leading-relaxed text-[var(--foreground)]">
                      {activeReport.nextWeekPlan}
                    </p>
                  </div>
                ) : null}

                {activeReport.blockers ? (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--status-danger)]">
                      需协调与阻塞项（含基线延期）
                    </h4>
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

      {/* Create Report Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="发布项目周报"
        description="自动拉取近 7 天新完成任务、基线延期清单与本周 CPI/SPI/预算燃烧率"
        className="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {feedback ? (
            <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
              {feedback}
            </div>
          ) : null}

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              <label className="text-xs font-medium">报告周期</label>
              <Input
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                required
              />
            </div>
            <Button type="button" variant="secondary" size="sm" className="h-9" onClick={generateDraft}>
              <Sparkles className="h-3.5 w-3.5" />
              自动生成客观草稿
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: "整体", value: overallRag, set: setOverallRag },
              { label: "进度", value: scheduleRag, set: setScheduleRag },
              { label: "范围", value: scopeRag, set: setScopeRag },
              { label: "风险", value: riskRag, set: setRiskRag },
            ].map((dim) => (
              <div key={dim.label} className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  {dim.label}
                </label>
                <Select
                  value={dim.value}
                  onChange={(e) => dim.set(e.target.value as RagStatus)}
                  className="h-8 text-xs"
                >
                  <option value="GREEN">正常（绿）</option>
                  <option value="AMBER">预警（黄）</option>
                  <option value="RED">风险（红）</option>
                </Select>
              </div>
            ))}
          </div>

          {needsWatermelonReason ? (
            <div className="space-y-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-danger)]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                防粉饰提醒：客观 EVM 为「{EVM_HEALTH_LABELS[evm.health]}」（CPI {evm.cpi.toFixed(2)} / SPI {evm.spi.toFixed(2)}）
              </div>
              <p className="text-[11px] text-[var(--status-danger)]">
                你手动将整体健康度设为绿色（GREEN），请必须说明与客观绩效指数偏离的原因，该说明将随周报留痕并通知 PMO。
              </p>
              <Textarea
                value={ragOverrideReason}
                onChange={(e) => setRagOverrideReason(e.target.value)}
                placeholder="例如：大额采购一次性入账导致当前 CPI 失真，客户已确认变更补偿将于下周落账。"
                required
                className="bg-[var(--card-solid)]"
              />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label className="text-xs font-medium">总体概述</label>
            <Textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="概括本周整体进展、偏差与管理层关注点"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">本周完成重点（近 7 天新完成）</label>
            <Textarea
              value={accomplishments}
              onChange={(e) => setAccomplishments(e.target.value)}
              placeholder="每行一条要点"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">下周计划</label>
            <Textarea
              value={nextWeekPlan}
              onChange={(e) => setNextWeekPlan(e.target.value)}
              placeholder="每行一条要点"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">阻塞与需协调事项（含基线延期）</label>
            <Textarea
              value={blockers}
              onChange={(e) => setBlockers(e.target.value)}
              placeholder="列出需 PMO 或跨团队协调事项"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
            <input
              type="checkbox"
              checked={syncProjectRag}
              onChange={(e) => setSyncProjectRag(e.target.checked)}
            />
            发布时同步更新项目整体健康度灯（RAG）
          </label>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={saving || (needsWatermelonReason && !ragOverrideReason.trim())}
            >
              {saving ? "发布中…" : "确认发布"}
            </Button>
          </div>
        </form>
      </Dialog>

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
    </div>
  );
}
