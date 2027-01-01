"use client";

import * as React from "react";
import { Diamond, Link2, Plus, Trash2 } from "lucide-react";
import {
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  type BaselineTaskVarianceDTO,
  type CrossProjectRiskDTO,
  type TaskEffortMetricDTO,
  type TaskStatus,
  type WbsTaskDTO,
} from "@/types/domain";
import type { WbsStructureOperation } from "@/lib/wbs-structure";
import { computeUtcOverdueDays, formatUtcDateKey } from "@/lib/date-key";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import {
  WbsInlineDateCell,
  WbsInlineHoursCell,
  WbsPriorityControl,
  WbsStructureControls,
  WbsTypeBadge,
} from "@/components/projects/wbs-row-controls";

export interface WbsRowProps {
  task: WbsTaskDTO;
  depth: number;
  hasChildren: boolean;
  isCollapsed: boolean;
  isCritical: boolean;
  predCount: number;
  variance?: BaselineTaskVarianceDTO;
  effortMetric?: TaskEffortMetricDTO;
  crossProjectRisks: CrossProjectRiskDTO[];
  showEffortColumn: boolean;
  showBaselineColumn: boolean;
  canEdit: boolean;
  structurePending?: boolean;
  onToggleCollapse: (taskId: string) => void;
  onSelectTask: (task: WbsTaskDTO) => void;
  onOpenInlineChild: (task: WbsTaskDTO) => void;
  onUpdateTask: (taskId: string, payload: Record<string, unknown>) => Promise<void>;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<void>;
  onStructure: (taskId: string, operation: WbsStructureOperation) => void;
  onDeleteTask: (taskId: string) => void;
}

