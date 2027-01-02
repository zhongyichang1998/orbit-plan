"use client";

import type { BaselineComparisonResult } from "@/lib/baseline";
import type { CpmResultDTO, CrossProjectRiskDTO, DeliverableDTO, MemberDTO, ProjectBaselineDTO, ProjectDTO, RaidItemDTO, StatusReportDTO, TaskDependencyDTO, TaskEffortSummaryDTO, WbsTaskDTO, WorkspaceHolidayDTO, RagStatus } from "@/types/domain";
import type { ProjectFinanceBundle } from "@/lib/project-finance";
import type { WbsStructureOperation } from "@/lib/wbs-structure";
import type { WorkspaceTab } from "@/components/projects/project-workspace-header";
import { WbsTreeView } from "@/components/projects/wbs-tree-view";
import { KanbanBoardView } from "@/components/projects/kanban-board-view";
import { GanttChartView } from "@/components/projects/gantt-chart-view";
import { RaidRegisterView } from "@/components/projects/raid-register-view";
import { DeliverablesView } from "@/components/projects/deliverables-view";
import { StatusReportsView } from "@/components/projects/status-reports-view";
import { ProjectFinanceView } from "@/components/projects/project-finance-view";

interface ProjectWorkspaceTabsProps {
  activeTab: WorkspaceTab;
  project: ProjectDTO;
  tasks: WbsTaskDTO[];
  dependencies: TaskDependencyDTO[];
  criticalTaskSet: Set<string>;
  showCriticalPath: boolean;
  autoCascade: boolean;
  useWorkingCalendar: boolean;
  workspaceHolidays: WorkspaceHolidayDTO[];
  baselineComparison: BaselineComparisonResult | null;
  effortSummary: TaskEffortSummaryDTO;
  cpm: CpmResultDTO;
  crossProjectRisks: CrossProjectRiskDTO[];
  collapsedIds: Set<string>;
  canEditTask: boolean;
  canEditProject: boolean;
  canManagePortfolio: boolean;
  isPersonal: boolean;
  baselines: ProjectBaselineDTO[];
  selectedBaselineId: string | null;
  raidItems: RaidItemDTO[];
  members: MemberDTO[];
  currentUserId: string;
  deliverables: DeliverableDTO[];
  financeBundle: ProjectFinanceBundle | null;
  reports: StatusReportDTO[];
  onToggleCriticalPath: () => void;
  onToggleAutoCascade: () => void;
  onToggleWorkingCalendar: () => void;
  onSelectBaseline: (id: string | null) => void;
  onOpenSaveBaseline: () => void;
  onToggleCollapse: (taskId: string) => void;
  onSelectTaskById: (taskId: string) => void;
  onQuickAddChild: (parentId: string) => void;
  onInlineCreateTask: (parentId: string | null, title: string, estimatedHours: number) => Promise<boolean>;
  onOpenTemplateImport: () => void;
  onOpenAiWbs?: () => void;
  onUpdateTask: (taskId: string, payload: Record<string, unknown>) => Promise<void>;
  onUpdateStatus: (taskId: string, status: WbsTaskDTO["status"]) => Promise<void>;
  onStructureMove: (taskId: string, operation: WbsStructureOperation) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onUpdateDates: (
    taskId: string, startDate: Date, endDate: Date, opts?: { cascadeDependents?: boolean; respectCalendar?: boolean }
  ) => Promise<void>;
  onRaidItemsChange: (items: RaidItemDTO[]) => void;
  onDeliverablesChange: (items: DeliverableDTO[]) => void;
  onReportsChange: (reports: StatusReportDTO[], syncedRag?: RagStatus | null) => void;
}

