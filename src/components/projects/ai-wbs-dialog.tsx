"use client";

import * as React from "react";
import { Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { formatUtcDateKey } from "@/lib/date-key";
import {
  AI_ENGINE_LABELS,
  AI_WBS_STYLE_OPTIONS,
  type AiWbsDraftResponse,
  type AiWbsStyle,
} from "@/lib/ai/types";
import type { WbsTaskDTO } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { TemplatePreviewTree } from "@/components/projects/wbs-template-preview";

interface AiWbsDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
  projectDescription?: string | null;
  projectStartDate?: string | null;
  tasks: WbsTaskDTO[];
  onImported: (data: { tasks?: WbsTaskDTO[]; projectProgress?: number; createdCount: number }) => void;
}

const GOAL_PRESETS = ["企业官网改版上线", "移动端 2.0 敏捷迭代", "ERP 财务模块实施"];

function defaultBaseDate(projectStartDate?: string | null): string {
  if (projectStartDate) {
    const key = formatUtcDateKey(projectStartDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
  }
  return formatUtcDateKey(new Date().toISOString());
}

export function AiWbsDialog({
  open,
  onClose,
  projectId,
  projectName,
  projectDescription,
  projectStartDate,
  tasks,
  onImported,
}: AiWbsDialogProps) {
  const [goal, setGoal] = React.useState("");
  const [style, setStyle] = React.useState<AiWbsStyle>("STANDARD_5_PHASE");
  const [baseDate, setBaseDate] = React.useState(() => defaultBaseDate(projectStartDate));
  const [durationWeeks, setDurationWeeks] = React.useState("8");
  const [teamSize, setTeamSize] = React.useState("5");
  const [mountParentId, setMountParentId] = React.useState("");
  const [draft, setDraft] = React.useState<AiWbsDraftResponse | null>(null);
  const [generating, setGenerating] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setGoal(""); setStyle("STANDARD_5_PHASE"); setBaseDate(defaultBaseDate(projectStartDate));
    setDurationWeeks("8"); setTeamSize("5"); setMountParentId("");
    setDraft(null); setError(null); setGenerating(false); setSubmitting(false);
  }, [open, projectStartDate]);

  const mountableTasks = React.useMemo(() => tasks.filter((task) => task.type !== "MILESTONE"), [tasks]);

  const handleGenerate = async () => {
    if (goal.trim().length < 4) return setError("请至少输入 4 个字的项目目标");
    const weeks = Math.min(52, Math.max(1, Number.parseInt(durationWeeks || "8", 10) || 8));
    const team = Math.min(50, Math.max(1, Number.parseInt(teamSize || "5", 10) || 5));
    setDurationWeeks(String(weeks));
    setTeamSize(String(team));
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/ai/wbs-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: goal.trim(),
          style,
          baseStartDate: baseDate ? `${baseDate}T00:00:00.000Z` : null,
          durationWeeks: weeks,
          teamSize: team,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "AI 生成 WBS 草案失败");
        return;
      }
      setDraft(data as AiWbsDraftResponse);
    } catch {
      setError("网络异常，生成 WBS 草案失败");
    } finally {
      setGenerating(false);
    }
  };

  const busy = generating || submitting;
  const handleRequestClose = () => {
    if (!busy) onClose();
  };

  const handleConfirm = async () => {
    if (!draft) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/tasks/apply-template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "custom",
          customNodes: draft.nodes,
          customSource: draft.engine === "llm" ? "ai_llm" : "ai_rules",
          appendMode: mountParentId ? "child" : "append",
          parentId: mountParentId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "写入 WBS 失败");
        return;
      }
      toast.success(`已写入 ${data.createdCount ?? 0} 个 WBS 节点`);
      onImported({
        tasks: data.tasks,
        projectProgress: data.projectProgress,
        createdCount: data.createdCount ?? 0,
      });
      onClose();
    } catch {
      setError("网络异常，写入 WBS 失败");
    } finally {
      setSubmitting(false);
    }
  };

  const stats = draft?.stats;

  return (
    <Dialog
      open={open}
      onClose={handleRequestClose}
      title="AI 生成 WBS"
      description={`用一句中文目标描述生成可编辑的 WBS 草案，确认后一次性写入项目${
        projectDescription?.trim() ? `（项目背景：${projectDescription.trim().slice(0, 24)}）` : ""
      }`}
      className="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--foreground)]">项目目标</label>
          <Textarea
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            placeholder={`例如：${projectName}需要在 3 个月内完成企业官网改版，含多语言、CMS 迁移与 SEO 优化`}
            maxLength={800}
            className="min-h-[72px]"
          />
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setGoal(preset)}
                className="rounded-full border border-[var(--border)] bg-[var(--muted)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
              >
                {preset}
              </button>
            ))}
            <span className="ml-auto text-[11px] text-[var(--subtle-foreground)]">{goal.trim().length}/800</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2 space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">交付风格</label>
            <Select value={style} onChange={(event) => setStyle(event.target.value as AiWbsStyle)}>
              {AI_WBS_STYLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">基准开始日期</label>
            <Input type="date" value={baseDate} onChange={(event) => setBaseDate(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">周期（周）</label>
            <Input
              type="number" min={1} max={52} value={durationWeeks}
              onChange={(event) => setDurationWeeks(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">团队规模（人）</label>
            <Input
              type="number" min={1} max={50} value={teamSize}
              onChange={(event) => setTeamSize(event.target.value)}
            />
          </div>
          <div className="col-span-2 space-y-1.5 sm:col-span-3">
            <label className="text-xs font-medium text-[var(--foreground)]">挂载位置</label>
            <Select value={mountParentId} onChange={(event) => setMountParentId(event.target.value)}>
              <option value="">追加到项目根目录</option>
              {mountableTasks.map((task) => (
                <option key={task.id} value={task.id}>{`${task.wbsCode} ${task.title}`}</option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-[var(--muted-foreground)]">
            AI 未配置密钥或响应异常时会自动降级为内置规则引擎，草案来源将在下方如实标注。
          </p>
          <Button type="button" size="sm" onClick={() => void handleGenerate()} disabled={generating || submitting}>
            <Wand2 className="h-3.5 w-3.5" />
            {generating ? "生成中…" : draft ? "重新生成" : "生成 WBS 草案"}
          </Button>
        </div>

        {error ? (
          <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">{error}</div>
        ) : null}

        {draft && stats ? (
          <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card-solid)] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                  draft.engine === "llm"
                    ? "border-[var(--primary)]/30 bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                    : "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]"
                )}
              >
                <Sparkles className="h-3 w-3" />
                {AI_ENGINE_LABELS[draft.engine]}
                {draft.model ? `（${draft.model}）` : ""}
              </span>
              {draft.fallbackReason ? (
                <span className="text-[11px] text-[var(--muted-foreground)]">{draft.fallbackReason}</span>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-5">
              {[
                ["总节点", `${stats.totalNodes}`],
                ["阶段", `${stats.phaseCount}`],
                ["里程碑", `${stats.milestoneCount}`],
                ["估算工时", `${stats.totalEstimatedHours}h`],
                ["排期跨度", `${stats.spanDays} 天`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-[var(--muted)] px-2 py-1.5">
                  <div className="text-[var(--subtle-foreground)]">{label}</div>
                  <div className="font-medium tabular-nums text-[var(--foreground)]">{value}</div>
                </div>
              ))}
            </div>

            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{draft.rationale}</p>

            <div className="max-h-[38vh] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--card)] p-2">
              <TemplatePreviewTree nodes={draft.nodes} />
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" size="sm" onClick={handleRequestClose} disabled={submitting}>
            取消
          </Button>
          <Button type="button" size="sm" onClick={() => void handleConfirm()} disabled={!draft || submitting}>
            {submitting ? "写入中…" : `确认写入 WBS（${stats?.totalNodes ?? 0} 个节点）`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
