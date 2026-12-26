"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { CheckCircle2, Clock, Diamond } from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  TASK_STATUS_LABELS,
  type TaskStatus,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";

interface MyTasksClientProps {
  initialTasks: WbsTaskDTO[];
  canEdit: boolean;
  isPersonal?: boolean;
}

export function MyTasksClient({
  initialTasks,
  canEdit,
  isPersonal = false,
}: MyTasksClientProps) {
  const [tasks, setTasks] = React.useState<WbsTaskDTO[]>(initialTasks);
  const [statusFilter, setStatusFilter] = React.useState<string>("OPEN");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loggingTaskId, setLoggingTaskId] = React.useState<string | null>(null);
  const [customHoursByTask, setCustomHoursByTask] = React.useState<Record<string, string>>({});

  const showQuickLog = canEdit && !isPersonal;

  const handleStatusChange = async (task: WbsTaskDTO, nextStatus: TaskStatus) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${task.projectId}/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: data.error ?? "更新状态失败" });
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

  const handleQuickLog = async (task: WbsTaskDTO, hours: number) => {
    if (!Number.isFinite(hours) || hours < 0.5 || hours > 24) {
      setFeedback({ type: "err", text: "快捷报工需在 0.5 ~ 24 小时之间" });
      return;
    }
    setLoggingTaskId(task.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/timesheets/quick-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: task.projectId,
          taskId: task.id,
          hours,
          billable: true,
          costType: "OPEX",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "快捷报工失败" });
        return;
      }
      setCustomHoursByTask((prev) => ({ ...prev, [task.id]: "" }));
      setFeedback({
        type: "ok",
        text: `已为「${task.wbsCode} ${task.title}」记工时 +${data.loggedHours}h（已写入 ${data.weekStart} 周草稿工时单）`,
      });
    } catch {
      setFeedback({ type: "err", text: "网络异常，请重试" });
    } finally {
      setLoggingTaskId(null);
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
            {showQuickLog
              ? "跨项目聚合指派给你的 WBS 任务与里程碑，支持直接更新状态与一键快捷记工时"
              : "跨项目聚合指派给你的 WBS 任务与里程碑，可在此直接更新状态"}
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
        <div
          className={cn(
            "flex items-center justify-between rounded-lg border px-3.5 py-2 text-xs",
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          )}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className="ml-4 font-medium underline opacity-80 hover:opacity-100"
            onClick={() => setFeedback(null)}
          >
            关闭
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-[var(--muted-foreground)]">
            <CheckCircle2 className="h-6 w-6 text-emerald-500" />
            暂无符合条件的指派任务
          </div>
        ) : (
          <table className={cn("w-full text-left text-sm", showQuickLog ? "min-w-[940px]" : "min-w-[720px]")}>
            <thead className="border-b border-[var(--border)] bg-slate-50/70 text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="px-5 py-3 font-medium">任务 / WBS</th>
                <th className="px-4 py-3 font-medium">所属项目</th>
                <th className="px-4 py-3 font-medium">优先级</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium">进度</th>
                {showQuickLog ? (
                  <th className="px-4 py-3 font-medium">快捷报工</th>
                ) : null}
                <th className="px-5 py-3 text-right font-medium">截止日期</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((task) => {
                const isBusy = loggingTaskId === task.id;
                const customVal = customHoursByTask[task.id] ?? "";
                return (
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
                    {showQuickLog ? (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            disabled={isBusy}
                            onClick={() => void handleQuickLog(task, 2)}
                          >
                            +2h
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            disabled={isBusy}
                            onClick={() => void handleQuickLog(task, 4)}
                          >
                            +4h
                          </Button>
                          <Input
                            type="number"
                            min={0.5}
                            max={24}
                            step={0.5}
                            placeholder="自定义"
                            value={customVal}
                            disabled={isBusy}
                            onChange={(e) =>
                              setCustomHoursByTask((prev) => ({
                                ...prev,
                                [task.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && customVal.trim()) {
                                e.preventDefault();
                                void handleQuickLog(task, Number.parseFloat(customVal));
                              }
                            }}
                            className="h-7 w-16 px-1.5 text-center text-[11px] tabular-nums"
                            aria-label="自定义报工工时"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-1.5 text-[11px] text-[var(--primary)]"
                            disabled={isBusy || !customVal.trim()}
                            onClick={() => void handleQuickLog(task, Number.parseFloat(customVal))}
                            title="记入本周草稿工时单"
                          >
                            <Clock className="h-3 w-3" />
                            记
                          </Button>
                        </div>
                      </td>
                    ) : null}
                    <td className="px-5 py-3 text-right text-xs tabular-nums text-[var(--muted-foreground)]">
                      {task.endDate ? format(new Date(task.endDate), "yyyy-MM-dd") : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
