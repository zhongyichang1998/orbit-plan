"use client";

import * as React from "react";
import { format } from "date-fns";
import { Copy, FileText, ListTree } from "lucide-react";
import { toast } from "sonner";
import { buildTemplateTasks, type WbsPlanTemplateKey } from "@/lib/project-templates";
import type { Priority, TaskType, WbsTaskDTO } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

const TEMPLATE_OPTIONS: Array<{
  key: WbsPlanTemplateKey;
  label: string;
  description: string;
}> = [
  {
    key: "STANDARD_5_PHASE",
    label: "五阶段标准模板",
    description: "立项规划 → 需求设计 → 开发实现 → 测试验收 → 上线收尾（含关键里程碑）",
  },
  {
    key: "WATERFALL",
    label: "瀑布实施模板",
    description: "启动与需求冻结、架构设计研发、系统测试验收上线",
  },
  {
    key: "AGILE",
    label: "敏捷研发模板",
    description: "规划与需求梳理、Sprint 开发联调、评审发布与复盘",
  },
];

const TYPE_SHORT: Record<TaskType, string> = { PHASE: "阶段", TASK: "任务", MILESTONE: "里程碑" };

interface PreviewNode {
  title: string;
  type: TaskType;
  priority?: Priority;
  estimatedHours: number;
  children?: PreviewNode[];
}

function countNodes(nodes: PreviewNode[]): number {
  return nodes.reduce((sum, n) => sum + 1 + countNodes(n.children ?? []), 0);
}

