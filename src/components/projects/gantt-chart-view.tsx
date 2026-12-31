"use client";

import * as React from "react";
import { format } from "date-fns";
import { formatUtcMonthDay } from "@/lib/date-key";
import {
  BookmarkPlus,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Diamond,
  FolderOpen,
  GitBranch,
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
import { EmptyState } from "@/components/ui/empty-state";
import type {
  BaselineTaskVarianceDTO,
  CpmResultDTO,
  CrossProjectRiskDTO,
  ProjectBaselineDTO,
  TaskDependencyDTO,
  WbsTaskDTO,
  WorkspaceHolidayDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

const ROW_HEIGHT = 44;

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
  dependencies: TaskDependencyDTO[];
  cpm: CpmResultDTO;
  showCriticalPath: boolean;
  onToggleCriticalPath: () => void;
  autoCascade: boolean;
  onToggleAutoCascade: () => void;
  useWorkingCalendar: boolean;
  onToggleWorkingCalendar: () => void;
  holidays?: WorkspaceHolidayDTO[];
  crossProjectRisks?: CrossProjectRiskDTO[];
  baselines: ProjectBaselineDTO[];
  selectedBaselineId: string | null;
  onSelectBaseline: (baselineId: string | null) => void;
  onOpenSaveBaseline: () => void;
  baselineByTaskId: Record<string, BaselineTaskVarianceDTO> | null;
  projectStart: string | null;
  projectEnd: string | null;
  collapsedIds: Set<string>;
  canEdit: boolean;
  canManageBaseline: boolean;
  onToggleCollapse: (taskId: string) => void;
  onSelectTask: (task: WbsTaskDTO) => void;
  onUpdateDates: (
    taskId: string,
    startDate: Date,
    endDate: Date,
    opts?: { cascadeDependents?: boolean }
  ) => Promise<void>;
}

export function GanttChartView({
  tasks,
  dependencies,
  cpm,
  showCriticalPath,
  onToggleCriticalPath,
  autoCascade,
  onToggleAutoCascade,
  useWorkingCalendar,
  onToggleWorkingCalendar,
  holidays = [],
  crossProjectRisks = [],
  baselines,
  selectedBaselineId,
  onSelectBaseline,
  onOpenSaveBaseline,
  baselineByTaskId,
  projectStart,
  projectEnd,
  collapsedIds,
  canEdit,
  canManageBaseline,
  onToggleCollapse,
  onSelectTask,
  onUpdateDates,
}: GanttChartViewProps) {
  const [zoom, setZoom] = React.useState<GanttZoom>("week");
  const [dragState, setDragState] = React.useState<DragState | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const pxPerDay = COLUMN_WIDTH_BY_ZOOM[zoom];
  const criticalTaskSet = React.useMemo(() => new Set(cpm.criticalTaskIds), [cpm]);
  const criticalDepSet = React.useMemo(() => new Set(cpm.criticalDependencyIds), [cpm]);
  const violatedDepSet = React.useMemo(() => new Set(cpm.violatedDependencyIds), [cpm]);

  const holidayByDateKey = React.useMemo(() => {
    const map = new Map<string, WorkspaceHolidayDTO>();
    for (const h of holidays) {
      map.set(h.date.slice(0, 10), h);
    }
    return map;
  }, [holidays]);

  const riskByTaskId = React.useMemo(() => {
    const map = new Map<string, CrossProjectRiskDTO[]>();
    for (const r of crossProjectRisks) {
      const list = map.get(r.successorTaskId) ?? [];
      list.push(r);
      map.set(r.successorTaskId, list);
    }
    return map;
  }, [crossProjectRisks]);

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
        nextStart =
          candidate.getTime() <= snapshot.origEnd.getTime() ? candidate : snapshot.origEnd;
      } else if (snapshot.mode === "resize-right") {
        const candidate = shiftDateByDays(snapshot.origEnd, snapshot.deltaDays);
        nextEnd =
          candidate.getTime() >= snapshot.origStart.getTime() ? candidate : snapshot.origStart;
      }

      await onUpdateDates(snapshot.taskId, nextStart, nextEnd, {
        cascadeDependents: autoCascade,
      });
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [dragState, pxPerDay, byId, onSelectTask, onUpdateDates, autoCascade]);

  const computeEffectiveDates = React.useCallback(
    (task: WbsTaskDTO): { start: Date; end: Date } | null => {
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
    },
    [dragState]
  );

  // Precompute bar geometry for dependency SVG arrows
  const barGeometryMap = React.useMemo(() => {
    const map = new Map<
      string,
      { left: number; right: number; centerY: number; isMilestone: boolean }
    >();
    visibleTasks.forEach((task, idx) => {
      const effective = computeEffectiveDates(task);
      if (!effective) return;
      const left = dateToOffsetPx(effective.start, range.rangeStart, pxPerDay);
      const isMilestone = task.type === "MILESTONE";
      if (isMilestone) {
        const cx = left + pxPerDay / 2;
        map.set(task.id, {
          left: cx - 8,
          right: cx + 8,
          centerY: idx * ROW_HEIGHT + 20,
          isMilestone: true,
        });
      } else {
        const width = barWidthPx(effective.start, effective.end, pxPerDay);
        map.set(task.id, {
          left,
          right: left + width,
          centerY: idx * ROW_HEIGHT + 19,
          isMilestone: false,
        });
      }
    });
    return map;
  }, [visibleTasks, computeEffectiveDates, range.rangeStart, pxPerDay]);

  if (tasks.length === 0) {
    return (
      <EmptyState
        compact
        title="暂无排期数据"
        description="请先在 WBS 树中添加带有起止日期的任务。"
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleCriticalPath}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors",
              showCriticalPath
                ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                : "border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--muted)]"
            )}
          >
            <GitBranch className="h-3.5 w-3.5" />
            关键路径
            {cpm.criticalTaskIds.length > 0 ? (
              <span className="rounded bg-[var(--card-solid)] px-1.5 py-0.2 text-[10px] tabular-nums">
                {cpm.totalDurationDays}天
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={onToggleAutoCascade}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
              autoCascade
                ? "border-[var(--primary)]/40 bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
            )}
            title="开启后拖拽前置任务将自动按依赖关系顺延后置任务"
          >
            拖拽顺延后置
          </button>

          <button
            type="button"
            onClick={onToggleWorkingCalendar}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
              useWorkingCalendar
                ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
            )}
            title="开启后 CPM 与顺延排期将扣减周末、企业节假日与个人休假"
          >
            工作日历扣减
          </button>

          <Select
            aria-label="选择对比基线"
            value={selectedBaselineId ?? ""}
            onChange={(e) => onSelectBaseline(e.target.value || null)}
            className="h-8 w-44 text-xs"
          >
            <option value="">基线对比：关闭</option>
            {baselines.map((b) => (
              <option key={b.id} value={b.id}>
                基线：{b.name}
              </option>
            ))}
          </Select>

          {canManageBaseline ? (
            <Button type="button" variant="outline" size="sm" onClick={onOpenSaveBaseline}>
              <BookmarkPlus className="h-3.5 w-3.5" />
              保存基线
            </Button>
          ) : null}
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
        <div className="w-[240px] shrink-0 border-r border-[var(--border)] bg-[var(--card)] sm:w-[275px]">
          <div className="flex h-14 items-center border-b border-[var(--border)] bg-[var(--muted)]/75 px-3 text-xs font-semibold text-[var(--muted-foreground)]">
            WBS 任务结构
          </div>
          <div className="divide-y divide-[var(--border)]">
            {visibleTasks.map((task) => {
              const depth = Math.max(0, task.wbsCode.split(".").length - 1);
              const hasChildren = parentSet.has(task.id);
              const isCollapsed = collapsedIds.has(task.id);
              const isPhase = task.type === "PHASE";
              const isMilestone = task.type === "MILESTONE";
              const isCritical = showCriticalPath && criticalTaskSet.has(task.id);
              const taskRisks = riskByTaskId.get(task.id) ?? [];
              const blockedRisk = taskRisks.find((r) => r.severity === "BLOCKED");

              return (
                <div
                  key={task.id}
                  style={{ height: ROW_HEIGHT, paddingLeft: `${12 + depth * 14}px` }}
                  className={cn(
                    "flex items-center gap-1.5 pr-2 text-xs",
                    isPhase ? "bg-[var(--muted)]/55 font-semibold" : "hover:bg-[var(--muted)]/50"
                  )}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={() => onToggleCollapse(task.id)}
                      className="rounded p-0.5 text-[var(--subtle-foreground)] hover:bg-[var(--muted)]"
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
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                  ) : isMilestone ? (
                    <Diamond
                      className={cn(
                        "h-3 w-3 shrink-0",
                        isCritical
                          ? "fill-[var(--status-danger)] text-[var(--status-danger)]"
                          : "fill-[var(--status-warning)] text-[var(--status-warning)]"
                      )}
                    />
                  ) : (
                    <CheckSquare className="h-3 w-3 shrink-0 text-[var(--subtle-foreground)]" />
                  )}

                  <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)]">
                    {task.wbsCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectTask(task)}
                    className={cn(
                      "truncate text-left hover:text-[var(--primary)]",
                      isCritical && !isPhase ? "text-[var(--status-danger)]" : "text-[var(--foreground)]"
                    )}
                    title={task.title}
                  >
                    {task.title}
                  </button>
                  {blockedRisk ? (
                    <span
                      className="shrink-0 rounded bg-[var(--status-danger-bg)] px-1 py-0.2 text-[9px] font-medium text-[var(--status-danger)]"
                      title={`${blockedRisk.predecessorTask.project.code}：${blockedRisk.reason}`}
                    >
                      阻塞
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Scrollable Timeline */}
        <div ref={scrollRef} className="relative flex-1 overflow-x-auto select-none">
          <div style={{ width: totalWidth }} className="relative">
            {/* Timeline Header (56px total = 28 + 28) */}
            <div className="sticky top-0 z-20 h-14 border-b border-[var(--border)] bg-[var(--muted)]/75">
              <div className="relative h-7 border-b border-[var(--border)]/70">
                {groups.map((g) => (
                  <div
                    key={`${g.label}-${g.leftPx}`}
                    style={{ left: g.leftPx, width: g.widthPx }}
                    className="absolute top-0 flex h-7 items-center border-r border-[var(--border)]/70 px-2 text-[11px] font-semibold text-[var(--foreground)]"
                  >
                    <span className="truncate">{g.label}</span>
                  </div>
                ))}
              </div>
              <div className="relative h-7">
                {ticks.map((tick) => {
                  const holiday = zoom === "day" ? holidayByDateKey.get(tick.dateKey) : undefined;
                  return (
                    <div
                      key={tick.dateKey}
                      style={{ left: tick.leftPx, width: tick.widthPx }}
                      title={holiday ? `${holiday.name}${holiday.isWorkday ? "（补班）" : "（休假）"}` : undefined}
                      className={cn(
                        "absolute top-0 flex h-7 items-center justify-center border-r border-[var(--border)]/50 text-[10px] tabular-nums text-[var(--muted-foreground)]",
                        holiday
                          ? holiday.isWorkday
                            ? "bg-[var(--status-success-bg)] font-semibold text-[var(--status-success)]"
                            : "bg-[var(--status-warning-bg)] font-semibold text-[var(--status-warning)]"
                          : tick.isWeekend && "bg-[var(--muted)]/50"
                      )}
                    >
                      {tick.label}
                    </div>
                  );
                })}
              </div>

              {/* Anchored "今" pill in header bottom edge so it NEVER overlaps row 1 text */}
              {todayOffset >= 0 && todayOffset <= totalWidth ? (
                <div
                  style={{ left: todayOffset + pxPerDay / 2 }}
                  className="pointer-events-none absolute bottom-0 z-30 -translate-x-1/2 rounded-t bg-[var(--status-danger)] px-1.5 py-[1px] text-[9px] font-semibold leading-tight text-[var(--background)] shadow-sm"
                >
                  今
                </div>
              ) : null}
            </div>

            {/* Body Rows, Dependency SVG & Today Line */}
            <div
              className="relative"
              style={{ height: visibleTasks.length * ROW_HEIGHT }}
            >
              {/* Background columns */}
              {ticks.map((tick) => {
                const holiday = zoom === "day" ? holidayByDateKey.get(tick.dateKey) : undefined;
                return (
                  <div
                    key={`bg-${tick.dateKey}`}
                    style={{ left: tick.leftPx, width: tick.widthPx }}
                    className={cn(
                      "pointer-events-none absolute inset-y-0 border-r border-[var(--border)]/40",
                      holiday
                        ? holiday.isWorkday
                          ? "bg-[var(--status-success-bg)]"
                          : "bg-[var(--status-warning-bg)]"
                        : tick.isWeekend && "bg-[var(--muted)]/40"
                    )}
                  />
                );
              })}

              {/* Vertical Today Line */}
              {todayOffset >= 0 && todayOffset <= totalWidth ? (
                <div
                  style={{ left: todayOffset + pxPerDay / 2 }}
                  className="pointer-events-none absolute inset-y-0 z-10 w-[1.5px] bg-[var(--status-danger)]"
                />
              ) : null}

              {/* SVG Dependency Arrows Overlay */}
              <svg
                width={totalWidth}
                height={visibleTasks.length * ROW_HEIGHT}
                className="pointer-events-none absolute inset-0 z-10 overflow-visible"
              >
                <defs>
                  <marker
                    id="dep-arrow-slate"
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--subtle-foreground)" />
                  </marker>
                  <marker
                    id="dep-arrow-rose"
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--status-danger)" />
                  </marker>
                </defs>
                {dependencies.map((dep) => {
                  const from = barGeometryMap.get(dep.predecessorId);
                  const to = barGeometryMap.get(dep.successorId);
                  if (!from || !to) return null;

                  const isHighlighted =
                    (showCriticalPath && criticalDepSet.has(dep.id)) ||
                    violatedDepSet.has(dep.id);
                  const stroke = isHighlighted ? "var(--status-danger)" : "var(--subtle-foreground)";
                  const marker = isHighlighted ? "url(#dep-arrow-rose)" : "url(#dep-arrow-slate)";

                  const startX =
                    dep.type === "SS" || dep.type === "SF" ? from.left : from.right;
                  const endX =
                    dep.type === "FF" || dep.type === "SF" ? to.right : to.left;
                  const startY = from.centerY;
                  const endY = to.centerY;

                  let dPath = "";
                  if (dep.type === "FS") {
                    if (endX >= startX + 10) {
                      const midX = startX + 10;
                      dPath = `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`;
                    } else {
                      const stubOut = startX + 10;
                      const midY = startY + (endY > startY ? 18 : -18);
                      const stubIn = endX - 10;
                      dPath = `M ${startX} ${startY} L ${stubOut} ${startY} L ${stubOut} ${midY} L ${stubIn} ${midY} L ${stubIn} ${endY} L ${endX} ${endY}`;
                    }
                  } else if (dep.type === "SS") {
                    const leftGutter = Math.min(startX, endX) - 12;
                    dPath = `M ${startX} ${startY} L ${leftGutter} ${startY} L ${leftGutter} ${endY} L ${endX} ${endY}`;
                  } else {
                    const rightGutter = Math.max(startX, endX) + 12;
                    dPath = `M ${startX} ${startY} L ${rightGutter} ${startY} L ${rightGutter} ${endY} L ${endX} ${endY}`;
                  }

                  return (
                    <path
                      key={dep.id}
                      d={dPath}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isHighlighted ? 1.75 : 1.25}
                      strokeDasharray={violatedDepSet.has(dep.id) ? "4 2" : undefined}
                      markerEnd={marker}
                      opacity={isHighlighted ? 0.95 : 0.75}
                    />
                  );
                })}
              </svg>

              {/* Task Rows */}
              {visibleTasks.map((task, idx) => {
                const effective = computeEffectiveDates(task);
                const isPhase = task.type === "PHASE";
                const isMilestone = task.type === "MILESTONE";
                const hasChildren = parentSet.has(task.id);
                const isDraggingThis = dragState?.taskId === task.id;
                const locked = !canEdit || (isPhase && hasChildren);
                const isCritical = showCriticalPath && criticalTaskSet.has(task.id);
                const variance = baselineByTaskId?.[task.id];

                let barLeft = 0;
                let barWidth = 0;
                if (effective) {
                  barLeft = dateToOffsetPx(effective.start, range.rangeStart, pxPerDay);
                  barWidth = barWidthPx(effective.start, effective.end, pxPerDay);
                }

                // Baseline bar coordinates
                let baseLeft = 0;
                let baseWidth = 0;
                const hasBaselineDates =
                  Boolean(variance?.baselineStart && variance?.baselineEnd);
                if (variance?.baselineStart && variance?.baselineEnd) {
                  baseLeft = dateToOffsetPx(variance.baselineStart, range.rangeStart, pxPerDay);
                  baseWidth = barWidthPx(variance.baselineStart, variance.baselineEnd, pxPerDay);
                }

                return (
                  <div
                    key={`row-${task.id}`}
                    style={{ top: idx * ROW_HEIGHT, height: ROW_HEIGHT }}
                    className={cn(
                      "absolute inset-x-0 border-b border-[var(--border)]/70",
                      isPhase && "bg-[var(--muted)]"
                    )}
                  >
                    {/* Baseline Shadow Bar */}
                    {hasBaselineDates && !isMilestone ? (
                      <div
                        style={{ left: baseLeft, width: baseWidth, top: isPhase ? 30 : 34 }}
                        className="pointer-events-none absolute z-10 h-1.5 rounded-full bg-[var(--subtle-foreground)]"
                        title={`基线：${formatUtcMonthDay(variance!.baselineStart!)} – ${formatUtcMonthDay(variance!.baselineEnd!)}`}
                      />
                    ) : null}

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
                                ? "border-[var(--status-success)] bg-[var(--status-success)]"
                                : isCritical
                                  ? "border-[var(--status-danger)] bg-[var(--status-danger)]"
                                  : "border-[var(--status-warning)] bg-[var(--status-warning)]"
                            )}
                          />
                          <span className="ml-2.5 whitespace-nowrap rounded bg-[var(--card-solid)]/90 px-1.5 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
                            {task.title}
                            {isDraggingThis ? (
                              <span className="ml-1.5 rounded bg-[var(--foreground)] px-1.5 py-0.5 text-[10px] tabular-nums text-[var(--background)]">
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
                          className={cn(
                            "group absolute z-20 h-3 cursor-pointer rounded-sm",
                            task.progress === 100 ? "bg-[var(--status-success)]" : "bg-[var(--muted-foreground)]/65"
                          )}
                        >
                          <div
                            style={{ width: `${task.progress}%` }}
                            className={cn(
                              "h-full rounded-sm transition-all",
                              task.progress === 100 ? "bg-[var(--status-success)]" : "bg-[var(--primary)]"
                            )}
                          />
                          <span
                            className={cn(
                              "absolute -bottom-1.5 left-0 h-1.5 w-1.5",
                              task.progress === 100 ? "bg-[var(--status-success)]" : "bg-[var(--muted-foreground)]"
                            )}
                          />
                          <span
                            className={cn(
                              "absolute -bottom-1.5 right-0 h-1.5 w-1.5",
                              task.progress === 100 ? "bg-[var(--status-success)]" : "bg-[var(--muted-foreground)]"
                            )}
                          />
                          <span className="absolute left-full ml-2 -top-0.5 whitespace-nowrap text-[10px] font-semibold tabular-nums text-[var(--muted-foreground)]">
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
                              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                              : isCritical
                                ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                : "border-[var(--primary)]/35 bg-[var(--secondary)] text-[var(--foreground)]",
                            locked ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
                            isDraggingThis && "ring-2 ring-[var(--primary)]/50"
                          )}
                        >
                          {/* Progress Fill */}
                          <div
                            style={{ width: `${task.progress}%` }}
                            className={cn(
                              "pointer-events-none absolute inset-y-0 left-0 transition-all",
                              task.status === "DONE"
                                ? "bg-[var(--status-success)]/85"
                                : isCritical
                                  ? "bg-[var(--status-danger)]/80"
                                  : "bg-[var(--primary)]/80"
                            )}
                          />

                          {/* Left Resize Handle */}
                          {!locked ? (
                            <div
                              onPointerDown={(e) => startDrag(e, task, "resize-left")}
                              className="absolute inset-y-0 left-0 z-30 w-2 cursor-ew-resize hover:bg-[var(--foreground)]/20"
                            />
                          ) : null}

                          <span
                            className={cn(
                              "relative z-10 truncate px-2 text-[11px] font-medium tabular-nums",
                              task.progress > 45
                                ? "text-[var(--background)]"
                                : task.progress === 0
                                  ? "text-[var(--subtle-foreground)]"
                                  : "text-[var(--foreground)]"
                            )}
                          >
                            {barWidth >= 60 ? `${task.progress}%` : ""}
                          </span>

                          {/* Right Resize Handle */}
                          {!locked ? (
                            <div
                              onPointerDown={(e) => startDrag(e, task, "resize-right")}
                              className="absolute inset-y-0 right-0 z-30 w-2 cursor-ew-resize hover:bg-[var(--foreground)]/20"
                            />
                          ) : null}

                          {/* Live Floating Date Tooltip during drag */}
                          {isDraggingThis ? (
                            <span className="pointer-events-none fixed bottom-6 right-6 z-50 rounded-lg bg-[var(--foreground)] px-3 py-1.5 text-xs font-medium text-[var(--background)] shadow-lg">
                              {task.title}：{format(effective.start, "yyyy-MM-dd")} →{" "}
                              {format(effective.end, "yyyy-MM-dd")}
                            </span>
                          ) : null}
                        </div>
                      )
                    ) : null}

                    {/* Variance badge next to task bar */}
                    {effective &&
                    !isMilestone &&
                    !isPhase &&
                    variance &&
                    variance.endVarianceDays !== null &&
                    variance.endVarianceDays !== 0 ? (
                      <span
                        style={{ left: barLeft + barWidth + 6, top: 11 }}
                        className={cn(
                          "pointer-events-none absolute z-20 whitespace-nowrap rounded px-1 py-[1px] text-[10px] font-semibold tabular-nums",
                          variance.endVarianceDays > 0
                            ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                            : "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                        )}
                      >
                        {variance.endVarianceDays > 0
                          ? `+${variance.endVarianceDays}d`
                          : `${variance.endVarianceDays}d`}
                      </span>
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
