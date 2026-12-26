"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { computeDemandWeightedScore } from "@/lib/ppm";
import {
  TEMPLATE_LABELS,
  type DemandAction,
  type DemandRequestDTO,
  type JobRoleDTO,
  type MemberDTO,
  type ProjectFinancialSummaryDTO,
  type ProjectTemplate,
  type RoleCapacityForecastDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { addDaysIso, fmtMoney, fmtWan, formatCapWarnings } from "@/components/ppm/ppm-formatters";

interface DemandReviewDialogsProps {
  calibratingDemand: DemandRequestDTO | null;
  onCloseCalibration: () => void;
  killTarget: ProjectFinancialSummaryDTO | null;
  onCloseKill: () => void;
  rejectDemand: DemandRequestDTO | null;
  onCloseReject: () => void;
  convertDemand: DemandRequestDTO | null;
  onCloseConvert: () => void;
  capApproveTarget: { demand: DemandRequestDTO; warnings: string[] } | null;
  onCloseCapApprove: () => void;
  roleById: Map<string, JobRoleDTO>;
  forecastByRoleId: Map<string, RoleCapacityForecastDTO>;
  members: MemberDTO[];
  defaultPmId: string;
  busyDemandId: string | null;
  onDemandAction: (
    demand: DemandRequestDTO,
    action: DemandAction,
    reviewNotes?: string,
    budgetCapOverrideReason?: string
  ) => Promise<boolean>;
  onRefreshDemands: () => Promise<void>;
  onRefreshRoute: () => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

export function DemandReviewDialogs({
  calibratingDemand,
  onCloseCalibration,
  killTarget,
  onCloseKill,
  rejectDemand,
  onCloseReject,
  convertDemand,
  onCloseConvert,
  capApproveTarget,
  onCloseCapApprove,
  roleById,
  forecastByRoleId,
  members,
  defaultPmId,
  busyDemandId,
  onDemandAction,
  onRefreshDemands,
  onRefreshRoute,
  onFeedback,
}: DemandReviewDialogsProps) {
  // PMO Review Calibration state
  const [cStrategic, setCStrategic] = React.useState(3);
  const [cValue, setCValue] = React.useState(3);
  const [cUrgency, setCUrgency] = React.useState(3);
  const [cRisk, setCRisk] = React.useState(3);
  const [cNotes, setCNotes] = React.useState("");
  const [savingCalibration, setSavingCalibration] = React.useState(false);

  // Kill review termination state
  const [killReason, setKillReason] = React.useState("");
  const [killing, setKilling] = React.useState(false);

  // Reject demand state
  const [rejectNotes, setRejectNotes] = React.useState("");

  // Cap override approve state
  const [capApproveReason, setCapApproveReason] = React.useState("");

  // Convert demand state
  const [convCode, setConvCode] = React.useState("");
  const [convName, setConvName] = React.useState("");
  const [convOwnerId, setConvOwnerId] = React.useState(defaultPmId);
  const [convTemplate, setConvTemplate] = React.useState<ProjectTemplate>("WATERFALL");
  const [convStart, setConvStart] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [convEnd, setConvEnd] = React.useState(() =>
    addDaysIso(new Date().toISOString().slice(0, 10), 45)
  );
  const [convCapWarnings, setConvCapWarnings] = React.useState<string[]>([]);
  const [convCapOverrideReason, setConvCapOverrideReason] = React.useState("");
  const [converting, setConverting] = React.useState(false);

  React.useEffect(() => {
    if (!calibratingDemand) return;
    setCStrategic(calibratingDemand.reviewerStrategicScore ?? calibratingDemand.strategicScore);
    setCValue(calibratingDemand.reviewerValueScore ?? calibratingDemand.valueScore);
    setCUrgency(calibratingDemand.reviewerUrgencyScore ?? calibratingDemand.urgencyScore);
    setCRisk(calibratingDemand.reviewerRiskScore ?? calibratingDemand.riskScore);
    setCNotes(calibratingDemand.reviewNotes ?? "");
  }, [calibratingDemand]);

  React.useEffect(() => {
    if (!killTarget) return;
    setKillReason("");
  }, [killTarget]);

  React.useEffect(() => {
    if (!rejectDemand) return;
    setRejectNotes("");
  }, [rejectDemand]);

  React.useEffect(() => {
    if (!capApproveTarget) return;
    setCapApproveReason("");
  }, [capApproveTarget]);

  React.useEffect(() => {
    if (!convertDemand) return;
    const today = new Date().toISOString().slice(0, 10);
    setConvCode("");
    setConvName(convertDemand.title);
    setConvOwnerId(defaultPmId);
    setConvTemplate("WATERFALL");
    setConvStart(today);
    setConvEnd(addDaysIso(today, 45));
    setConvCapWarnings([]);
    setConvCapOverrideReason("");
  }, [convertDemand, defaultPmId]);

  const liveCalibratedScore = computeDemandWeightedScore({
    strategicScore: cStrategic,
    valueScore: cValue,
    urgencyScore: cUrgency,
    riskScore: cRisk,
  });

  const handleConfirmCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calibratingDemand) return;
    setSavingCalibration(true);
    onFeedback(null);
    try {
      const res = await fetch(`/api/v1/ppm/demands/${calibratingDemand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "REVIEW_CALIBRATION",
          reviewerStrategicScore: cStrategic,
          reviewerValueScore: cValue,
          reviewerUrgencyScore: cUrgency,
          reviewerRiskScore: cRisk,
          reviewNotes: cNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: "err", text: data.error ?? "保存评审打分失败" });
        return;
      }
      const warnText = formatCapWarnings(data.budgetCapWarnings);
      onCloseCalibration();
      await onRefreshDemands();
      onFeedback({
        type: "ok",
        text: `已保存「${calibratingDemand.code}」的 PMO 校准评分（${data.demand.reviewerWeightedScore ?? liveCalibratedScore} 分）${warnText ? `（预警：${warnText}）` : ""}`,
      });
    } finally {
      setSavingCalibration(false);
    }
  };

  const handleConfirmKill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!killTarget) return;
    setKilling(true);
    onFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${killTarget.project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "CANCELLED",
          cancelReason: killReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: "err", text: data.error ?? "止损终止项目失败" });
        return;
      }
      onCloseKill();
      setKillReason("");
      onRefreshRoute();
      onFeedback({
        type: "ok",
        text: `已止损终止项目「${killTarget.project.code} ${killTarget.project.name}」，沉没成本已保留并释放剩余预算与未来资源分配`,
      });
    } finally {
      setKilling(false);
    }
  };

  const handleConfirmCapApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capApproveTarget || !capApproveReason.trim()) return;
    const ok = await onDemandAction(
      capApproveTarget.demand,
      "APPROVE",
      undefined,
      capApproveReason.trim()
    );
    if (ok) {
      onCloseCapApprove();
      setCapApproveReason("");
    }
  };

  const handleConfirmRejectDemand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectDemand) return;
    await onDemandAction(rejectDemand, "REJECT", rejectNotes);
    onCloseReject();
    setRejectNotes("");
  };

  const handleConfirmConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertDemand) return;
    if (!convEnd) {
      onFeedback({ type: "err", text: "请填写计划结束日期（用于准确计算 SPI）" });
      return;
    }
    if (!convOwnerId) {
      onFeedback({ type: "err", text: "请指定项目经理（负责人）" });
      return;
    }
    setConverting(true);
    onFeedback(null);
    try {
      const res = await fetch(`/api/v1/ppm/demands/${convertDemand.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CONVERT",
          projectCode: convCode || undefined,
          projectName: convName || convertDemand.title,
          ownerId: convOwnerId,
          template: convTemplate,
          startDate: convStart,
          endDate: convEnd,
          budgetCapOverrideReason: convCapOverrideReason.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
          setConvCapWarnings(Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : []);
          return;
        }
        onFeedback({ type: "err", text: data.error ?? "转立项失败" });
        return;
      }
      const warnText = formatCapWarnings(data.budgetCapWarnings);
      setConvCapWarnings([]);
      setConvCapOverrideReason("");
      onCloseConvert();
      await onRefreshDemands();
      onRefreshRoute();
      onFeedback({
        type: "ok",
        text: `已成功立项为项目 ${data.project.code}（${data.project.name}）${warnText ? `（预算帽预警：${warnText}）` : ""}`,
      });
    } finally {
      setConverting(false);
    }
  };

  return (
    <>
      {/* PMO Review Calibration Dialog */}
      <Dialog
        open={Boolean(calibratingDemand)}
        onClose={onCloseCalibration}
        title={calibratingDemand ? `PMO 评审打分校准（${calibratingDemand.code}）` : "评审打分校准"}
        description="独立校准四维评分（不覆盖发起人原始自评，系统自动采用校准分进行排序与立项决策）"
      >
        {calibratingDemand ? (
          <form onSubmit={handleConfirmCalibration} className="space-y-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/55 px-3 py-2 text-xs text-[var(--muted-foreground)]">
              <div className="font-medium text-[var(--foreground)]">{calibratingDemand.title}</div>
              <div className="mt-1 tabular-nums">
                发起人自评：战略 {calibratingDemand.strategicScore} / 价值{" "}
                {calibratingDemand.valueScore} / 紧迫 {calibratingDemand.urgencyScore} / 风险{" "}
                {calibratingDemand.riskScore}（加权分{" "}
                {computeDemandWeightedScore(calibratingDemand)}）
              </div>
            </div>
            {calibratingDemand.roleEstimates && calibratingDemand.roleEstimates.length > 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card-solid)] p-3">
                <div className="mb-2 text-xs font-semibold text-[var(--foreground)]">
                  关键岗位预估需求 vs 未来 12 周容量余量（160h = 1 人月）
                </div>
                <div className="space-y-1.5">
                  {calibratingDemand.roleEstimates.map((est) => {
                    const role = roleById.get(est.jobRoleId);
                    const fc = forecastByRoleId.get(est.jobRoleId);
                    const diff = fc
                      ? Math.round((fc.surplusPersonMonths - est.personMonths) * 10) / 10
                      : null;
                    const isShort = diff !== null && diff < 0;
                    return (
                      <div
                        key={est.jobRoleId}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums",
                          isShort
                            ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                            : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--foreground)]"
                        )}
                      >
                        <span className="font-medium">
                          {role?.name ?? "岗位"}
                          {fc ? `（${fc.headcount} 人）` : ""}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span>需求 {est.personMonths} 人月</span>
                          {fc ? (
                            <>
                              <span className="text-[var(--muted-foreground)]">
                                12周余量 {fc.surplusPersonMonths} 人月（已锁 {fc.confirmedHours}h ·
                                申请 {fc.proposedHours}h · 占位 {fc.placeholderHours}h）
                              </span>
                              <span
                                className={cn(
                                  "rounded-md border px-1.5 py-0.5 font-semibold",
                                  isShort
                                    ? "border-[var(--status-danger-border)] bg-[var(--card-solid)]/60 text-[var(--status-danger)]"
                                    : "border-[var(--status-success-border)] bg-[var(--card-solid)]/60 text-[var(--status-success)]"
                                )}
                              >
                                {isShort ? `缺口 ${Math.abs(diff!)} 人月` : `盈余 +${diff} 人月`}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <div className="rounded-lg border border-[var(--primary)]/25 bg-[var(--secondary)]/30 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--foreground)]">PMO 评审校准评分</span>
                <span className="font-bold tabular-nums text-[var(--primary)]">
                  校准加权分 {liveCalibratedScore}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {[
                  { label: "战略契合 (35%)", val: cStrategic, set: setCStrategic },
                  { label: "商业价值 (30%)", val: cValue, set: setCValue },
                  { label: "紧迫程度 (20%)", val: cUrgency, set: setCUrgency },
                  { label: "实施风险 (15%反向)", val: cRisk, set: setCRisk },
                ].map((s) => (
                  <label key={s.label} className="space-y-1">
                    <span className="text-[var(--muted-foreground)]">{s.label}</span>
                    <Select
                      value={String(s.val)}
                      onChange={(e) => s.set(Number(e.target.value))}
                      className="h-8 text-xs"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} 分
                        </option>
                      ))}
                    </Select>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">评审意见 / 校准说明</label>
              <Textarea
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="说明调分依据、预算帽评估或资源排期约束"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onCloseCalibration}>
                取消
              </Button>
              <Button type="submit" disabled={savingCalibration}>
                {savingCalibration ? "保存中…" : "保存校准评分"}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      {/* Kill Review Termination Dialog */}
      <Dialog
        open={Boolean(killTarget)}
        onClose={onCloseKill}
        title="止损终止项目"
        description={
          killTarget
            ? `确认终止「${killTarget.project.code} ${killTarget.project.name}」？系统将保留历史沉没成本（AC ${fmtWan(killTarget.evm.ac)}），释放剩余预算与未来资源分配。`
            : undefined
        }
      >
        <form onSubmit={handleConfirmKill} className="space-y-4">
          {killTarget?.killReviewReasons?.length ? (
            <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
              触发原因：{killTarget.killReviewReasons.join("；")}
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">止损终止原因（必填，写入审计日志）</label>
            <Textarea
              value={killReason}
              onChange={(e) => setKillReason(e.target.value)}
              required
              placeholder="例如：连续两月 CPI < 0.75 且关键业务假设失效，经委员会决议终止并回收剩余预算。"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCloseKill}>
              取消
            </Button>
            <Button type="submit" variant="destructive" disabled={!killReason.trim() || killing}>
              {killing ? "处理中…" : "确认止损终止"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Reject Demand Dialog */}
      <Dialog
        open={Boolean(rejectDemand)}
        onClose={onCloseReject}
        title="驳回立项需求"
        description={
          rejectDemand
            ? `请填写驳回「${rejectDemand.code} ${rejectDemand.title}」的评审意见`
            : undefined
        }
      >
        <form onSubmit={handleConfirmRejectDemand} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">评审意见（必填）</label>
            <Textarea
              value={rejectNotes}
              onChange={(e) => setRejectNotes(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCloseReject}>
              取消
            </Button>
            <Button type="submit" variant="destructive" disabled={!rejectNotes.trim()}>
              确认驳回
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Convert Demand to Project Dialog */}
      <Dialog
        open={Boolean(convertDemand)}
        onClose={onCloseConvert}
        title="一键转立项"
        description={
          convertDemand
            ? `将已批准需求 ${convertDemand.code} 转化为正式项目，并自动写入初始预算 ${fmtMoney(convertDemand.estimatedBudget)}`
            : undefined
        }
      >
        <form onSubmit={handleConfirmConvert} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">项目编号（留空自动生成）</label>
              <Input
                value={convCode}
                onChange={(e) => setConvCode(e.target.value)}
                placeholder="PRJ-2026-004"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">项目经理（必填）</label>
              <Select value={convOwnerId} onChange={(e) => setConvOwnerId(e.target.value)} required>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}（{m.role}）
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">计划启动日期（必填）</label>
              <Input
                type="date"
                value={convStart}
                onChange={(e) => setConvStart(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">计划结束日期（必填，用于计算 SPI）</label>
              <Input
                type="date"
                value={convEnd}
                min={convStart}
                onChange={(e) => setConvEnd(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">项目名称</label>
            <Input value={convName} onChange={(e) => setConvName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">初始化 WBS 模板</label>
            <Select
              value={convTemplate}
              onChange={(e) => setConvTemplate(e.target.value as ProjectTemplate)}
            >
              {(Object.keys(TEMPLATE_LABELS) as ProjectTemplate[]).map((t) => (
                <option key={t} value={t}>
                  {TEMPLATE_LABELS[t].label}
                </option>
              ))}
            </Select>
          </div>
          {convCapWarnings.length > 0 ? (
            <div className="space-y-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
                <span>触发预算帽超限预警，需填写特批理由后二次确认立项</span>
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--status-danger)]/90">
                {convCapWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
              <Textarea
                value={convCapOverrideReason}
                onChange={(e) => setConvCapOverrideReason(e.target.value)}
                placeholder="必填：说明本次超预算帽特批立项的依据（将写入审计日志）"
                required
              />
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCloseConvert}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={
                converting ||
                !convEnd ||
                !convOwnerId ||
                (convCapWarnings.length > 0 && !convCapOverrideReason.trim())
              }
            >
              {converting
                ? "立项中…"
                : convCapWarnings.length > 0
                  ? "确认超帽特批立项"
                  : "确认立项并创建项目"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Budget Cap Override Dialog for Demand Approval */}
      <Dialog
        open={Boolean(capApproveTarget)}
        onClose={onCloseCapApprove}
        title="超预算帽特批批准"
        description={
          capApproveTarget
            ? `需求 ${capApproveTarget.demand.code}（预算 ${fmtMoney(capApproveTarget.demand.estimatedBudget)}）将超出所属组合/项目群预算帽`
            : undefined
        }
      >
        <form onSubmit={handleConfirmCapApprove} className="space-y-4">
          {capApproveTarget ? (
            <div className="space-y-1.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
                <span>超帽预警明细</span>
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--status-danger)]/90">
                {capApproveTarget.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">特批理由（必填，写入审计日志）</label>
            <Textarea
              value={capApproveReason}
              onChange={(e) => setCapApproveReason(e.target.value)}
              placeholder="例如：经投资委员会决议批准从预备池调剂预算"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCloseCapApprove}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={!capApproveReason.trim() || busyDemandId === capApproveTarget?.demand.id}
            >
              {busyDemandId === capApproveTarget?.demand.id ? "批准中…" : "确认特批批准"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
