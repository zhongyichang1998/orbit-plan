"use client";

import * as React from "react";
import {
  CHANGE_APPROVAL_STATUS_LABELS,
  type ChangeApprovalStatus,
  type ProjectBaselineDTO,
  type RaidItemDTO,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface BaselineSaveDialogProps {
  open: boolean;
  projectId: string;
  tasks: WbsTaskDTO[];
  baselines: ProjectBaselineDTO[];
  raidItems: RaidItemDTO[];
  currentBac: number;
  canManagePortfolio: boolean;
  isPersonal: boolean;
  onClose: () => void;
  onSaved: (baselines: ProjectBaselineDTO[], selectedId: string) => void;
}

function formatMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

export function BaselineSaveDialog({
  open, projectId, tasks, baselines, raidItems, currentBac, canManagePortfolio, isPersonal, onClose, onSaved,
}: BaselineSaveDialogProps) {
  const hasActiveBaseline = baselines.some((b) => b.isActive);
  const canRebaseline = isPersonal || canManagePortfolio;
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [setActive, setSetActive] = React.useState(true);
  const [changeRaidId, setChangeRaidId] = React.useState("");
  const [rebaselineReason, setRebaselineReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setName(`V${baselines.length + 1}.0 计划基线`);
    setDescription("");
    setSetActive(hasActiveBaseline ? false : true);
    setChangeRaidId("");
    setRebaselineReason("");
    setSaving(false);
    setError(null);
  }, [open, baselines.length, hasActiveBaseline]);

  const approvedChanges = raidItems.filter((item) => {
    if (item.type !== "CHANGE") return false;
    const status = item.changeApprovalStatus;
    return status === "APPROVED" || status === "IMPLEMENTED";
  });
  const isRebaseline = hasActiveBaseline && setActive;
  const reasonMissing = !isPersonal && isRebaseline && !changeRaidId && rebaselineReason.trim().length < 5;
  const canSubmit = !saving && !reasonMissing;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reasonMissing) {
      setError("重设生效基线必须关联已批准变更单，或填写不少于 5 个字符的重设原因");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/baselines`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          setActive,
          changeRaidItemId: isRebaseline ? (changeRaidId || null) : null,
          rebaselineReason: isRebaseline ? (rebaselineReason.trim() || null) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "保存基线失败");
        return;
      }
      onSaved(data.baselines as ProjectBaselineDTO[], (data.baseline as ProjectBaselineDTO).id);
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title="保存计划基线快照" description="固化当前 WBS 排期、进度与预算基准，用于对比或重设计划基线">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] px-3.5 py-2.5 text-xs">
          <div>
            <div className="text-[var(--muted-foreground)]">冻结节点数</div>
            <div className="mt-0.5 font-semibold tabular-nums text-[var(--foreground)]">{tasks.length} 个 WBS 节点</div>
          </div>
          <div>
            <div className="text-[var(--muted-foreground)]">预算基准总额（BAC）</div>
            <div className="mt-0.5 font-semibold tabular-nums text-[var(--foreground)]">{formatMoney(currentBac)}</div>
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">基线名称</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：V1.0 立项基线" required />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">备注说明（可选）</label>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="记录本次基线锁定的变更背景或评审结论" />
        </div>

        {hasActiveBaseline ? (
          <div className="space-y-2">
            <div className="text-xs font-medium">保存方式</div>
            <label className={cn("flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs", !setActive && "border-[var(--primary)] bg-[var(--secondary)]")}>
              <input type="radio" name="baseline-mode" className="mt-0.5" checked={!setActive} onChange={() => setSetActive(false)} />
              <span>
                <span className="font-medium text-[var(--foreground)]">仅保存为对比基线</span>
                <span className="block text-[11px] text-[var(--muted-foreground)]">保存后不替换当前生效基线，用于历史偏差对比</span>
              </span>
            </label>
            <label className={cn("flex items-start gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs", setActive && "border-[var(--primary)] bg-[var(--secondary)]", !canRebaseline && "cursor-not-allowed opacity-60")}>
              <input
                type="radio"
                name="baseline-mode"
                className="mt-0.5"
                checked={setActive}
                disabled={!canRebaseline}
                onChange={() => setSetActive(true)}
              />
              <span>
                <span className="font-medium text-[var(--foreground)]">重设生效基线</span>
                <span className="block text-[11px] text-[var(--muted-foreground)]">替换当前生效基线，需关联已批准变更单或填写重设原因</span>
              </span>
            </label>
            {!canRebaseline ? (
              <p className="text-[11px] text-[var(--status-warning)]">重设生效基线需 PMO 及以上权限，可先保存为对比基线</p>
            ) : null}
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3 py-2 text-[11px] text-[var(--status-info)]">
            当前项目尚无生效基线，保存后将自动设为首次生效基线。
          </div>
        )}

        {isRebaseline ? (
          <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">关联已批准变更单（可选）</label>
              <Select value={changeRaidId} onChange={(e) => setChangeRaidId(e.target.value)}>
                <option value="">{isPersonal ? "不关联变更单（重设原因可选）" : "不关联变更单（须填写重设原因）"}</option>
                {approvedChanges.map((item) => {
                  const status = (item.changeApprovalStatus ?? "APPROVED") as ChangeApprovalStatus;
                  return (
                    <option key={item.id} value={item.id}>
                      {item.code} · {item.title} [{CHANGE_APPROVAL_STATUS_LABELS[status] ?? status}]
                    </option>
                  );
                })}
              </Select>
              {approvedChanges.length === 0 ? (
                <p className="text-[11px] text-[var(--muted-foreground)]">{isPersonal ? "当前无已批准或已实施的变更单，可按需填写重设原因。" : "当前无已批准或已实施的变更单，请在下方填写不少于 5 个字符的重设原因。"}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">{isPersonal ? "重设原因（可选）" : "重设原因（未选变更单须 ≥ 5 字）"}</label>
              <Textarea
                value={rebaselineReason}
                onChange={(e) => setRebaselineReason(e.target.value)}
                placeholder="说明重设背景、评审结论或变更依据"
                required={!isPersonal && !changeRaidId}
              />
              {reasonMissing ? (
                <p className="text-[11px] text-[var(--status-danger)]">请选择关联已批准变更单，或填写不少于 5 个字符的重设原因</p>
              ) : null}
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">{error}</div>
        ) : null}
        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" disabled={!canSubmit}>
            {saving ? "保存中…" : isRebaseline ? "确认重设生效基线" : hasActiveBaseline ? "保存为对比基线" : "保存并设为首次生效基线"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}