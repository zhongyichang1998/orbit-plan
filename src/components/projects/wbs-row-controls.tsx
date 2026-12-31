"use client";

import * as React from "react";
import { format } from "date-fns";
import { formatUtcMonthDay } from "@/lib/date-key";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Diamond,
  FolderOpen,
  X,
} from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  type Priority,
  type TaskType,
  type WbsTaskDTO,
} from "@/types/domain";
import type { WbsStructureOperation } from "@/lib/wbs-structure";
import { cn } from "@/lib/utils";

export const WBS_TYPE_CYCLE: Record<TaskType, TaskType> = {
  TASK: "MILESTONE",
  MILESTONE: "PHASE",
  PHASE: "TASK",
};

const TYPE_LABELS: Record<TaskType, string> = {
  TASK: "任务",
  MILESTONE: "里程碑",
  PHASE: "阶段",
};

export function WbsTypeBadge({
  type,
  canEdit,
  onChange,
}: {
  type: TaskType;
  canEdit: boolean;
  onChange?: (nextType: TaskType) => void;
}) {
  const nextType = WBS_TYPE_CYCLE[type];
  const icon =
    type === "PHASE" ? (
      <FolderOpen className="h-4 w-4" />
    ) : type === "MILESTONE" ? (
      <Diamond className="h-3.5 w-3.5 fill-current" />
    ) : (
      <CheckSquare className="h-3.5 w-3.5" />
    );
  if (!canEdit || !onChange) {
    return (
      <span
        title={TYPE_LABELS[type]}
        className={cn(
          "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
          type === "PHASE"
            ? "text-[var(--primary)]"
            : type === "MILESTONE"
              ? "text-[var(--status-warning)]"
              : "text-[var(--subtle-foreground)]"
        )}
      >
        {icon}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onChange(nextType);
      }}
      title={`${TYPE_LABELS[type]}（点击切换为${TYPE_LABELS[nextType]}）`}
      aria-label={`切换节点类型，当前${TYPE_LABELS[type]}，点击变为${TYPE_LABELS[nextType]}`}
      className={cn(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[var(--secondary)] active:scale-90",
        type === "PHASE"
          ? "text-[var(--primary)]"
          : type === "MILESTONE"
            ? "text-[var(--status-warning)]"
            : "text-[var(--subtle-foreground)]"
      )}
    >
      {icon}
    </button>
  );
}

export function WbsPriorityControl({
  priority,
  canEdit,
  onChange,
}: {
  priority: Priority;
  canEdit: boolean;
  onChange: (priority: Priority) => void;
}) {
  if (!canEdit) {
    return (
      <span
        className={cn(
          "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
          PRIORITY_STYLES[priority]
        )}
      >
        {PRIORITY_LABELS[priority]}
      </span>
    );
  }
  return (
    <select
      value={priority}
      aria-label="切换优先级"
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value as Priority)}
      className={cn(
        "h-6 w-[72px] cursor-pointer rounded-full border px-1.5 text-[11px] font-medium outline-none",
        PRIORITY_STYLES[priority]
      )}
    >
      {(Object.keys(PRIORITY_LABELS) as Priority[]).map((p) => (
        <option key={p} value={p}>
          {PRIORITY_LABELS[p]}
        </option>
      ))}
    </select>
  );
}

export function WbsStructureControls({
  disabled,
  onOperation,
}: {
  disabled?: boolean;
  onOperation: (operation: WbsStructureOperation) => void;
}) {
  const buttons: Array<{
    op: WbsStructureOperation;
    label: string;
    title: string;
    icon: React.ReactNode;
  }> = [
    { op: "move_up", label: "上移", title: "上移", icon: <ArrowUp className="h-3 w-3" /> },
    { op: "move_down", label: "下移", title: "下移", icon: <ArrowDown className="h-3 w-3" /> },
    { op: "indent", label: "缩进", title: "缩进为上一同级节点的子级", icon: <ChevronRight className="h-3 w-3" /> },
    { op: "outdent", label: "升级", title: "升级为父级同级节点", icon: <ChevronLeft className="h-3 w-3" /> },
  ];
  return (
    <span className="inline-flex items-center gap-0.5">
      {buttons.map((b) => (
        <button
          key={b.op}
          type="button"
          disabled={disabled}
          title={b.title}
          aria-label={b.label}
          onClick={(e) => {
            e.stopPropagation();
            onOperation(b.op);
          }}
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--primary)] disabled:opacity-40"
        >
          {b.icon}
        </button>
      ))}
    </span>
  );
}

function toDateInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : format(d, "yyyy-MM-dd");
}

