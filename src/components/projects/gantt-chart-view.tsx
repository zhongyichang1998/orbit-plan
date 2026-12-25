"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Diamond,
  FolderOpen,
} from "lucide-react";
import {
  barWidthPx,
  buildTimelineColumns,
  COLUMN_WIDTH_BY_ZOOM,
  computeTimelineRange,
  dateToOffsetPx,
  shiftDateByDays,
  type GanttZoom,
} from "@/lib/gantt";
import { cn } from "@/lib/utils";
import type { WbsTaskDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";

const ROW_HEIGHT = 40;

interface DragState {
  taskId: string;
  mode: "move" | "resize-left" | "resize-right";
  originX: number;
  origStart: Date;
  origEnd: Date;
  deltaDays: number;
  moved: boolean;
  isMilestone: boolean;
}

interface GanttChartViewProps {
  tasks: WbsTaskDTO[];
  projectStart: string | null;
  projectEnd: string | null;
  collapsedIds: Set<string>;
  canEdit: boolean;
  onToggleCollapse: (taskId: string) => void;
  onSelectTask: (task: WbsTaskDTO) => void;
  onUpdateDates: (taskId: string, startDate: Date, endDate: Date) => Promise<void>;
}

export function GanttChartView({
  tasks,
  projectStart,
  projectEnd,
  collapsedIds,
  canEdit,
  onToggleCollapse,
  onSelectTask,
  onUpdateDates,
}: GanttChartViewProps) {
  const [zoom, setZoom] = React.useState<GanttZoom>("week");
  const [dragState, setDragState] = React.useState<DragState | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const pxPerDay = COLUMN_WIDTH_BY_ZOOM[zoom];

  const parentSet = React.useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) if (t.parentId) set.add(t.parentId);
    return set;
  }, [tasks]);

  const byId = React.useMemo(() => {
    const map = new Map<string, WbsTaskDTO>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const visibleTasks = React.useMemo(() => {
    return tasks.filter((task) => {
      let currentParent = task.parentId;
      while (currentParent) {
        if (collapsedIds.has(currentParent)) return false;
        currentParent = byId.get(currentParent)?.parentId ?? null;
      }
      return true;
    });
  }, [tasks, collapsedIds, byId]);

  const range = React.useMemo(
    () => computeTimelineRange(tasks, projectStart, projectEnd),
    [tasks, projectStart, projectEnd]
  );

  const { groups, ticks } = React.useMemo(
    () => buildTimelineColumns(range.rangeStart, range.totalDays, zoom),
    [range, zoom]
  );

  const totalWidth = range.totalDays * pxPerDay;
  const todayOffset = dateToOffsetPx(new Date(), range.rangeStart, pxPerDay);

  const scrollToToday = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const target = Math.max(0, todayOffset - el.clientWidth / 3);
    el.scrollTo({ left: target, behavior: "smooth" });
  }, [todayOffset]);

  React.useEffect(() => {
    scrollToToday();
  }, [zoom, scrollToToday]);

  const startDrag = (
    e: React.PointerEvent,
    task: WbsTaskDTO,
    mode: DragState["mode"]
  ) => {
    if (!canEdit || !task.startDate) return;
    const hasChildren = parentSet.has(task.id);
    if (task.type === "PHASE" && hasChildren) return;

    e.stopPropagation();
    e.preventDefault();

    const origStart = new Date(task.startDate);
    const origEnd = task.endDate ? new Date(task.endDate) : origStart;

    setDragState({
      taskId: task.id,
      mode,
      originX: e.clientX,
      origStart,
      origEnd,
      deltaDays: 0,
      moved: false,
      isMilestone: task.type === "MILESTONE",
    });
  };

  React.useEffect(() => {
    if (!dragState) return;

    const handleMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.originX;
      const deltaDays = Math.round(dx / pxPerDay);
      const moved = dragState.moved || Math.abs(dx) >= 4;
      setDragState((prev) => (prev ? { ...prev, deltaDays, moved } : null));
    };

    const handleUp = async () => {
      const snapshot = dragState;
      setDragState(null);

      if (!snapshot.moved || snapshot.deltaDays === 0) {
        const target = byId.get(snapshot.taskId);
        if (target && !snapshot.moved) onSelectTask(target);
        return;
      }

      let nextStart = snapshot.origStart;
      let nextEnd = snapshot.origEnd;

      if (snapshot.mode === "move" || snapshot.isMilestone) {
        nextStart = shiftDateByDays(snapshot.origStart, snapshot.deltaDays);
        nextEnd = snapshot.isMilestone
          ? nextStart
          : shiftDateByDays(snapshot.origEnd, snapshot.deltaDays);
      } else if (snapshot.mode === "resize-left") {
        const candidate = shiftDateByDays(snapshot.origStart, snapshot.deltaDays);
        nextStart = candidate.getTime() <= snapshot.origEnd.getTime() ? candidate : snapshot.origEnd;
      } else if (snapshot.mode === "resize-right") {
        const candidate = shiftDateByDays(snapshot.origEnd, snapshot.deltaDays);
        nextEnd = candidate.getTime() >= snapshot.origStart.getTime() ? candidate : snapshot.origStart;
      }

      await onUpdateDates(snapshot.taskId, nextStart, nextEnd);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [dragState, pxPerDay, byId, onSelectTask, onUpdateDates]);

  const computeEffectiveDates = (task: WbsTaskDTO): { start: Date; end: Date } | null => {
    if (!task.startDate) return null;
    const baseStart = new Date(task.startDate);
    const baseEnd = task.endDate ? new Date(task.endDate) : baseStart;
    if (!dragState || dragState.taskId !== task.id) {
      return { start: baseStart, end: baseEnd };
    }
    if (dragState.mode === "move" || dragState.isMilestone) {
      const s = shiftDateByDays(dragState.origStart, dragState.deltaDays);
      const e = dragState.isMilestone ? s : shiftDateByDays(dragState.origEnd, dragState.deltaDays);
      return { start: s, end: e };
    }
    if (dragState.mode === "resize-left") {
      const c = shiftDateByDays(dragState.origStart, dragState.deltaDays);
      return {
        start: c.getTime() <= dragState.origEnd.getTime() ? c : dragState.origEnd,
        end: dragState.origEnd,
      };
    }
    const c = shiftDateByDays(dragState.origEnd, dragState.deltaDays);
    return {
      start: dragState.origStart,
      end: c.getTime() >= dragState.origStart.getTime() ? c : dragState.origStart,
    };
  };

  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)] py-16 text-center text-sm text-[var(--muted-foreground)]">
        暂无排期数据，请先在 WBS 树中添加带有起止日期的任务。
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[var(--muted-foreground)]">
          提示：拖拽任务条可整体调整排期，拖拽左右边缘可伸缩工期，点击任务打开详情抽屉
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-[var(--border)] bg-[var(--card)] p-0.5">
            {(
              [
                { value: "day", label: "日" },
                { value: "week", label: "周" },
                { value: "month", label: "月" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setZoom(opt.value)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                  zoom === opt.value
                    ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={scrollToToday}>
            <Crosshair className="h-3.5 w-3.5" />
            定位今天
          </Button>
        </div>
      </div>

      {/* Split-pane synchronized Gantt */}
      <div className="flex overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        {/* Left Sticky WBS List */}
        <div className="w-[240px] shrink-0 border-r border-[var(--border)] bg-[var(--card)] sm:w-[270px]">
          <div className="flex h-14 items-center border-b border-[var(--border)] bg-slate-50/90 px-3 text-xs font-semibold text-[var(--muted-foreground)]">
            WBS 任务结构
          </div>
          <div className="divide-y divide-[var(--border)]">
            {visibleTasks.map((task) => {
              const depth = Math.max(0, task.wbsCode.split(".").length - 1);
              const hasChildren = parentSet.has(task.id);
              const isCollapsed = collapsedIds.has(task.id);
              const isPhase = task.type === "PHASE";
              const isMilestone = task.type === "MILESTONE";

              return (
                <div
                  key={task.id}
                  style={{ height: ROW_HEIGHT, paddingLeft: `${12 + depth * 14}px` }}
                  className={cn(
                    "flex items-center gap-1.5 pr-2 text-xs",
                    isPhase ? "bg-slate-50/60 font-semibold" : "hover:bg-slate-50/80"
                  )}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={() => onToggleCollapse(task.id)}
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                  ) : (
                    <span className="inline-block w-4 shrink-0" />
                  )}

                  {isPhase ? (
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                  ) : isMilestone ? (
                    <Diamond className="h-3 w-3 shrink-0 fill-amber-100 text-amber-600" />
                  ) : (
                    <CheckSquare className="h-3 w-3 shrink-0 text-slate-400" />
                  )}

                  <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)]">
                    {task.wbsCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectTask(task)}
                    className="truncate text-left text-[var(--foreground)] hover:text-[var(--primary)]"
                    title={task.title}
                  >
                    {task.title}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Scrollable Timeline */}
        <div ref={scrollRef} className="relative flex-1 overflow-x-auto select-none">
          <div style={{ width: totalWidth }} className="relative">
            {/* Timeline Header (56px total = 28 + 28) */}
            <div className="sticky top-0 z-10 h-14 border-b border-[var(--border)] bg-slate-50/90">
              <div className="relative h-7 border-b border-[var(--border)]/70">
                {groups.map((g) => (
                  <div
                    key={`${g.label}-${g.leftPx}`}
                    style={{ left: g.leftPx, width: g.widthPx }}
                    className="absolute top-0 flex h-7 items-center border-r border-[var(--border)]/70 px-2 text-[11px] font-semibold text-slate-700"
                  >
                    <span className="truncate">{g.label}</span>
                  </div>
                ))}
              </div>
              <div className="relative h-7">
                {ticks.map((tick) => (
                  <div
                    key={tick.dateKey}
                    style={{ left: tick.leftPx, width: tick.widthPx }}
                    className={cn(
                      "absolute top-0 flex h-7 items-center justify-center border-r border-[var(--border)]/50 text-[10px] text-[var(--muted-foreground)]",
                      tick.isWeekend && "bg-slate-200/40"
                    )}
                  >
                    {tick.label}
                  </div>
                ))}
              </div>
            </div>

            {/* Body Rows & Grid */}
            <div
              className="relative"
              style={{ height: visibleTasks.length * ROW_HEIGHT }}
            >
              {/* Background columns */}
              {ticks.map((tick) => (
                <div
                  key={`bg-${tick.dateKey}`}
                  style={{ left: tick.leftPx, width: tick.widthPx }}
                  className={cn(
                    "pointer-events-none absolute inset-y-0 border-r border-[var(--border)]/40",
                    tick.isWeekend && "bg-slate-100/60"
                  )}
                />
              ))}

              {/* Today Line */}
              {todayOffset >= 0 && todayOffset <= totalWidth ? (
                <div
                  style={{ left: todayOffset + pxPerDay / 2 }}
                  className="pointer-events-none absolute inset-y-0 z-10 w-[2px] bg-rose-500/80"
                >
                  <span className="absolute -left-[14px] top-0 rounded-b bg-rose-500 px-1 py-0.5 text-[9px] font-semibold text-white">
                    今
                  </span>
                </div>
              ) : null}

              {/* Task Rows */}
              {visibleTasks.map((task, idx) => {
                const effective = computeEffectiveDates(task);
                const isPhase = task.type === "PHASE";
                const isMilestone = task.type === "MILESTONE";
                const hasChildren = parentSet.has(task.id);
                const isDraggingThis = dragState?.taskId === task.id;
                const locked = !canEdit || (isPhase && hasChildren);

                let barLeft = 0;
                let barWidth = 0;
                if (effective) {
                  barLeft = dateToOffsetPx(effective.start, range.rangeStart, pxPerDay);
                  barWidth = barWidthPx(effective.start, effective.end, pxPerDay);
                }

                return (
                  <div
                    key={`row-${task.id}`}
                    style={{ top: idx * ROW_HEIGHT, height: ROW_HEIGHT }}
                    className={cn(
                      "absolute inset-x-0 border-b border-[var(--border)]/70",
                      isPhase && "bg-slate-50/40"
                    )}
                  >
                    {effective ? (
                      isMilestone ? (
                        <div
                          style={{ left: barLeft + pxPerDay / 2 - 8, top: 12 }}
                          onPointerDown={(e) => startDrag(e, task, "move")}
                          onClick={() => {
                            if (!canEdit) onSelectTask(task);
                          }}
                          className={cn(
                            "absolute z-20 flex items-center",
                            locked ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
                          )}
                        >
                          <div
                            className={cn(
                              "h-4 w-4 rotate-45 rounded-[2px] border-2 shadow-sm transition-transform hover:scale-110",
                              task.status === "DONE"
                                ? "border-emerald-700 bg-emerald-500"
                                : "border-amber-600 bg-amber-400"
                            )}
                          />
                          <span className="ml-2.5 whitespace-nowrap text-[11px] font-medium text-slate-700">
                            {task.title}
                            {isDraggingThis ? (
                              <span className="ml-1.5 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white">
                                {format(effective.start, "MM/dd")}
                              </span>
                            ) : null}
                          </span>
                        </div>
                      ) : isPhase ? (
                        <div
                          style={{ left: barLeft, width: barWidth, top: 14 }}
                          onPointerDown={(e) => startDrag(e, task, "move")}
                          onClick={() => {
                            if (locked) onSelectTask(task);
                          }}
                          className="group absolute z-20 h-3 cursor-pointer rounded-sm bg-slate-700/90"
                        >
                          <div
                            style={{ width: `${task.progress}%` }}
                            className="h-full rounded-sm bg-indigo-500 transition-all"
                          />
                          <span className="absolute -bottom-1.5 left-0 h-1.5 w-1.5 bg-slate-700" />
                          <span className="absolute -bottom-1.5 right-0 h-1.5 w-1.5 bg-slate-700" />
                          <span className="absolute left-full ml-2 -top-0.5 whitespace-nowrap text-[10px] font-semibold text-slate-600">
                            {task.progress}%
                          </span>
                        </div>
                      ) : (
                        <div
                          style={{ left: barLeft, width: barWidth, top: 8 }}
                          onPointerDown={(e) => startDrag(e, task, "move")}
                          className={cn(
                            "group absolute z-20 flex h-6 items-center overflow-hidden rounded-md border shadow-sm",
                            task.status === "DONE"
                              ? "border-emerald-300 bg-emerald-100 text-emerald-900"
                              : "border-indigo-300 bg-indigo-100 text-indigo-950",
                            locked ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
                            isDraggingThis && "ring-2 ring-[var(--primary)]/50"
                          )}
                        >
                          {/* Progress Fill */}
                          <div
                            style={{ width: `${task.progress}%` }}
                            className={cn(
                              "pointer-events-none absolute inset-y-0 left-0 transition-all",
                              task.status === "DONE" ? "bg-emerald-500/80" : "bg-indigo-500/75"
                            )}
                          />

                          {/* Left Resize Handle */}
                          {!locked ? (
                            <div
                              onPointerDown={(e) => startDrag(e, task, "resize-left")}
                              className="absolute inset-y-0 left-0 z-30 w-2 cursor-ew-resize hover:bg-slate-900/20"
                            />
                          ) : null}

                          <span
                            className={cn(
                              "relative z-10 truncate px-2 text-[11px] font-medium",
                              task.progress > 45 ? "text-white" : "text-slate-800"
                            )}
                          >
                            {barWidth >= 60 ? `${task.progress}%` : ""}
                          </span>

                          {/* Right Resize Handle */}
                          {!locked ? (
                            <div
                              onPointerDown={(e) => startDrag(e, task, "resize-right")}
                              className="absolute inset-y-0 right-0 z-30 w-2 cursor-ew-resize hover:bg-slate-900/20"
                            />
                          ) : null}

                          {/* Live Floating Date Tooltip during drag */}
                          {isDraggingThis ? (
                            <span className="pointer-events-none fixed bottom-6 right-6 z-50 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
                              {task.title}：{format(effective.start, "yyyy-MM-dd")} →{" "}
                              {format(effective.end, "yyyy-MM-dd")}
                            </span>
                          ) : null}
                        </div>
                      )
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
