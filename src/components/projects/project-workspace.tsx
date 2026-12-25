"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowLeft,
  Calendar,
  GanttChartSquare,
  KanbanSquare,
  ListTree,
  Plus,
  Trash2,
} from "lucide-react";
import {
  PROJECT_STATUS_LABELS,
  RAG_DOT_STYLES,
  RAG_LABELS,
  type MemberDTO,
  type Priority,
  type ProjectDTO,
  type ProjectStatus,
  type RagStatus,
  type TaskStatus,
  type TaskType,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WbsTreeView } from "@/components/projects/wbs-tree-view";
import { KanbanBoardView } from "@/components/projects/kanban-board-view";
import { GanttChartView } from "@/components/projects/gantt-chart-view";
import { TaskDrawer } from "@/components/projects/task-drawer";

type WorkspaceTab = "wbs" | "kanban" | "gantt";

interface ProjectWorkspaceProps {
  initialProject: ProjectDTO;
  initialTasks: WbsTaskDTO[];
  members: MemberDTO[];
  currentUserId: string;
  canEditTask: boolean;
  canEditProject: boolean;
  canDeleteProject: boolean;
}

export function ProjectWorkspace({
  initialProject,
  initialTasks,
  members,
  currentUserId,
  canEditTask,
  canEditProject,
  canDeleteProject,
}: ProjectWorkspaceProps) {
  const router = useRouter();
  const [project, setProject] = React.useState<ProjectDTO>(initialProject);
  const [tasks, setTasks] = React.useState<WbsTaskDTO[]>(initialTasks);
  const [activeTab, setActiveTab] = React.useState<WorkspaceTab>("wbs");
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  // Create Task Modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newParentId, setNewParentId] = React.useState<string>("");
  const [newTitle, setNewTitle] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newType, setNewType] = React.useState<TaskType>("TASK");
  const [newPriority, setNewPriority] = React.useState<Priority>("MEDIUM");
  const [newAssigneeId, setNewAssigneeId] = React.useState(currentUserId);
  const [newStart, setNewStart] = React.useState(() => format(new Date(), "yyyy-MM-dd"));
  const [newEnd, setNewEnd] = React.useState(() =>
    format(new Date(Date.now() + 86400000 * 4), "yyyy-MM-dd")
  );
  const [newHours, setNewHours] = React.useState("16");
  const [creating, setCreating] = React.useState(false);

  const selectedTask = React.useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [selectedTaskId, tasks]
  );

  const toggleCollapse = (taskId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const applyServerTaskResult = (data: {
    tasks?: WbsTaskDTO[];
    projectProgress?: number;
  }) => {
    if (Array.isArray(data.tasks)) {
      setTasks(data.tasks);
    }
    if (typeof data.projectProgress === "number") {
      setProject((prev) => ({ ...prev, progress: data.projectProgress! }));
    }
  };

  const handleUpdateProject = async (payload: Record<string, unknown>) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error ?? "更新项目失败");
      return;
    }
    setProject(data.project as ProjectDTO);
  };

  const handleDeleteProject = async () => {
    const confirmed = window.confirm(`确定删除项目「${project.name}」及其所有 WBS 任务吗？此操作不可撤销。`);
    if (!confirmed) return;
    const res = await fetch(`/api/v1/projects/${project.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/projects");
      router.refresh();
    } else {
      const data = await res.json();
      setFeedback(data.error ?? "删除项目失败");
    }
  };

  const handleUpdateTask = async (taskId: string, payload: Record<string, unknown>) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${project.id}/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error ?? "更新任务失败");
      return;
    }
    applyServerTaskResult(data);
  };

  const handleUpdateStatus = async (taskId: string, status: TaskStatus) => {
    // Optimistic update for responsive Kanban drag
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status,
              progress: status === "DONE" ? 100 : status === "TODO" ? 0 : t.progress,
            }
          : t
      )
    );
    await handleUpdateTask(taskId, { status });
  };

  const handleUpdateDates = async (taskId: string, startDate: Date, endDate: Date) => {
    await handleUpdateTask(taskId, {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    });
  };

  const handleDeleteTask = async (taskId: string) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${project.id}/tasks/${taskId}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error ?? "删除任务失败");
      return;
    }
    applyServerTaskResult(data);
  };

  const openCreateModal = (parentId = "") => {
    setNewParentId(parentId);
    setNewTitle("");
    setNewDesc("");
    setNewType(parentId ? "TASK" : "PHASE");
    setNewPriority("MEDIUM");
    setNewAssigneeId(currentUserId);
    setNewStart(format(new Date(), "yyyy-MM-dd"));
    setNewEnd(format(new Date(Date.now() + 86400000 * 5), "yyyy-MM-dd"));
    setNewHours("16");
    setCreateOpen(true);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const hours = Number.parseFloat(newHours);
      const res = await fetch(`/api/v1/projects/${project.id}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: newParentId || null,
          title: newTitle.trim(),
          description: newDesc.trim() || null,
          type: newType,
          priority: newPriority,
          assigneeId: newAssigneeId || null,
          startDate: newStart ? `${newStart}T00:00:00.000Z` : null,
          endDate:
            newType === "MILESTONE"
              ? newStart
                ? `${newStart}T00:00:00.000Z`
                : null
              : newEnd
                ? `${newEnd}T00:00:00.000Z`
                : null,
          estimatedHours: Number.isFinite(hours) && hours >= 0 ? hours : 8,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error ?? "创建任务失败");
        return;
      }
      applyServerTaskResult(data);
      setCreateOpen(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <Link
              href="/projects"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回项目列表
            </Link>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-md bg-[var(--muted)] px-2 py-0.5 font-mono text-xs text-[var(--muted-foreground)]">
                {project.code}
              </span>
              <h1 className="text-xl font-bold tracking-tight text-[var(--foreground)] sm:text-2xl">
                {project.name}
              </h1>
            </div>

            {project.description ? (
              <p className="max-w-3xl text-sm text-[var(--muted-foreground)]">
                {project.description}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {project.startDate ? format(new Date(project.startDate), "yyyy-MM-dd") : "未设开始"}{" "}
                ~ {project.endDate ? format(new Date(project.endDate), "yyyy-MM-dd") : "未设结束"}
              </span>
              <span>负责人：{project.owner?.name ?? "未指派"}</span>
              <span>节点数：{tasks.length}</span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canEditProject ? (
              <>
                <Select
                  aria-label="项目状态"
                  value={project.status}
                  onChange={(e) =>
                    handleUpdateProject({ status: e.target.value as ProjectStatus })
                  }
                  className="h-9 w-28 text-xs"
                >
                  {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {PROJECT_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="项目健康度"
                  value={project.ragStatus}
                  onChange={(e) =>
                    handleUpdateProject({ ragStatus: e.target.value as RagStatus })
                  }
                  className="h-9 w-28 text-xs"
                >
                  {(Object.keys(RAG_LABELS) as RagStatus[]).map((r) => (
                    <option key={r} value={r}>
                      健康度：{RAG_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1 text-xs">
                <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[project.ragStatus])} />
                {RAG_LABELS[project.ragStatus]}
              </span>
            )}

            {canEditTask ? (
              <Button type="button" size="sm" className="h-9" onClick={() => openCreateModal("")}>
                <Plus className="h-4 w-4" />
                新建阶段 / 任务
              </Button>
            ) : null}

            {canDeleteProject ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-rose-600 hover:bg-rose-50"
                onClick={handleDeleteProject}
                title="删除项目"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-3">
            <span className="shrink-0 text-xs font-medium text-[var(--muted-foreground)]">
              整体加权进度
            </span>
            <Progress value={project.progress} className="max-w-xs flex-1" />
            <span className="text-sm font-bold tabular-nums text-[var(--foreground)]">
              {project.progress}%
            </span>
          </div>

          {/* Synchronized View Switcher */}
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-1">
            {(
              [
                { id: "wbs", label: "WBS 树表", icon: ListTree },
                { id: "kanban", label: "看板视图", icon: KanbanSquare },
                { id: "gantt", label: "甘特图", icon: GanttChartSquare },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    activeTab === tab.id
                      ? "bg-[var(--card)] text-[var(--primary)] shadow-sm"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {feedback ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {feedback}
        </div>
      ) : null}

      {/* Synchronized Views */}
      {activeTab === "wbs" ? (
        <WbsTreeView
          tasks={tasks}
          collapsedIds={collapsedIds}
          canEdit={canEditTask}
          onToggleCollapse={toggleCollapse}
          onSelectTask={(t) => setSelectedTaskId(t.id)}
          onQuickAddChild={(parentId) => openCreateModal(parentId)}
          onUpdateStatus={handleUpdateStatus}
        />
      ) : activeTab === "kanban" ? (
        <KanbanBoardView
          tasks={tasks}
          canEdit={canEditTask}
          onSelectTask={(t) => setSelectedTaskId(t.id)}
          onUpdateStatus={handleUpdateStatus}
        />
      ) : (
        <GanttChartView
          tasks={tasks}
          projectStart={project.startDate}
          projectEnd={project.endDate}
          collapsedIds={collapsedIds}
          canEdit={canEditTask}
          onToggleCollapse={toggleCollapse}
          onSelectTask={(t) => setSelectedTaskId(t.id)}
          onUpdateDates={handleUpdateDates}
        />
      )}

      {/* Create WBS Node Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={newParentId ? "新增子任务" : "新建 WBS 节点"}
        description="保存后系统会自动重排 WBS 编号并汇总父级进度与工期"
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">名称</label>
            <Input
              placeholder="例如：完成接口联调与回归测试"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">节点类型</label>
              <Select
                value={newType}
                onChange={(e) => setNewType(e.target.value as TaskType)}
              >
                <option value="PHASE">阶段（PHASE）</option>
                <option value="TASK">任务（TASK）</option>
                <option value="MILESTONE">里程碑（MILESTONE）</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">父级节点</label>
              <Select
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
              >
                <option value="">（根级节点）</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.wbsCode} · {t.title}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">优先级</label>
              <Select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as Priority)}
              >
                <option value="URGENT">紧急</option>
                <option value="HIGH">高</option>
                <option value="MEDIUM">中</option>
                <option value="LOW">低</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">负责人</label>
              <Select
                value={newAssigneeId}
                onChange={(e) => setNewAssigneeId(e.target.value)}
              >
                <option value="">未指派</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">预估工时</label>
              <Input
                type="number"
                min={0}
                step={0.5}
                value={newHours}
                onChange={(e) => setNewHours(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">
                {newType === "MILESTONE" ? "里程碑日期" : "计划开始"}
              </label>
              <Input
                type="date"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">计划结束</label>
              <Input
                type="date"
                value={newType === "MILESTONE" ? newStart : newEnd}
                disabled={newType === "MILESTONE"}
                onChange={(e) => setNewEnd(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">说明（可选）</label>
            <Textarea
              placeholder="补充任务目标与交付标准"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "创建中…" : "确认创建"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Task Detail Drawer */}
      <TaskDrawer
        task={selectedTask}
        allTasks={tasks}
        members={members}
        canEdit={canEditTask}
        onClose={() => setSelectedTaskId(null)}
        onSave={handleUpdateTask}
        onDelete={handleDeleteTask}
      />
    </div>
  );
}
