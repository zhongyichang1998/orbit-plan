"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { computeBaselineComparison } from "@/lib/baseline";
import { computeCriticalPath, evaluateCrossProjectRisks } from "@/lib/cpm";
import type { ProjectFinanceBundle } from "@/lib/project-finance";
import { diffUtcDays, toUtcDay } from "@/lib/work-calendar";
import type {
  CrossProjectTaskRefDTO, DeliverableDTO, DependencyType, MemberDTO, PortfolioDTO, ProgramDTO,
  ProjectBaselineDTO, ProjectDTO, ProjectMemberDTO, RaidItemDTO, StatusReportDTO, TaskDependencyDTO,
  TaskEffortSummaryDTO, UserTimeOffDTO, WbsTaskDTO, WorkspaceHolidayDTO,
} from "@/types/domain";
import { TaskDrawer } from "@/components/projects/task-drawer";
import { ProjectEditDrawer } from "@/components/projects/project-edit-drawer";
import { ProjectWorkspaceHeader, type WorkspaceTab } from "@/components/projects/project-workspace-header";
import { ProjectWorkspaceTabs } from "@/components/projects/project-workspace-tabs";
import { ProjectWorkspaceDialogs } from "@/components/projects/project-workspace-dialogs";
import { WbsTemplateImportDialog } from "@/components/projects/wbs-template-import-dialog";
import { useProjectWbsActions } from "@/components/projects/use-project-wbs-actions";
import { ProjectFocusBar } from "@/components/projects/project-focus-bar";
import { ProjectOverrideDialog } from "@/components/projects/project-override-dialog";
import { useProjectFocusKeys, isPlanFullscreenTab, resolveFullscreenEntryTab } from "@/components/projects/use-project-focus-keys";
import { ClientPortal } from "@/components/ui/client-portal";
import { useProjectOverride } from "@/components/projects/use-project-override";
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
  financeBundle: ProjectFinanceBundle | null;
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
  initialProject, initialTasks, initialDependencies, initialBaselines, initialRaidItems,
  initialDeliverables, initialReports, effortSummary: initialEffortSummary, financeBundle: initialFinanceBundle,
  programMilestones = [], workspaceHolidays = [], userTimeOffs = [], members, initialProjectMembers = [],
  portfolios = [], programs = [], currentUserId, canEditTask, canEditProject, canManagePortfolio = false,
  canDeleteProject, enforceDemandIntake = true, isPersonal = false, initialTab, initialTaskId = null,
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
  const [financeBundle, setFinanceBundle] = React.useState<ProjectFinanceBundle | null>(initialFinanceBundle);
  const analyticsDirtyRef = React.useRef(false);
  const [projectMembers, setProjectMembers] = React.useState<ProjectMemberDTO[]>(initialProjectMembers);
  const [editDrawerOpen, setEditDrawerOpen] = React.useState(false);
  const [templateImportOpen, setTemplateImportOpen] = React.useState(false);
  const [aiWbsOpen, setAiWbsOpen] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<WorkspaceTab>(
    () => (initialTab === "finance" && !canEditProject ? "wbs" : initialTab ?? "wbs")
  );
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(initialTaskId);
  React.useEffect(() => {
    if (initialTab) setActiveTab(initialTab === "finance" && !canEditProject ? "wbs" : initialTab);
  }, [initialTab, canEditProject]);
  React.useEffect(() => { if (initialTaskId) setSelectedTaskId(initialTaskId); }, [initialTaskId]);
  const [showCriticalPath, setShowCriticalPath] = React.useState(true);
  const [autoCascade, setAutoCascade] = React.useState(true);
  const [useWorkingCalendar, setUseWorkingCalendar] = React.useState(false);
  const [selectedBaselineId, setSelectedBaselineId] = React.useState<string | null>(
    () => initialBaselines.find((b) => b.isActive)?.id ?? initialBaselines[0]?.id ?? null
  );
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  React.useEffect(() => {
    if (!feedback) return;
    // 全屏专注模式下 Header 反馈横幅不可见，统一走 sonner toast（层级高于全屏层）确保提示可达
    if (feedback.type === "ok") toast.success(feedback.text);
    else toast.error(feedback.text);
    setFeedback(null);
  }, [feedback]);
  const [resumeModalOpen, setResumeModalOpen] = React.useState(false);
  const [closureDialogOpen, setClosureDialogOpen] = React.useState(false);
  const [reopenDialogOpen, setReopenDialogOpen] = React.useState(false);
  const [resumeSuggestedDays, setResumeSuggestedDays] = React.useState(0);
  const [splitTarget, setSplitTarget] = React.useState<WbsTaskDTO | null>(null);
  const [lastSplitProject, setLastSplitProject] = React.useState<{ id: string; code: string; name: string } | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createParentId, setCreateParentId] = React.useState("");
  const [baselineModalOpen, setBaselineModalOpen] = React.useState(false);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const selectedTask = React.useMemo(() => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null), [selectedTaskId, tasks]);
  const intraDependencies = React.useMemo(
    () => dependencies.filter((d) => !d.isCrossProject && (!d.predecessorTask || d.predecessorTask.projectId === project.id) && (!d.successorTask || d.successorTask.projectId === project.id)),
    [dependencies, project.id]
  );
  const calendarOptions = React.useMemo(
    () => useWorkingCalendar ? { holidays: workspaceHolidays, timeOffs: userTimeOffs, respectWeekends: true } : undefined,
    [useWorkingCalendar, workspaceHolidays, userTimeOffs]
  );
  const cpm = React.useMemo(() => computeCriticalPath(tasks, intraDependencies, calendarOptions), [tasks, intraDependencies, calendarOptions]);
  const criticalTaskSet = React.useMemo(() => new Set(cpm.criticalTaskIds), [cpm]);
  const crossProjectRisks = React.useMemo(() => evaluateCrossProjectRisks(project.id, tasks, dependencies), [project.id, tasks, dependencies]);
  const actionableCrossRisks = React.useMemo(() => crossProjectRisks.filter((r) => r.severity !== "OK"), [crossProjectRisks]);
  const activeBaseline = React.useMemo(() => selectedBaselineId ? baselines.find((b) => b.id === selectedBaselineId) ?? null : null, [selectedBaselineId, baselines]);
  const baselineComparison = React.useMemo(() => activeBaseline ? computeBaselineComparison(tasks, activeBaseline.snapshots) : null, [activeBaseline, tasks]);
  const openRaidCount = React.useMemo(() => raidItems.filter((i) => i.status === "OPEN" || i.status === "IN_PROGRESS").length, [raidItems]);

  const toggleCollapse = (taskId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const refreshProjectAnalytics = React.useCallback(async () => {
    if (!canEditProject) return;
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
  }, [project.id, canEditProject]);

  React.useEffect(() => {
    if ((activeTab === "finance" || activeTab === "reports") && analyticsDirtyRef.current) void refreshProjectAnalytics();
  }, [activeTab, refreshProjectAnalytics]);

  const markAnalyticsDirty = React.useCallback(() => { analyticsDirtyRef.current = true; }, []);
  const applyProjectUpdate = React.useCallback((data: Record<string, unknown>) => {
    setProject(data.project as ProjectDTO);
    if (Array.isArray(data.tasks)) setTasks(data.tasks as WbsTaskDTO[]);
    analyticsDirtyRef.current = true;
    // AUDIT-P2-01：编辑属性（如自动工时计价）后，财务/周报面板立即刷新 EVM
    if (activeTab === "finance" || activeTab === "reports") void refreshProjectAnalytics();
  }, [activeTab, refreshProjectAnalytics]);
  const { overrideDialog, overrideSubmitting, interceptOverride, submitOverride, closeOverride } =
    useProjectOverride({ projectId: project.id, onSuccess: applyProjectUpdate, onFeedback: setFeedback });
  const overlayOpen = Boolean(selectedTaskId || createOpen || templateImportOpen || aiWbsOpen || baselineModalOpen ||
    editDrawerOpen || resumeModalOpen || closureDialogOpen || reopenDialogOpen || splitTarget || overrideDialog);
  useProjectFocusKeys({
    enabled: isFullscreen, canEnter: isPlanFullscreenTab(activeTab),
    onToggle: () => setIsFullscreen((prev) => !prev),
    onExit: () => setIsFullscreen(false), exitBlocked: () => overlayOpen,
  });
  const handleEnterFullscreen = () => {
    if (!isPlanFullscreenTab(activeTab)) setActiveTab(resolveFullscreenEntryTab(activeTab));
    setIsFullscreen(true);
  };
  const {
    applyServerTaskResult, handleUpdateTask, handleUpdateStatus, handleUpdateDates,
    handleStructureMove, handleDeleteTask, handleInlineCreateTask,
  } = useProjectWbsActions({ projectId: project.id, project, tasks, setTasks, setProject, dependencies, setDependencies, markAnalyticsDirty });

  const handleUpdateProject = async (payload: Record<string, unknown>) => {
    if (project.status === "ON_HOLD" && payload.status === "ACTIVE" && !("shiftIncompleteTasks" in payload)) {
      const pausedDay = project.pausedAt ? toUtcDay(project.pausedAt) : null;
      const todayUtc = toUtcDay(new Date())!;
      setResumeSuggestedDays(pausedDay ? Math.max(0, diffUtcDays(todayUtc, pausedDay)) : 0);
      setResumeModalOpen(true);
      return;
    }
    if (!isPersonal && payload.status === "COMPLETED" && project.status !== "COMPLETED") {
      setClosureDialogOpen(true);
      return;
    }
    if (!isPersonal && project.status === "COMPLETED" && payload.status === "ACTIVE") {
      setReopenDialogOpen(true);
      return;
    }
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${project.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      // AUDIT-P1-06 / AUDIT-P1-02：超预算帽特批与反西瓜偏差解释走统一二次确认弹窗
      if (interceptOverride(res, data, payload)) return;
      setFeedback({ type: "err", text: data.error ?? "更新项目失败" });
      return;
    }
    applyProjectUpdate(data);
  };

  const handleDeleteProject = async () => {
    const confirmed = window.confirm(`确定删除项目「${project.name}」及其所有 WBS 任务与治理记录吗？此操作不可撤销。`);
    if (!confirmed) return;
    const res = await fetch(`/api/v1/projects/${project.id}`, { method: "DELETE" });
    if (res.ok) router.push("/projects");
    else { const data = await res.json(); setFeedback({ type: "err", text: data.error ?? "删除项目失败" }); }
  };

  const handleAddDependency = async (predecessorId: string, successorId: string, type: DependencyType, lagDays: number): Promise<string | null> => {
    const res = await fetch(`/api/v1/projects/${project.id}/dependencies`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ predecessorId, successorId, type, lagDays }),
    });
    const data = await res.json();
    if (!res.ok) return data.error ?? "添加依赖失败";
    setDependencies(data.dependencies as TaskDependencyDTO[]);
    return null;
  };

  const handleDeleteDependency = async (dependencyId: string) => {
    const res = await fetch(`/api/v1/projects/${project.id}/dependencies/${dependencyId}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok && Array.isArray(data.dependencies)) setDependencies(data.dependencies as TaskDependencyDTO[]);
  };

  const openCreateModal = (parentId = "") => { setCreateParentId(parentId); setCreateOpen(true); };

  const tabs = (
      <ProjectWorkspaceTabs
        activeTab={activeTab} project={project} tasks={tasks} dependencies={dependencies}
        criticalTaskSet={criticalTaskSet} showCriticalPath={showCriticalPath} autoCascade={autoCascade}
        useWorkingCalendar={useWorkingCalendar} workspaceHolidays={workspaceHolidays}
        baselineComparison={baselineComparison} effortSummary={effortSummary} cpm={cpm}
        crossProjectRisks={crossProjectRisks} collapsedIds={collapsedIds} canEditTask={canEditTask}
        canEditProject={canEditProject} canManagePortfolio={canManagePortfolio} isPersonal={isPersonal}
        baselines={baselines} selectedBaselineId={selectedBaselineId} raidItems={raidItems}
        members={members} currentUserId={currentUserId} deliverables={deliverables}
        financeBundle={financeBundle} reports={reports}
        onToggleCriticalPath={() => setShowCriticalPath((prev) => !prev)}
        onToggleAutoCascade={() => setAutoCascade((prev) => !prev)}
        onToggleWorkingCalendar={() => setUseWorkingCalendar((prev) => !prev)}
        onSelectBaseline={setSelectedBaselineId}
        onOpenSaveBaseline={() => setBaselineModalOpen(true)}
        onToggleCollapse={toggleCollapse}
        onSelectTaskById={setSelectedTaskId}
        onQuickAddChild={openCreateModal}
        onInlineCreateTask={handleInlineCreateTask}
        onOpenTemplateImport={() => setTemplateImportOpen(true)} onOpenAiWbs={() => setAiWbsOpen(true)}
        onUpdateTask={handleUpdateTask}
        onUpdateStatus={handleUpdateStatus}
        onStructureMove={handleStructureMove}
        onDeleteTask={handleDeleteTask}
        onUpdateDates={handleUpdateDates}
        onRaidItemsChange={setRaidItems}
        onDeliverablesChange={setDeliverables}
        onReportsChange={(nextReports, syncedRag) => {
          setReports(nextReports);
          if (syncedRag) setProject((prev) => ({ ...prev, ragStatus: syncedRag }));
        }}
      />
  );

  return (
    <>
      {isFullscreen ? (
        <ClientPortal>
          <div className="fixed inset-0 z-40 flex flex-col bg-[var(--background)]">
            <ProjectFocusBar
              project={project} activeTab={activeTab} onTabChange={setActiveTab} canEditTask={canEditTask}
              showCriticalPath={showCriticalPath} onToggleCriticalPath={() => setShowCriticalPath((prev) => !prev)}
              onOpenTemplateImport={() => setTemplateImportOpen(true)} onOpenAiWbs={() => setAiWbsOpen(true)} onOpenCreateTask={() => openCreateModal("")}
              onExitFullscreen={() => setIsFullscreen(false)}
            />
            <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-4">{tabs}</div>
          </div>
        </ClientPortal>
      ) : (
        <div className="space-y-5">
          <ProjectWorkspaceHeader
            project={project} taskCount={tasks.length} dependencyCount={dependencies.length} effortSummary={effortSummary}
            baselineComparison={baselineComparison} actionableCrossRisks={actionableCrossRisks} openRaidCount={openRaidCount}
            deliverablesCount={deliverables.length} reportsCount={reports.length} activeTab={activeTab} onTabChange={setActiveTab}
            canEditTask={canEditTask} canEditProject={canEditProject} canManagePortfolio={canManagePortfolio} canDeleteProject={canDeleteProject}
            enforceDemandIntake={enforceDemandIntake} isPersonal={isPersonal} feedback={feedback} lastSplitProject={lastSplitProject}
            onClearFeedback={() => setFeedback(null)} onUpdateProject={(payload) => void handleUpdateProject(payload)}
            onOpenEditDrawer={() => setEditDrawerOpen(true)} onOpenCreateTask={() => openCreateModal("")}
            onEnterFullscreen={handleEnterFullscreen} onDeleteProject={() => void handleDeleteProject()}
          />
          {tabs}
        </div>
      )}
      <TaskDrawer
        task={selectedTask} allTasks={tasks} dependencies={dependencies}
        programMilestones={programMilestones} members={members} canEdit={canEditTask}
        canEditProject={canEditProject} isPersonal={isPersonal}
        onEffortLogged={() => void refreshProjectAnalytics()}
        onRequestSplit={(task) => { setLastSplitProject(null); setSplitTarget(task); }}
        onClose={() => setSelectedTaskId(null)} onSave={handleUpdateTask} onDelete={handleDeleteTask}
        onAddDependency={handleAddDependency} onDeleteDependency={handleDeleteDependency}
      />
      <ProjectWorkspaceDialogs
        project={project} tasks={tasks} members={members} currentUserId={currentUserId}
        baselines={baselines} raidItems={raidItems} currentBac={financeBundle?.evm.bac ?? 0}
        canManagePortfolio={canManagePortfolio} isPersonal={isPersonal}
        baselineModalOpen={baselineModalOpen} onCloseBaselineModal={() => setBaselineModalOpen(false)}
        onBaselineSaved={(nextBaselines, selectedId) => {
          setBaselines(nextBaselines); setSelectedBaselineId(selectedId); analyticsDirtyRef.current = true;
        }}
        createOpen={createOpen} createParentId={createParentId} onCloseCreateModal={() => setCreateOpen(false)}
        aiWbsOpen={aiWbsOpen} onCloseAiWbs={() => setAiWbsOpen(false)}
        resumeModalOpen={resumeModalOpen} resumeSuggestedDays={resumeSuggestedDays}
        onCloseResumeModal={() => setResumeModalOpen(false)}
        closureDialogOpen={closureDialogOpen}
        reopenDialogOpen={reopenDialogOpen}
        onCloseClosureDialog={() => setClosureDialogOpen(false)}
        onCloseReopenDialog={() => setReopenDialogOpen(false)}
        onProjectCompleted={(nextProject) => {
          setProject(nextProject); analyticsDirtyRef.current = true; setClosureDialogOpen(false);
        }}
        onProjectReopened={(nextProject) => {
          setProject(nextProject); analyticsDirtyRef.current = true; setReopenDialogOpen(false);
        }}
        onProjectResumed={(nextProject, nextTasks, shiftEnabled, shiftedCount, shiftDays) => {
          setProject(nextProject);
          if (nextTasks) setTasks(nextTasks);
          analyticsDirtyRef.current = true;
          setFeedback({
            type: "ok",
            text: shiftEnabled && shiftedCount > 0
              ? `项目已恢复为进行中，并批量顺延 ${shiftedCount} 项未完成任务排期 +${shiftDays} 天`
              : "项目已恢复为进行中",
          });
        }}
        splitTarget={splitTarget} onCloseSplitModal={() => setSplitTarget(null)}
        onProjectSplit={(data) => {
          applyServerTaskResult(data);
          setLastSplitProject({ id: data.newProject.id, code: data.newProject.code, name: data.newProject.name });
          if (data.dependencies) setDependencies(data.dependencies);
          setFeedback({
            type: "ok",
            text: `已拆分为独立项目 ${data.newProject.code}（迁移 ${data.movedTaskCount} 个节点，原项目保留 ${data.preservedTimesheetCount} 条历史工时）`,
          });
        }}
        onApplyServerTaskResult={applyServerTaskResult}
        onFeedback={setFeedback}
      />
      <WbsTemplateImportDialog
        open={templateImportOpen} onClose={() => setTemplateImportOpen(false)} projectId={project.id}
        projectStartDate={project.startDate} tasks={tasks}
        onImported={(data) => applyServerTaskResult(data)}
      />
      <ProjectEditDrawer
        open={editDrawerOpen} onClose={() => setEditDrawerOpen(false)} project={project}
        members={members} portfolios={portfolios} programs={programs} projectMembers={projectMembers}
        canManagePortfolio={canManagePortfolio} isPersonal={isPersonal}
        onUpdated={(updated) => { setProject(updated); analyticsDirtyRef.current = true; }}
        onMembersChange={setProjectMembers}
      />
      <ProjectOverrideDialog
        open={Boolean(overrideDialog)} mode={overrideDialog?.mode ?? "budget"} warnings={overrideDialog?.warnings ?? []}
        submitting={overrideSubmitting} onClose={closeOverride} onConfirm={(reason) => void submitOverride(reason)}
      />
    </>
  );
}