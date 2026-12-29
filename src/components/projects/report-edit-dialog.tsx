"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import {
  EVM_HEALTH_LABELS,
  type EvmMetricsDTO,
  type RagStatus,
  type StatusReportDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const REASON_MAX = 1000;

interface ReportEditDialogProps {
  projectId: string;
  report: StatusReportDTO | null;
  evm: EvmMetricsDTO;
  onClose: () => void;
  onSaved: (report: StatusReportDTO, projectRagStatus: RagStatus | undefined, synced: boolean) => void;
}

export function ReportEditDialog({ projectId, report, evm, onClose, onSaved }: ReportEditDialogProps) {
  const [periodLabel, setPeriodLabel] = React.useState("");
  const [overallRag, setOverallRag] = React.useState<RagStatus>("GREEN");
  const [scheduleRag, setScheduleRag] = React.useState<RagStatus>("GREEN");
  const [scopeRag, setScopeRag] = React.useState<RagStatus>("GREEN");
  const [riskRag, setRiskRag] = React.useState<RagStatus>("GREEN");
  const [summary, setSummary] = React.useState("");
  const [accomplishments, setAccomplishments] = React.useState("");
  const [nextWeekPlan, setNextWeekPlan] = React.useState("");
  const [blockers, setBlockers] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [syncRag, setSyncRag] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!report) return;
    setPeriodLabel(report.periodLabel);
    setOverallRag(report.overallRag);
    setScheduleRag(report.scheduleRag);
    setScopeRag(report.scopeRag);
    setRiskRag(report.riskRag);
    setSummary(report.summary);
    setAccomplishments(report.accomplishments ?? "");
    setNextWeekPlan(report.nextWeekPlan ?? "");
    setBlockers(report.blockers ?? "");
    setReason(report.ragOverrideReason ?? "");
    setSyncRag(false);
    setError(null);
  }, [report]);

  // Anti-watermelon: match backend dual-caliber fallback (live EVM, then report snapshot)
  const effectiveEvmHealth = evm.health ?? report?.evmHealthSnapshot ?? null;
  const effectiveCpi = evm.cpi ?? report?.cpiSnapshot ?? 0;
  const effectiveSpi = evm.spi ?? report?.spiSnapshot ?? 0;
  const effectiveHealthWithPending =
    evm.healthWithPending ??
    (report?.cpiWithPendingSnapshot != null && report.cpiWithPendingSnapshot < 0.85
      ? "CRITICAL"
      : null);
  const effectiveCpiWithPending = evm.cpiWithPending ?? report?.cpiWithPendingSnapshot ?? null;
  const criticalByPendingOnly =
    effectiveEvmHealth !== "CRITICAL" && effectiveHealthWithPending === "CRITICAL";
  const needsReason =
    (effectiveEvmHealth === "CRITICAL" || effectiveHealthWithPending === "CRITICAL") &&
    overallRag === "GREEN";
  const reasonMissing = needsReason && !reason.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report || reasonMissing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/reports/${report.id}`, {
        method: "PATCH",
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
          ragOverrideReason: reason.trim() || null,
          syncProjectRag: syncRag,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error ?? "更新周报失败";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(syncRag ? "周报已更新，项目健康灯已同步" : "周报已更新");
      onSaved(data.report as StatusReportDTO, data.projectRagStatus as RagStatus | undefined, syncRag);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={report !== null}
      onClose={onClose}
      title="编辑项目周报"
      description="修改后将写入审计日志；整体灯为绿而客观 EVM 严重偏差时必须填写偏差说明"
      className="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
            {error}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label className="text-xs font-medium">报告周期</label>
          <Input value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} required maxLength={80} />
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

        {needsReason ? (
          <div className="space-y-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-danger)]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              防粉饰提醒：
              {criticalByPendingOnly
                ? `含待批工时 CPI ${effectiveCpiWithPending != null ? effectiveCpiWithPending.toFixed(2) : "--"} 触发严重偏差`
                : `客观 EVM 为「${effectiveEvmHealth ? EVM_HEALTH_LABELS[effectiveEvmHealth] : "严重偏差"}」（CPI ${effectiveCpi.toFixed(2)} / SPI ${effectiveSpi.toFixed(2)}）`}
            </div>
            <p className="text-[11px] text-[var(--status-danger)]">
              整体健康度为绿色（GREEN）与客观绩效严重偏离，必须填写偏差说明后才能保存。
            </p>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium">
              偏差覆盖说明{needsReason ? "（必填）" : "（可选）"}
            </label>
            <span className="text-[10px] tabular-nums text-[var(--muted-foreground)]">
              {reason.length}/{REASON_MAX}
            </span>
          </div>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, REASON_MAX))}
            maxLength={REASON_MAX}
            aria-invalid={reasonMissing}
            placeholder="例如：大额采购一次性入账导致当前 CPI 失真，客户已确认变更补偿将于下周落账。"
          />
          {reasonMissing ? (
            <p className="text-[11px] text-[var(--status-danger)]">请填写偏差说明，否则无法提交</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium">总体概述</label>
          <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} required maxLength={2000} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">本周完成重点</label>
          <Textarea value={accomplishments} onChange={(e) => setAccomplishments(e.target.value)} maxLength={4000} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">下周计划</label>
          <Textarea value={nextWeekPlan} onChange={(e) => setNextWeekPlan(e.target.value)} maxLength={4000} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">阻塞与需协调事项</label>
          <Textarea value={blockers} onChange={(e) => setBlockers(e.target.value)} maxLength={4000} />
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
          <input
            type="checkbox"
            checked={syncRag}
            onChange={(e) => setSyncRag(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)]"
          />
          同步更新项目健康灯
        </label>

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" disabled={saving || reasonMissing || !summary.trim() || !periodLabel.trim()}>
            {saving ? "保存中…" : "保存修改"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
