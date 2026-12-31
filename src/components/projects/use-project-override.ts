"use client";

import * as React from "react";

export type ProjectOverrideMode = "budget" | "rag";

export interface ProjectOverrideDialogState {
  mode: ProjectOverrideMode;
  /** 首次被拦截的原始 PATCH payload，二次提交时原样附加特批/偏差理由 */
  payload: Record<string, unknown>;
  /** 告警列表（预算帽）或客观偏差说明（反西瓜门禁） */
  warnings: string[];
}

interface UseProjectOverrideOptions {
  projectId: string;
  /** 二次提交成功后的回调（含最新 project / tasks） */
  onSuccess: (data: Record<string, unknown>) => void;
  onFeedback: (feedback: { type: "ok" | "err"; text: string }) => void;
}

/**
 * 超预算帽特批（AUDIT-P1-06）与反西瓜偏差解释（AUDIT-P1-02）统一拦截-二次提交逻辑。
 */
export function useProjectOverride({ projectId, onSuccess, onFeedback }: UseProjectOverrideOptions) {
  const [overrideDialog, setOverrideDialog] = React.useState<ProjectOverrideDialogState | null>(null);
  const [overrideSubmitting, setOverrideSubmitting] = React.useState(false);

  const interceptOverride = React.useCallback(
    (res: Response, data: Record<string, unknown>, payload: Record<string, unknown>): boolean => {
      if (res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
        const warnings = Array.isArray(data.budgetCapWarnings)
          ? (data.budgetCapWarnings as string[])
          : [String(data.error ?? "本次修改超出组合/项目群预算帽")];
        setOverrideDialog({ mode: "budget", payload, warnings });
        return true;
      }
      if (res.status === 400 && data.code === "ANTI_WATERMELON_OVERRIDE_REQUIRED") {
        setOverrideDialog({
          mode: "rag",
          payload,
          warnings: [String(data.error ?? "客观指标存在偏差，需填写偏差解释")],
        });
        return true;
      }
      return false;
    },
    []
  );

  const submitOverride = React.useCallback(
    async (reason: string) => {
      if (!overrideDialog) return;
      setOverrideSubmitting(true);
      try {
        const res = await fetch(`/api/v1/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...overrideDialog.payload,
            ...(overrideDialog.mode === "budget"
              ? { budgetCapOverrideReason: reason }
              : { ragOverrideReason: reason }),
          }),
        });
        const data = (await res.json()) as Record<string, unknown>;
        if (!res.ok) {
          onFeedback({ type: "err", text: String(data.error ?? "更新项目失败") });
          return;
        }
        setOverrideDialog(null);
        onSuccess(data);
        onFeedback({
          type: "ok",
          text:
            overrideDialog.mode === "budget"
              ? "已记录特批理由并完成本次修改"
              : "已记录偏差解释并完成健康度调整",
        });
      } catch {
        onFeedback({ type: "err", text: "网络异常，请重试" });
      } finally {
        setOverrideSubmitting(false);
      }
    },
    [overrideDialog, projectId, onSuccess, onFeedback]
  );

  return {
    overrideDialog,
    overrideSubmitting,
    interceptOverride,
    submitOverride,
    closeOverride: () => setOverrideDialog(null),
  };
}