function parseDateInput(value: string): Date | null {
  if (!value) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function WbsInlineDateCell({
  task,
  canEdit,
  disabled,
  onSave,
}: {
  task: WbsTaskDTO;
  canEdit: boolean;
  disabled?: boolean;
  onSave: (taskId: string, startDate: Date, endDate: Date) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [start, setStart] = React.useState(() => toDateInput(task.startDate));
  const [end, setEnd] = React.useState(() => toDateInput(task.endDate));
  const isMilestone = task.type === "MILESTONE";

  const openEditor = () => {
    setStart(toDateInput(task.startDate));
    setEnd(toDateInput(task.endDate));
    setEditing(true);
  };
  const commit = () => {
    const startDate = parseDateInput(start);
    if (!startDate) {
      setEditing(false);
      return;
    }
    let endDate = isMilestone ? startDate : parseDateInput(end) ?? startDate;
    if (endDate.getTime() < startDate.getTime()) endDate = startDate;
    setEditing(false);
    onSave(task.id, startDate, endDate);
  };

  if (editing && canEdit && !disabled) {
    return (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <input
          type="date"
          autoFocus
          value={start}
          onChange={(e) => setStart(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
          className="h-7 w-[108px] rounded border border-[var(--border-strong)] bg-[var(--card-solid)] px-1 text-[11px] text-[var(--foreground)]"
        />
        {!isMilestone ? (
          <input
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") setEditing(false);
            }}
            className="h-7 w-[108px] rounded border border-[var(--border-strong)] bg-[var(--card-solid)] px-1 text-[11px] text-[var(--foreground)]"
          />
        ) : null}
        <button
          type="button"
          title="保存日期"
          onClick={commit}
          className="rounded p-1 text-[var(--status-success)] hover:bg-[var(--status-success-bg)]"
        >
          <Check className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="取消"
          onClick={() => setEditing(false)}
          className="rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    );
  }

  const label = `${task.startDate ? formatUtcMonthDay(task.startDate) : "—"}${
    isMilestone ? " (节点)" : ` – ${task.endDate ? formatUtcMonthDay(task.endDate) : "—"}`
  }`;
  if (!canEdit || disabled) {
    return <span title={disabled ? "父节点日期由子任务汇总" : undefined}>{label}</span>;
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openEditor();
      }}
      title="点击行内修改计划起止日期"
      className="rounded px-1 py-0.5 text-left tabular-nums hover:bg-[var(--secondary)] hover:text-[var(--primary)]"
    >
      {label}
    </button>
  );
}

export function WbsInlineHoursCell({
  estimatedHours,
  loggedHours,
  canEdit,
  disabled,
  onSave,
}: {
  estimatedHours: number | null;
  loggedHours?: number;
  canEdit: boolean;
  disabled?: boolean;
  onSave: (hours: number | null) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(estimatedHours === null ? "" : String(estimatedHours));
  const cancelRef = React.useRef(false);
  const hours = estimatedHours ?? 0;
  const overburn = loggedHours !== undefined && hours > 0 && loggedHours > hours;

  const commit = () => {
    if (cancelRef.current) {
      cancelRef.current = false;
      return;
    }
    const raw = value.trim();
    const parsed = Number.parseFloat(raw);
    setEditing(false);
    if (!raw) onSave(null);
    else if (Number.isFinite(parsed) && parsed >= 0) onSave(parsed);
  };

  if (editing && canEdit && !disabled) {
    return (
      <input
        type="number"
        autoFocus
        min={0}
        step={0.5}
        value={value}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            cancelRef.current = true;
            setEditing(false);
          }
        }}
        className="h-7 w-16 rounded border border-[var(--border-strong)] bg-[var(--card-solid)] px-1.5 text-center text-xs tabular-nums text-[var(--foreground)]"
      />
    );
  }

  if (!disabled && estimatedHours === null) {
    const warnClass = "inline-flex rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--status-warning)]";
    const unestimatedText = loggedHours !== undefined && loggedHours > 0 ? `${loggedHours}h/待估算` : "待估算";
    const unestimatedTitle = "当前任务尚未填写估算工时，点击行内补填";
    if (!canEdit) return <span title={unestimatedTitle} className={warnClass}>{unestimatedText}</span>;
    return (
      <button type="button" title={unestimatedTitle} onClick={(e) => { e.stopPropagation(); setValue(""); cancelRef.current = false; setEditing(true); }} className={cn(warnClass, "cursor-pointer hover:opacity-80")}>
        {unestimatedText}
      </button>
    );
  }

  const text =
    loggedHours !== undefined && (loggedHours > 0 || hours > 0)
      ? `${loggedHours}h/${hours}h`
      : `${hours}h`;
  if (!canEdit || disabled) {
    return (
      <span
        title={disabled ? "父节点工时由子任务汇总" : undefined}
        className={cn(overburn ? "font-medium text-[var(--status-danger)]" : "text-[var(--muted-foreground)]")}
      >
        {text}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setValue(String(hours));
        cancelRef.current = false;
        setEditing(true);
      }}
      title="点击行内修改估算工时"
      className={cn(
        "rounded px-1 py-0.5 tabular-nums hover:bg-[var(--secondary)] hover:text-[var(--primary)]",
        overburn ? "font-medium text-[var(--status-danger)]" : "text-[var(--muted-foreground)]"
      )}
    >
      {text}
    </button>
  );
}