"use client";

import * as React from "react";
import Link from "next/link";
import { formatUtcDateKey } from "@/lib/date-key";
import { Clock, Link2, Plus, Split, Trash2 } from "lucide-react";
import {
  DEPENDENCY_TYPE_LABELS,
  TASK_STATUS_LABELS,
  type CrossProjectTaskRefDTO,
  type DependencyType,
  type MemberDTO,
  type Priority,
  type TaskDependencyDTO,
  type TaskStatus,
  type TaskType,
  type WbsTaskDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface TaskDrawerProps {
  task: WbsTaskDTO | null;
  allTasks: WbsTaskDTO[];
  dependencies: TaskDependencyDTO[];
  programMilestones?: CrossProjectTaskRefDTO[];
  members: MemberDTO[];
  canEdit: boolean;
  canEditProject?: boolean;
  isPersonal?: boolean;
  onEffortLogged?: () => void;
  onRequestSplit?: (task: WbsTaskDTO) => void;
  onClose: () => void;
  onSave: (taskId: string, payload: Record<string, unknown>) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
  onAddDependency: (
    predecessorId: string,
    successorId: string,
    type: DependencyType,
    lagDays: number
  ) => Promise<string | null>;
  onDeleteDependency: (dependencyId: string) => Promise<void>;
}

function toDateInput(iso: string | null): string {
  if (!iso) return "";
  return formatUtcDateKey(iso);
}

function collectDescendantIds(tasks: WbsTaskDTO[], rootId: string): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of tasks) {
      if (t.parentId && result.has(t.parentId) && !result.has(t.id)) {
        result.add(t.id);
        changed = true;
      }
    }
  }
  return result;
}

