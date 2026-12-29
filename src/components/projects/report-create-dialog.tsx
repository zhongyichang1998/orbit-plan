"use client";

import * as React from "react";
import { format, getISOWeek, startOfWeek, addDays } from "date-fns";
import { AlertTriangle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { BaselineComparisonResult } from "@/lib/baseline";
import {
  EVM_HEALTH_LABELS, IMPACT_LABELS,
  type EvmMetricsDTO, type ProjectDTO, type RagStatus, type RaidItemDTO, type StatusReportDTO, type WbsTaskDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface ReportCreateDialogProps {
  project: ProjectDTO; tasks: WbsTaskDTO[]; raidItems: RaidItemDTO[]; evm: EvmMetricsDTO;
  baselineComparison: BaselineComparisonResult | null; open: boolean;
  onClose: () => void;
  onCreated: (report: StatusReportDTO, projectRagStatus: RagStatus | undefined) => void;
}

function formatMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

function defaultPeriodLabel(): string {
  const now = new Date();
  const mon = startOfWeek(now, { weekStartsOn: 1 });
  const sun = addDays(mon, 6);
  return `${now.getFullYear()}年第${getISOWeek(now)}周（${format(mon, "M/d")}–${format(sun, "M/d")}）`;
}

export function ReportCreateDialog({
  project, tasks, raidItems, evm, baselineComparison, open, onClose, onCreated,
}: ReportCreateDialogProps) {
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

  React.useEffect(() => {
    if (!open) return;
    setPeriodLabel(defaultPeriodLabel());
    setOverallRag(project.ragStatus);
    setRagOverrideReason("");
    setFeedback(null);
  }, [open, project.ragStatus]);

  const criticalByApproved = evm.health === "CRITICAL";
  const criticalByPending = evm.healthWithPending === "CRITICAL";
  const needsWatermelonReason =
    (criticalByApproved || criticalByPending) && overallRag === "GREEN";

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
      .map((t) => {
        const v = baselineComparison?.byTaskId[t.id];
        return {
          task: t,
          endVarianceDays: v?.endVarianceDays ?? null,
          progressVariance: v?.progressVariance ?? 0,
        };
      })
      .sort(
        (a, b) =>
          (b.endVarianceDays ?? 0) - (a.endVarianceDays ?? 0) ||
          a.progressVariance - b.progressVariance
      );

    const openHighRaid = raidItems.filter(
      (i) =>
        (i.status === "OPEN" || i.status === "IN_PROGRESS") &&
        (i.severity === "HIGH" || i.severity === "CRITICAL")
    );

    const accomLines: string[] =
      newlyCompleted.length > 0
        ? newlyCompleted.map((t) => `• [近7天完成] [${t.wbsCode}] ${t.title}`)
        : ["• 近 7 天暂无新标记完成的任务（请核实当前任务状态与排期）"];
    setAccomplishments(accomLines.join("\n"));

    setNextWeekPlan(
      activeOrNext.length > 0
        ? activeOrNext.map((t) => `• [${t.wbsCode}] ${t.title}（当前 ${t.progress}%）`).join("\n")
        : "• 跟进收尾与阶段评审"
    );

    const blockerLines: string[] = [];
    if (delayedTasks.length > 0) {
      blockerLines.push(
        ...delayedTasks.map((d) =>
          d.endVarianceDays !== null && d.endVarianceDays > 0
            ? `• [基线延期 +${d.endVarianceDays}天] [${d.task.wbsCode}] ${d.task.title}`
            : `• [基线进度落后 ${d.progressVariance}%] [${d.task.wbsCode}] ${d.task.title}`
        )
      );
    }
    if (openHighRaid.length > 0) {
      blockerLines.push(
        ...openHighRaid.map((r) => `• [${IMPACT_LABELS[r.severity]}] ${r.code} ${r.title}`)
      );
    }
    setBlockers(blockerLines.length > 0 ? blockerLines.join("\n") : "• 暂无基线延期或高优阻塞项");

    const hasCriticalRaid = openHighRaid.some((r) => r.severity === "CRITICAL");
    const derivedScheduleRag: RagStatus =
      evm.spi < 0.85 || delayedTasks.some((d) => (d.endVarianceDays ?? 0) >= 5)
        ? "RED"
        : evm.spi < 0.95 || delayedTasks.length > 0
          ? "AMBER"
          : "GREEN";
    const derivedRiskRag: RagStatus = hasCriticalRaid
      ? "RED"
      : openHighRaid.length > 0
        ? "AMBER"
        : "GREEN";
    const criticalHealth = criticalByApproved || criticalByPending;
    const watchHealth = evm.health === "WATCH" || evm.healthWithPending === "WATCH";
    const derivedOverallRag: RagStatus =
      criticalHealth || derivedScheduleRag === "RED" || derivedRiskRag === "RED"
        ? "RED"
        : watchHealth || derivedScheduleRag === "AMBER" || derivedRiskRag === "AMBER"
          ? "AMBER"
          : "GREEN";

    setScheduleRag(derivedScheduleRag);
    setRiskRag(derivedRiskRag);
    setScopeRag(evm.cpi < 0.85 ? "RED" : evm.cpi < 0.95 ? "AMBER" : "GREEN");
    setOverallRag(derivedOverallRag);

    const baseSummary = `当前整体加权进度 ${project.progress}%，本周 EVM：CPI ${evm.cpi.toFixed(2)} / SPI ${evm.spi.toFixed(2)} / 预算燃烧率 ${evm.budgetBurnPct}%（${EVM_HEALTH_LABELS[evm.health]}）；近 7 天新完成 ${newlyCompleted.length} 项任务，基线延期 ${delayedTasks.length} 项，高优/严重 RAID ${openHighRaid.length} 项。`;
    const qualityNotes: string[] = [];
    if (evm.pendingLaborCost > 0) {
      const pendingCpi = evm.cpiWithPending != null ? `，含待批工时 CPI ${evm.cpiWithPending.toFixed(2)}` : "";
      qualityNotes.push(`待批人工 ${formatMoney(evm.pendingLaborCost)} 未计入已批 AC${pendingCpi}`);
    }
    if ((evm.unestimatedLeafCount ?? 0) > 0) {
      qualityNotes.push(`尚有 ${evm.unestimatedLeafCount} 项叶子任务缺估算工时`);
    }
    setSummary(
      qualityNotes.length > 0
        ? `${baseSummary} 数据质量备注：${qualityNotes.join("；")}。`
        : baseSummary
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsWatermelonReason && !ragOverrideReason.trim()) {
      setFeedback("当前客观或含待批工时口径为严重偏差，整体灯设为绿色时必须填写偏差解释");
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
      onCreated(created, data.projectRagStatus as RagStatus | undefined);
      setSummary("");
      setAccomplishments("");
      setNextWeekPlan("");
      setBlockers("");
      setRagOverrideReason("");
      toast.success("周报已发布");
    } catch {
      const msg = "网络异常，请稍后重试";
      setFeedback(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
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
              <label className="text-[11px] font-medium text-[var(--muted-foreground)]">{dim.label}</label>
              <Select value={dim.value} onChange={(e) => dim.set(e.target.value as RagStatus)} className="h-8 text-xs">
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
              防粉饰提醒：
              {criticalByApproved
                ? `客观 EVM 为「${EVM_HEALTH_LABELS[evm.health]}」（CPI ${evm.cpi.toFixed(2)} / SPI ${evm.spi.toFixed(2)}）`
                : `含待批工时 CPI ${evm.cpiWithPending != null ? evm.cpiWithPending.toFixed(2) : "--"}（待批人工 ${formatMoney(evm.pendingLaborCost)}）触发严重偏差`}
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
          <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="概括本周整体进展、偏差与管理层关注点" required />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">本周完成重点（近 7 天新完成）</label>
          <Textarea value={accomplishments} onChange={(e) => setAccomplishments(e.target.value)} placeholder="每行一条要点" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">下周计划</label>
          <Textarea value={nextWeekPlan} onChange={(e) => setNextWeekPlan(e.target.value)} placeholder="每行一条要点" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">阻塞与需协调事项（含基线延期）</label>
          <Textarea value={blockers} onChange={(e) => setBlockers(e.target.value)} placeholder="列出需 PMO 或跨团队协调事项" />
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
          <Button type="button" variant="outline" onClick={onClose}>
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
  );
}