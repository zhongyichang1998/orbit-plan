"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import type {
  BaselineTaskVarianceDTO,
  CrossProjectRiskDTO,
  TaskDependencyDTO,
  TaskEffortMetricDTO,
  TaskStatus,
  WbsTaskDTO,
} from "@/types/domain";
import type { WbsStructureOperation } from "@/lib/wbs-structure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WbsRow } from "@/components/projects/wbs-row";
import { WbsInlineCreateFields, WbsTreeToolbar } from "@/components/projects/wbs-tree-chrome";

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
  onUpdateTask?: (taskId: string, payload: Record<string, unknown>) => Promise<void>;
  onStructure?: (taskId: string, operation: WbsStructureOperation) => Promise<void> | void;
  onDeleteTask?: (taskId: string) => Promise<void> | void;
  onOpenTemplateImport?: () => void;
  onOpenAiWbs?: () => void;
}

interface SavingRow {
  id: string;
  parentId: string | null;
  title: string;
  estimatedHours: number;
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
  onUpdateTask,
  onStructure,
  onDeleteTask,
  onOpenTemplateImport,
  onOpenAiWbs,
}: WbsTreeViewProps) {
  const [inlineParentId, setInlineParentId] = React.useState<string | null | undefined>(undefined);
  const [inlineTitle, setInlineTitle] = React.useState("");
  const [inlineHours, setInlineHours] = React.useState("8");
  const [savingRows, setSavingRows] = React.useState<SavingRow[]>([]);
  const [pendingStructureId, setPendingStructureId] = React.useState<string | null>(null);

  const parentSet = React.useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) if (t.parentId) set.add(t.parentId);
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
    const parentId = inlineParentId;
    const tempId = `saving-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setSavingRows((prev) => [...prev, { id: tempId, parentId, title: trimmed, estimatedHours: hours }]);
    setInlineTitle("");
    try {
      await onInlineCreateTask(parentId, trimmed, hours);
    } finally {
      setSavingRows((prev) => prev.filter((row) => row.id !== tempId));
    }
  };

  const handleStructure = async (taskId: string, operation: WbsStructureOperation) => {
    if (!onStructure) return;
    setPendingStructureId(taskId);
    try {
      await onStructure(taskId, operation);
    } finally {
      setPendingStructureId((prev) => (prev === taskId ? null : prev));
    }
  };

  const totalColSpan = 8 + (showEffortColumn ? 1 : 0) + (baselineByTaskId ? 1 : 0);
  const updateTask = onUpdateTask ?? (async () => {});
  const deleteTask = onDeleteTask ?? (() => {});
  const structureMove = onStructure ? handleStructure : async () => {};

  if (tasks.length === 0) {
    return (
      <div className="space-y-3">
        <WbsTreeToolbar canEdit={canEdit} onOpenTemplateImport={onOpenTemplateImport} onOpenAiWbs={onOpenAiWbs} />
        <div className="space-y-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)] p-10 text-center text-sm text-[var(--muted-foreground)]">
          <p>当前项目尚无 WBS 节点，可导入计划模板，或直接输入标题快速创建。</p>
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
                  } else if (e.key === "Escape") closeInlineRow();
                }}
                placeholder="输入任务标题，按回车立即创建…"
                className="h-9 text-xs"
              />
              <Button
                size="sm"
                className="h-9 shrink-0"
                disabled={!inlineTitle.trim()}
                onClick={() => void submitInlineCreate()}
              >
                创建
              </Button>
            </div>
          ) : null}
          {savingRows.map((row) => (
            <div key={row.id} className="mx-auto flex max-w-md items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--primary)]" />
              保存中：{row.title}（{row.estimatedHours}h）
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <WbsTreeToolbar canEdit={canEdit} onOpenTemplateImport={onOpenTemplateImport} onOpenAiWbs={onOpenAiWbs} />
      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        <table className="w-full min-w-[1120px] text-left text-sm">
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
              <th className="w-36 whitespace-nowrap px-3 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {visibleTasks.map((task) => {
              const depth = Math.max(0, task.wbsCode.split(".").length - 1);
              const showInlineChild = inlineParentId === task.id;
              return (
                <React.Fragment key={task.id}>
                  <WbsRow
                    task={task}
                    depth={depth}
                    hasChildren={parentSet.has(task.id)}
                    isCollapsed={collapsedIds.has(task.id)}
                    isCritical={showCriticalPath && criticalTaskIds.has(task.id)}
                    predCount={predCountMap.get(task.id) ?? 0}
                    variance={baselineByTaskId?.[task.id]}
                    effortMetric={effortByTaskId?.[task.id]}
                    crossProjectRisks={crossProjectRisks}
                    showEffortColumn={showEffortColumn}
                    showBaselineColumn={Boolean(baselineByTaskId)}
                    canEdit={canEdit}
                    structurePending={pendingStructureId === task.id}
                    onToggleCollapse={onToggleCollapse}
                    onSelectTask={onSelectTask}
                    onOpenInlineChild={(t) => {
                      if (onInlineCreateTask) {
                        if (collapsedIds.has(t.id)) onToggleCollapse(t.id);
                        openInlineRow(t.id);
                      } else {
                        onQuickAddChild(t.id);
                      }
                    }}
                    onUpdateTask={updateTask}
                    onUpdateStatus={onUpdateStatus}
                    onStructure={structureMove}
                    onDeleteTask={deleteTask}
                  />
                  {showInlineChild ? (
                    <tr className="bg-[var(--secondary)]/25">
                      <td className="px-4 py-2 font-mono text-[11px] text-[var(--muted-foreground)]">
                        {task.wbsCode}.*
                      </td>
                      <td colSpan={totalColSpan - 1} className="px-3 py-2">
                        <WbsInlineCreateFields
                          autoFocus
                          title={inlineTitle}
                          hours={inlineHours}
                          placeholder={`在「${task.title}」下快速添加子任务，按回车创建…`}
                          indentPx={(depth + 1) * 20}
                          onTitleChange={setInlineTitle}
                          onHoursChange={setInlineHours}
                          onSubmit={() => void submitInlineCreate()}
                          onCancel={closeInlineRow}
                          onOpenFull={() => {
                            closeInlineRow();
                            onQuickAddChild(task.id);
                          }}
                        />
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              );
            })}

            {savingRows.map((row) => {
              const parent = row.parentId ? byId.get(row.parentId) : null;
              const depth = parent ? parent.wbsCode.split(".").length : 0;
              return (
                <tr key={row.id} className="animate-pulse bg-[var(--secondary)]/20">
                  <td className="px-4 py-2 font-mono text-[11px] text-[var(--muted-foreground)]">
                    {parent ? `${parent.wbsCode}.*` : "+"}
                  </td>
                  <td colSpan={totalColSpan - 1} className="px-3 py-2">
                    <div
                      className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]"
                      style={{ paddingLeft: `${depth * 20}px` }}
                    >
                      <span className="h-2 w-2 rounded-full bg-[var(--primary)]" />
                      <span className="truncate text-[var(--foreground)]">{row.title}</span>
                      <span>保存中…（{row.estimatedHours}h）</span>
                    </div>
                  </td>
                </tr>
              );
            })}

            {canEdit && onInlineCreateTask ? (
              inlineParentId === null ? (
                <tr className="bg-[var(--secondary)]/20">
                  <td className="px-4 py-2 font-mono text-[11px] text-[var(--muted-foreground)]">+</td>
                  <td colSpan={totalColSpan - 1} className="px-3 py-2">
                    <WbsInlineCreateFields
                      autoFocus
                      title={inlineTitle}
                      hours={inlineHours}
                      placeholder="输入根级任务标题，按回车连续创建，Esc 取消…"
                      indentPx={0}
                      onTitleChange={setInlineTitle}
                      onHoursChange={setInlineHours}
                      onSubmit={() => void submitInlineCreate()}
                      onCancel={closeInlineRow}
                    />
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
    </div>
  );
}
