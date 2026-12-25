"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { CheckCircle2, Diamond } from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  TASK_STATUS_LABELS,
  type TaskStatus,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";

interface MyTasksClientProps {
  initialTasks: WbsTaskDTO[];
  canEdit: boolean;
}

export function MyTasksClient({ initialTasks, canEdit }: MyTasksClientProps) {
  const [tasks, setTasks] = React.useState<WbsTaskDTO[]>(initialTasks);
  const [statusFilter, setStatusFilter] = React.useState<string>("OPEN");
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const handleStatusChange = async (task: WbsTaskDTO, nextStatus: TaskStatus) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${task.projectId}/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error ?? "更新状态失败");
      return;
    }
    const updated = data.task as WbsTaskDTO | null;
    if (updated) {
      setTasks((prev) =>
        prev.map((item) =>
          item.id === task.id ? { ...updated, project: task.project } : item
        )
      );
    }
  };

  const filtered = tasks.filter((t) => {
    if (statusFilter === "OPEN") return t.status !== "DONE";
    if (statusFilter === "ALL") return true;
    return t.status === statusFilter;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">我的任务</h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            跨项目聚合指派给你的 WBS 任务与里程碑，可在此直接更新状态
          </p>
        </div>

        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-36"
        >
          <option value="OPEN">未完成</option>
          <option value="ALL">全部状态</option>
          <option value="TODO">待处理</option>
          <option value="IN_PROGRESS">进行中</option>
          <option value="IN_REVIEW">评审中</option>
          <option value="DONE">已完成</option>
        </Select>
      </div>

      {feedback ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {feedback}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-[var(--muted-foreground)]">
            <CheckCircle2 className="h-6 w-6 text-emerald-500" />
            暂无符合条件的指派任务
          </div>
        ) : (
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-slate-50/70 text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="px-5 py-3 font-medium">任务 / WBS</th>
                <th className="px-4 py-3 font-medium">所属项目</th>
                <th className="px-4 py-3 font-medium">优先级</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium">进度</th>
                <th className="px-5 py-3 text-right font-medium">截止日期</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((task) => (
                <tr key={task.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3">
                    <Link
                      href={`/projects/${task.projectId}`}
                      className="flex items-center gap-2 font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                    >
                      {task.type === "MILESTONE" ? (
                        <Diamond className="h-3.5 w-3.5 shrink-0 fill-amber-100 text-amber-600" />
                      ) : null}
                      <span>{task.title}</span>
                    </Link>
                    <div className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                      WBS {task.wbsCode}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <Link
                      href={`/projects/${task.projectId}`}
                      className="text-[var(--muted-foreground)] hover:text-[var(--primary)]"
                    >
                      {task.project?.code} · {task.project?.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        PRIORITY_STYLES[task.priority]
                      )}
                    >
                      {PRIORITY_LABELS[task.priority]}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {canEdit ? (
                      <Select
                        value={task.status}
                        onChange={(e) => handleStatusChange(task, e.target.value as TaskStatus)}
                        className="h-8 w-28 text-xs"
                      >
                        <option value="TODO">待处理</option>
                        <option value="IN_PROGRESS">进行中</option>
                        <option value="IN_REVIEW">评审中</option>
                        <option value="DONE">已完成</option>
                      </Select>
                    ) : (
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {TASK_STATUS_LABELS[task.status]}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Progress value={task.progress} className="w-20" />
                      <span className="text-xs tabular-nums text-[var(--muted-foreground)]">
                        {task.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right text-xs tabular-nums text-[var(--muted-foreground)]">
                    {task.endDate ? format(new Date(task.endDate), "yyyy-MM-dd") : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
