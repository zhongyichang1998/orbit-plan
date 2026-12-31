"use client";

import * as React from "react";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { formatUtcMonthDay } from "@/lib/date-key";
import { Calendar, Diamond } from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  TASK_STATUS_LABELS,
  type TaskStatus,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";

const COLUMNS: Array<{ status: TaskStatus; title: string; accent: string }> = [
  { status: "TODO", title: "待处理", accent: "bg-[var(--subtle-foreground)]" },
  { status: "IN_PROGRESS", title: "进行中", accent: "bg-[var(--status-info)]" },
  { status: "IN_REVIEW", title: "评审中", accent: "bg-[var(--status-warning)]" },
  { status: "DONE", title: "已完成", accent: "bg-[var(--status-success)]" },
];

interface KanbanCardProps {
  task: WbsTaskDTO;
  isCritical: boolean;
  canEdit: boolean;
  onSelect: (task: WbsTaskDTO) => void;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<void>;
}

function KanbanCard({ task, isCritical, canEdit, onSelect, onUpdateStatus }: KanbanCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    disabled: !canEdit,
    data: { task },
  });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={() => onSelect(task)}
      className={cn(
        "cursor-pointer rounded-2xl border bg-[var(--card-solid)]/95 p-3.5 shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/30 hover:shadow-[var(--shadow-card-hover)]",
        isCritical ? "border-[var(--status-danger-border)] ring-1 ring-[var(--status-danger-border)]" : "border-[var(--border)]",
        isDragging && "z-30 scale-[1.03] rotate-1 opacity-90 shadow-[var(--shadow-float)] ring-2 ring-[var(--primary)]/35"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
            WBS {task.wbsCode}
          </span>
          {isCritical ? (
            <span className="rounded border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--status-danger)]">
              关键路径
            </span>
          ) : null}
        </div>
        <span
          className={cn(
            "rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
            PRIORITY_STYLES[task.priority]
          )}
        >
          {PRIORITY_LABELS[task.priority]}
        </span>
      </div>

      <div className="mt-2 flex items-start gap-1.5">
        {task.type === "MILESTONE" ? (
          <Diamond
            className={cn(
              "mt-0.5 h-3.5 w-3.5 shrink-0",
              isCritical ? "fill-[var(--status-danger)] text-[var(--status-danger)]" : "fill-[var(--status-warning)] text-[var(--status-warning)]"
            )}
          />
        ) : null}
        <p className="text-sm font-medium leading-snug text-[var(--foreground)]">
          {task.title}
        </p>
      </div>

      <div className="mt-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
          <span>{task.assignee?.name.split("·")[0]?.trim() ?? "未指派"}</span>
          <span className="tabular-nums font-medium">{task.progress}%</span>
        </div>
        <Progress value={task.progress} className="h-1.5" />
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2 text-[11px] text-[var(--muted-foreground)]">
        <span className="flex items-center gap-1 tabular-nums">
          <Calendar className="h-3 w-3" />
          {task.endDate ? formatUtcMonthDay(task.endDate) : "未排期"}
        </span>
        {canEdit ? (
          <select
            value={task.status}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              e.stopPropagation();
              onUpdateStatus(task.id, e.target.value as TaskStatus);
            }}
            aria-label="切换任务状态"
            className="rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 text-[10px] text-[var(--foreground)]"
          >
            {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        ) : null}
      </div>
    </div>
  );
}

interface KanbanColumnProps {
  status: TaskStatus;
  title: string;
  accent: string;
  tasks: WbsTaskDTO[];
  criticalTaskIds: Set<string>;
  showCriticalPath: boolean;
  canEdit: boolean;
  onSelect: (task: WbsTaskDTO) => void;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<void>;
}

function KanbanColumn({
  status,
  title,
  accent,
  tasks,
  criticalTaskIds,
  showCriticalPath,
  canEdit,
  onSelect,
  onUpdateStatus,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-h-[420px] flex-col rounded-xl border p-3 transition-colors",
        isOver
          ? "border-[var(--primary)] bg-[var(--secondary)]/40"
          : "border-[var(--border)] bg-[var(--muted)]"
      )}
    >
      <div className="mb-3 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", accent)} />
          <h3 className="text-xs font-semibold text-[var(--foreground)]">{title}</h3>
        </div>
        <span className="rounded-full bg-[var(--card)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
          {tasks.length}
        </span>
      </div>

      <div className="flex-1 space-y-2.5">
        {tasks.length === 0 ? (
          <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--subtle-foreground)]">
            拖拽任务卡片到此处
          </div>
        ) : (
          tasks.map((task) => (
            <KanbanCard
              key={task.id}
              task={task}
              isCritical={showCriticalPath && criticalTaskIds.has(task.id)}
              canEdit={canEdit}
              onSelect={onSelect}
              onUpdateStatus={onUpdateStatus}
            />
          ))
        )}
      </div>
    </div>
  );
}

