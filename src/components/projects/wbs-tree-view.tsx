"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Diamond,
  FolderOpen,
  Plus,
} from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  TASK_STATUS_LABELS,
  type TaskStatus,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";

interface WbsTreeViewProps {
  tasks: WbsTaskDTO[];
  collapsedIds: Set<string>;
  canEdit: boolean;
  onToggleCollapse: (taskId: string) => void;
  onSelectTask: (task: WbsTaskDTO) => void;
  onQuickAddChild: (parentId: string) => void;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<void>;
}

export function WbsTreeView({
  tasks,
  collapsedIds,
  canEdit,
  onToggleCollapse,
  onSelectTask,
  onQuickAddChild,
  onUpdateStatus,
}: WbsTreeViewProps) {
  const parentSet = React.useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.parentId) set.add(t.parentId);
    }
    return set;
  }, [tasks]);

  const byId = React.useMemo(() => {
    const map = new Map<string, WbsTaskDTO>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const visibleTasks = React.useMemo(() => {
    return tasks.filter((task) => {
      let currentParent = task.parentId;
      while (currentParent) {
        if (collapsedIds.has(currentParent)) return false;
        currentParent = byId.get(currentParent)?.parentId ?? null;
      }
      return true;
    });
  }, [tasks, collapsedIds, byId]);

  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)] py-16 text-center text-sm text-[var(--muted-foreground)]">
        当前项目尚无 WBS 节点，点击右上角「新建阶段 / 任务」开始拆解工作结构。
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
      <table className="w-full min-w-[920px] text-left text-sm">
        <thead className="border-b border-[var(--border)] bg-slate-50/80 text-xs text-[var(--muted-foreground)]">
          <tr>
            <th className="w-20 px-4 py-3 font-medium">WBS</th>
            <th className="px-3 py-3 font-medium">任务名称与层级</th>
            <th className="w-28 px-3 py-3 font-medium">负责人</th>
            <th className="w-20 px-3 py-3 font-medium">优先级</th>
            <th className="w-32 px-3 py-3 font-medium">状态</th>
            <th className="w-36 px-3 py-3 font-medium">进度</th>
            <th className="w-40 px-3 py-3 font-medium">计划周期</th>
            <th className="w-20 px-3 py-3 text-right font-medium">操作</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {visibleTasks.map((task) => {
            const depth = Math.max(0, task.wbsCode.split(".").length - 1);
            const hasChildren = parentSet.has(task.id);
            const isCollapsed = collapsedIds.has(task.id);
            const isPhase = task.type === "PHASE";
            const isMilestone = task.type === "MILESTONE";

            return (
              <tr
                key={task.id}
                className={cn(
                  "group transition-colors hover:bg-slate-50/90",
                  isPhase && "bg-slate-50/50"
                )}
              >
                <td className="px-4 py-2.5 font-mono text-xs text-[var(--muted-foreground)]">
                  {task.wbsCode}
                </td>
                <td className="px-3 py-2.5">
                  <div
                    className="flex items-center gap-1.5"
                    style={{ paddingLeft: `${depth * 20}px` }}
                  >
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() => onToggleCollapse(task.id)}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                        aria-label={isCollapsed ? "展开子任务" : "折叠子任务"}
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : (
                      <span className="inline-block w-[18px] shrink-0" />
                    )}

                    {isPhase ? (
                      <FolderOpen className="h-4 w-4 shrink-0 text-indigo-600" />
                    ) : isMilestone ? (
                      <Diamond className="h-3.5 w-3.5 shrink-0 fill-amber-100 text-amber-600" />
                    ) : (
                      <CheckSquare className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectTask(task)}
                      className={cn(
                        "truncate text-left hover:text-[var(--primary)]",
                        isPhase ? "font-semibold text-[var(--foreground)]" : "text-[var(--foreground)]"
                      )}
                    >
                      {task.title}
                    </button>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-xs text-[var(--muted-foreground)]">
                  {task.assignee?.name.split("·")[0]?.trim() ?? "未指派"}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      PRIORITY_STYLES[task.priority]
                    )}
                  >
                    {PRIORITY_LABELS[task.priority]}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  {canEdit ? (
                    <Select
                      value={task.status}
                      onChange={(e) => onUpdateStatus(task.id, e.target.value as TaskStatus)}
                      className="h-7 w-24 text-xs"
                    >
                      <option value="TODO">待处理</option>
                      <option value="IN_PROGRESS">进行中</option>
                      <option value="IN_REVIEW">评审中</option>
                      <option value="DONE">已完成</option>
                    </Select>
                  ) : (
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {TASK_STATUS_LABELS[task.status]}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <Progress value={task.progress} className="w-20" />
                    <span className="w-8 text-xs font-medium tabular-nums text-[var(--foreground)]">
                      {task.progress}%
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-xs tabular-nums text-[var(--muted-foreground)]">
                  {task.startDate ? format(new Date(task.startDate), "MM/dd") : "—"}
                  {isMilestone
                    ? " (节点)"
                    : ` – ${task.endDate ? format(new Date(task.endDate), "MM/dd") : "—"}`}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => onQuickAddChild(task.id)}
                      title="新增子任务"
                      className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--primary)] opacity-80 transition-opacity hover:bg-[var(--secondary)] hover:opacity-100"
                    >
                      <Plus className="h-3 w-3" />
                      子项
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