function PreviewTree({ nodes, depth = 0 }: { nodes: PreviewNode[]; depth?: number }) {
  return (
    <ul className="space-y-1">
      {nodes.map((node, i) => (
        <li key={`${depth}-${i}-${node.title}`}>
          <div
            className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs hover:bg-[var(--muted)]"
            style={{ paddingLeft: `${depth * 16 + 6}px` }}
          >
            <span
              className={cn(
                "shrink-0 rounded border px-1 py-0.5 text-[10px]",
                node.type === "PHASE"
                  ? "border-[var(--primary)]/25 bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : node.type === "MILESTONE"
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    : "border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]"
              )}
            >
              {TYPE_SHORT[node.type]}
            </span>
            <span className="truncate text-[var(--foreground)]">{node.title}</span>
            <span className="ml-auto shrink-0 tabular-nums text-[10px] text-[var(--subtle-foreground)]">
              {node.estimatedHours}h
            </span>
          </div>
          {node.children && node.children.length > 0 ? (
            <PreviewTree nodes={node.children} depth={depth + 1} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

interface WbsTemplateImportDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectStartDate?: string | null;
  tasks: WbsTaskDTO[];
  onImported: (data: {
    tasks?: WbsTaskDTO[];
    projectProgress?: number;
    createdCount: number;
  }) => void;
}

export function WbsTemplateImportDialog({
  open,
  onClose,
  projectId,
  projectStartDate,
  tasks,
  onImported,
}: WbsTemplateImportDialogProps) {
  const defaultDate = React.useMemo(() => {
    if (projectStartDate) {
      const d = new Date(projectStartDate);
      if (!Number.isNaN(d.getTime())) return format(d, "yyyy-MM-dd");
    }
    return format(new Date(), "yyyy-MM-dd");
  }, [projectStartDate]);

  const [tab, setTab] = React.useState<"builtin" | "project">("builtin");
  const [templateKey, setTemplateKey] = React.useState<WbsPlanTemplateKey>("STANDARD_5_PHASE");
  const [baseDate, setBaseDate] = React.useState(defaultDate);
  const [mountParentId, setMountParentId] = React.useState("");
  const [projects, setProjects] = React.useState<
    Array<{ id: string; code: string; name: string; taskCount: number }>
  >([]);
  const [projectsLoading, setProjectsLoading] = React.useState(false);
  const [sourceProjectId, setSourceProjectId] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setTab("builtin");
    setBaseDate(defaultDate);
    setMountParentId("");
    setProjectsLoading(true);
    fetch("/api/v1/projects")
      .then((res) => (res.ok ? res.json() : { projects: [] }))
      .then((data) => {
        const list = Array.isArray(data.projects) ? data.projects : [];
        const mapped = list
          .filter((p: { id: string }) => p.id !== projectId)
          .map((p: { id: string; code: string; name: string; taskCount?: number }) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            taskCount: p.taskCount ?? 0,
          }));
        setProjects(mapped);
        setSourceProjectId((prev) => prev || mapped[0]?.id || "");
      })
      .catch(() => setProjects([]))
      .finally(() => setProjectsLoading(false));
  }, [open, defaultDate, projectId]);

  const previewNodes = React.useMemo<PreviewNode[]>(() => {
    if (tab !== "builtin") return [];
    try {
      const anchor = new Date(`${baseDate}T00:00:00.000Z`);
      if (Number.isNaN(anchor.getTime())) return [];
      return buildTemplateTasks(templateKey, anchor) as PreviewNode[];
    } catch {
      return [];
    }
  }, [tab, templateKey, baseDate]);

  const selectedProject = projects.find((p) => p.id === sourceProjectId) ?? null;

  const handleSubmit = async () => {
    if (!baseDate) {
      toast.error("请选择基准开始日期");
      return;
    }
    if (tab === "project" && !sourceProjectId) {
      toast.error("请选择要复制计划的源项目");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/tasks/apply-template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: tab,
          ...(tab === "builtin" ? { templateKey } : { sourceProjectId }),
          baseStartDate: `${baseDate}T00:00:00.000Z`,
          appendMode: mountParentId ? "child" : "append",
          parentId: mountParentId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "导入计划模板失败");
        return;
      }
      toast.success(`已导入 ${data.createdCount ?? 0} 个 WBS 节点`);
      onImported({
        tasks: data.tasks,
        projectProgress: data.projectProgress,
        createdCount: data.createdCount ?? 0,
      });
      onClose();
    } catch {
      toast.error("网络异常，导入计划模板失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="导入计划模板"
      description="在当前项目内追加内置计划模板，或复制同空间已有项目的 WBS 结构（不复制进度与负责人）"
      className="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--muted)] p-1">
          <button
            type="button"
            onClick={() => setTab("builtin")}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
              tab === "builtin"
                ? "bg-[var(--card-solid)] text-[var(--foreground)] shadow-[var(--shadow-sm)]"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            )}
          >
            <ListTree className="h-3.5 w-3.5" />
            内置模板
          </button>
          <button
            type="button"
            onClick={() => setTab("project")}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
              tab === "project"
                ? "bg-[var(--card-solid)] text-[var(--foreground)] shadow-[var(--shadow-sm)]"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            )}
          >
            <Copy className="h-3.5 w-3.5" />
            从已有项目复制
          </button>
        </div>

        {tab === "builtin" ? (
          <>
            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">选择模板</label>
              <div className="grid gap-2">
                {TEMPLATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setTemplateKey(opt.key)}
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-left transition-colors",
                      templateKey === opt.key
                        ? "border-[var(--primary)] bg-[var(--secondary)]/50"
                        : "border-[var(--border)] hover:bg-[var(--muted)]"
                    )}
                  >
                    <div className="text-xs font-semibold text-[var(--foreground)]">{opt.label}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                      {opt.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">开始日期</label>
                <Input
                  type="date"
                  value={baseDate}
                  onChange={(e) => setBaseDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">挂载位置</label>
                <Select
                  value={mountParentId}
                  onChange={(e) => setMountParentId(e.target.value)}
                  className="h-9 text-xs"
                >
                  <option value="">追加到项目根目录末尾</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.wbsCode} · {t.title}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 p-3">
              <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                  <FileText className="h-3.5 w-3.5" />
                  结构预览
                </span>
                <span className="tabular-nums">共 {countNodes(previewNodes)} 个节点</span>
              </div>
              <div className="max-h-56 overflow-y-auto">
                {previewNodes.length > 0 ? (
                  <PreviewTree nodes={previewNodes} />
                ) : (
                  <p className="py-3 text-center text-xs text-[var(--muted-foreground)]">
                    请选择开始日期以预览模板结构
                  </p>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">源项目</label>
                <Select
                  value={sourceProjectId}
                  onChange={(e) => setSourceProjectId(e.target.value)}
                  disabled={projectsLoading}
                  className="h-9 text-xs"
                >
                  <option value="">
                    {projectsLoading
                      ? "加载同空间项目…"
                      : projects.length === 0
                        ? "当前空间暂无可复制的其他项目"
                        : "请选择要复制的项目"}
                  </option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}（{p.taskCount} 个节点）
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--muted-foreground)]">
                    基准开始日期（按源计划相对偏移）
                  </label>
                  <Input
                    type="date"
                    value={baseDate}
                    onChange={(e) => setBaseDate(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--muted-foreground)]">挂载位置</label>
                  <Select
                    value={mountParentId}
                    onChange={(e) => setMountParentId(e.target.value)}
                    className="h-9 text-xs"
                  >
                    <option value="">追加到项目根目录末尾</option>
                    {tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.wbsCode} · {t.title}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--muted-foreground)]">预计复制节点数</span>
                  <span className="font-semibold tabular-nums text-[var(--foreground)]">
                    {selectedProject ? selectedProject.taskCount : 0} 个
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                  仅复制 WBS 层级、标题、节点类型、优先级、估算工时与相对日期偏移；不复制进度、状态、负责人、实际工时与交付物。
                </p>
              </div>
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSubmit()}
            disabled={
              submitting ||
              !baseDate ||
              (tab === "project" && (!sourceProjectId || selectedProject?.taskCount === 0))
            }
          >
            {submitting ? "导入中…" : tab === "builtin" ? "导入内置模板" : "复制项目计划"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}