interface KanbanBoardViewProps {
  tasks: WbsTaskDTO[];
  criticalTaskIds: Set<string>;
  showCriticalPath: boolean;
  canEdit: boolean;
  onSelectTask: (task: WbsTaskDTO) => void;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<void>;
}

export function KanbanBoardView({
  tasks,
  criticalTaskIds,
  showCriticalPath,
  canEdit,
  onSelectTask,
  onUpdateStatus,
}: KanbanBoardViewProps) {
  const [ownerFilter, setOwnerFilter] = React.useState<string>("ALL");
  const [phaseFilter, setPhaseFilter] = React.useState<string>("ALL");
  const [onlyCritical, setOnlyCritical] = React.useState(false);
  const [onlyMilestone, setOnlyMilestone] = React.useState(false);

  const byId = React.useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const phases = React.useMemo(() => tasks.filter((t) => t.type === "PHASE"), [tasks]);
  const assignees = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) {
      if (t.type !== "PHASE" && t.assigneeId && t.assignee) {
        map.set(t.assigneeId, t.assignee.name.split("·")[0]?.trim() || t.assignee.name);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [tasks]);

  const boardTasks = React.useMemo(
    () => tasks.filter((t) => t.type !== "PHASE"),
    [tasks]
  );

  const criticalCount = React.useMemo(
    () => boardTasks.filter((t) => criticalTaskIds.has(t.id)).length,
    [boardTasks, criticalTaskIds]
  );
  const milestoneCount = React.useMemo(
    () => boardTasks.filter((t) => t.type === "MILESTONE").length,
    [boardTasks]
  );

  const filteredTasks = React.useMemo(() => {
    const matchesPhase = (task: WbsTaskDTO, phaseId: string) => {
      let cur = task.parentId;
      const guard = new Set<string>();
      while (cur && !guard.has(cur)) {
        if (cur === phaseId) return true;
        guard.add(cur);
        cur = byId.get(cur)?.parentId ?? null;
      }
      return false;
    };

    return boardTasks.filter((t) => {
      if (ownerFilter === "UNASSIGNED" && t.assigneeId !== null) return false;
      if (ownerFilter !== "ALL" && ownerFilter !== "UNASSIGNED" && t.assigneeId !== ownerFilter) {
        return false;
      }
      if (phaseFilter !== "ALL" && !matchesPhase(t, phaseFilter)) return false;
      if (onlyCritical && !criticalTaskIds.has(t.id)) return false;
      if (onlyMilestone && t.type !== "MILESTONE") return false;
      return true;
    });
  }, [boardTasks, ownerFilter, phaseFilter, onlyCritical, onlyMilestone, byId, criticalTaskIds]);

  const hasFilters =
    ownerFilter !== "ALL" || phaseFilter !== "ALL" || onlyCritical || onlyMilestone;

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || !canEdit) return;
    const taskId = String(active.id);
    const targetStatus = String(over.id) as TaskStatus;
    const existing = boardTasks.find((t) => t.id === taskId);
    if (!existing || existing.status === targetStatus) return;
    await onUpdateStatus(taskId, targetStatus);
  };

  return (
    <div className="space-y-3">
      {/* Quick Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="按负责人筛选"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--foreground)]"
          >
            <option value="ALL">负责人：全部</option>
            <option value="UNASSIGNED">待认领 / 未指派</option>
            {assignees.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            aria-label="按所属阶段筛选"
            value={phaseFilter}
            onChange={(e) => setPhaseFilter(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--foreground)]"
          >
            <option value="ALL">阶段：全部</option>
            {phases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.wbsCode} · {p.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyCritical((v) => !v)}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
              onlyCritical
                ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                : "border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--muted)]"
            )}
          >
            仅看关键路径
            <span className="rounded bg-[var(--card-solid)] px-1 text-[10px] tabular-nums">{criticalCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setOnlyMilestone((v) => !v)}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
              onlyMilestone
                ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                : "border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--muted)]"
            )}
          >
            仅看里程碑
            <span className="rounded bg-[var(--card-solid)] px-1 text-[10px] tabular-nums">{milestoneCount}</span>
          </button>

          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setOwnerFilter("ALL");
                setPhaseFilter("ALL");
                setOnlyCritical(false);
                setOnlyMilestone(false);
              }}
              className="h-8 px-2 text-xs font-medium text-[var(--primary)] hover:underline"
            >
              重置
            </button>
          ) : null}
        </div>
        <span className="text-xs tabular-nums text-[var(--muted-foreground)]">
          显示 {filteredTasks.length} / {boardTasks.length} 项
        </span>
      </div>

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => (
            <KanbanColumn
              key={col.status}
              status={col.status}
              title={col.title}
              accent={col.accent}
              tasks={filteredTasks.filter((t) => t.status === col.status)}
              criticalTaskIds={criticalTaskIds}
              showCriticalPath={showCriticalPath}
              canEdit={canEdit}
              onSelect={onSelectTask}
              onUpdateStatus={onUpdateStatus}
            />
          ))}
        </div>
      </DndContext>
    </div>
  );
}
