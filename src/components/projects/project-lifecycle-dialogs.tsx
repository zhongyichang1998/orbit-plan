"use client";

import * as React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { selectTrueLeafTasks } from "@/lib/project-governance";
import type { ProjectDTO, RaidItemDTO, WbsTaskDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

interface ProjectClosureDialogProps {
  open: boolean;
  project: ProjectDTO;
  tasks: WbsTaskDTO[];
  raidItems: RaidItemDTO[];
  onClose: () => void;
  onCompleted: (project: ProjectDTO) => void;
}

export function ProjectClosureDialog({
  open,
  project,
  tasks,
  raidItems,
  onClose,
  onCompleted,
}: ProjectClosureDialogProps) {
  const [closureSummary, setClosureSummary] = React.useState("");
  const [closureExceptionReason, setClosureExceptionReason] = React.useState("");
  const [blockers, setBlockers] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setClosureSummary("");
    setClosureExceptionReason("");
    setBlockers([]);
    setError(null);
  }, [open]);

  const leafTasks = selectTrueLeafTasks(tasks);
  const incompleteLeafCount = leafTasks.filter((t) => t.status !== "DONE").length;
  const openCriticalRaidCount = raidItems.filter(
    (i) => i.severity === "CRITICAL" && (i.status === "OPEN" || i.status === "IN_PROGRESS")
  ).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closureSummary.trim()) return;
    setSubmitting(true);
    setError(null);
    setBlockers([]);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "COMPLETED",
          closureSummary: closureSummary.trim(),
          closureExceptionReason: closureExceptionReason.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 400 && Array.isArray(data.blockers)) {
          setBlockers(data.blockers.map((item: unknown) => String(item)));
        }
        setError(data.error ?? "项目结项失败，请稍后重试");
        return;
      }
      toast.success("项目已结项完成");
      onCompleted(data.project as ProjectDTO);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="项目结项验收"
      description="确认项目交付与收尾条件后方可切换为「已完成」"
      className="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3.5 py-2.5 text-xs text-[var(--status-info)]">
          <div className="font-semibold">结项前预检摘要</div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
            <span>未完成叶子任务：{incompleteLeafCount} 项</span>
            <span>未关闭严重 RAID：{openCriticalRaidCount} 项</span>
          </div>
          <p className="mt-1 text-[11px]">
            提交时后端将同步核验里程碑关联交付物是否全部已批准，并校验未完成叶子任务与严重级 RAID 是否清零。
          </p>
        </div>

        {error ? (
          <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
            {error}
          </div>
        ) : null}

        {blockers.length > 0 ? (
          <div className="space-y-1.5 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-3 text-xs text-[var(--status-danger)]">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              收尾阻塞项清单（请先处理后再结项）
            </div>
            <ul className="space-y-1 pl-5">
              {blockers.map((blocker, idx) => (
                <li key={`${idx}-${blocker}`} className="list-disc break-all">
                  {blocker}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--foreground)]">
            结项验收说明<span className="text-[var(--status-danger)]"> *</span>
          </label>
          <Textarea
            value={closureSummary}
            onChange={(e) => setClosureSummary(e.target.value)}
            placeholder="请填写验收结论、交付范围确认与收尾情况说明"
            required
            maxLength={2000}
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--foreground)]">
            例外结项说明（可选）
          </label>
          <Textarea
            value={closureExceptionReason}
            onChange={(e) => setClosureExceptionReason(e.target.value)}
            placeholder="如存在非里程碑遗留项，请说明原因与后续处理计划"
            maxLength={1000}
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" disabled={submitting || !closureSummary.trim()}>
            {submitting ? "结项中…" : "确认结项"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

interface ProjectReopenDialogProps {
  open: boolean;
  project: ProjectDTO;
  onClose: () => void;
  onReopened: (project: ProjectDTO) => void;
}

export function ProjectReopenDialog({
  open,
  project,
  onClose,
  onReopened,
}: ProjectReopenDialogProps) {
  const [reopenReason, setReopenReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setReopenReason("");
    setError(null);
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenReason.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE", reopenReason: reopenReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "项目重开失败，请稍后重试");
        return;
      }
      toast.success("项目已重新开启");
      onReopened(data.project as ProjectDTO);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="重新开启已完成项目"
      description="将项目从「已完成」恢复为「进行中」，操作将写入治理审计日志"
      className="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
          <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>重开后将恢复任务执行与成本写入，请如实填写重开原因以备审计追溯。</span>
        </div>

        {error ? (
          <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
            {error}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--foreground)]">
            重开理由<span className="text-[var(--status-danger)]"> *</span>
          </label>
          <Textarea
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            placeholder="例如：客户新增验收整改范围，需重新开启项目完成收尾工作"
            required
            maxLength={500}
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" disabled={submitting || !reopenReason.trim()}>
            {submitting ? "重开中…" : "确认重开"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}