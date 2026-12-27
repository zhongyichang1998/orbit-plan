"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { computeBaselineComparison } from "@/lib/baseline";
import { computeCriticalPath, evaluateCrossProjectRisks } from "@/lib/cpm";
import type { ProjectFinanceBundle } from "@/lib/project-finance";
import { diffUtcDays, toUtcDay } from "@/lib/work-calendar";
import type {
  CrossProjectTaskRefDTO,
  DeliverableDTO,
  DependencyType,
  MemberDTO,
  PortfolioDTO,
  ProgramDTO,
  ProjectBaselineDTO,
  ProjectDTO,
  ProjectMemberDTO,
  RaidItemDTO,
  StatusReportDTO,
  TaskDependencyDTO,
  TaskEffortSummaryDTO,
  TaskStatus,
  UserTimeOffDTO,
  WbsTaskDTO,
  WorkspaceHolidayDTO,
} from "@/types/domain";
import { WbsTreeView } from "@/components/projects/wbs-tree-view";
import { KanbanBoardView } from "@/components/projects/kanban-board-view";
import { GanttChartView } from "@/components/projects/gantt-chart-view";
import { TaskDrawer } from "@/components/projects/task-drawer";
import { RaidRegisterView } from "@/components/projects/raid-register-view";
import { DeliverablesView } from "@/components/projects/deliverables-view";
import { StatusReportsView } from "@/components/projects/status-reports-view";
import { ProjectFinanceView } from "@/components/projects/project-finance-view";
import { ProjectEditDrawer } from "@/components/projects/project-edit-drawer";
import {
  ProjectWorkspaceHeader,
  type WorkspaceTab,
} from "@/components/projects/project-workspace-header";
import { ProjectWorkspaceDialogs } from "@/components/projects/project-workspace-dialogs";
import { toast } from "sonner";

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
  initialTab?: WorkspaceTab;
  initialTaskId?: string | null;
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
  initialTab,
  initialTaskId = null,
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

  const [activeTab, setActiveTab] = React.useState<WorkspaceTab>(initialTab ?? "wbs");
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(initialTaskId);
  React.useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);
  React.useEffect(() => {
    if (initialTaskId) setSelectedTaskId(initialTaskId);
  }, [initialTaskId]);
  const [showCriticalPath, setShowCriticalPath] = React.useState<boolean>(true);
  const [autoCascade, setAutoCascade] = React.useState<boolean>(true);
  const [useWorkingCalendar, setUseWorkingCalendar] = React.useState<boolean>(false);
  const [selectedBaselineId, setSelectedBaselineId] = React.useState<string | null>(
    () => initialBaselines.find((b) => b.isActive)?.id ?? initialBaselines[0]?.id ?? null
  );
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  React.useEffect(() => {
    if (!feedback) return;
    if (feedback.type === "ok") toast.success(feedback.text);
    else toast.error(feedback.text);
    setFeedback(null);
  }, [feedback]);

  const [resumeModalOpen, setResumeModalOpen] = React.useState(false);
  const [resumeSuggestedDays, setResumeSuggestedDays] = React.useState(0);
  const [splitTarget, setSplitTarget] = React.useState<WbsTaskDTO | null>(null);
  const [lastSplitProject, setLastSplitProject] = React.useState<{
    id: string;
    code: string;
    name: string;
  } | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createParentId, setCreateParentId] = React.useState("");
  const [baselineModalOpen, setBaselineModalOpen] = React.useState(false);

  const selectedTask = React.useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [selectedTaskId, tasks]
  );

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
      activeBaseline ? computeBaselineComparison(tasks, activeBaseline.snapshots) : null,
    [activeBaseline, tasks]
  );

  const openRaidCount = React.useMemo(
    () => raidItems.filter((i) => i.status === "OPEN" || i.status === "IN_PROGRESS").length,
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
      if (data.financeBundle) setFinanceBundle(data.financeBundle as ProjectFinanceBundle);
      if (data.effortSummary) setEffortSummary(data.effortSummary as TaskEffortSummaryDTO);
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
    if (Array.isArray(data.tasks)) setTasks(data.tasks);
    if (typeof data.projectProgress === "number") {
      setProject((prev) => ({ ...prev, progress: data.projectProgress! }));
    }
    analyticsDirtyRef.current = true;
  };

  const handleUpdateProject = async (payload: Record<string, unknown>) => {
    if (
      project.status === "ON_HOLD" &&
      payload.status === "ACTIVE" &&
      !("shiftIncompleteTasks" in payload)
    ) {
      const pausedDay = project.pausedAt ? toUtcDay(project.pausedAt) : null;
      const todayUtc = toUtcDay(new Date())!;
      const suggested = pausedDay ? Math.max(0, diffUtcDays(todayUtc, pausedDay)) : 0;
      setResumeSuggestedDays(suggested);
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
    if (Array.isArray(data.tasks)) setTasks(data.tasks as WbsTaskDTO[]);
    analyticsDirtyRef.current = true;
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
    if (!res.ok) return data.error ?? "添加依赖失败";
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

  const openCreateModal = (parentId = "") => {
    setCreateParentId(parentId);
    setCreateOpen(true);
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
      <ProjectWorkspaceHeader
        project={project}
        taskCount={tasks.length}
        dependencyCount={dependencies.length}
        effortSummary={effortSummary}
        baselineComparison={baselineComparison}
        actionableCrossRisks={actionableCrossRisks}
        openRaidCount={openRaidCount}
        deliverablesCount={deliverables.length}
        reportsCount={reports.length}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        canEditTask={canEditTask}
        canEditProject={canEditProject}
        canManagePortfolio={canManagePortfolio}
        canDeleteProject={canDeleteProject}
        enforceDemandIntake={enforceDemandIntake}
        isPersonal={isPersonal}
        feedback={feedback}
        lastSplitProject={lastSplitProject}
        onClearFeedback={() => setFeedback(null)}
        onUpdateProject={(payload) => void handleUpdateProject(payload)}
        onOpenEditDrawer={() => setEditDrawerOpen(true)}
        onOpenCreateTask={() => openCreateModal("")}
        onDeleteProject={() => void handleDeleteProject()}
      />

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
            onOpenSaveBaseline={() => setBaselineModalOpen(true)}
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
              if (syncedRag) setProject((prev) => ({ ...prev, ragStatus: syncedRag }));
            }}
          />
        )}
      </div>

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
        onRequestSplit={(task) => {
          setLastSplitProject(null);
          setSplitTarget(task);
        }}
        onClose={() => setSelectedTaskId(null)}
        onSave={handleUpdateTask}
        onDelete={handleDeleteTask}
        onAddDependency={handleAddDependency}
        onDeleteDependency={handleDeleteDependency}
      />

      <ProjectWorkspaceDialogs
        project={project}
        tasks={tasks}
        members={members}
        currentUserId={currentUserId}
        baselinesCount={baselines.length}
        baselineModalOpen={baselineModalOpen}
        onCloseBaselineModal={() => setBaselineModalOpen(false)}
        onBaselineSaved={(nextBaselines, selectedId) => {
          setBaselines(nextBaselines);
          setSelectedBaselineId(selectedId);
          analyticsDirtyRef.current = true;
        }}
        createOpen={createOpen}
        createParentId={createParentId}
        onCloseCreateModal={() => setCreateOpen(false)}
        resumeModalOpen={resumeModalOpen}
        resumeSuggestedDays={resumeSuggestedDays}
        onCloseResumeModal={() => setResumeModalOpen(false)}
        onProjectResumed={(nextProject, nextTasks, shiftEnabled, shiftedCount, shiftDays) => {
          setProject(nextProject);
          if (nextTasks) setTasks(nextTasks);
          analyticsDirtyRef.current = true;
          setFeedback({
            type: "ok",
            text:
              shiftEnabled && shiftedCount > 0
                ? `项目已恢复为进行中，并批量顺延 ${shiftedCount} 项未完成任务排期 +${shiftDays} 天`
                : "项目已恢复为进行中",
          });
        }}
        splitTarget={splitTarget}
        onCloseSplitModal={() => setSplitTarget(null)}
        onProjectSplit={(data) => {
          applyServerTaskResult(data);
          setLastSplitProject({
            id: data.newProject.id,
            code: data.newProject.code,
            name: data.newProject.name,
          });
          if (data.dependencies) setDependencies(data.dependencies);
          setFeedback({
            type: "ok",
            text: `已拆分为独立项目 ${data.newProject.code}（迁移 ${data.movedTaskCount} 个节点，原项目保留 ${data.preservedTimesheetCount} 条历史工时）`,
          });
        }}
        onApplyServerTaskResult={applyServerTaskResult}
        onFeedback={setFeedback}
      />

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