export function WbsRow({
  task,
  depth,
  hasChildren,
  isCollapsed,
  isCritical,
  predCount,
  variance,
  effortMetric,
  crossProjectRisks,
  showEffortColumn,
  showBaselineColumn,
  canEdit,
  structurePending,
  onToggleCollapse,
  onSelectTask,
  onOpenInlineChild,
  onUpdateTask,
  onUpdateStatus,
  onStructure,
  onDeleteTask,
}: WbsRowProps) {
  const isPhase = task.type === "PHASE";
  const isMilestone = task.type === "MILESTONE";
  const [todayUtcKey, setTodayUtcKey] = React.useState<string | null>(null);
  React.useEffect(() => {
    setTodayUtcKey(formatUtcDateKey(new Date().toISOString()));
  }, []);
  const milestoneOverdueDays =
    isMilestone && task.status !== "DONE" && task.endDate && todayUtcKey
      ? computeUtcOverdueDays(task.endDate, todayUtcKey)
      : 0;
  const taskRisks = crossProjectRisks.filter((r) => r.successorTaskId === task.id);
  const topRisk = taskRisks.find((r) => r.severity === "BLOCKED") ??
    taskRisks.find((r) => r.severity === "WARNING") ??
    taskRisks[0];

  return (
    <tr
      className={cn(
        "group transition-colors hover:bg-[var(--muted)]",
        isPhase && "bg-[var(--muted)]"
      )}
    >
      <td className="px-4 py-2.5 font-mono text-xs text-[var(--muted-foreground)]">
        {task.wbsCode}
      </td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-1.5" style={{ paddingLeft: `${depth * 20}px` }}>
          {hasChildren ? (
            <button
              type="button"
              onClick={() => onToggleCollapse(task.id)}
              className="rounded p-0.5 text-[var(--subtle-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
              aria-label={isCollapsed ? "展开子任务" : "折叠子任务"}
            >
              <span className={cn("block transition-transform", isCollapsed ? "" : "rotate-90")}>
                ›
              </span>
            </button>
          ) : (
            <span className="inline-block w-[18px] shrink-0" />
          )}

          <WbsTypeBadge
            type={task.type}
            canEdit={canEdit}
            onChange={(nextType) => void onUpdateTask(task.id, { type: nextType })}
          />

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

          {milestoneOverdueDays > 0 ? (
            <span className="shrink-0 rounded border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]">
              已逾期
            </span>
          ) : null}

          {isCritical && !isPhase ? (
            <span className="shrink-0 rounded border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]">
              关键
            </span>
          ) : null}

          {topRisk ? (
            <span
              title={`${topRisk.predecessorTask.project.code} ${topRisk.predecessorTask.title}：${topRisk.reason}`}
              className={cn(
                "shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium",
                topRisk.severity === "BLOCKED"
                  ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                  : topRisk.severity === "WARNING"
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    : "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]"
              )}
            >
              {topRisk.severity === "BLOCKED"
                ? "上游阻塞"
                : topRisk.severity === "WARNING"
                  ? "上游预警"
                  : "跨项目"}
            </span>
          ) : null}

          {predCount > 0 ? (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[var(--muted)] px-1.5 py-0.5 text-[10px] text-[var(--muted-foreground)]"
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
        <WbsPriorityControl
          priority={task.priority}
          canEdit={canEdit}
          onChange={(priority) => void onUpdateTask(task.id, { priority })}
        />
      </td>
      <td className="px-3 py-2.5">
        {canEdit && !hasChildren ? (
          <Select
            value={task.status}
            onChange={(e) => void onUpdateStatus(task.id, e.target.value as TaskStatus)}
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
            title={hasChildren ? "父节点状态由子任务自动收敛" : undefined}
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
        <WbsInlineDateCell
          task={task}
          canEdit={canEdit}
          disabled={hasChildren}
          onSave={(taskId, startDate, endDate) =>
            void onUpdateTask(taskId, {
              startDate: startDate.toISOString(),
              endDate: endDate.toISOString(),
            })
          }
        />
      </td>
      {showEffortColumn ? (
        <td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums">
          <WbsInlineHoursCell
            estimatedHours={task.estimatedHours}
            loggedHours={effortMetric?.totalLoggedHours}
            canEdit={canEdit}
            disabled={hasChildren}
            onSave={(hours) => void onUpdateTask(task.id, { estimatedHours: hours })}
          />
        </td>
      ) : null}
      {showBaselineColumn ? (
        <td className="whitespace-nowrap px-3 py-2.5 text-xs">
          {!variance || variance.varianceStatus === "UNBASELINED" ? (
            <span className="text-[var(--border-strong)]">—</span>
          ) : variance.varianceStatus === "DELAYED" ? (
            <span className="inline-flex whitespace-nowrap rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--status-danger)]">
              {variance.endVarianceDays !== null && variance.endVarianceDays > 0
                ? `+${variance.endVarianceDays}天`
                : `进度 ${variance.progressVariance}%`}
            </span>
          ) : variance.varianceStatus === "AHEAD" ? (
            <span className="inline-flex whitespace-nowrap rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--status-success)]">
              {variance.endVarianceDays}天
            </span>
          ) : (
            <span className="text-[11px] text-[var(--muted-foreground)]">按期</span>
          )}
        </td>
      ) : null}
      <td className="whitespace-nowrap px-3 py-2.5 text-right">
        {canEdit ? (
          <div className="inline-flex items-center gap-0.5">
            <WbsStructureControls
              disabled={structurePending}
              onOperation={(operation) => onStructure(task.id, operation)}
            />
            {!isMilestone ? (
              <button
                type="button"
                onClick={() => onOpenInlineChild(task)}
                title="行内快速新增子任务（回车连续创建）"
                className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-medium text-[var(--primary)] opacity-80 transition-opacity hover:bg-[var(--secondary)] hover:opacity-100"
              >
                <Plus className="h-3 w-3 shrink-0" />
                子项
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`确定删除节点「${task.title}」及其子任务吗？`)) {
                  onDeleteTask(task.id);
                }
              }}
              title="删除节点"
              aria-label="删除节点"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--muted-foreground)] transition-colors hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ) : isMilestone ? (
          <Diamond className="ml-auto h-3.5 w-3.5 text-[var(--status-warning)]" />
        ) : null}
      </td>
    </tr>
  );
}