export function TaskDrawer({
  task,
  allTasks,
  dependencies,
  programMilestones = [],
  members,
  canEdit,
  canEditProject = false,
  isPersonal = false,
  onEffortLogged,
  onRequestSplit,
  onClose,
  onSave,
  onDelete,
  onAddDependency,
  onDeleteDependency,
}: TaskDrawerProps) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState<TaskType>("TASK");
  const [parentId, setParentId] = React.useState("");
  const [status, setStatus] = React.useState<TaskStatus>("TODO");
  const [priority, setPriority] = React.useState<Priority>("MEDIUM");
  const [assigneeId, setAssigneeId] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [estimatedHours, setEstimatedHours] = React.useState("8");
  const [progress, setProgress] = React.useState(0);
  const [showManualProgress, setShowManualProgress] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Quick effort log state
  const [quickHours, setQuickHours] = React.useState("");
  const [quickBusy, setQuickBusy] = React.useState(false);
  const [quickFeedback, setQuickFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Dependency form state
  const [newPredId, setNewPredId] = React.useState("");
  const [newDepType, setNewDepType] = React.useState<DependencyType>("FS");
  const [newLagDays, setNewLagDays] = React.useState("0");
  const [depError, setDepError] = React.useState<string | null>(null);
  const [addingDep, setAddingDep] = React.useState(false);

  React.useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description ?? "");
    setType(task.type);
    setParentId(task.parentId ?? "");
    setStatus(task.status);
    setPriority(task.priority);
    setAssigneeId(task.assigneeId ?? "");
    setStartDate(toDateInput(task.startDate));
    setEndDate(toDateInput(task.endDate));
    setEstimatedHours(String(task.estimatedHours ?? 8));
    setProgress(task.progress);
    setShowManualProgress(false);
    setQuickHours("");
    setQuickFeedback(null);
    setNewPredId("");
    setNewDepType("FS");
    setNewLagDays("0");
    setDepError(null);
  }, [task]);

  const byId = React.useMemo(() => {
    const map = new Map<string, WbsTaskDTO>();
    for (const t of allTasks) map.set(t.id, t);
    return map;
  }, [allTasks]);

  const forbiddenParents = React.useMemo(() => {
    if (!task) return new Set<string>();
    return collectDescendantIds(allTasks, task.id);
  }, [task, allTasks]);

  const hasChildren = React.useMemo(() => {
    if (!task) return false;
    return allTasks.some((t) => t.parentId === task.id);
  }, [task, allTasks]);

  const parentOptions = allTasks.filter((t) => !forbiddenParents.has(t.id));

  const predecessorLinks = React.useMemo(() => {
    if (!task) return [];
    return dependencies.filter((d) => d.successorId === task.id);
  }, [task, dependencies]);

  const availablePredecessors = React.useMemo(() => {
    if (!task) return [];
    const existingPredIds = new Set(predecessorLinks.map((d) => d.predecessorId));
    return allTasks.filter((t) => t.id !== task.id && !existingPredIds.has(t.id));
  }, [task, allTasks, predecessorLinks]);

  const handleQuickLog = async (hours: number) => {
    if (!task || !canEdit || isPersonal) return;
    if (!Number.isFinite(hours) || hours < 0.5 || hours > 24) {
      setQuickFeedback({ type: "err", text: "请输入 0.5 ~ 24 小时" });
      return;
    }
    setQuickBusy(true);
    setQuickFeedback(null);
    try {
      const res = await fetch("/api/v1/timesheets/quick-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: task.projectId,
          taskId: task.id,
          hours,
          billable: true,
          costType: "OPEX",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuickFeedback({ type: "err", text: data.error ?? "记工时失败" });
        return;
      }
      setQuickHours("");
      setQuickFeedback({
        type: "ok",
        text: `已记 +${data.loggedHours}h 到 ${data.weekStart} 周草稿工时单`,
      });
      onEffortLogged?.();
    } catch {
      setQuickFeedback({ type: "err", text: "网络异常，请重试" });
    } finally {
      setQuickBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !canEdit) return;
    setSaving(true);
    try {
      const hours = Number.parseFloat(estimatedHours);
      await onSave(task.id, {
        title: title.trim(),
        description: description.trim() || null,
        type,
        parentId: parentId || null,
        status,
        priority,
        assigneeId: assigneeId || null,
        startDate: startDate ? `${startDate}T00:00:00.000Z` : null,
        endDate:
          type === "MILESTONE"
            ? startDate
              ? `${startDate}T00:00:00.000Z`
              : null
            : endDate
              ? `${endDate}T00:00:00.000Z`
              : null,
        estimatedHours: Number.isFinite(hours) && hours >= 0 ? hours : 8,
        progress: hasChildren ? undefined : progress,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleAddDep = async () => {
    if (!task || !newPredId) return;
    setDepError(null);
    setAddingDep(true);
    try {
      const lag = Number.parseInt(newLagDays, 10) || 0;
      const err = await onAddDependency(newPredId, task.id, newDepType, lag);
      if (err) {
        setDepError(err);
      } else {
        setNewPredId("");
        setNewLagDays("0");
      }
    } finally {
      setAddingDep(false);
    }
  };

  return (
    <Drawer
      open={Boolean(task)}
      onClose={onClose}
      title={task ? `WBS ${task.wbsCode} · ${task.title}` : ""}
      subtitle={
        hasChildren
          ? "父级节点进度、状态与时间范围由子任务自动汇总"
          : "修改后自动同步 WBS 树表、看板、甘特图与关键路径"
      }
    >
      {task ? (
        <div className="space-y-6">
          {canEdit && !isPersonal && task.type !== "PHASE" ? (
            <div className="space-y-2 rounded-lg border border-[var(--primary)]/20 bg-[var(--secondary)]/30 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--primary)]" />
                  快捷记工时（写入本周草稿单）
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[1, 2, 4].map((h) => (
                  <Button
                    key={h}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 bg-[var(--card-solid)] px-2.5 text-xs"
                    disabled={quickBusy}
                    onClick={() => void handleQuickLog(h)}
                  >
                    +{h}h
                  </Button>
                ))}
                <Input
                  type="number"
                  min={0.5}
                  max={24}
                  step={0.5}
                  value={quickHours}
                  onChange={(e) => setQuickHours(e.target.value)}
                  placeholder="自定义"
                  disabled={quickBusy}
                  className="h-7 w-20 bg-[var(--card-solid)] text-center text-xs tabular-nums"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={quickBusy || !quickHours.trim()}
                  onClick={() => void handleQuickLog(Number.parseFloat(quickHours))}
                >
                  记入
                </Button>
              </div>
              {quickFeedback ? (
                <p
                  className={
                    quickFeedback.type === "ok"
                      ? "text-[11px] text-[var(--status-success)]"
                      : "text-[11px] text-[var(--status-danger)]"
                  }
                >
                  {quickFeedback.text}
                </p>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">任务名称</label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!canEdit}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">描述与交付要求</label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!canEdit}
                placeholder="补充验收标准、关键依赖或交付物说明"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">节点类型</label>
                <Select
                  value={type}
                  onChange={(e) => setType(e.target.value as TaskType)}
                  disabled={!canEdit}
                >
                  <option value="PHASE">阶段（PHASE）</option>
                  <option value="TASK">任务（TASK）</option>
                  <option value="MILESTONE">里程碑（MILESTONE）</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">父级节点</label>
                <Select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  disabled={!canEdit}
                >
                  <option value="">（根级节点）</option>
                  {parentOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.wbsCode} · {opt.title}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">状态（驱动进度）</label>
                <Select
                  value={status}
                  onChange={(e) => {
                    const next = e.target.value as TaskStatus;
                    setStatus(next);
                    if (!hasChildren) {
                      if (next === "DONE") setProgress(100);
                      else if (next === "TODO") setProgress(0);
                      else if (next === "IN_PROGRESS" && (progress === 0 || progress === 100)) setProgress(50);
                      else if (next === "IN_REVIEW" && (progress < 80 || progress === 100)) setProgress(85);
                    }
                  }}
                  disabled={!canEdit || hasChildren}
                >
                  <option value="TODO">待处理（0%）</option>
                  <option value="IN_PROGRESS">进行中（50%）</option>
                  <option value="IN_REVIEW">评审中（85%）</option>
                  <option value="DONE">已完成（100%）</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">优先级</label>
                <Select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  disabled={!canEdit}
                >
                  <option value="URGENT">紧急</option>
                  <option value="HIGH">高</option>
                  <option value="MEDIUM">中</option>
                  <option value="LOW">低</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">负责人</label>
                <Select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  disabled={!canEdit}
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
                <label className="text-xs font-medium text-[var(--foreground)]">预估工时（小时）</label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={estimatedHours}
                  onChange={(e) => setEstimatedHours(e.target.value)}
                  disabled={!canEdit || hasChildren}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">
                  {type === "MILESTONE" ? "里程碑日期" : "计划开始"}
                </label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (type === "MILESTONE") setEndDate(e.target.value);
                  }}
                  disabled={!canEdit || (hasChildren && type === "PHASE")}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">计划结束</label>
                <Input
                  type="date"
                  value={type === "MILESTONE" ? startDate : endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  disabled={!canEdit || type === "MILESTONE" || (hasChildren && type === "PHASE")}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)] p-3">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[var(--foreground)]">完成进度</span>
                  <span className="rounded-full bg-[var(--card-solid)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] border border-[var(--border)]">
                    {TASK_STATUS_LABELS[status]} · {progress}%
                  </span>
                </div>
                {canEdit && !hasChildren ? (
                  <button
                    type="button"
                    onClick={() => setShowManualProgress((prev) => !prev)}
                    className="text-[11px] font-medium text-[var(--primary)] hover:underline"
                  >
                    {showManualProgress ? "收起微调" : "手动微调百分比"}
                  </button>
                ) : null}
              </div>
              {showManualProgress && canEdit && !hasChildren ? (
                <div className="space-y-1 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={progress}
                    onChange={(e) => {
                      const nextPct = Number(e.target.value);
                      setProgress(nextPct);
                      if (nextPct === 100) setStatus("DONE");
                      else if (nextPct === 0) setStatus("TODO");
                      else if (status === "TODO" || status === "DONE") setStatus("IN_PROGRESS");
                    }}
                    className="w-full accent-[var(--primary)]"
                  />
                  <p className="text-[10px] text-[var(--muted-foreground)]">
                    拉至 100% 自动设为「已完成」，拉至 0% 自动设为「待处理」。
                  </p>
                </div>
              ) : null}
              {hasChildren ? (
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  当前节点包含子任务，状态、工时与进度由子任务自动汇总收敛。
                </p>
              ) : null}
            </div>

            {canEdit ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                    onClick={async () => {
                      await onDelete(task.id);
                      onClose();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除节点
                  </Button>
                  {canEditProject && onRequestSplit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        onRequestSplit(task);
                        onClose();
                      }}
                    >
                      <Split className="h-3.5 w-3.5" />
                      拆分为独立项目
                    </Button>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={onClose}>
                    取消
                  </Button>
                  <Button type="submit" size="sm" disabled={saving}>
                    {saving ? "保存中…" : "保存"}
                  </Button>
                </div>
              </div>
            ) : null}
          </form>

          {/* Predecessor Dependencies Section */}
          <div className="space-y-3 border-t border-[var(--border)] pt-5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
              <Link2 className="h-3.5 w-3.5 text-[var(--primary)]" />
              前置依赖关系（{predecessorLinks.length}）
            </div>

            {predecessorLinks.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">暂未配置前置任务依赖</p>
            ) : (
              <div className="space-y-1.5">
                {predecessorLinks.map((dep) => {
                  const pred = byId.get(dep.predecessorId);
                  const crossPred = !pred ? dep.predecessorTask : null;
                  return (
                    <div
                      key={dep.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--muted)] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-[var(--foreground)]">
                          {crossPred ? (
                            <>
                              <Link
                                href={`/projects/${crossPred.projectId}`}
                                className="rounded bg-[var(--status-info-bg)] px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[var(--status-info)] hover:underline"
                              >
                                {crossPred.project.code}
                              </Link>
                              <span className="truncate">
                                {crossPred.wbsCode} · {crossPred.title}
                              </span>
                              <span className="rounded border border-[var(--border-strong)] bg-[var(--card-solid)] px-1 py-0.2 text-[10px] text-[var(--muted-foreground)]">
                                {TASK_STATUS_LABELS[crossPred.status]}
                              </span>
                            </>
                          ) : (
                            <span className="truncate">
                              {pred ? `${pred.wbsCode} · ${pred.title}` : dep.predecessorId}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                          {dep.type} · {dep.lagDays >= 0 ? `延后 +${dep.lagDays}天` : `提前 ${dep.lagDays}天`}
                          {dep.isCrossProject ? " · 跨项目里程碑依赖" : ""}
                        </div>
                      </div>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => onDeleteDependency(dep.id)}
                          className="shrink-0 rounded p-1 text-[var(--subtle-foreground)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                          title="移除依赖"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {canEdit && (availablePredecessors.length > 0 || programMilestones.length > 0) ? (
              <div className="space-y-2 rounded-lg border border-dashed border-[var(--border)] p-3">
                <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  添加前置任务
                </div>
                <Select
                  value={newPredId}
                  onChange={(e) => setNewPredId(e.target.value)}
                  className="h-8 text-xs"
                >
                  <option value="">选择前置任务…</option>
                  {availablePredecessors.length > 0 ? (
                    <optgroup label="本项目任务">
                      {availablePredecessors.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.wbsCode} · {opt.title}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {programMilestones.length > 0 ? (
                    <optgroup label="同项目群跨项目里程碑">
                      {programMilestones
                        .filter((ms) => !predecessorLinks.some((d) => d.predecessorId === ms.id))
                        .map((ms) => (
                          <option key={ms.id} value={ms.id}>
                            [{ms.project.code}] {ms.wbsCode} · {ms.title}
                          </option>
                        ))}
                    </optgroup>
                  ) : null}
                </Select>
                <div className="grid grid-cols-3 gap-2">
                  <Select
                    value={newDepType}
                    onChange={(e) => setNewDepType(e.target.value as DependencyType)}
                    className="col-span-2 h-8 text-xs"
                  >
                    {(Object.keys(DEPENDENCY_TYPE_LABELS) as DependencyType[]).map((dt) => (
                      <option key={dt} value={dt}>
                        {DEPENDENCY_TYPE_LABELS[dt]}
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    placeholder="滞后天"
                    value={newLagDays}
                    onChange={(e) => setNewLagDays(e.target.value)}
                    className="h-8 text-xs"
                    title="滞后天数（正数延后，负数提前）"
                  />
                </div>
                {depError ? (
                  <div className="rounded bg-[var(--status-danger-bg)] px-2 py-1 text-[11px] text-[var(--status-danger)]">
                    {depError}
                  </div>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  disabled={!newPredId || addingDep}
                  onClick={handleAddDep}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {addingDep ? "添加中…" : "绑定依赖"}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
