"use client";

import * as React from "react";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale";
import { toast } from "sonner";
import type {
  PersonalTodoDTO,
  PersonalTodoLinkedTaskDTO,
} from "@/types/domain";
import { TodoQuickAdd } from "@/components/personal/todo-quick-add";
import { TodoFilters } from "@/components/personal/todo-filters";
import { TodoRow } from "@/components/personal/todo-row";
import { TodoEditDrawer } from "@/components/personal/todo-edit-drawer";
import { isDueOverdueOrToday, isTodoOverdue } from "@/components/personal/todo-utils";

interface TodoWorkspaceProps {
  mode: "my-day" | "inbox";
  initialTodos: PersonalTodoDTO[];
  projects: Array<{ id: string; code: string; name: string }>;
  linkableTasks: PersonalTodoLinkedTaskDTO[];
}

export function TodoWorkspace({
  mode,
  initialTodos,
  projects,
  linkableTasks,
}: TodoWorkspaceProps) {
  const [todos, setTodos] = React.useState<PersonalTodoDTO[]>(initialTodos);
  const [showCompleted, setShowCompleted] = React.useState(mode === "inbox");
  const [search, setSearch] = React.useState("");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("ALL");
  const [tagFilter, setTagFilter] = React.useState<string>("ALL");
  const [editing, setEditing] = React.useState<PersonalTodoDTO | null>(null);

  const allTags = React.useMemo(() => {
    const set = new Set<string>();
    for (const todo of todos) {
      for (const tag of todo.tags) set.add(tag);
    }
    return Array.from(set).sort();
  }, [todos]);

  const handleCreated = (todo: PersonalTodoDTO) => {
    setTodos((prev) => [todo, ...prev]);
  };

  const patchTodo = async (
    id: string,
    payload: Record<string, unknown>
  ): Promise<PersonalTodoDTO | null> => {
    try {
      const res = await fetch(`/api/v1/personal/todos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "更新失败");
        return null;
      }
      const updated = data.todo as PersonalTodoDTO;
      setTodos((prev) => prev.map((t) => (t.id === id ? updated : t)));
      return updated;
    } catch {
      toast.error("网络异常，请重试");
      return null;
    }
  };

  const handleToggleComplete = async (todo: PersonalTodoDTO) => {
    const next = !todo.completed;
    setTodos((prev) =>
      prev.map((t) => (t.id === todo.id ? { ...t, completed: next } : t))
    );
    const updated = await patchTodo(todo.id, { completed: next });
    if (!updated) {
      setTodos((prev) =>
        prev.map((t) => (t.id === todo.id ? { ...t, completed: todo.completed } : t))
      );
    }
  };

  const handleToggleMyDay = async (todo: PersonalTodoDTO) => {
    await patchTodo(todo.id, { isMyDay: !todo.isMyDay });
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/v1/personal/todos/${id}`, { method: "DELETE" });
    if (res.ok) {
      setTodos((prev) => prev.filter((t) => t.id !== id));
      if (editing?.id === id) setEditing(null);
    } else {
      toast.error("删除失败，请重试");
    }
  };

  const handleUpdated = (updated: PersonalTodoDTO) => {
    setTodos((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleDeletedFromDrawer = (id: string) => {
    setTodos((prev) => prev.filter((t) => t.id !== id));
    if (editing?.id === id) setEditing(null);
  };

  const filteredTodos = React.useMemo(() => {
    return todos.filter((todo) => {
      if (mode === "my-day" && !todo.isMyDay && !isDueOverdueOrToday(todo)) {
        return false;
      }
      if (!showCompleted && todo.completed) return false;
      if (priorityFilter !== "ALL" && todo.priority !== priorityFilter) return false;
      if (tagFilter !== "ALL" && !todo.tags.includes(tagFilter)) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchTitle = todo.title.toLowerCase().includes(q);
        const matchNotes = (todo.notes ?? "").toLowerCase().includes(q);
        if (!matchTitle && !matchNotes) return false;
      }
      return true;
    });
  }, [todos, mode, showCompleted, priorityFilter, tagFilter, search]);

  const activeList = filteredTodos.filter((t) => !t.completed);
  const completedList = filteredTodos.filter((t) => t.completed);
  const overdueList =
    mode === "my-day" ? activeList.filter((t) => isTodoOverdue(t)) : [];
  const todayOrRegularList =
    mode === "my-day"
      ? activeList.filter((t) => !isTodoOverdue(t))
      : activeList;

  const renderRow = (todo: PersonalTodoDTO) => (
    <TodoRow
      key={todo.id}
      todo={todo}
      mode={mode}
      onToggleComplete={handleToggleComplete}
      onToggleMyDay={handleToggleMyDay}
      onEdit={setEditing}
      onDelete={handleDelete}
    />
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">
            {mode === "my-day" ? "今日待办" : "收件箱与全部待办"}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {mode === "my-day"
              ? format(new Date(), "yyyy年M月d日 EEEE", { locale: zhCN })
              : "集中收集、筛选优先级与标签，并将重要事项加入今日执行"}
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <input
            type="checkbox"
            checked={showCompleted}
            onChange={(e) => setShowCompleted(e.target.checked)}
            className="rounded border-[var(--border)]"
          />
          显示已完成（{todos.filter((t) => t.completed).length}）
        </label>
      </div>

      <TodoQuickAdd mode={mode} onCreated={handleCreated} />

      {mode === "inbox" ? (
        <TodoFilters
          search={search}
          onSearchChange={setSearch}
          priorityFilter={priorityFilter}
          onPriorityFilterChange={setPriorityFilter}
          tagFilter={tagFilter}
          onTagFilterChange={setTagFilter}
          allTags={allTags}
        />
      ) : null}

      {overdueList.length > 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--status-danger)]">
            已逾期提醒（{overdueList.length}）
          </h2>
          <div className="space-y-2">{overdueList.map(renderRow)}</div>
        </section>
      ) : null}

      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
          {mode === "my-day"
            ? `今日清单（${todayOrRegularList.length}）`
            : `待处理（${todayOrRegularList.length}）`}
        </h2>
        {todayOrRegularList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)]/60 py-10 text-center text-sm text-[var(--muted-foreground)]">
            {mode === "my-day"
              ? "今日待办已清空，享受高效的一天 ✨"
              : "没有匹配的待办事项"}
          </div>
        ) : (
          <div className="space-y-2">{todayOrRegularList.map(renderRow)}</div>
        )}
      </section>

      {showCompleted && completedList.length > 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            已完成（{completedList.length}）
          </h2>
          <div className="space-y-2">{completedList.map(renderRow)}</div>
        </section>
      ) : null}

      <TodoEditDrawer
        todo={editing}
        projects={projects}
        linkableTasks={linkableTasks}
        onClose={() => setEditing(null)}
        onUpdated={handleUpdated}
        onDeleted={handleDeletedFromDrawer}
      />
    </div>
  );
}
