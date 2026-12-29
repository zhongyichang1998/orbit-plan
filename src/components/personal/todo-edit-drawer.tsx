"use client";

import * as React from "react";
import { Link2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type {
  PersonalTodoDTO,
  PersonalTodoLinkedTaskDTO,
  Priority,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Drawer } from "@/components/ui/drawer";
import { toDateInputValue } from "@/components/personal/todo-utils";

interface TodoEditDrawerProps {
  todo: PersonalTodoDTO | null;
  projects: Array<{ id: string; code: string; name: string }>;
  linkableTasks: PersonalTodoLinkedTaskDTO[];
  onClose: () => void;
  onUpdated: (todo: PersonalTodoDTO) => void;
  onDeleted: (id: string) => void;
}

export function TodoEditDrawer({
  todo,
  projects,
  linkableTasks,
  onClose,
  onUpdated,
  onDeleted,
}: TodoEditDrawerProps) {
  const [draft, setDraft] = React.useState<PersonalTodoDTO | null>(todo);
  const [savingEdit, setSavingEdit] = React.useState(false);

  React.useEffect(() => {
    setDraft(todo);
  }, [todo]);

  const taskOptions = React.useMemo(() => {
    if (!draft) return [];
    const scoped = draft.projectId
      ? linkableTasks.filter((task) => task.projectId === draft.projectId)
      : linkableTasks;
    if (
      draft.linkedTaskId &&
      !scoped.some((task) => task.id === draft.linkedTaskId)
    ) {
      const current =
        draft.linkedTask?.id === draft.linkedTaskId
          ? draft.linkedTask
          : linkableTasks.find((task) => task.id === draft.linkedTaskId);
      return current ? [current, ...scoped] : scoped;
    }
    return scoped;
  }, [draft, linkableTasks]);

  const handleProjectChange = (nextProjectId: string | null) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const keepTask =
        nextProjectId !== null && prev.linkedTask?.projectId === nextProjectId;
      return {
        ...prev,
        projectId: nextProjectId,
        linkedTaskId: keepTask ? prev.linkedTaskId : null,
        linkedTask: keepTask ? prev.linkedTask : null,
      };
    });
  };

  const handleLinkedTaskChange = (taskId: string | null) => {
    const task = taskId
      ? taskOptions.find((item) => item.id === taskId) ?? null
      : null;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            linkedTaskId: task?.id ?? null,
            linkedTask: task,
            projectId: task?.projectId ?? prev.projectId,
          }
        : prev
    );
  };

  const handleSaveDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/v1/personal/todos/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draft.title,
          notes: draft.notes || null,
          isMyDay: draft.isMyDay,
          priority: draft.priority,
          dueDate: draft.dueDate
            ? `${toDateInputValue(draft.dueDate)}T09:00:00.000Z`
            : null,
          tags: draft.tags,
          projectId: draft.projectId || null,
          linkedTaskId: draft.linkedTaskId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "更新失败");
        return;
      }
      onUpdated(data.todo as PersonalTodoDTO);
      onClose();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDrawerDelete = async () => {
    if (!draft) return;
    const res = await fetch(`/api/v1/personal/todos/${draft.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onDeleted(draft.id);
      onClose();
    } else {
      toast.error("删除失败，请重试");
    }
  };

  return (
    <Drawer
      open={Boolean(todo)}
      onClose={onClose}
      title="编辑待办详情"
      subtitle={draft?.isMyDay ? "已加入今日待办" : "个人收件箱事项"}
    >
      {draft ? (
        <form onSubmit={handleSaveDrawer} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">标题</label>
            <Input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">备注</label>
            <Textarea
              value={draft.notes ?? ""}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder="补充上下文、检查点或参考链接"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">优先级</label>
              <Select
                value={draft.priority}
                onChange={(e) =>
                  setDraft({ ...draft, priority: e.target.value as Priority })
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
                value={toDateInputValue(draft.dueDate)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    dueDate: e.target.value ? `${e.target.value}T09:00:00.000Z` : null,
                  })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">
              标签（逗号或空格分隔）
            </label>
            <Input
              value={draft.tags.join(" ")}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  tags: e.target.value
                    .split(/[,，\s]+/)
                    .map((t) => t.trim())
                    .filter(Boolean),
                })
              }
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">
                关联项目（可选）
              </label>
              <Select
                value={draft.projectId ?? ""}
                onChange={(e) => handleProjectChange(e.target.value || null)}
              >
                <option value="">不关联项目</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">
                关联项目任务（可选）
              </label>
              <Select
                value={draft.linkedTaskId ?? ""}
                onChange={(e) => handleLinkedTaskChange(e.target.value || null)}
              >
                <option value="">不关联任务</option>
                {taskOptions.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.project.code} · {task.wbsCode} · {task.title}
                  </option>
                ))}
              </Select>
              <p className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                <Link2 className="h-3 w-3 shrink-0" />
                仅轻量引用任务，不自动同步任务状态或进度
              </p>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={draft.isMyDay}
              onChange={(e) => setDraft({ ...draft, isMyDay: e.target.checked })}
            />
            加入「今日待办」视图
          </label>

          <div className="flex items-center justify-between border-t border-[var(--border)] pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
              onClick={handleDrawerDelete}
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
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
  );
}
