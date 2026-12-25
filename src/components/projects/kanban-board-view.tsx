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
import { format } from "date-fns";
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
  { status: "TODO", title: "待处理", accent: "bg-slate-400" },
  { status: "IN_PROGRESS", title: "进行中", accent: "bg-blue-500" },
  { status: "IN_REVIEW", title: "评审中", accent: "bg-amber-500" },
  { status: "DONE", title: "已完成", accent: "bg-emerald-500" },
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
        isCritical ? "border-rose-200 ring-1 ring-rose-100" : "border-[var(--border)]",
        isDragging && "z-30 scale-[1.03] rotate-1 opacity-90 shadow-[var(--shadow-float)] ring-2 ring-[var(--primary)]/35"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
            WBS {task.wbsCode}
          </span>
          {isCritical ? (
            <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-semibold text-rose-700">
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
              isCritical ? "fill-rose-100 text-rose-600" : "fill-amber-100 text-amber-600"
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
          {task.endDate ? format(new Date(task.endDate), "MM/dd") : "未排期"}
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
          : "border-[var(--border)] bg-slate-100/60"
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
          <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-slate-300/80 text-xs text-slate-400">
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
  const boardTasks = React.useMemo(
    () => tasks.filter((t) => t.type !== "PHASE"),
    [tasks]
  );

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
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => (
          <KanbanColumn
            key={col.status}
            status={col.status}
            title={col.title}
            accent={col.accent}
            tasks={boardTasks.filter((t) => t.status === col.status)}
            criticalTaskIds={criticalTaskIds}
            showCriticalPath={showCriticalPath}
            canEdit={canEdit}
            onSelect={onSelectTask}
            onUpdateStatus={onUpdateStatus}
          />
        ))}
      </div>
    </DndContext>
  );
}
