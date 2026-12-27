"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  Diamond,
  FolderOpen,
  Link2,
  Plus,
  X,
} from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  type BaselineTaskVarianceDTO,
  type CrossProjectRiskDTO,
  type TaskDependencyDTO,
  type TaskEffortMetricDTO,
  type TaskStatus,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";

interface WbsTreeViewProps {
  tasks: WbsTaskDTO[];
  dependencies: TaskDependencyDTO[];
  criticalTaskIds: Set<string>;
  showCriticalPath: boolean;
  baselineByTaskId: Record<string, BaselineTaskVarianceDTO> | null;
  effortByTaskId?: Record<string, TaskEffortMetricDTO> | null;
  crossProjectRisks?: CrossProjectRiskDTO[];
  showEffortColumn?: boolean;
  collapsedIds: Set<string>;
  canEdit: boolean;
  onToggleCollapse: (taskId: string) => void;
  onSelectTask: (task: WbsTaskDTO) => void;
  onQuickAddChild: (parentId: string) => void;
  onInlineCreateTask?: (
    parentId: string | null,
    title: string,
    estimatedHours: number
  ) => Promise<boolean>;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<void>;
}

export function WbsTreeView({
  tasks,
  dependencies,
  criticalTaskIds,
  showCriticalPath,
  baselineByTaskId,
  effortByTaskId = null,
  crossProjectRisks = [],
  showEffortColumn = false,
  collapsedIds,
  canEdit,
  onToggleCollapse,
  onSelectTask,
  onQuickAddChild,
  onInlineCreateTask,
  onUpdateStatus,
}: WbsTreeViewProps) {
  const [inlineParentId, setInlineParentId] = React.useState<string | null | undefined>(undefined);
  const [inlineTitle, setInlineTitle] = React.useState("");
  const [inlineHours, setInlineHours] = React.useState("8");
  const [inlineSaving, setInlineSaving] = React.useState(false);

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

  const openInlineRow = (parentId: string | null) => {
    setInlineParentId(parentId);
    setInlineTitle("");
    setInlineHours("8");
  };

  const closeInlineRow = () => {
    setInlineParentId(undefined);
    setInlineTitle("");
    setInlineHours("8");
  };

  const submitInlineCreate = async () => {
    if (!onInlineCreateTask || inlineParentId === undefined) return;
    const trimmed = inlineTitle.trim();
    if (!trimmed) return;
    const parsedHours = Number.parseFloat(inlineHours);
    const hours = Number.isFinite(parsedHours) && parsedHours >= 0 ? parsedHours : 8;
    setInlineSaving(true);
    try {
      const ok = await onInlineCreateTask(inlineParentId, trimmed, hours);
      if (ok) {
        setInlineTitle("");
      }
    } finally {
      setInlineSaving(false);
    }
  };

  const totalColSpan =
    8 + (showEffortColumn ? 1 : 0) + (baselineByTaskId ? 1 : 0);

  if (tasks.length === 0) {
    return (
      <div className="space-y-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)] p-10 text-center text-sm text-[var(--muted-foreground)]">
        <p>当前项目尚无 WBS 节点，点击右上角「新建阶段 / 任务」或直接输入标题快速创建。</p>
        {canEdit && onInlineCreateTask ? (
          <div className="mx-auto flex max-w-md items-center gap-2 pt-2">
            <Input
              value={inlineParentId === null ? inlineTitle : ""}
              onFocus={() => {
                if (inlineParentId !== null) openInlineRow(null);
              }}
              onChange={(e) => {
                if (inlineParentId !== null) setInlineParentId(null);
                setInlineTitle(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void submitInlineCreate();
                } else if (e.key === "Escape") {
                  closeInlineRow();
                }
              }}
              placeholder="输入任务标题，按回车立即创建…"
              className="h-9 text-xs"
            />
            <Button
              size="sm"
              className="h-9 shrink-0"
              disabled={inlineSaving || !inlineTitle.trim()}
              onClick={() => void submitInlineCreate()}
            >
              创建
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
      <table className="w-full min-w-[1080px] text-left text-sm">
        <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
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
            <th className="w-24 whitespace-nowrap px-3 py-3 text-right font-medium">操作</th>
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
            const showInlineChild = inlineParentId === task.id;

            return (
              <React.Fragment key={task.id}>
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
                    <div
                      className="flex items-center gap-1.5"
                      style={{ paddingLeft: `${depth * 20}px` }}
                    >
                      {hasChildren ? (
                        <button
                          type="button"
                          onClick={() => onToggleCollapse(task.id)}
                          className="rounded p-0.5 text-[var(--subtle-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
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
                              ? "fill-[var(--status-danger)] text-[var(--status-danger)]"
                              : "fill-[var(--status-warning)] text-[var(--status-warning)]"
                          )}
                        />
                      ) : (
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-[var(--subtle-foreground)]" />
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
                        <span className="shrink-0 rounded border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]">
                          关键
                        </span>
                      ) : null}

                      {(() => {
                        const taskRisks = crossProjectRisks.filter(
                          (r) => r.successorTaskId === task.id
                        );
                        if (taskRisks.length === 0) return null;
                        const blocked = taskRisks.find((r) => r.severity === "BLOCKED");
                        const warn = taskRisks.find((r) => r.severity === "WARNING");
                        const top = blocked ?? warn ?? taskRisks[0];
                        return (
                          <span
                            title={`${top.predecessorTask.project.code} ${top.predecessorTask.title}：${top.reason}`}
                            className={cn(
                              "shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium",
                              top.severity === "BLOCKED"
                                ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                : top.severity === "WARNING"
                                  ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                                  : "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]"
                            )}
                          >
                            {top.severity === "BLOCKED"
                              ? "上游阻塞"
                              : top.severity === "WARNING"
                                ? "上游预警"
                                : "跨项目"}
                          </span>
                        );
                      })()}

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
                    {canEdit && !hasChildren ? (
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
                          return <span className="text-[var(--border-strong)]">—</span>;
                        }
                        const overburn =
                          metric.estimatedHours > 0 &&
                          metric.totalLoggedHours > metric.estimatedHours;
                        return (
                          <span
                            className={cn(
                              overburn ? "font-medium text-[var(--status-danger)]" : "text-[var(--muted-foreground)]"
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
                        <span className="text-[var(--border-strong)]">—</span>
                      ) : variance.varianceStatus === "DELAYED" ? (
                        <span className="inline-flex whitespace-nowrap rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--status-danger)]">
                          +{variance.endVarianceDays}天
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
                      <button
                        type="button"
                        onClick={() => {
                          if (onInlineCreateTask) {
                            if (collapsedIds.has(task.id)) onToggleCollapse(task.id);
                            openInlineRow(task.id);
                          } else {
                            onQuickAddChild(task.id);
                          }
                        }}
                        title="行内快速新增子任务（回车连续创建）"
                        className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium text-[var(--primary)] opacity-80 transition-opacity hover:bg-[var(--secondary)] hover:opacity-100"
                      >
                        <Plus className="h-3 w-3 shrink-0" />
                        子项
                      </button>
                    ) : null}
                  </td>
                </tr>

                {showInlineChild ? (
                  <tr className="bg-[var(--secondary)]/25">
                    <td className="px-4 py-2 font-mono text-[11px] text-[var(--muted-foreground)]">
                      {task.wbsCode}.*
                    </td>
                    <td colSpan={totalColSpan - 1} className="px-3 py-2">
                      <div
                        className="flex flex-wrap items-center gap-2"
                        style={{ paddingLeft: `${(depth + 1) * 20}px` }}
                      >
                        <Input
                          autoFocus
                          value={inlineTitle}
                          disabled={inlineSaving}
                          onChange={(e) => setInlineTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void submitInlineCreate();
                            } else if (e.key === "Escape") {
                              closeInlineRow();
                            }
                          }}
                          placeholder={`在「${task.title}」下快速添加子任务，按回车创建…`}
                          className="h-8 min-w-[240px] flex-1 bg-[var(--card-solid)] text-xs"
                        />
                        <div className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                          <span>工时</span>
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            value={inlineHours}
                            disabled={inlineSaving}
                            onChange={(e) => setInlineHours(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void submitInlineCreate();
                              } else if (e.key === "Escape") {
                                closeInlineRow();
                              }
                            }}
                            className="h-8 w-16 bg-[var(--card-solid)] px-1.5 text-center text-xs tabular-nums"
                          />
                          <span>h</span>
                        </div>
                        <Button
                          size="sm"
                          className="h-8 px-2.5 text-xs"
                          disabled={inlineSaving || !inlineTitle.trim()}
                          onClick={() => void submitInlineCreate()}
                        >
                          <CornerDownLeft className="h-3 w-3" />
                          添加
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-[var(--muted-foreground)]"
                          onClick={closeInlineRow}
                          aria-label="取消快速创建"
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                        <button
                          type="button"
                          onClick={() => {
                            closeInlineRow();
                            onQuickAddChild(task.id);
                          }}
                          className="text-[11px] text-[var(--primary)] hover:underline"
                        >
                          完整弹窗
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </React.Fragment>
            );
          })}

          {canEdit && onInlineCreateTask ? (
            inlineParentId === null ? (
              <tr className="bg-[var(--secondary)]/20">
                <td className="px-4 py-2 font-mono text-[11px] text-[var(--muted-foreground)]">+</td>
                <td colSpan={totalColSpan - 1} className="px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      autoFocus
                      value={inlineTitle}
                      disabled={inlineSaving}
                      onChange={(e) => setInlineTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void submitInlineCreate();
                        } else if (e.key === "Escape") {
                          closeInlineRow();
                        }
                      }}
                      placeholder="输入根级任务标题，按回车连续创建，Esc 取消…"
                      className="h-8 min-w-[240px] flex-1 bg-[var(--card-solid)] text-xs"
                    />
                    <div className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                      <span>工时</span>
                      <Input
                        type="number"
                        min={0}
                        step={0.5}
                        value={inlineHours}
                        disabled={inlineSaving}
                        onChange={(e) => setInlineHours(e.target.value)}
                        className="h-8 w-16 bg-[var(--card-solid)] px-1.5 text-center text-xs tabular-nums"
                      />
                      <span>h</span>
                    </div>
                    <Button
                      size="sm"
                      className="h-8 px-2.5 text-xs"
                      disabled={inlineSaving || !inlineTitle.trim()}
                      onClick={() => void submitInlineCreate()}
                    >
                      <CornerDownLeft className="h-3 w-3" />
                      添加
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 text-[var(--muted-foreground)]"
                      onClick={closeInlineRow}
                      aria-label="取消快速创建"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ) : (
              <tr>
                <td colSpan={totalColSpan} className="px-4 py-2">
                  <button
                    type="button"
                    onClick={() => openInlineRow(null)}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--primary)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    快速添加任务（回车创建）
                  </button>
                </td>
              </tr>
            )
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
