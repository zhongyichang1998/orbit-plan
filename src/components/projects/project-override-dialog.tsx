"use client";

import * as React from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { ProjectOverrideMode } from "@/components/projects/use-project-override";

interface ProjectOverrideDialogProps {
  open: boolean;
  mode: ProjectOverrideMode;
  /** 预算帽告警列表，或反西瓜门禁的客观偏差说明 */
  warnings: string[];
  submitting: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

/**
 * 统一二次确认弹窗（AUDIT-P1-06 超预算帽特批 / AUDIT-P1-02 反西瓜偏差解释）。
 */
export function ProjectOverrideDialog({
  open,
  mode,
  warnings,
  submitting,
  onClose,
  onConfirm,
}: ProjectOverrideDialogProps) {
  const [reason, setReason] = React.useState("");
  React.useEffect(() => {
    if (open) setReason("");
  }, [open]);

  const isBudget = mode === "budget";
  const trimmed = reason.trim();
  const minLength = isBudget ? 1 : 5;
  const valid = trimmed.length >= minLength;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isBudget ? "超预算帽特批确认" : "健康度偏差解释（反西瓜门禁）"}
      description={
        isBudget
          ? "本次修改将突破组合/项目群预算帽，需填写特批理由后二次提交并全程留痕。"
          : "直改健康度为 GREEN 客观指标存在偏差，需填写偏差解释后二次提交并写入审计。"
      }
    >
      <div className="space-y-3.5">
        {warnings.length > 0 ? (
          <div className="space-y-1.5 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
            {warnings.map((w, idx) => (
              <div key={idx} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--foreground)]" htmlFor="override-reason">
            {isBudget ? "特批理由（必填）" : "偏差解释（必填，至少 5 字）"}
          </label>
          <Textarea
            id="override-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder={
              isBudget
                ? "请说明突破预算帽的业务背景与授权依据…"
                : "请说明将健康度调整为绿灯的客观依据，例如风险已闭环、偏差已补齐…"
            }
            className="text-sm"
          />
          {!isBudget ? (
            <div className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
              <ShieldCheck className="h-3 w-3" />
              偏差解释将写入审计日志，与双口径绩效快照一并留痕。
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            取消
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(trimmed)}
            disabled={!valid || submitting}
          >
            {submitting ? "提交中…" : isBudget ? "确认特批并提交" : "填写解释并提交"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
