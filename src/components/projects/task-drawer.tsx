"use client";

import * as React from "react";
import { format } from "date-fns";
import { Link2, Plus, Trash2 } from "lucide-react";
import {
  DEPENDENCY_TYPE_LABELS,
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
  members: MemberDTO[];
  canEdit: boolean;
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
  return format(new Date(iso), "yyyy-MM-dd");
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
  members,
  canEdit,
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
  const [saving, setSaving] = React.useState(false);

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
          ? "父级节点进度与阶段时间范围由子任务自动汇总"
          : "修改后自动同步 WBS 树表、看板、甘特图与关键路径"
      }
    >
      {task ? (
        <div className="space-y-6">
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
                <label className="text-xs font-medium text-[var(--foreground)]">状态</label>
                <Select
                  value={status}
                  onChange={(e) => {
                    const next = e.target.value as TaskStatus;
                    setStatus(next);
                    if (!hasChildren) {
                      if (next === "DONE") setProgress(100);
                      if (next === "TODO") setProgress(0);
                    }
                  }}
                  disabled={!canEdit}
                >
                  <option value="TODO">待处理</option>
                  <option value="IN_PROGRESS">进行中</option>
                  <option value="IN_REVIEW">评审中</option>
                  <option value="DONE">已完成</option>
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
                  disabled={!canEdit}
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

            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-slate-50/70 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--foreground)]">完成进度</span>
                <span className="font-semibold tabular-nums text-[var(--primary)]">{progress}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                disabled={!canEdit || hasChildren}
                className="w-full accent-[var(--primary)]"
              />
              {hasChildren ? (
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  当前节点包含子任务，进度按子任务预估工时自动加权汇总。
                </p>
              ) : null}
            </div>

            {canEdit ? (
              <div className="flex items-center justify-between border-t border-[var(--border)] pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-rose-600 hover:bg-rose-50"
                  onClick={async () => {
                    await onDelete(task.id);
                    onClose();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除节点
                </Button>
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
                  return (
                    <div
                      key={dep.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-slate-50/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[var(--foreground)]">
                          {pred ? `${pred.wbsCode} · ${pred.title}` : dep.predecessorId}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                          {dep.type} · {dep.lagDays >= 0 ? `延后 +${dep.lagDays}天` : `提前 ${dep.lagDays}天`}
                        </div>
                      </div>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => onDeleteDependency(dep.id)}
                          className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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

            {canEdit && availablePredecessors.length > 0 ? (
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
                  {availablePredecessors.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.wbsCode} · {opt.title}
                    </option>
                  ))}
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
                  <div className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700">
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