export function ProjectWorkspaceTabs({
  activeTab, project, tasks, dependencies, criticalTaskSet, showCriticalPath, autoCascade, useWorkingCalendar,
  workspaceHolidays, baselineComparison, effortSummary, cpm, crossProjectRisks, collapsedIds, canEditTask,
  canEditProject, canManagePortfolio, isPersonal, baselines, selectedBaselineId, raidItems, members, currentUserId,
  deliverables, financeBundle, reports, onToggleCriticalPath, onToggleAutoCascade, onToggleWorkingCalendar,
  onSelectBaseline, onOpenSaveBaseline, onToggleCollapse, onSelectTaskById, onQuickAddChild, onInlineCreateTask,
  onOpenTemplateImport, onOpenAiWbs, onUpdateTask, onUpdateStatus, onStructureMove, onDeleteTask, onUpdateDates,
  onRaidItemsChange, onDeliverablesChange, onReportsChange,
}: ProjectWorkspaceTabsProps) {
  const baselineByTaskId = baselineComparison?.byTaskId ?? null;
  return (
    <div key={activeTab} className="orbit-panel-in">
      {activeTab === "wbs" ? (
        <WbsTreeView
          tasks={tasks}
          dependencies={dependencies}
          criticalTaskIds={criticalTaskSet}
          showCriticalPath={showCriticalPath}
          baselineByTaskId={baselineByTaskId}
          effortByTaskId={effortSummary.byTaskId}
          showEffortColumn={true}
          crossProjectRisks={crossProjectRisks}
          collapsedIds={collapsedIds}
          canEdit={canEditTask}
          onToggleCollapse={onToggleCollapse}
          onSelectTask={(t) => onSelectTaskById(t.id)}
          onQuickAddChild={(parentId) => onQuickAddChild(parentId)}
          onInlineCreateTask={onInlineCreateTask}
          onUpdateStatus={onUpdateStatus}
          onUpdateTask={onUpdateTask}
          onStructure={onStructureMove}
          onDeleteTask={onDeleteTask}
          onOpenTemplateImport={onOpenTemplateImport}
          onOpenAiWbs={onOpenAiWbs}
        />
      ) : activeTab === "kanban" ? (
        <KanbanBoardView
          tasks={tasks}
          criticalTaskIds={criticalTaskSet}
          showCriticalPath={showCriticalPath}
          canEdit={canEditTask}
          onSelectTask={(t) => onSelectTaskById(t.id)}
          onUpdateStatus={onUpdateStatus}
        />
      ) : activeTab === "gantt" ? (
        <GanttChartView
          tasks={tasks}
          dependencies={dependencies}
          cpm={cpm}
          showCriticalPath={showCriticalPath}
          onToggleCriticalPath={onToggleCriticalPath}
          autoCascade={autoCascade}
          onToggleAutoCascade={onToggleAutoCascade}
          useWorkingCalendar={useWorkingCalendar}
          onToggleWorkingCalendar={onToggleWorkingCalendar}
          holidays={workspaceHolidays}
          crossProjectRisks={crossProjectRisks}
          baselines={baselines}
          selectedBaselineId={selectedBaselineId}
          onSelectBaseline={onSelectBaseline}
          onOpenSaveBaseline={onOpenSaveBaseline}
          baselineByTaskId={baselineByTaskId}
          projectStart={project.startDate}
          projectEnd={project.endDate}
          collapsedIds={collapsedIds}
          canEdit={canEditTask}
          canManageBaseline={canEditProject}
          onToggleCollapse={onToggleCollapse}
          onSelectTask={(t) => onSelectTaskById(t.id)}
          onUpdateDates={(taskId, startDate, endDate, opts) =>
            onUpdateDates(taskId, startDate, endDate, {
              cascadeDependents: Boolean(opts?.cascadeDependents),
              respectCalendar: useWorkingCalendar,
            })
          }
        />
      ) : activeTab === "raid" ? (
        <RaidRegisterView
          projectId={project.id}
          items={raidItems}
          members={members}
          currentUserId={currentUserId}
          canEdit={canEditTask}
          canDeleteAny={canEditProject}
          canManagePortfolio={canManagePortfolio}
          isPersonal={isPersonal}
          onItemsChange={onRaidItemsChange}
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
          onDeliverablesChange={onDeliverablesChange}
        />
      ) : activeTab === "finance" && canEditProject && financeBundle ? (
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
          canManagePortfolio={canManagePortfolio}
          isPersonal={isPersonal}
        />
      ) : (
        <StatusReportsView
          project={project}
          tasks={tasks}
          raidItems={raidItems}
          reports={reports}
          evm={canEditProject ? (financeBundle?.evm ?? null) : null}
          canViewFinance={canEditProject}
          baselineComparison={baselineComparison}
          canCreate={canEditProject}
          onReportsChange={onReportsChange}
        />
      )}
    </div>
  );
}