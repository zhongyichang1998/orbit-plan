"use client";

import * as React from "react";
import { format } from "date-fns";
import { Trash2 } from "lucide-react";
import type {
  MemberDTO,
  Priority,
  TaskStatus,
  TaskType,
  WbsTaskDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface TaskDrawerProps {
  task: WbsTaskDTO | null;
  allTasks: WbsTaskDTO[];
  members: MemberDTO[];
  canEdit: boolean;
  onClose: () => void;
  onSave: (taskId: string, payload: Record<string, unknown>) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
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
  members,
  canEdit,
  onClose,
  onSave,
  onDelete,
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
  }, [task]);

  const forbiddenParents = React.useMemo(() => {
    if (!task) return new Set<string>();
    return collectDescendantIds(allTasks, task.id);
  }, [task, allTasks]);

  const hasChildren = React.useMemo(() => {
    if (!task) return false;
    return allTasks.some((t) => t.parentId === task.id);
  }, [task, allTasks]);

  const parentOptions = allTasks.filter((t) => !forbiddenParents.has(t.id));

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

  return (
    <Drawer
      open={Boolean(task)}
      onClose={onClose}
      title={task ? `WBS ${task.wbsCode} · ${task.title}` : ""}
      subtitle={
        hasChildren
          ? "父级节点进度与阶段时间范围由子任务自动汇总"
          : "修改后自动同步 WBS 树表、看板与甘特图"
      }
    >
      {task ? (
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
      ) : null}
    </Drawer>
  );
}
