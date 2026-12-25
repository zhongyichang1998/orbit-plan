"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Diamond,
  FolderOpen,
  Link2,
  Plus,
} from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  type BaselineTaskVarianceDTO,
  type TaskDependencyDTO,
  type TaskEffortMetricDTO,
  type TaskStatus,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";

interface WbsTreeViewProps {
  tasks: WbsTaskDTO[];
  dependencies: TaskDependencyDTO[];
  criticalTaskIds: Set<string>;
  showCriticalPath: boolean;
  baselineByTaskId: Record<string, BaselineTaskVarianceDTO> | null;
  effortByTaskId?: Record<string, TaskEffortMetricDTO> | null;
  showEffortColumn?: boolean;
  collapsedIds: Set<string>;
  canEdit: boolean;
  onToggleCollapse: (taskId: string) => void;
  onSelectTask: (task: WbsTaskDTO) => void;
  onQuickAddChild: (parentId: string) => void;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<void>;
}

export function WbsTreeView({
  tasks,
  dependencies,
  criticalTaskIds,
  showCriticalPath,
  baselineByTaskId,
  effortByTaskId = null,
  showEffortColumn = false,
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

  const predCountMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const d of dependencies) {
      map.set(d.successorId, (map.get(d.successorId) ?? 0) + 1);
    }
    return map;
  }, [dependencies]);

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
      <table className="w-full min-w-[1080px] text-left text-sm">
        <thead className="border-b border-[var(--border)] bg-slate-50/80 text-xs text-[var(--muted-foreground)]">
          <tr>
            <th className="w-16 whitespace-nowrap px-4 py-3 font-medium">WBS</th>
            <th className="min-w-[240px] whitespace-nowrap px-3 py-3 font-medium">任务名称与层级</th>
            <th className="w-20 whitespace-nowrap px-3 py-3 font-medium">负责人</th>
            <th className="w-20 whitespace-nowrap px-3 py-3 font-medium">优先级</th>
            <th className="w-28 whitespace-nowrap px-3 py-3 font-medium">状态</th>
            <th className="w-32 whitespace-nowrap px-3 py-3 font-medium">进度</th>
            <th className="w-32 whitespace-nowrap px-3 py-3 font-medium">计划周期</th>
            {showEffortColumn ? (
              <th className="w-24 whitespace-nowrap px-3 py-3 font-medium">工时(实/计)</th>
            ) : null}
            {baselineByTaskId ? (
              <th className="w-24 whitespace-nowrap px-3 py-3 font-medium">基线偏差</th>
            ) : null}
            <th className="w-20 whitespace-nowrap px-3 py-3 text-right font-medium">操作</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {visibleTasks.map((task) => {
            const depth = Math.max(0, task.wbsCode.split(".").length - 1);
            const hasChildren = parentSet.has(task.id);
            const isCollapsed = collapsedIds.has(task.id);
            const isPhase = task.type === "PHASE";
            const isMilestone = task.type === "MILESTONE";
            const isCritical = showCriticalPath && criticalTaskIds.has(task.id);
            const predCount = predCountMap.get(task.id) ?? 0;
            const variance = baselineByTaskId?.[task.id];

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
                      <FolderOpen className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                    ) : isMilestone ? (
                      <Diamond
                        className={cn(
                          "h-3.5 w-3.5 shrink-0",
                          isCritical
                            ? "fill-rose-100 text-rose-600"
                            : "fill-amber-100 text-amber-600"
                        )}
                      />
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

                    {isCritical && !isPhase ? (
                      <span className="shrink-0 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                        关键
                      </span>
                    ) : null}

                    {predCount > 0 ? (
                      <span
                        className="inline-flex shrink-0 items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500"
                        title={`关联 ${predCount} 项前置依赖`}
                      >
                        <Link2 className="h-2.5 w-2.5" />
                        {predCount}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-xs text-[var(--muted-foreground)]">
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
                      className={cn(
                        "h-7 w-[92px] rounded-full px-2.5 py-0 text-[11px] font-medium",
                        TASK_STATUS_STYLES[task.status]
                      )}
                    >
                      <option value="TODO">待处理</option>
                      <option value="IN_PROGRESS">进行中</option>
                      <option value="IN_REVIEW">评审中</option>
                      <option value="DONE">已完成</option>
                    </Select>
                  ) : (
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        TASK_STATUS_STYLES[task.status]
                      )}
                    >
                      {TASK_STATUS_LABELS[task.status]}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <Progress value={task.progress} className="w-16" />
                    <span className="w-8 text-xs font-medium tabular-nums text-[var(--foreground)]">
                      {task.progress}%
                    </span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-[var(--muted-foreground)]">
                  {task.startDate ? format(new Date(task.startDate), "MM/dd") : "—"}
                  {isMilestone
                    ? " (节点)"
                    : ` – ${task.endDate ? format(new Date(task.endDate), "MM/dd") : "—"}`}
                </td>
                {showEffortColumn ? (
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums">
                    {(() => {
                      const metric = effortByTaskId?.[task.id];
                      if (!metric || (metric.totalLoggedHours === 0 && metric.estimatedHours === 0)) {
                        return <span className="text-slate-300">—</span>;
                      }
                      const overburn =
                        metric.estimatedHours > 0 &&
                        metric.totalLoggedHours > metric.estimatedHours;
                      return (
                        <span
                          className={cn(
                            overburn ? "font-medium text-rose-600" : "text-slate-600"
                          )}
                          title={`已批 ${metric.approvedHours}h / 待批或草稿 ${metric.pendingHours}h / 计划 ${metric.estimatedHours}h`}
                        >
                          {metric.totalLoggedHours}h/{metric.estimatedHours}h
                        </span>
                      );
                    })()}
                  </td>
                ) : null}
                {baselineByTaskId ? (
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                    {!variance || variance.varianceStatus === "UNBASELINED" ? (
                      <span className="text-slate-300">—</span>
                    ) : variance.varianceStatus === "DELAYED" ? (
                      <span className="inline-flex whitespace-nowrap rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-rose-700">
                        +{variance.endVarianceDays}天
                      </span>
                    ) : variance.varianceStatus === "AHEAD" ? (
                      <span className="inline-flex whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-emerald-700">
                        {variance.endVarianceDays}天
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500">按期</span>
                    )}
                  </td>
                ) : null}
                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => onQuickAddChild(task.id)}
                      title="新增子任务"
                      className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium text-[var(--primary)] opacity-80 transition-opacity hover:bg-[var(--secondary)] hover:opacity-100"
                    >
                      <Plus className="h-3 w-3 shrink-0" />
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
