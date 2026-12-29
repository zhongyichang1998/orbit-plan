"use client";

import * as React from "react";
import { format } from "date-fns";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import type { PersonalTodoDTO, Priority } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

interface TodoQuickAddProps {
  mode: "my-day" | "inbox";
  onCreated: (todo: PersonalTodoDTO) => void;
}

export function TodoQuickAdd({ mode, onCreated }: TodoQuickAddProps) {
  const [newTitle, setNewTitle] = React.useState("");
  const [newPriority, setNewPriority] = React.useState<Priority>("MEDIUM");
  const [newDueDate, setNewDueDate] = React.useState(
    mode === "my-day" ? format(new Date(), "yyyy-MM-dd") : ""
  );
  const [newTags, setNewTags] = React.useState("");
  const [adding, setAdding] = React.useState(false);

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;

    setAdding(true);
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
        toast.error(data.error ?? "创建失败");
        return;
      }
      onCreated(data.todo as PersonalTodoDTO);
      setNewTitle("");
      setNewTags("");
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setAdding(false);
    }
  };

  return (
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
  );
}
