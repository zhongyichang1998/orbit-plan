"use client";

import * as React from "react";
import type {
  MemberDTO, ProjectBaselineDTO, ProjectDTO, RaidItemDTO, TaskDependencyDTO, WbsTaskDTO,
} from "@/types/domain";
import { AiWbsDialog } from "@/components/projects/ai-wbs-dialog";
import { BaselineSaveDialog } from "@/components/projects/baseline-save-dialog";
import { TaskCreateDialog } from "@/components/projects/task-create-dialog";
import {
  ProjectClosureDialog,
  ProjectReopenDialog,
} from "@/components/projects/project-lifecycle-dialogs";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

interface ProjectWorkspaceDialogsProps {
  project: ProjectDTO;
  tasks: WbsTaskDTO[];
  members: MemberDTO[];
  currentUserId: string;
  baselines: ProjectBaselineDTO[];
  raidItems: RaidItemDTO[];
  currentBac: number;
  canManagePortfolio: boolean;
  isPersonal: boolean;
  baselineModalOpen: boolean;
  onCloseBaselineModal: () => void;
  onBaselineSaved: (baselines: ProjectBaselineDTO[], selectedId: string) => void;
  createOpen: boolean;
  createParentId: string;
  onCloseCreateModal: () => void;
  aiWbsOpen: boolean;
  onCloseAiWbs: () => void;
  resumeModalOpen: boolean;
  resumeSuggestedDays: number;
  onCloseResumeModal: () => void;
  closureDialogOpen: boolean;
  reopenDialogOpen: boolean;
  onCloseClosureDialog: () => void;
  onCloseReopenDialog: () => void;
  onProjectCompleted: (project: ProjectDTO) => void;
  onProjectReopened: (project: ProjectDTO) => void;
  onProjectResumed: (
    project: ProjectDTO, tasks: WbsTaskDTO[] | undefined, shiftEnabled: boolean,
    shiftedTaskCount: number, shiftDays: number | undefined
  ) => void;
  splitTarget: WbsTaskDTO | null;
  onCloseSplitModal: () => void;
  onProjectSplit: (data: {
    tasks?: WbsTaskDTO[]; projectProgress?: number; newProject: ProjectDTO;
    movedTaskCount: number; preservedTimesheetCount: number; dependencies?: TaskDependencyDTO[];
  }) => void;
  onApplyServerTaskResult: (data: { tasks?: WbsTaskDTO[]; projectProgress?: number }) => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

export function ProjectWorkspaceDialogs({
  project, tasks, members, currentUserId, baselines, raidItems, currentBac, canManagePortfolio, isPersonal,
  baselineModalOpen, onCloseBaselineModal, onBaselineSaved, createOpen, createParentId, onCloseCreateModal,
  aiWbsOpen, onCloseAiWbs,
  resumeModalOpen, resumeSuggestedDays, onCloseResumeModal, closureDialogOpen, reopenDialogOpen,
  onCloseClosureDialog, onCloseReopenDialog, onProjectCompleted, onProjectReopened, onProjectResumed,
  splitTarget, onCloseSplitModal, onProjectSplit, onApplyServerTaskResult, onFeedback,
}: ProjectWorkspaceDialogsProps) {
  const [resumeShiftEnabled, setResumeShiftEnabled] = React.useState(true);
  const [resumeShiftDays, setResumeShiftDays] = React.useState("0");
  const [resuming, setResuming] = React.useState(false);
  const [splitName, setSplitName] = React.useState("");
  const [splitCode, setSplitCode] = React.useState("");
  const [splitOwnerId, setSplitOwnerId] = React.useState("");
  const [splitKeepHierarchy, setSplitKeepHierarchy] = React.useState(true);
  const [splitting, setSplitting] = React.useState(false);

  React.useEffect(() => {
    if (!resumeModalOpen) return;
    setResumeShiftDays(String(resumeSuggestedDays));
    setResumeShiftEnabled(resumeSuggestedDays > 0);
  }, [resumeModalOpen, resumeSuggestedDays]);

  React.useEffect(() => {
    if (!splitTarget) return;
    setSplitName(`${splitTarget.title}（独立项目）`);
    setSplitCode("");
    setSplitOwnerId(splitTarget.assigneeId ?? project.ownerId ?? currentUserId);
    setSplitKeepHierarchy(Boolean(project.portfolioId || project.programId));
  }, [splitTarget, project.ownerId, project.portfolioId, project.programId, currentUserId]);

  const handleConfirmResume = async (e: React.FormEvent) => {
    e.preventDefault();
    setResuming(true);
    onFeedback(null);
    try {
      const days = Math.max(0, Number.parseInt(resumeShiftDays || "0", 10) || 0);
      const res = await fetch(`/api/v1/projects/${project.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE", shiftIncompleteTasks: resumeShiftEnabled && days > 0, resumeShiftDays: days }),
      });
      const data = await res.json();
      if (!res.ok) { onFeedback({ type: "err", text: data.error ?? "恢复项目失败" }); return; }
      onProjectResumed(
        data.project as ProjectDTO,
        Array.isArray(data.tasks) ? (data.tasks as WbsTaskDTO[]) : undefined,
        resumeShiftEnabled, data.shiftedTaskCount ?? 0, data.shiftDays
      );
      onCloseResumeModal();
    } finally { setResuming(false); }
  };

  const handleConfirmSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!splitTarget) return;
    setSplitting(true);
    onFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/tasks/${splitTarget.id}/split`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: splitName.trim() || undefined,
          code: splitCode.trim() || undefined,
          ownerId: splitOwnerId || null,
          keepPortfolioProgram: splitKeepHierarchy,
        }),
      });
      const data = await res.json();
      if (!res.ok) { onFeedback({ type: "err", text: data.error ?? "拆分项目失败" }); return; }
      let nextDeps: TaskDependencyDTO[] | undefined;
      const depRes = await fetch(`/api/v1/projects/${project.id}/dependencies`);
      if (depRes.ok) {
        const depData = await depRes.json();
        nextDeps = depData.dependencies as TaskDependencyDTO[];
      }
      onProjectSplit({
        tasks: data.tasks, projectProgress: data.projectProgress,
        newProject: data.newProject as ProjectDTO,
        movedTaskCount: data.movedTaskCount,
        preservedTimesheetCount: data.preservedTimesheetCount,
        dependencies: nextDeps,
      });
      onCloseSplitModal();
    } finally { setSplitting(false); }
  };

  return (
    <>
      <ProjectClosureDialog
        open={closureDialogOpen}
        project={project}
        tasks={tasks}
        raidItems={raidItems}
        onClose={onCloseClosureDialog}
        onCompleted={onProjectCompleted}
      />
      <ProjectReopenDialog
        open={reopenDialogOpen}
        project={project}
        onClose={onCloseReopenDialog}
        onReopened={onProjectReopened}
      />
      <BaselineSaveDialog
        open={baselineModalOpen}
        projectId={project.id}
        tasks={tasks}
        baselines={baselines}
        raidItems={raidItems}
        currentBac={currentBac}
        canManagePortfolio={canManagePortfolio}
        isPersonal={isPersonal}
        onClose={onCloseBaselineModal}
        onSaved={onBaselineSaved}
      />
      <AiWbsDialog
        open={aiWbsOpen} onClose={onCloseAiWbs} projectId={project.id} projectName={project.name}
        projectDescription={project.description} projectStartDate={project.startDate} tasks={tasks}
        onImported={onApplyServerTaskResult}
      />
      <TaskCreateDialog
        open={createOpen}
        projectId={project.id}
        tasks={tasks}
        members={members}
        currentUserId={currentUserId}
        createParentId={createParentId}
        onClose={onCloseCreateModal}
        onApplyServerTaskResult={onApplyServerTaskResult}
        onFeedback={onFeedback}
      />
      <Dialog
        open={resumeModalOpen}
        onClose={onCloseResumeModal}
        title="恢复项目并顺延未完成排期"
        description="项目从暂停（ON_HOLD）恢复为进行中（ACTIVE），可选择将所有未完成且非父级汇总的 WBS 节点整体后移"
      >
        <form onSubmit={handleConfirmResume} className="space-y-4">
          <div className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
            {project.pausedAt
              ? `记录暂停日期：${project.pausedAt.slice(0, 10)}，系统已按自然日间隔预填建议顺延天数。`
              : "未记录暂停时间戳，可手动输入需要顺延的自然天数。"}
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-[var(--foreground)]">
            <input type="checkbox" checked={resumeShiftEnabled} onChange={(e) => setResumeShiftEnabled(e.target.checked)} className="rounded border-[var(--border-strong)]" />
            一键批量顺延未完成任务排期（自动跳过已完成任务并重算父级包络）
          </label>
          {resumeShiftEnabled ? (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">顺延天数（自然日）</label>
              <Input type="number" min={0} max={365} step={1} value={resumeShiftDays} onChange={(e) => setResumeShiftDays(e.target.value)} required />
            </div>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={onCloseResumeModal}>取消</Button>
            <Button type="submit" disabled={resuming}>{resuming ? "恢复中…" : "确认恢复项目"}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(splitTarget)}
        onClose={onCloseSplitModal}
        title={splitTarget ? `拆分为独立项目 · ${splitTarget.wbsCode}` : "拆分为独立项目"}
        description="将该 WBS 节点及其全部子孙节点、关联交付物迁出为新项目"
      >
        <form onSubmit={handleConfirmSplit} className="space-y-4">
          <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3.5 py-2.5 text-xs text-[var(--status-info)]">
            历史工时（TimesheetEntry）将保留在原项目中并解绑 taskId，确保原项目历史 AC 与财务核算不被篡改。跨边界的依赖关系将自动转为项目群内跨项目依赖（若同属一个项目群）。
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">新项目名称</label>
            <Input value={splitName} onChange={(e) => setSplitName(e.target.value)} placeholder="例如：风控引擎独立专项" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">项目编码（可选，留空自动生成）</label>
              <Input value={splitCode} onChange={(e) => setSplitCode(e.target.value)} placeholder="例如：PRJ-SPLIT-01" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">项目经理</label>
              <Select value={splitOwnerId} onChange={(e) => setSplitOwnerId(e.target.value)}>
                <option value="">待指派</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}
              </Select>
            </div>
          </div>
          {project.portfolioId || project.programId ? (
            <label className="flex items-center gap-2 text-xs text-[var(--foreground)]">
              <input type="checkbox" checked={splitKeepHierarchy} onChange={(e) => setSplitKeepHierarchy(e.target.checked)} className="rounded border-[var(--border-strong)]" />
              保留原项目所属组合与项目群归属（推荐，可维持跨项目依赖可见性）
            </label>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={onCloseSplitModal}>取消</Button>
            <Button type="submit" disabled={splitting}>{splitting ? "拆分中…" : "确认拆分"}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}