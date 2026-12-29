"use client";

import * as React from "react";
import { toast } from "sonner";
import { resolveTaskLeafStatusProgress } from "@/lib/wbs-task-rules";
import type { WbsStructureOperation } from "@/lib/wbs-structure";
import type {
  Priority,
  ProjectDTO,
  TaskDependencyDTO,
  TaskStatus,
  TaskType,
  WbsTaskDTO,
} from "@/types/domain";

interface ServerTaskResult {
  tasks?: WbsTaskDTO[];
  projectProgress?: number;
}

export function applyOptimisticTaskPatch(
  task: WbsTaskDTO,
  payload: Record<string, unknown>,
  hasChildren: boolean
): WbsTaskDTO {
  const next: WbsTaskDTO = { ...task };
  const requestedStatus =
    typeof payload.status === "string" ? (payload.status as TaskStatus) : undefined;
  const requestedProgress =
    typeof payload.progress === "number" ? payload.progress : undefined;
  if (requestedStatus !== undefined || requestedProgress !== undefined) {
    if (hasChildren) {
      if (requestedStatus !== undefined) next.status = requestedStatus;
      if (requestedProgress !== undefined) next.progress = requestedProgress;
    } else {
      const leaf = resolveTaskLeafStatusProgress({
        existingStatus: task.status,
        existingProgress: task.progress,
        requestedStatus,
        requestedProgress,
      });
      next.status = leaf.nextStatus;
      if (leaf.nextProgress !== undefined) next.progress = leaf.nextProgress;
    }
  }
  if (typeof payload.title === "string") next.title = payload.title;
  if (payload.description !== undefined) {
    next.description = typeof payload.description === "string" ? payload.description : null;
  }
  if (typeof payload.type === "string") next.type = payload.type as TaskType;
  if (typeof payload.priority === "string") next.priority = payload.priority as Priority;
  if (typeof payload.estimatedHours === "number") next.estimatedHours = payload.estimatedHours;
  if (payload.estimatedHours === null) next.estimatedHours = null;
  if (payload.assigneeId !== undefined) {
    next.assigneeId = typeof payload.assigneeId === "string" ? payload.assigneeId : null;
    if (!next.assigneeId) next.assignee = null;
  }
  if (payload.parentId !== undefined) {
    next.parentId = typeof payload.parentId === "string" ? payload.parentId : null;
  }

  if (requestedProgress === 100 && !hasChildren) next.progress = 100;
  if (typeof payload.startDate === "string" || payload.startDate === null) {
    next.startDate = payload.startDate;
  }
  if (typeof payload.endDate === "string" || payload.endDate === null) {
    next.endDate = payload.endDate;
  }
  if (next.type === "MILESTONE" && next.startDate) {
    next.endDate = next.startDate;
  } else if (next.startDate && next.endDate) {
    if (new Date(next.endDate).getTime() < new Date(next.startDate).getTime()) {
      next.endDate = next.startDate;
    }
  }
  return next;
}

