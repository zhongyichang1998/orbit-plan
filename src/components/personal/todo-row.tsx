"use client";

import Link from "next/link";
import { Calendar, Check, FolderKanban, Link2, Sun, Tag, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  type PersonalTodoDTO,
} from "@/types/domain";
import { buildLinkedTaskHref, formatDueBadge } from "@/components/personal/todo-utils";

interface TodoRowProps {
  todo: PersonalTodoDTO;
  mode: "my-day" | "inbox";
  onToggleComplete: (todo: PersonalTodoDTO) => void;
  onToggleMyDay: (todo: PersonalTodoDTO) => void;
  onEdit: (todo: PersonalTodoDTO) => void;
  onDelete: (id: string) => void;
}

export function TodoRow({
  todo,
  mode,
  onToggleComplete,
  onToggleMyDay,
  onEdit,
  onDelete,
}: TodoRowProps) {
  const due = formatDueBadge(todo.dueDate, todo.completed);

  return (
    <div
      className={cn(
        "surface-interactive group flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3.5 shadow-[var(--shadow-card)] hover:border-[var(--primary)]/25",
        todo.completed && "bg-[var(--muted)]/55 opacity-75"
      )}
    >
      <button
        type="button"
        onClick={() => onToggleComplete(todo)}
        aria-label={todo.completed ? "标记为未完成" : "标记为已完成"}
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all duration-200 active:scale-90",
          todo.completed
            ? "orbit-check-pop border-[var(--status-success)] bg-[var(--status-success)] text-[var(--card-solid)] shadow-[0_2px_8px_color-mix(in_srgb,var(--status-success)_35%,transparent)]"
            : "border-[var(--border-strong)] hover:border-[var(--primary)] hover:bg-[var(--secondary)]/60"
        )}
      >
        {todo.completed ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onEdit(todo)}
          className="block w-full text-left"
        >
          <div
            className={cn(
              "text-sm font-medium text-[var(--foreground)] transition-colors duration-200",
              todo.completed && "line-through text-[var(--muted-foreground)]"
            )}
          >
            {todo.title}
          </div>
        </button>

        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
              PRIORITY_STYLES[todo.priority]
            )}
          >
            {PRIORITY_LABELS[todo.priority]}
          </span>

          {due ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px]",
                due.overdue
                  ? "bg-[var(--status-danger-bg)] font-medium text-[var(--status-danger)]"
                  : "bg-[var(--muted)] text-[var(--muted-foreground)]"
              )}
            >
              <Calendar className="h-3 w-3" />
              {due.overdue ? `已逾期 · ${due.text}` : due.text}
            </span>
          ) : null}

          {todo.project ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] text-[var(--secondary-foreground)]">
              <FolderKanban className="h-3 w-3" />
              {todo.project.code}
            </span>
          ) : null}

          {todo.linkedTask ? (
            <Link
              href={buildLinkedTaskHref(todo.linkedTask)}
              title={`查看关联任务：${todo.linkedTask.title}`}
              className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-[var(--primary)]/20 bg-[var(--secondary)]/70 px-1.5 py-0.5 text-[11px] font-medium text-[var(--primary)] transition-colors hover:bg-[var(--secondary)]"
            >
              <Link2 className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {todo.linkedTask.project.code} · {todo.linkedTask.wbsCode} · {todo.linkedTask.title}
              </span>
            </Link>
          ) : null}

          {todo.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--muted)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]"
            >
              <Tag className="h-2.5 w-2.5" />
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {mode === "inbox" ? (
          <button
            type="button"
            onClick={() => onToggleMyDay(todo)}
            title={todo.isMyDay ? "移出今日待办" : "加入今日待办"}
            className={cn(
              "rounded-md p-1.5 transition-colors",
              todo.isMyDay
                ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--status-warning)]"
            )}
          >
            <Sun className="h-4 w-4" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onDelete(todo.id)}
          title="删除待办"
          className="rounded-md p-1.5 text-[var(--muted-foreground)] opacity-0 transition-all hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] group-hover:opacity-100"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
