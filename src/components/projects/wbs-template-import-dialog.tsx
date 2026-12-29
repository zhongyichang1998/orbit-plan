"use client";

import * as React from "react";
import { format } from "date-fns";
import { Copy, ListTree } from "lucide-react";
import { toast } from "sonner";
import type { WbsPlanTemplateKey } from "@/lib/project-templates";
import type { WbsTaskDTO } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  BuiltinTemplatePanel,
  ProjectClonePanel,
  type ProjectCloneOption,
} from "@/components/projects/wbs-template-import-panels";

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
  const [projects, setProjects] = React.useState<ProjectCloneOption[]>([]);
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
        const mapped: ProjectCloneOption[] = list
          .filter((p: { id: string }) => p.id !== projectId)
          .map(
            (p: {
              id: string;
              code: string;
              name: string;
              taskCount?: number;
              totalTaskCount?: number;
            }) => ({
              id: p.id,
              code: p.code,
              name: p.name,
              taskCount: p.taskCount ?? 0,
              totalTaskCount: p.totalTaskCount ?? p.taskCount ?? 0,
            })
          );
        setProjects(mapped);
        setSourceProjectId((prev) =>
          prev && mapped.some((p) => p.id === prev) ? prev : (mapped[0]?.id ?? "")
        );
      })
      .catch(() => setProjects([]))
      .finally(() => setProjectsLoading(false));
  }, [open, defaultDate, projectId]);

  const selectedProject = projects.find((p) => p.id === sourceProjectId) ?? null;

  React.useEffect(() => {
    if (!open || !sourceProjectId) return;
    if (!projects.some((p) => p.id === sourceProjectId)) {
      setSourceProjectId(projects[0]?.id ?? "");
    }
  }, [open, projects, sourceProjectId]);

  const handleSubmit = async () => {
    if (!baseDate) {
      toast.error("请选择基准开始日期");
      return;
    }
    if (tab === "project" && (!sourceProjectId || !selectedProject)) {
      toast.error("请选择有效的源项目");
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
          <BuiltinTemplatePanel
            templateKey={templateKey}
            onTemplateChange={setTemplateKey}
            baseDate={baseDate}
            onBaseDateChange={setBaseDate}
            mountParentId={mountParentId}
            onMountParentChange={setMountParentId}
            tasks={tasks}
          />
        ) : (
          <ProjectClonePanel
            projects={projects}
            projectsLoading={projectsLoading}
            sourceProjectId={sourceProjectId}
            onSourceProjectChange={setSourceProjectId}
            baseDate={baseDate}
            onBaseDateChange={setBaseDate}
            mountParentId={mountParentId}
            onMountParentChange={setMountParentId}
            tasks={tasks}
          />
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
              (tab === "project" &&
                (!sourceProjectId || !selectedProject || selectedProject.totalTaskCount === 0))
            }
          >
            {submitting ? "导入中…" : tab === "builtin" ? "导入内置模板" : "复制项目计划"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}