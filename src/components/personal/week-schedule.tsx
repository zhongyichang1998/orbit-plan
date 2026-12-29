"use client";

import * as React from "react";
import Link from "next/link";
import { addDays, format, isSameDay, startOfWeek } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Check, ChevronLeft, ChevronRight, FolderKanban, Link2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PersonalTodoDTO, WbsTaskDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildLinkedTaskHref } from "@/components/personal/todo-utils";

interface WeekScheduleProps {
  initialTodos: PersonalTodoDTO[];
  assignedTasks: WbsTaskDTO[];
}

export function WeekSchedule({ initialTodos, assignedTasks }: WeekScheduleProps) {
  const [weekStart, setWeekStart] = React.useState(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 })
  );
  const [todos, setTodos] = React.useState<PersonalTodoDTO[]>(initialTodos);
  const [addingDateKey, setAddingDateKey] = React.useState<string | null>(null);
  const [draftTitle, setDraftTitle] = React.useState("");

  const days = React.useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const handleQuickAdd = async (day: Date) => {
    const title = draftTitle.trim();
    if (!title) return;

    const dateKey = format(day, "yyyy-MM-dd");
    const res = await fetch("/api/v1/personal/todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        dueDate: `${dateKey}T09:00:00.000Z`,
        isMyDay: isSameDay(day, new Date()),
        priority: "MEDIUM",
      }),
    });

    if (res.ok) {
      const data = await res.json();
      setTodos((prev) => [...prev, data.todo as PersonalTodoDTO]);
      setDraftTitle("");
      setAddingDateKey(null);
    }
  };

  const handleToggleTodo = async (todo: PersonalTodoDTO) => {
    const res = await fetch(`/api/v1/personal/todos/${todo.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed: !todo.completed }),
    });
    if (res.ok) {
      const data = await res.json();
      setTodos((prev) =>
        prev.map((t) => (t.id === todo.id ? (data.todo as PersonalTodoDTO) : t))
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">周日程视图</h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {format(weekStart, "yyyy年M月d日", { locale: zhCN })} —{" "}
            {format(addDays(weekStart, 6), "M月d日", { locale: zhCN })} · 聚合个人待办与项目截止任务
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setWeekStart((d) => addDays(d, -7))}
          >
            <ChevronLeft className="h-4 w-4" />
            上周
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}
          >
            本周
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setWeekStart((d) => addDays(d, 7))}
          >
            下周
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-7">
        {days.map((day) => {
          const dateKey = format(day, "yyyy-MM-dd");
          const today = isSameDay(day, new Date());
          const dayTodos = todos.filter(
            (t) => t.dueDate && isSameDay(new Date(t.dueDate), day)
          );
          const dayTasks = assignedTasks.filter(
            (t) => t.endDate && isSameDay(new Date(t.endDate), day)
          );

          return (
            <div
              key={dateKey}
              className={cn(
                "flex min-h-[260px] flex-col rounded-xl border bg-[var(--card)] p-3 transition-colors",
                today ? "border-[var(--primary)]/50 ring-1 ring-[var(--primary)]/15" : "border-[var(--border)]"
              )}
            >
              <div className="mb-3 flex items-center justify-between border-b border-[var(--border)] pb-2">
                <div>
                  <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
                    {format(day, "EEE", { locale: zhCN })}
                  </div>
                  <div
                    className={cn(
                      "text-base font-bold",
                      today ? "text-[var(--primary)]" : "text-[var(--foreground)]"
                    )}
                  >
                    {format(day, "M/d")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAddingDateKey(addingDateKey === dateKey ? null : dateKey);
                    setDraftTitle("");
                  }}
                  title="在该日快速添加待办"
                  className="rounded-md p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              {addingDateKey === dateKey ? (
                <div className="mb-2 space-y-1.5">
                  <Input
                    autoFocus
                    placeholder="输入待办…"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleQuickAdd(day);
                      } else if (e.key === "Escape") {
                        setAddingDateKey(null);
                      }
                    }}
                    className="h-8 text-xs"
                  />
                  <div className="flex justify-end gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setAddingDateKey(null)}
                    >
                      取消
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => handleQuickAdd(day)}
                    >
                      保存
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="flex-1 space-y-1.5">
                {dayTodos.map((todo) => (
                  <div key={todo.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => handleToggleTodo(todo)}
                      className={cn(
                        "flex w-full items-start gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors",
                        todo.completed
                          ? "border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)] line-through"
                          : "border-[var(--border)] bg-[var(--card-solid)] text-[var(--foreground)] hover:border-[var(--border)]"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                          todo.completed
                            ? "border-[var(--status-success)] bg-[var(--status-success)] text-[var(--card-solid)]"
                            : "border-[var(--border)]"
                        )}
                      >
                        {todo.completed ? <Check className="h-2.5 w-2.5" /> : null}
                      </span>
                      <span className="line-clamp-2">{todo.title}</span>
                    </button>
                    {todo.linkedTask ? (
                      <Link
                        href={buildLinkedTaskHref(todo.linkedTask)}
                        title={`查看关联任务：${todo.linkedTask.title}`}
                        className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-[var(--primary)]/20 bg-[var(--secondary)]/70 px-1.5 py-0.5 text-[10px] font-medium text-[var(--primary)] transition-colors hover:bg-[var(--secondary)]"
                      >
                        <Link2 className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">
                          {todo.linkedTask.project.code} · {todo.linkedTask.wbsCode}
                        </span>
                      </Link>
                    ) : null}
                  </div>
                ))}

                {dayTasks.map((task) => (
                  <Link
                    key={task.id}
                    href={`/projects/${task.projectId}`}
                    className="block rounded-lg border border-[var(--primary)]/25 bg-[var(--secondary)]/70 px-2 py-1.5 text-xs text-[var(--secondary-foreground)] transition-colors hover:bg-[var(--secondary)]/70"
                  >
                    <div className="flex min-w-0 items-center gap-1 text-[10px] font-medium text-[var(--primary)]">
                      <FolderKanban className="h-3 w-3 shrink-0" />
                      <span className="min-w-0 truncate whitespace-nowrap">
                        {task.project?.code ?? "项目"} · {task.wbsCode}
                      </span>
                    </div>
                    <div className="mt-0.5 line-clamp-2 font-medium">{task.title}</div>
                  </Link>
                ))}

                {dayTodos.length === 0 && dayTasks.length === 0 && addingDateKey !== dateKey ? (
                  <div className="pt-6 text-center text-[11px] text-[var(--muted-foreground)]">暂无日程</div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
