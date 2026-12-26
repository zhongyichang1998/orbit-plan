"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Download,
  FileCheck2,
  FileText,
  GanttChartSquare,
  KanbanSquare,
  ListTree,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  ShieldAlert,
  Trash2,
  Wallet,
} from "lucide-react";
import { computeBaselineComparison } from "@/lib/baseline";
import { computeCriticalPath, evaluateCrossProjectRisks } from "@/lib/cpm";
import type { ProjectFinanceBundle } from "@/lib/project-finance";
import { diffUtcDays, toUtcDay } from "@/lib/work-calendar";
import {
  PROJECT_STATUS_LABELS,
  RAG_DOT_STYLES,
  RAG_LABELS,
  type CrossProjectTaskRefDTO,
  type DeliverableDTO,
  type DependencyType,
  type MemberDTO,
  type PortfolioDTO,
  type Priority,
  type ProgramDTO,
  type ProjectBaselineDTO,
  type ProjectDTO,
  type ProjectMemberDTO,
  type ProjectStatus,
  type RagStatus,
  type RaidItemDTO,
  type StatusReportDTO,
  type TaskDependencyDTO,
  type TaskEffortSummaryDTO,
  type TaskStatus,
  type TaskType,
  type UserTimeOffDTO,
  type WbsTaskDTO,
  type WorkspaceHolidayDTO,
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
import { RaidRegisterView } from "@/components/projects/raid-register-view";
import { DeliverablesView } from "@/components/projects/deliverables-view";
import { StatusReportsView } from "@/components/projects/status-reports-view";
import { ProjectFinanceView } from "@/components/projects/project-finance-view";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { ProjectEditDrawer } from "@/components/projects/project-edit-drawer";

type WorkspaceTab =
  | "wbs"
  | "kanban"
  | "gantt"
  | "raid"
  | "deliverables"
  | "reports"
  | "finance";

interface ProjectWorkspaceProps {
  initialProject: ProjectDTO;
  initialTasks: WbsTaskDTO[];
  initialDependencies: TaskDependencyDTO[];
  initialBaselines: ProjectBaselineDTO[];
  initialRaidItems: RaidItemDTO[];
  initialDeliverables: DeliverableDTO[];
  initialReports: StatusReportDTO[];
  effortSummary: TaskEffortSummaryDTO;
  financeBundle: ProjectFinanceBundle;
  programMilestones?: CrossProjectTaskRefDTO[];
  workspaceHolidays?: WorkspaceHolidayDTO[];
  userTimeOffs?: UserTimeOffDTO[];
  members: MemberDTO[];
  initialProjectMembers?: ProjectMemberDTO[];
  portfolios?: PortfolioDTO[];
  programs?: ProgramDTO[];
  currentUserId: string;
  canEditTask: boolean;
  canEditProject: boolean;
  canManagePortfolio?: boolean;
  canDeleteProject: boolean;
  enforceDemandIntake?: boolean;
  isPersonal?: boolean;
}

export function ProjectWorkspace({
  initialProject,
  initialTasks,
  initialDependencies,
  initialBaselines,
  initialRaidItems,
  initialDeliverables,
  initialReports,
  effortSummary: initialEffortSummary,
  financeBundle: initialFinanceBundle,
  programMilestones = [],
  workspaceHolidays = [],
  userTimeOffs = [],
  members,
  initialProjectMembers = [],
  portfolios = [],
  programs = [],
  currentUserId,
  canEditTask,
  canEditProject,
  canManagePortfolio = false,
  canDeleteProject,
  enforceDemandIntake = true,
  isPersonal = false,
}: ProjectWorkspaceProps) {
  const router = useRouter();
  const [project, setProject] = React.useState<ProjectDTO>(initialProject);
  const [tasks, setTasks] = React.useState<WbsTaskDTO[]>(initialTasks);
  const [dependencies, setDependencies] = React.useState<TaskDependencyDTO[]>(initialDependencies);
  const [baselines, setBaselines] = React.useState<ProjectBaselineDTO[]>(initialBaselines);
  const [raidItems, setRaidItems] = React.useState<RaidItemDTO[]>(initialRaidItems);
  const [deliverables, setDeliverables] = React.useState<DeliverableDTO[]>(initialDeliverables);
  const [reports, setReports] = React.useState<StatusReportDTO[]>(initialReports);
  const [effortSummary, setEffortSummary] = React.useState<TaskEffortSummaryDTO>(initialEffortSummary);
  const [financeBundle, setFinanceBundle] = React.useState<ProjectFinanceBundle>(initialFinanceBundle);
  const analyticsDirtyRef = React.useRef(false);
  const [projectMembers, setProjectMembers] = React.useState<ProjectMemberDTO[]>(initialProjectMembers);
  const [editDrawerOpen, setEditDrawerOpen] = React.useState(false);

  const [activeTab, setActiveTab] = React.useState<WorkspaceTab>("wbs");
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [showCriticalPath, setShowCriticalPath] = React.useState<boolean>(true);
  const [autoCascade, setAutoCascade] = React.useState<boolean>(true);
  const [useWorkingCalendar, setUseWorkingCalendar] = React.useState<boolean>(false);
  const [selectedBaselineId, setSelectedBaselineId] = React.useState<string | null>(
    () => initialBaselines.find((b) => b.isActive)?.id ?? initialBaselines[0]?.id ?? null
  );
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Resume ON_HOLD bulk-shift modal
  const [resumeModalOpen, setResumeModalOpen] = React.useState(false);
  const [resumeShiftEnabled, setResumeShiftEnabled] = React.useState(true);
  const [resumeShiftDays, setResumeShiftDays] = React.useState("0");
  const [resuming, setResuming] = React.useState(false);

  // Split WBS subtree modal
  const [splitTarget, setSplitTarget] = React.useState<WbsTaskDTO | null>(null);
  const [splitName, setSplitName] = React.useState("");
  const [splitCode, setSplitCode] = React.useState("");
  const [splitOwnerId, setSplitOwnerId] = React.useState("");
  const [splitKeepHierarchy, setSplitKeepHierarchy] = React.useState(true);
  const [splitting, setSplitting] = React.useState(false);
  const [lastSplitProject, setLastSplitProject] = React.useState<{ id: string; code: string; name: string } | null>(null);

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

  // Save Baseline Modal
  const [baselineModalOpen, setBaselineModalOpen] = React.useState(false);
  const [baselineName, setBaselineName] = React.useState("");
  const [baselineDesc, setBaselineDesc] = React.useState("");
  const [savingBaseline, setSavingBaseline] = React.useState(false);

  const selectedTask = React.useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [selectedTaskId, tasks]
  );

  // Intra-project deps for CPM graph
  const intraDependencies = React.useMemo(
    () =>
      dependencies.filter(
        (d) =>
          !d.isCrossProject &&
          (!d.predecessorTask || d.predecessorTask.projectId === project.id) &&
          (!d.successorTask || d.successorTask.projectId === project.id)
      ),
    [dependencies, project.id]
  );

  const calendarOptions = React.useMemo(
    () =>
      useWorkingCalendar
        ? { holidays: workspaceHolidays, timeOffs: userTimeOffs, respectWeekends: true }
        : undefined,
    [useWorkingCalendar, workspaceHolidays, userTimeOffs]
  );

  // Live CPM, Cross-Project Risks & Baseline computations
  const cpm = React.useMemo(
    () => computeCriticalPath(tasks, intraDependencies, calendarOptions),
    [tasks, intraDependencies, calendarOptions]
  );
  const criticalTaskSet = React.useMemo(() => new Set(cpm.criticalTaskIds), [cpm]);

  const crossProjectRisks = React.useMemo(
    () => evaluateCrossProjectRisks(project.id, tasks, dependencies),
    [project.id, tasks, dependencies]
  );
  const actionableCrossRisks = React.useMemo(
    () => crossProjectRisks.filter((r) => r.severity !== "OK"),
    [crossProjectRisks]
  );

  const activeBaseline = React.useMemo(
    () =>
      selectedBaselineId
        ? baselines.find((b) => b.id === selectedBaselineId) ?? null
        : null,
    [selectedBaselineId, baselines]
  );

  const baselineComparison = React.useMemo(
    () =>
      activeBaseline
        ? computeBaselineComparison(tasks, activeBaseline.snapshots)
        : null,
    [activeBaseline, tasks]
  );

  const openRaidCount = React.useMemo(
    () =>
      raidItems.filter((i) => i.status === "OPEN" || i.status === "IN_PROGRESS").length,
    [raidItems]
  );

  const toggleCollapse = (taskId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const refreshProjectAnalytics = React.useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/finance`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.financeBundle) {
        setFinanceBundle(data.financeBundle as ProjectFinanceBundle);
      }
      if (data.effortSummary) {
        setEffortSummary(data.effortSummary as TaskEffortSummaryDTO);
      }
      analyticsDirtyRef.current = false;
    } catch {
      // Keep last known snapshot silently on transient network glitches
    }
  }, [project.id]);

  React.useEffect(() => {
    if ((activeTab === "finance" || activeTab === "reports") && analyticsDirtyRef.current) {
      void refreshProjectAnalytics();
    }
  }, [activeTab, refreshProjectAnalytics]);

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
    analyticsDirtyRef.current = true;
  };

  const handleUpdateProject = async (payload: Record<string, unknown>) => {
    if (project.status === "ON_HOLD" && payload.status === "ACTIVE" && !("shiftIncompleteTasks" in payload)) {
      const pausedDay = project.pausedAt ? toUtcDay(project.pausedAt) : null;
      const todayUtc = toUtcDay(new Date())!;
      const suggested = pausedDay ? Math.max(0, diffUtcDays(todayUtc, pausedDay)) : 0;
      setResumeShiftDays(String(suggested));
      setResumeShiftEnabled(suggested > 0);
      setResumeModalOpen(true);
      return;
    }
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: data.error ?? "更新项目失败" });
      return;
    }
    setProject(data.project as ProjectDTO);
    if (Array.isArray(data.tasks)) {
      setTasks(data.tasks as WbsTaskDTO[]);
    }
    analyticsDirtyRef.current = true;
  };

  const handleConfirmResume = async (e: React.FormEvent) => {
    e.preventDefault();
    setResuming(true);
    setFeedback(null);
    try {
      const days = Math.max(0, Number.parseInt(resumeShiftDays || "0", 10) || 0);
      const res = await fetch(`/api/v1/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "ACTIVE",
          shiftIncompleteTasks: resumeShiftEnabled && days > 0,
          resumeShiftDays: days,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "恢复项目失败" });
        return;
      }
      setProject(data.project as ProjectDTO);
      if (Array.isArray(data.tasks)) {
        setTasks(data.tasks as WbsTaskDTO[]);
      }
      analyticsDirtyRef.current = true;
      setResumeModalOpen(false);
      setFeedback({
        type: "ok",
        text:
          resumeShiftEnabled && (data.shiftedTaskCount ?? 0) > 0
            ? `项目已恢复为进行中，并批量顺延 ${data.shiftedTaskCount} 项未完成任务排期 +${data.shiftDays} 天`
            : "项目已恢复为进行中",
      });
    } finally {
      setResuming(false);
    }
  };

  const openSplitModal = (task: WbsTaskDTO) => {
    setSplitTarget(task);
    setSplitName(`${task.title}（独立项目）`);
    setSplitCode("");
    setSplitOwnerId(task.assigneeId ?? project.ownerId ?? currentUserId);
    setSplitKeepHierarchy(Boolean(project.portfolioId || project.programId));
  };

  const handleConfirmSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!splitTarget) return;
    setSplitting(true);
    setFeedback(null);
    setLastSplitProject(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/tasks/${splitTarget.id}/split`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: splitName.trim() || undefined,
          code: splitCode.trim() || undefined,
          ownerId: splitOwnerId || null,
          keepPortfolioProgram: splitKeepHierarchy,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "拆分项目失败" });
        return;
      }
      applyServerTaskResult(data);
      const np = data.newProject as ProjectDTO;
      setLastSplitProject({ id: np.id, code: np.code, name: np.name });
      // Refresh dependencies after re-scoping boundary links
      const depRes = await fetch(`/api/v1/projects/${project.id}/dependencies`);
      if (depRes.ok) {
        const depData = await depRes.json();
        setDependencies(depData.dependencies as TaskDependencyDTO[]);
      }
      setSplitTarget(null);
      setFeedback({
        type: "ok",
        text: `已拆分为独立项目 ${np.code}（迁移 ${data.movedTaskCount} 个节点，原项目保留 ${data.preservedTimesheetCount} 条历史工时）`,
      });
    } finally {
      setSplitting(false);
    }
  };

  const handleDeleteProject = async () => {
    const confirmed = window.confirm(
      `确定删除项目「${project.name}」及其所有 WBS 任务与治理记录吗？此操作不可撤销。`
    );
    if (!confirmed) return;
    const res = await fetch(`/api/v1/projects/${project.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/projects");
      router.refresh();
    } else {
      const data = await res.json();
      setFeedback({ type: "err", text: data.error ?? "删除项目失败" });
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
      setFeedback({ type: "err", text: data.error ?? "更新任务失败" });
      return;
    }
    applyServerTaskResult(data);
    if (Array.isArray(data.cascadedTaskIds) && data.cascadedTaskIds.length > 0) {
      setFeedback({
        type: "ok",
        text: `已按依赖关系自动顺延 ${data.cascadedTaskIds.length} 项后置任务排期`,
      });
    }
  };

  const handleUpdateStatus = async (taskId: string, status: TaskStatus) => {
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

  const handleUpdateDates = async (
    taskId: string,
    startDate: Date,
    endDate: Date,
    opts?: { cascadeDependents?: boolean }
  ) => {
    await handleUpdateTask(taskId, {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      cascadeDependents: Boolean(opts?.cascadeDependents),
      respectCalendar: useWorkingCalendar,
    });
  };

  const handleDeleteTask = async (taskId: string) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${project.id}/tasks/${taskId}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: data.error ?? "删除任务失败" });
      return;
    }
    applyServerTaskResult(data);
    setDependencies((prev) =>
      prev.filter((d) => d.predecessorId !== taskId && d.successorId !== taskId)
    );
  };

  const handleAddDependency = async (
    predecessorId: string,
    successorId: string,
    type: DependencyType,
    lagDays: number
  ): Promise<string | null> => {
    const res = await fetch(`/api/v1/projects/${project.id}/dependencies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ predecessorId, successorId, type, lagDays }),
    });
    const data = await res.json();
    if (!res.ok) {
      return data.error ?? "添加依赖失败";
    }
    setDependencies(data.dependencies as TaskDependencyDTO[]);
    return null;
  };

  const handleDeleteDependency = async (dependencyId: string) => {
    const res = await fetch(`/api/v1/projects/${project.id}/dependencies/${dependencyId}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.dependencies)) {
      setDependencies(data.dependencies as TaskDependencyDTO[]);
    }
  };

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBaseline(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/baselines`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: baselineName.trim(),
          description: baselineDesc.trim() || null,
          setActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "保存基线失败" });
        return;
      }
      const nextBaselines = data.baselines as ProjectBaselineDTO[];
      setBaselines(nextBaselines);
      setSelectedBaselineId((data.baseline as ProjectBaselineDTO).id);
      analyticsDirtyRef.current = true;
      setBaselineModalOpen(false);
      setBaselineName("");
      setBaselineDesc("");
    } finally {
      setSavingBaseline(false);
    }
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
        setFeedback({ type: "err", text: data.error ?? "创建任务失败" });
        return;
      }
      applyServerTaskResult(data);
      setCreateOpen(false);
    } finally {
      setCreating(false);
    }
  };

  const handleInlineCreateTask = async (
    parentId: string | null,
    title: string,
    estimatedHours: number
  ): Promise<boolean> => {
    const trimmed = title.trim();
    if (!trimmed) return false;
    setFeedback(null);
    const parent = parentId ? tasks.find((t) => t.id === parentId) : null;
    const defaultStart =
      parent?.startDate ?? project.startDate ?? `${format(new Date(), "yyyy-MM-dd")}T00:00:00.000Z`;
    const defaultEnd =
      parent?.endDate ??
      project.endDate ??
      `${format(new Date(Date.now() + 86400000 * 4), "yyyy-MM-dd")}T00:00:00.000Z`;

    try {
      const res = await fetch(`/api/v1/projects/${project.id}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId,
          title: trimmed,
          type: "TASK",
          priority: "MEDIUM",
          assigneeId: null,
          startDate: defaultStart,
          endDate: defaultEnd,
          estimatedHours: Number.isFinite(estimatedHours) && estimatedHours >= 0 ? estimatedHours : 8,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "快速创建任务失败" });
        return false;
      }
      applyServerTaskResult(data);
      return true;
    } catch {
      setFeedback({ type: "err", text: "网络异常，快速创建任务失败" });
      return false;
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
              {project.portfolio || project.program ? (
                <Link
                  href="/portfolios"
                  className="inline-flex items-center rounded-md border border-[var(--primary)]/25 bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--secondary-foreground)] hover:bg-[var(--secondary)]"
                >
                  {project.portfolio?.name ?? "未归属组合"}
                  {project.program ? ` / ${project.program.name}` : ""}
                </Link>
              ) : null}
              <h1 className="text-xl font-bold tracking-tight text-[var(--foreground)] sm:text-2xl">
                {project.name}
              </h1>
            </div>

            {project.description ? (
              <p className="max-w-3xl text-sm text-[var(--muted-foreground)]">
                {project.description}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-1 text-xs text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Calendar className="h-3.5 w-3.5" />
                {project.startDate ? format(new Date(project.startDate), "yyyy-MM-dd") : "未设开始"}{" "}
                ~ {project.endDate ? format(new Date(project.endDate), "yyyy-MM-dd") : "未设结束"}
              </span>
              <span className="whitespace-nowrap">负责人：{project.owner?.name ?? "未指派"}</span>
              <span className="whitespace-nowrap">节点数：{tasks.length}</span>
              <span className="whitespace-nowrap">依赖数：{dependencies.length}</span>
              {effortSummary.totalEstimatedHours > 0 || effortSummary.totalLoggedHours > 0 ? (
                <Link
                  href="/timesheets"
                  className={cn(
                    "whitespace-nowrap tabular-nums hover:underline",
                    effortSummary.totalEstimatedHours > 0 &&
                      effortSummary.totalLoggedHours > effortSummary.totalEstimatedHours
                      ? "font-medium text-rose-600"
                      : "text-slate-600"
                  )}
                >
                  工时：实 {effortSummary.totalLoggedHours}h / 计 {effortSummary.totalEstimatedHours}h
                </Link>
              ) : null}
              {baselineComparison && baselineComparison.summary.delayedCount > 0 ? (
                <span className="whitespace-nowrap rounded bg-rose-50 px-1.5 py-0.5 font-medium text-rose-700">
                  基线延期 {baselineComparison.summary.delayedCount} 项（最大 +
                  {baselineComparison.summary.maxDelayDays}天）
                </span>
              ) : null}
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
                  {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[])
                    .filter((s) => {
                      if (s === "CANCELLED" && !isPersonal && !canManagePortfolio && project.status !== "CANCELLED") return false;
                      if (
                        s === "ACTIVE" &&
                        !isPersonal &&
                        enforceDemandIntake &&
                        !canManagePortfolio &&
                        project.status !== "ACTIVE" &&
                        !project.sourceDemandId
                      ) return false;
                      if (
                        s === "PLANNING" &&
                        !isPersonal &&
                        !canManagePortfolio &&
                        project.status !== "PLANNING"
                      ) return false;
                      return true;
                    })
                    .map((s) => (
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

            {canEditProject ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => setEditDrawerOpen(true)}
              >
                <Pencil className="h-3.5 w-3.5" />
                编辑属性
              </Button>
            ) : null}

            {canEditTask ? (
              <Button type="button" size="sm" className="h-9" onClick={() => openCreateModal("")}>
                <Plus className="h-4 w-4" />
                新建阶段 / 任务
              </Button>
            ) : null}

            <a
              href={`/api/v1/exports?dataset=project-pack&format=xls&projectId=${project.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
              title="导出项目四合一 Excel（WBS/RAID/交付物与周报/财务）"
            >
              <Download className="h-3.5 w-3.5" />
              导出 Excel
            </a>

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

        <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-1 items-center gap-3">
            <span className="shrink-0 text-xs font-medium text-[var(--muted-foreground)]">
              整体加权进度
            </span>
            <Progress value={project.progress} className="max-w-xs flex-1" />
            <span className="text-sm font-bold tabular-nums text-[var(--foreground)]">
              {project.progress}%
            </span>
          </div>

          {/* 7-Tab Synchronized Switcher */}
          <AnimatedTabs<WorkspaceTab>
            variant="pill"
            ariaLabel="项目视图切换"
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { value: "wbs", label: "WBS 树表", icon: ListTree },
              { value: "kanban", label: "看板视图", icon: KanbanSquare },
              { value: "gantt", label: "甘特图", icon: GanttChartSquare },
              { value: "raid", label: "RAID 台账", icon: ShieldAlert, badge: openRaidCount, badgeTone: "danger" },
              { value: "deliverables", label: "交付物", icon: FileCheck2, badge: deliverables.length },
              { value: "reports", label: "周报", icon: FileText, badge: reports.length },
              { value: "finance", label: "财务与 EVM", icon: Wallet },
            ]}
          />
        </div>
      </div>

      {feedback ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>{feedback.text}</span>
            {feedback.type === "ok" && lastSplitProject ? (
              <Link
                href={`/projects/${lastSplitProject.id}`}
                className="font-semibold text-emerald-900 underline underline-offset-2 hover:text-emerald-700"
              >
                前往新项目 {lastSplitProject.code} →
              </Link>
            ) : null}
          </div>
          <button
            type="button"
            className="text-[11px] font-medium opacity-75 hover:opacity-100"
            onClick={() => setFeedback(null)}
          >
            关闭
          </button>
        </div>
      ) : null}

      {project.status === "ON_HOLD" ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <div className="font-semibold">项目当前已暂停（ON_HOLD）</div>
              <p className="mt-0.5 text-[11px] text-amber-800/90">
                {project.pausedAt
                  ? `暂停时间：${project.pausedAt.slice(0, 10)}。`
                  : ""}
                暂停期间冻结 PV 计提与工时填报；恢复为进行中时可一键批量顺延未完成任务排期。
              </p>
            </div>
          </div>
          {canEditProject ? (
            <Button
              type="button"
              size="sm"
              className="shrink-0 bg-amber-600 text-white hover:bg-amber-700"
              onClick={() => void handleUpdateProject({ status: "ACTIVE" })}
            >
              <PlayCircle className="h-3.5 w-3.5" />
              恢复并顺延排期
            </Button>
          ) : null}
        </div>
      ) : null}

      {actionableCrossRisks.length > 0 ? (
        <div className="space-y-1.5 rounded-xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 text-xs text-rose-900">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>检测到 {actionableCrossRisks.length} 项跨项目上游里程碑风险</span>
          </div>
          <ul className="space-y-1 pl-6 text-[11px] text-rose-800">
            {actionableCrossRisks.map((risk) => (
              <li key={risk.dependencyId} className="list-disc">
                <span className="font-medium">
                  {risk.severity === "BLOCKED" ? "【阻塞】" : "【预警】"}
                </span>
                本项任务{" "}
                <span className="font-mono font-semibold">{risk.successorWbsCode}</span>{" "}
                {risk.successorTitle} 依赖{" "}
                <Link
                  href={`/projects/${risk.predecessorTask.projectId}`}
                  className="font-mono font-semibold underline underline-offset-2 hover:text-rose-950"
                >
                  [{risk.predecessorTask.project.code}]
                </Link>{" "}
                {risk.predecessorTask.wbsCode} {risk.predecessorTask.title}：{risk.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Views */}
      <div key={activeTab} className="orbit-panel-in">
      {activeTab === "wbs" ? (
        <WbsTreeView
          tasks={tasks}
          dependencies={dependencies}
          criticalTaskIds={criticalTaskSet}
          showCriticalPath={showCriticalPath}
          baselineByTaskId={baselineComparison?.byTaskId ?? null}
          effortByTaskId={effortSummary.byTaskId}
          showEffortColumn={effortSummary.totalLoggedHours > 0}
          crossProjectRisks={crossProjectRisks}
          collapsedIds={collapsedIds}
          canEdit={canEditTask}
          onToggleCollapse={toggleCollapse}
          onSelectTask={(t) => setSelectedTaskId(t.id)}
          onQuickAddChild={(parentId) => openCreateModal(parentId)}
          onInlineCreateTask={handleInlineCreateTask}
          onUpdateStatus={handleUpdateStatus}
        />
      ) : activeTab === "kanban" ? (
        <KanbanBoardView
          tasks={tasks}
          criticalTaskIds={criticalTaskSet}
          showCriticalPath={showCriticalPath}
          canEdit={canEditTask}
          onSelectTask={(t) => setSelectedTaskId(t.id)}
          onUpdateStatus={handleUpdateStatus}
        />
      ) : activeTab === "gantt" ? (
        <GanttChartView
          tasks={tasks}
          dependencies={dependencies}
          cpm={cpm}
          showCriticalPath={showCriticalPath}
          onToggleCriticalPath={() => setShowCriticalPath((prev) => !prev)}
          autoCascade={autoCascade}
          onToggleAutoCascade={() => setAutoCascade((prev) => !prev)}
          useWorkingCalendar={useWorkingCalendar}
          onToggleWorkingCalendar={() => setUseWorkingCalendar((prev) => !prev)}
          holidays={workspaceHolidays}
          crossProjectRisks={crossProjectRisks}
          baselines={baselines}
          selectedBaselineId={selectedBaselineId}
          onSelectBaseline={setSelectedBaselineId}
          onOpenSaveBaseline={() => {
            setBaselineName(`V${baselines.length + 1}.0 计划基线`);
            setBaselineDesc("");
            setBaselineModalOpen(true);
          }}
          baselineByTaskId={baselineComparison?.byTaskId ?? null}
          projectStart={project.startDate}
          projectEnd={project.endDate}
          collapsedIds={collapsedIds}
          canEdit={canEditTask}
          canManageBaseline={canEditProject}
          onToggleCollapse={toggleCollapse}
          onSelectTask={(t) => setSelectedTaskId(t.id)}
          onUpdateDates={handleUpdateDates}
        />
      ) : activeTab === "raid" ? (
        <RaidRegisterView
          projectId={project.id}
          items={raidItems}
          members={members}
          currentUserId={currentUserId}
          canEdit={canEditTask}
          canDeleteAny={canEditProject}
          onItemsChange={setRaidItems}
        />
      ) : activeTab === "deliverables" ? (
        <DeliverablesView
          projectId={project.id}
          deliverables={deliverables}
          tasks={tasks}
          members={members}
          currentUserId={currentUserId}
          canEdit={canEditTask}
          canApprove={canEditProject}
          onDeliverablesChange={setDeliverables}
        />
      ) : activeTab === "finance" ? (
        <ProjectFinanceView
          projectId={project.id}
          projectStatus={project.status}
          autoLaborCosting={project.autoLaborCosting ?? true}
          changeRaidItems={raidItems.filter((r) => r.type === "CHANGE")}
          initialBudgetLines={financeBundle.budgetLines}
          initialCostEntries={financeBundle.costEntries}
          initialSnapshots={financeBundle.evmSnapshots}
          initialEvm={financeBundle.evm}
          canEdit={canEditProject}
          canManagePortfolio={isPersonal || canManagePortfolio}
        />
      ) : (
        <StatusReportsView
          project={project}
          tasks={tasks}
          raidItems={raidItems}
          reports={reports}
          evm={financeBundle.evm}
          baselineComparison={baselineComparison}
          canCreate={canEditProject}
          onReportsChange={(nextReports, syncedRag) => {
            setReports(nextReports);
            if (syncedRag) {
              setProject((prev) => ({ ...prev, ragStatus: syncedRag }));
            }
          }}
        />
      )}
      </div>

      {/* Save Baseline Dialog */}
      <Dialog
        open={baselineModalOpen}
        onClose={() => setBaselineModalOpen(false)}
        title="保存计划基线快照"
        description={`将当前 ${tasks.length} 个 WBS 节点的排期与进度固化为对比基线`}
      >
        <form onSubmit={handleSaveBaseline} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">基线名称</label>
            <Input
              value={baselineName}
              onChange={(e) => setBaselineName(e.target.value)}
              placeholder="例如：V1.0 立项基线"
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">备注说明（可选）</label>
            <Textarea
              value={baselineDesc}
              onChange={(e) => setBaselineDesc(e.target.value)}
              placeholder="记录本次基线锁定的变更背景或评审结论"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setBaselineModalOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={savingBaseline}>
              {savingBaseline ? "保存中…" : "保存并设为当前对比基线"}
            </Button>
          </div>
        </form>
      </Dialog>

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

      {/* Task Detail Drawer with Dependencies */}
      <TaskDrawer
        task={selectedTask}
        allTasks={tasks}
        dependencies={dependencies}
        programMilestones={programMilestones}
        members={members}
        canEdit={canEditTask}
        canEditProject={canEditProject}
        isPersonal={isPersonal}
        onEffortLogged={() => void refreshProjectAnalytics()}
        onRequestSplit={openSplitModal}
        onClose={() => setSelectedTaskId(null)}
        onSave={handleUpdateTask}
        onDelete={handleDeleteTask}
        onAddDependency={handleAddDependency}
        onDeleteDependency={handleDeleteDependency}
      />

      {/* Resume ON_HOLD Bulk-Shift Dialog */}
      <Dialog
        open={resumeModalOpen}
        onClose={() => setResumeModalOpen(false)}
        title="恢复项目并顺延未完成排期"
        description="项目从暂停（ON_HOLD）恢复为进行中（ACTIVE），可选择将所有未完成且非父级汇总的 WBS 节点整体后移"
      >
        <form onSubmit={handleConfirmResume} className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
            {project.pausedAt
              ? `记录暂停日期：${project.pausedAt.slice(0, 10)}，系统已按自然日间隔预填建议顺延天数。`
              : "未记录暂停时间戳，可手动输入需要顺延的自然天数。"}
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={resumeShiftEnabled}
              onChange={(e) => setResumeShiftEnabled(e.target.checked)}
              className="rounded border-slate-300"
            />
            一键批量顺延未完成任务排期（自动跳过已完成任务并重算父级包络）
          </label>
          {resumeShiftEnabled ? (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">
                顺延天数（自然日）
              </label>
              <Input
                type="number"
                min={0}
                max={365}
                step={1}
                value={resumeShiftDays}
                onChange={(e) => setResumeShiftDays(e.target.value)}
                required
              />
            </div>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setResumeModalOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={resuming}>
              {resuming ? "恢复中…" : "确认恢复项目"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Split WBS Subtree to Independent Project Dialog */}
      <Dialog
        open={Boolean(splitTarget)}
        onClose={() => setSplitTarget(null)}
        title={splitTarget ? `拆分为独立项目 · ${splitTarget.wbsCode}` : "拆分为独立项目"}
        description="将该 WBS 节点及其全部子孙节点、关联交付物迁出为新项目"
      >
        <form onSubmit={handleConfirmSplit} className="space-y-4">
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
            历史工时（TimesheetEntry）将保留在原项目中并解绑 taskId，确保原项目历史 AC 与财务核算不被篡改。
            跨边界的依赖关系将自动转为项目群内跨项目依赖（若同属一个项目群）。
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">新项目名称</label>
            <Input
              value={splitName}
              onChange={(e) => setSplitName(e.target.value)}
              placeholder="例如：风控引擎独立专项"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">
                项目编码（可选，留空自动生成）
              </label>
              <Input
                value={splitCode}
                onChange={(e) => setSplitCode(e.target.value)}
                placeholder="例如：PRJ-SPLIT-01"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">项目经理</label>
              <Select
                value={splitOwnerId}
                onChange={(e) => setSplitOwnerId(e.target.value)}
              >
                <option value="">待指派</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {project.portfolioId || project.programId ? (
            <label className="flex items-center gap-2 text-xs text-[var(--foreground)]">
              <input
                type="checkbox"
                checked={splitKeepHierarchy}
                onChange={(e) => setSplitKeepHierarchy(e.target.checked)}
                className="rounded border-slate-300"
              />
              保留原项目所属组合与项目群归属（推荐，可维持跨项目依赖可见性）
            </label>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setSplitTarget(null)}>
              取消
            </Button>
            <Button type="submit" disabled={splitting}>
              {splitting ? "拆分中…" : "确认拆分"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ProjectEditDrawer
        open={editDrawerOpen}
        onClose={() => setEditDrawerOpen(false)}
        project={project}
        members={members}
        portfolios={portfolios}
        programs={programs}
        projectMembers={projectMembers}
        canManagePortfolio={canManagePortfolio}
        isPersonal={isPersonal}
        onUpdated={(updated) => {
          setProject(updated);
          analyticsDirtyRef.current = true;
          router.refresh();
        }}
        onMembersChange={setProjectMembers}
      />
    </div>
  );
}
