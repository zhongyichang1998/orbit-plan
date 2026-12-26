"use client";

import * as React from "react";
import { format } from "date-fns";
import type {
  MemberDTO,
  Priority,
  ProjectBaselineDTO,
  ProjectDTO,
  TaskDependencyDTO,
  TaskType,
  WbsTaskDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface ProjectWorkspaceDialogsProps {
  project: ProjectDTO;
  tasks: WbsTaskDTO[];
  members: MemberDTO[];
  currentUserId: string;
  baselinesCount: number;
  baselineModalOpen: boolean;
  onCloseBaselineModal: () => void;
  onBaselineSaved: (baselines: ProjectBaselineDTO[], selectedId: string) => void;
  createOpen: boolean;
  createParentId: string;
  onCloseCreateModal: () => void;
  resumeModalOpen: boolean;
  resumeSuggestedDays: number;
  onCloseResumeModal: () => void;
  onProjectResumed: (
    project: ProjectDTO,
    tasks: WbsTaskDTO[] | undefined,
    shiftEnabled: boolean,
    shiftedTaskCount: number,
    shiftDays: number | undefined
  ) => void;
  splitTarget: WbsTaskDTO | null;
  onCloseSplitModal: () => void;
  onProjectSplit: (data: {
    tasks?: WbsTaskDTO[];
    projectProgress?: number;
    newProject: ProjectDTO;
    movedTaskCount: number;
    preservedTimesheetCount: number;
    dependencies?: TaskDependencyDTO[];
  }) => void;
  onApplyServerTaskResult: (data: { tasks?: WbsTaskDTO[]; projectProgress?: number }) => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

export function ProjectWorkspaceDialogs({
  project,
  tasks,
  members,
  currentUserId,
  baselinesCount,
  baselineModalOpen,
  onCloseBaselineModal,
  onBaselineSaved,
  createOpen,
  createParentId,
  onCloseCreateModal,
  resumeModalOpen,
  resumeSuggestedDays,
  onCloseResumeModal,
  onProjectResumed,
  splitTarget,
  onCloseSplitModal,
  onProjectSplit,
  onApplyServerTaskResult,
  onFeedback,
}: ProjectWorkspaceDialogsProps) {
  // Save Baseline state
  const [baselineName, setBaselineName] = React.useState("");
  const [baselineDesc, setBaselineDesc] = React.useState("");
  const [savingBaseline, setSavingBaseline] = React.useState(false);

  // Create Task state
  const [newParentId, setNewParentId] = React.useState("");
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

  // Resume ON_HOLD state
  const [resumeShiftEnabled, setResumeShiftEnabled] = React.useState(true);
  const [resumeShiftDays, setResumeShiftDays] = React.useState("0");
  const [resuming, setResuming] = React.useState(false);

  // Split WBS state
  const [splitName, setSplitName] = React.useState("");
  const [splitCode, setSplitCode] = React.useState("");
  const [splitOwnerId, setSplitOwnerId] = React.useState("");
  const [splitKeepHierarchy, setSplitKeepHierarchy] = React.useState(true);
  const [splitting, setSplitting] = React.useState(false);

  React.useEffect(() => {
    if (!baselineModalOpen) return;
    setBaselineName(`V${baselinesCount + 1}.0 计划基线`);
    setBaselineDesc("");
  }, [baselineModalOpen, baselinesCount]);

  React.useEffect(() => {
    if (!createOpen) return;
    setNewParentId(createParentId);
    setNewTitle("");
    setNewDesc("");
    setNewType(createParentId ? "TASK" : "PHASE");
    setNewPriority("MEDIUM");
    setNewAssigneeId(currentUserId);
    setNewStart(format(new Date(), "yyyy-MM-dd"));
    setNewEnd(format(new Date(Date.now() + 86400000 * 5), "yyyy-MM-dd"));
    setNewHours("16");
  }, [createOpen, createParentId, currentUserId]);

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

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBaseline(true);
    onFeedback(null);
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
        onFeedback({ type: "err", text: data.error ?? "保存基线失败" });
        return;
      }
      const nextBaselines = data.baselines as ProjectBaselineDTO[];
      onBaselineSaved(nextBaselines, (data.baseline as ProjectBaselineDTO).id);
      onCloseBaselineModal();
      setBaselineName("");
      setBaselineDesc("");
    } finally {
      setSavingBaseline(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    onFeedback(null);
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
        onFeedback({ type: "err", text: data.error ?? "创建任务失败" });
        return;
      }
      onApplyServerTaskResult(data);
      onCloseCreateModal();
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmResume = async (e: React.FormEvent) => {
    e.preventDefault();
    setResuming(true);
    onFeedback(null);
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
        onFeedback({ type: "err", text: data.error ?? "恢复项目失败" });
        return;
      }
      onProjectResumed(
        data.project as ProjectDTO,
        Array.isArray(data.tasks) ? (data.tasks as WbsTaskDTO[]) : undefined,
        resumeShiftEnabled,
        data.shiftedTaskCount ?? 0,
        data.shiftDays
      );
      onCloseResumeModal();
    } finally {
      setResuming(false);
    }
  };

  const handleConfirmSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!splitTarget) return;
    setSplitting(true);
    onFeedback(null);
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
        onFeedback({ type: "err", text: data.error ?? "拆分项目失败" });
        return;
      }
      let nextDeps: TaskDependencyDTO[] | undefined;
      const depRes = await fetch(`/api/v1/projects/${project.id}/dependencies`);
      if (depRes.ok) {
        const depData = await depRes.json();
        nextDeps = depData.dependencies as TaskDependencyDTO[];
      }
      onProjectSplit({
        tasks: data.tasks,
        projectProgress: data.projectProgress,
        newProject: data.newProject as ProjectDTO,
        movedTaskCount: data.movedTaskCount,
        preservedTimesheetCount: data.preservedTimesheetCount,
        dependencies: nextDeps,
      });
      onCloseSplitModal();
    } finally {
      setSplitting(false);
    }
  };

  return (
    <>
      {/* Save Baseline Dialog */}
      <Dialog
        open={baselineModalOpen}
        onClose={onCloseBaselineModal}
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
            <Button type="button" variant="outline" onClick={onCloseBaselineModal}>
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
        onClose={onCloseCreateModal}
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
              <Select value={newType} onChange={(e) => setNewType(e.target.value as TaskType)}>
                <option value="PHASE">阶段（PHASE）</option>
                <option value="TASK">任务（TASK）</option>
                <option value="MILESTONE">里程碑（MILESTONE）</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">父级节点</label>
              <Select value={newParentId} onChange={(e) => setNewParentId(e.target.value)}>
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
              <Select value={newAssigneeId} onChange={(e) => setNewAssigneeId(e.target.value)}>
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
              <Input type="date" value={newStart} onChange={(e) => setNewStart(e.target.value)} />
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
            <Button type="button" variant="outline" onClick={onCloseCreateModal}>
              取消
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "创建中…" : "确认创建"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Resume ON_HOLD Bulk-Shift Dialog */}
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
            <input
              type="checkbox"
              checked={resumeShiftEnabled}
              onChange={(e) => setResumeShiftEnabled(e.target.checked)}
              className="rounded border-[var(--border-strong)]"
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
            <Button type="button" variant="outline" onClick={onCloseResumeModal}>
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
        onClose={onCloseSplitModal}
        title={splitTarget ? `拆分为独立项目 · ${splitTarget.wbsCode}` : "拆分为独立项目"}
        description="将该 WBS 节点及其全部子孙节点、关联交付物迁出为新项目"
      >
        <form onSubmit={handleConfirmSplit} className="space-y-4">
          <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3.5 py-2.5 text-xs text-[var(--status-info)]">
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
              <Select value={splitOwnerId} onChange={(e) => setSplitOwnerId(e.target.value)}>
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
                className="rounded border-[var(--border-strong)]"
              />
              保留原项目所属组合与项目群归属（推荐，可维持跨项目依赖可见性）
            </label>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={onCloseSplitModal}>
              取消
            </Button>
            <Button type="submit" disabled={splitting}>
              {splitting ? "拆分中…" : "确认拆分"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
