"use client";

import * as React from "react";
import { format, isBefore, isToday, startOfDay } from "date-fns";
import { zhCN } from "date-fns/locale";
import {
  Calendar,
  Check,
  FolderKanban,
  Plus,
  Search,
  Sun,
  Tag,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  type PersonalTodoDTO,
  type Priority,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Drawer } from "@/components/ui/drawer";

interface TodoWorkspaceProps {
  mode: "my-day" | "inbox";
  initialTodos: PersonalTodoDTO[];
  projects: Array<{ id: string; code: string; name: string }>;
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return format(new Date(iso), "yyyy-MM-dd");
}

function formatDueBadge(iso: string | null, completed: boolean): { text: string; overdue: boolean } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (isToday(date)) return { text: "今天", overdue: false };
  const overdue = !completed && isBefore(startOfDay(date), startOfDay(new Date()));
  return {
    text: format(date, "M月d日", { locale: zhCN }),
    overdue,
  };
}

export function TodoWorkspace({ mode, initialTodos, projects }: TodoWorkspaceProps) {
  const [todos, setTodos] = React.useState<PersonalTodoDTO[]>(initialTodos);
  const [newTitle, setNewTitle] = React.useState("");
  const [newPriority, setNewPriority] = React.useState<Priority>("MEDIUM");
  const [newDueDate, setNewDueDate] = React.useState(
    mode === "my-day" ? format(new Date(), "yyyy-MM-dd") : ""
  );
  const [newTags, setNewTags] = React.useState("");
  const [adding, setAdding] = React.useState(false);

  const [showCompleted, setShowCompleted] = React.useState(mode === "inbox");
  const [search, setSearch] = React.useState("");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("ALL");
  const [tagFilter, setTagFilter] = React.useState<string>("ALL");

  const [editing, setEditing] = React.useState<PersonalTodoDTO | null>(null);
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!feedback) return;
    toast.error(feedback);
    setFeedback(null);
  }, [feedback]);

  const allTags = React.useMemo(() => {
    const set = new Set<string>();
    for (const todo of todos) {
      for (const tag of todo.tags) set.add(tag);
    }
    return Array.from(set).sort();
  }, [todos]);

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;

    setAdding(true);
    setFeedback(null);
    try {
      const tags = newTags
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await fetch("/api/v1/personal/todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          isMyDay: mode === "my-day",
          priority: newPriority,
          dueDate: newDueDate ? `${newDueDate}T09:00:00.000Z` : null,
          tags,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error ?? "创建失败");
        return;
      }
      setTodos((prev) => [data.todo as PersonalTodoDTO, ...prev]);
      setNewTitle("");
      setNewTags("");
    } catch {
      setFeedback("网络异常，请重试");
    } finally {
      setAdding(false);
    }
  };

  const patchTodo = async (id: string, payload: Record<string, unknown>) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/personal/todos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error ?? "更新失败");
      return null;
    }
    const updated = data.todo as PersonalTodoDTO;
    setTodos((prev) => prev.map((t) => (t.id === id ? updated : t)));
    return updated;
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

  const handleSaveDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    try {
      const updated = await patchTodo(editing.id, {
        title: editing.title,
        notes: editing.notes || null,
        isMyDay: editing.isMyDay,
        priority: editing.priority,
        dueDate: editing.dueDate ? `${toDateInputValue(editing.dueDate)}T09:00:00.000Z` : null,
        tags: editing.tags,
        projectId: editing.projectId || null,
      });
      if (updated) {
        setEditing(null);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/v1/personal/todos/${id}`, { method: "DELETE" });
    if (res.ok) {
      setTodos((prev) => prev.filter((t) => t.id !== id));
      if (editing?.id === id) setEditing(null);
    } else {
      setFeedback("删除失败，请重试");
    }
  };

  const filteredTodos = React.useMemo(() => {
    return todos.filter((todo) => {
      if (mode === "my-day") {
        const isOverdueOrToday =
          todo.dueDate && isBefore(startOfDay(new Date(todo.dueDate)), new Date(Date.now() + 86400000));
        if (!todo.isMyDay && !isOverdueOrToday) return false;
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
    mode === "my-day"
      ? activeList.filter(
          (t) =>
            t.dueDate &&
            isBefore(startOfDay(new Date(t.dueDate)), startOfDay(new Date()))
        )
      : [];
  const todayOrRegularList =
    mode === "my-day"
      ? activeList.filter(
          (t) =>
            !t.dueDate ||
            !isBefore(startOfDay(new Date(t.dueDate)), startOfDay(new Date()))
        )
      : activeList;

  const renderTodoRow = (todo: PersonalTodoDTO) => {
    const due = formatDueBadge(todo.dueDate, todo.completed);
    return (
      <div
        key={todo.id}
        className={cn(
          "surface-interactive group flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3.5 shadow-[var(--shadow-card)] hover:border-[var(--primary)]/25",
          todo.completed && "bg-[var(--muted)]/55 opacity-75"
        )}
      >
        <button
          type="button"
          onClick={() => handleToggleComplete(todo)}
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

        <button
          type="button"
          onClick={() => setEditing(todo)}
          className="min-w-0 flex-1 text-left"
        >
          <div
            className={cn(
              "text-sm font-medium text-[var(--foreground)] transition-colors duration-200",
              todo.completed && "line-through text-[var(--muted-foreground)]"
            )}
          >
            {todo.title}
          </div>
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
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {mode === "inbox" ? (
            <button
              type="button"
              onClick={() => handleToggleMyDay(todo)}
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
            onClick={() => handleDelete(todo.id)}
            title="删除待办"
            className="rounded-md p-1.5 text-[var(--muted-foreground)] opacity-0 transition-all hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] group-hover:opacity-100"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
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

      {/* Quick Add Form */}
      <form
        onSubmit={handleAddTodo}
        className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-[var(--shadow-card)] backdrop-blur-sm transition-all duration-200 focus-within:border-[var(--primary)]/35 focus-within:shadow-[var(--shadow-card-hover)]"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <Input
            placeholder={
              mode === "my-day"
                ? "添加今日要完成的事，按回车保存…"
                : "快速记录想法或待办事项，按回车保存…"
            }
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="border-0 bg-transparent px-2 text-sm shadow-none focus-visible:ring-0"
          />
          <Button type="submit" size="sm" disabled={adding || !newTitle.trim()}>
            <Plus className="h-4 w-4" />
            添加
          </Button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2.5">
          <Select
            aria-label="优先级"
            value={newPriority}
            onChange={(e) => setNewPriority(e.target.value as Priority)}
            className="h-8 w-24 text-xs"
          >
            <option value="URGENT">紧急</option>
            <option value="HIGH">高</option>
            <option value="MEDIUM">中</option>
            <option value="LOW">低</option>
          </Select>
          <Input
            type="date"
            aria-label="截止日期"
            value={newDueDate}
            onChange={(e) => setNewDueDate(e.target.value)}
            className="h-8 w-36 text-xs"
          />
          <Input
            placeholder="标签（空格或逗号分隔）"
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
            className="h-8 min-w-[160px] flex-1 text-xs"
          />
        </div>
      </form>

      {/* Inbox Filters */}
      {mode === "inbox" ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
            <Input
              placeholder="搜索标题或备注…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
          <Select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="w-28"
          >
            <option value="ALL">全部优先级</option>
            <option value="URGENT">紧急</option>
            <option value="HIGH">高</option>
            <option value="MEDIUM">中</option>
            <option value="LOW">低</option>
          </Select>
          <Select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="w-32"
          >
            <option value="ALL">全部标签</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </Select>
        </div>
      ) : null}

      {/* Overdue Section (My Day) */}
      {overdueList.length > 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--status-danger)]">
            已逾期提醒（{overdueList.length}）
          </h2>
          <div className="space-y-2">{overdueList.map(renderTodoRow)}</div>
        </section>
      ) : null}

      {/* Active List */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
          {mode === "my-day" ? `今日清单（${todayOrRegularList.length}）` : `待处理（${todayOrRegularList.length}）`}
        </h2>
        {todayOrRegularList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)]/60 py-10 text-center text-sm text-[var(--muted-foreground)]">
            {mode === "my-day"
              ? "今日待办已清空，享受高效的一天 ✨"
              : "没有匹配的待办事项"}
          </div>
        ) : (
          <div className="space-y-2">{todayOrRegularList.map(renderTodoRow)}</div>
        )}
      </section>

      {/* Completed List */}
      {showCompleted && completedList.length > 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            已完成（{completedList.length}）
          </h2>
          <div className="space-y-2">{completedList.map(renderTodoRow)}</div>
        </section>
      ) : null}

      {/* Edit Drawer */}
      <Drawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="编辑待办详情"
        subtitle={editing?.isMyDay ? "已加入今日待办" : "个人收件箱事项"}
      >
        {editing ? (
          <form onSubmit={handleSaveDrawer} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">标题</label>
              <Input
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">备注</label>
              <Textarea
                value={editing.notes ?? ""}
                onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                placeholder="补充上下文、检查点或参考链接"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">优先级</label>
                <Select
                  value={editing.priority}
                  onChange={(e) =>
                    setEditing({ ...editing, priority: e.target.value as Priority })
                  }
                >
                  <option value="URGENT">紧急</option>
                  <option value="HIGH">高</option>
                  <option value="MEDIUM">中</option>
                  <option value="LOW">低</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">截止日期</label>
                <Input
                  type="date"
                  value={toDateInputValue(editing.dueDate)}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      dueDate: e.target.value ? `${e.target.value}T09:00:00.000Z` : null,
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">标签（逗号或空格分隔）</label>
              <Input
                value={editing.tags.join(" ")}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    tags: e.target.value
                      .split(/[,，\s]+/)
                      .map((t) => t.trim())
                      .filter(Boolean),
                  })
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">关联项目（可选）</label>
              <Select
                value={editing.projectId ?? ""}
                onChange={(e) =>
                  setEditing({ ...editing, projectId: e.target.value || null })
                }
              >
                <option value="">不关联项目</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </Select>
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--foreground)]">
              <input
                type="checkbox"
                checked={editing.isMyDay}
                onChange={(e) => setEditing({ ...editing, isMyDay: e.target.checked })}
              />
              加入「今日待办」视图
            </label>

            <div className="flex items-center justify-between border-t border-[var(--border)] pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                onClick={() => handleDelete(editing.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                  取消
                </Button>
                <Button type="submit" size="sm" disabled={savingEdit}>
                  {savingEdit ? "保存中…" : "保存修改"}
                </Button>
              </div>
            </div>
          </form>
        ) : null}
      </Drawer>
    </div>
  );
}