export function useProjectWbsActions(params: {
  projectId: string;
  project: ProjectDTO;
  tasks: WbsTaskDTO[];
  setTasks: React.Dispatch<React.SetStateAction<WbsTaskDTO[]>>;
  setProject: React.Dispatch<React.SetStateAction<ProjectDTO>>;
  dependencies: TaskDependencyDTO[];
  setDependencies: React.Dispatch<React.SetStateAction<TaskDependencyDTO[]>>;
  markAnalyticsDirty: () => void;
}) {
  const {
    projectId,
    tasks,
    setTasks,
    setProject,
    setDependencies,
    markAnalyticsDirty,
  } = params;
  const project = params.project;
  const tasksRef = React.useRef(tasks);
  const depsRef = React.useRef(params.dependencies);
  const requestSeqRef = React.useRef(0);
  const inFlightCountRef = React.useRef(0);
  const taskSeqRef = React.useRef(new Map<string, number>());
  const pendingOptimisticRef = React.useRef(new Map<string, WbsTaskDTO>());
  const taskQueueRef = React.useRef(new Map<string, Promise<void>>());
  tasksRef.current = tasks;
  depsRef.current = params.dependencies;

  const mutateTasks = React.useCallback(
    (updater: (prev: WbsTaskDTO[]) => WbsTaskDTO[]) => {
      const next = updater(tasksRef.current);
      tasksRef.current = next;
      setTasks(next);
    },
    [setTasks]
  );

  const applyServerTaskResult = React.useCallback(
    (data: ServerTaskResult) => {
      if (Array.isArray(data.tasks)) {
        const pending = pendingOptimisticRef.current;
        const nextTasks =
          pending.size > 0
            ? data.tasks.map((task) => pending.get(task.id) ?? task)
            : data.tasks;
        tasksRef.current = nextTasks;
        setTasks(nextTasks);
      }
      if (typeof data.projectProgress === "number") {
        setProject((prev) => ({ ...prev, progress: data.projectProgress! }));
      }
      markAnalyticsDirty();
    },
    [markAnalyticsDirty, setProject, setTasks]
  );

  const handleUpdateTask = React.useCallback(
    async (taskId: string, payload: Record<string, unknown>) => {
      const prevTask = tasksRef.current.find((t) => t.id === taskId);
      if (!prevTask) return;
      const hasChildren = tasksRef.current.some((t) => t.parentId === taskId);
      const optimistic = applyOptimisticTaskPatch(prevTask, payload, hasChildren);
      const requestSeq = ++requestSeqRef.current;
      taskSeqRef.current.set(taskId, requestSeq);
      pendingOptimisticRef.current.set(taskId, optimistic);
      // 0ms optimistic update before any queue scheduling or network I/O.
      mutateTasks((list) => list.map((t) => (t.id === taskId ? optimistic : t)));
      inFlightCountRef.current += 1;

      const runRequest = async () => {
        try {
          const res = await fetch(`/api/v1/projects/${projectId}/tasks/${taskId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok) {
            if (taskSeqRef.current.get(taskId) === requestSeq) {
              taskSeqRef.current.delete(taskId);
              pendingOptimisticRef.current.delete(taskId);
              mutateTasks((list) => list.map((t) => (t.id === taskId ? prevTask : t)));
            }
            toast.error(data.error ?? "更新任务失败");
            return;
          }
          if (Array.isArray(data.warnings) && data.warnings.length > 0) {
            data.warnings.forEach((msg: unknown) => toast.warning(String(msg)));
          }
          const isLatestForTask = taskSeqRef.current.get(taskId) === requestSeq;
          if (isLatestForTask) {
            taskSeqRef.current.delete(taskId);
            pendingOptimisticRef.current.delete(taskId);
          }
          const isLastInFlight = inFlightCountRef.current <= 1;
          const isLatestGlobal = requestSeq === requestSeqRef.current;
          if (isLastInFlight || (isLatestGlobal && isLatestForTask)) {
            applyServerTaskResult(data);
          } else if (isLatestForTask && Array.isArray(data.tasks)) {
            const serverTask = data.tasks.find((t: WbsTaskDTO) => t.id === taskId);
            if (serverTask) {
              mutateTasks((list) => list.map((t) => (t.id === taskId ? serverTask : t)));
            }
          }
          if (Array.isArray(data.cascadedTaskIds) && data.cascadedTaskIds.length > 0) {
            toast.success(`已按依赖关系自动顺延 ${data.cascadedTaskIds.length} 项后置任务排期`);
          }
        } catch {
          if (taskSeqRef.current.get(taskId) === requestSeq) {
            taskSeqRef.current.delete(taskId);
            pendingOptimisticRef.current.delete(taskId);
            mutateTasks((list) => list.map((t) => (t.id === taskId ? prevTask : t)));
          }
          toast.error("网络异常，更新任务失败");
        } finally {
          inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
        }
      };

      const previous = taskQueueRef.current.get(taskId) ?? Promise.resolve();
      const tailPromise = previous.then(runRequest, runRequest).catch(() => {});
      taskQueueRef.current.set(taskId, tailPromise);
      void tailPromise.finally(() => {
        if (taskQueueRef.current.get(taskId) === tailPromise) {
          taskQueueRef.current.delete(taskId);
        }
      });
      await tailPromise;
    },
    [applyServerTaskResult, mutateTasks, projectId]
  );

  const handleUpdateStatus = React.useCallback(
    async (taskId: string, status: TaskStatus) => {
      await handleUpdateTask(taskId, { status });
    },
    [handleUpdateTask]
  );

  const handleUpdateDates = React.useCallback(
    async (
      taskId: string,
      startDate: Date,
      endDate: Date,
      opts?: { cascadeDependents?: boolean; respectCalendar?: boolean }
    ) => {
      await handleUpdateTask(taskId, {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        cascadeDependents: Boolean(opts?.cascadeDependents),
        respectCalendar: Boolean(opts?.respectCalendar),
      });
    },
    [handleUpdateTask]
  );

  const handleStructureMove = React.useCallback(
    async (taskId: string, operation: WbsStructureOperation) => {
      try {
        const res = await fetch(
          `/api/v1/projects/${projectId}/tasks/${taskId}/structure`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ operation }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error ?? "调整任务结构失败");
          return;
        }
        applyServerTaskResult(data);
      } catch {
        toast.error("网络异常，调整任务结构失败");
      }
    },
    [applyServerTaskResult, projectId]
  );

  const handleDeleteTask = React.useCallback(
    async (taskId: string) => {
      const snapshotTasks = tasksRef.current;
      const snapshotDeps = depsRef.current;
      const removeIds = new Set<string>([taskId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const task of snapshotTasks) {
          if (task.parentId && removeIds.has(task.parentId) && !removeIds.has(task.id)) {
            removeIds.add(task.id);
            changed = true;
          }
        }
      }
      mutateTasks((list) => list.filter((t) => !removeIds.has(t.id)));
      setDependencies((prev) =>
        prev.filter((d) => !removeIds.has(d.predecessorId) && !removeIds.has(d.successorId))
      );
      try {
        const res = await fetch(`/api/v1/projects/${projectId}/tasks/${taskId}`, {
          method: "DELETE",
        });
        const data = await res.json();
        if (!res.ok) {
          tasksRef.current = snapshotTasks;
          setTasks(snapshotTasks);
          depsRef.current = snapshotDeps;
          setDependencies(snapshotDeps);
          toast.error(data.error ?? "删除任务失败");
          return;
        }
        applyServerTaskResult(data);
      } catch {
        tasksRef.current = snapshotTasks;
        setTasks(snapshotTasks);
        depsRef.current = snapshotDeps;
        setDependencies(snapshotDeps);
        toast.error("网络异常，删除任务失败");
      }
    },
    [applyServerTaskResult, mutateTasks, projectId, setDependencies, setTasks]
  );

  const handleInlineCreateTask = React.useCallback(
    async (parentId: string | null, title: string, estimatedHours: number): Promise<boolean> => {
      const trimmed = title.trim();
      if (!trimmed) return false;
      const currentTasks = tasksRef.current;
      const parent = parentId ? currentTasks.find((t) => t.id === parentId) : null;
      const projectStart = project.startDate ?? new Date().toISOString();
      const defaultStart = parent?.startDate ?? projectStart;
      const defaultEnd =
        parent?.endDate ??
        project.endDate ??
        new Date(Date.now() + 86400000 * 4).toISOString();
      try {
        const res = await fetch(`/api/v1/projects/${projectId}/tasks`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            parentId,
            title: trimmed,
            type: "TASK",
            priority: "MEDIUM",
            assigneeId: null,
            startDate: defaultStart,
            endDate: defaultEnd,
            estimatedHours: Number.isFinite(estimatedHours) && estimatedHours >= 0 ? estimatedHours : 8,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error ?? "快速创建任务失败");
          return false;
        }
        applyServerTaskResult(data);
        return true;
      } catch {
        toast.error("网络异常，快速创建任务失败");
        return false;
      }
    },
    [applyServerTaskResult, project, projectId]
  );

  return {
    applyServerTaskResult,
    handleUpdateTask,
    handleUpdateStatus,
    handleUpdateDates,
    handleStructureMove,
    handleDeleteTask,
    handleInlineCreateTask,
  };
}