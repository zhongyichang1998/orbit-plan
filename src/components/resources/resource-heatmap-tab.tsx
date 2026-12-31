"use client";

import * as React from "react";
import {
  AlertTriangle,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Trash2,
  Users,
} from "lucide-react";
import {
  ALLOCATION_STATUS_LABELS,
  ALLOCATION_STATUS_STYLES,
  getInitials,
  type AllocationStatus,
  type CapacityCellDTO,
  type CapacityHeatmapResultDTO,
  type DepartmentDTO,
  type ResourceAllocationDTO,
  type ResourceHeatmapRowDTO,
  type ResourceProfileDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import {
  UTIL_CELL_STYLES,
  addDaysKey,
  type HeatmapLayer,
} from "@/components/resources/resource-helpers";

interface ResourceHeatmapTabProps {
  heatmap: CapacityHeatmapResultDTO;
  allocations: ResourceAllocationDTO[];
  profiles: ResourceProfileDTO[];
  departments: DepartmentDTO[];
  deptFilter: string;
  onDeptFilterChange: (value: string) => void;
  heatmapLayer: HeatmapLayer;
  onHeatmapLayerChange: (layer: HeatmapLayer) => void;
  initialWeekAnchor: string;
  onWeekAnchorChange: (updater: (prev: string) => string) => void;
  pendingQueue: ResourceAllocationDTO[];
  queueAssigneeMap: Record<string, string>;
  onQueueAssigneeChange: (allocId: string, userId: string) => void;
  busyAllocId: string | null;
  canAllocate: boolean;
  canManage: boolean;
  onSelectCell: (payload: { row: ResourceHeatmapRowDTO; cell: CapacityCellDTO }) => void;
  onUpdateNegotiation: (
    alloc: ResourceAllocationDTO,
    patch: { userId?: string | null; status?: AllocationStatus }
  ) => void;
  onDeleteAllocation: (allocationId: string) => void;
}

export function ResourceHeatmapTab({
  heatmap,
  allocations,
  profiles,
  departments,
  deptFilter,
  onDeptFilterChange,
  heatmapLayer,
  onHeatmapLayerChange,
  initialWeekAnchor,
  onWeekAnchorChange,
  pendingQueue,
  queueAssigneeMap,
  onQueueAssigneeChange,
  busyAllocId,
  canAllocate,
  canManage,
  onSelectCell,
  onUpdateNegotiation,
  onDeleteAllocation,
}: ResourceHeatmapTabProps) {
  return (
    <div key="heatmap" className="orbit-panel-in space-y-5">
      {/* KPI Strip */}
      <div className="orbit-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">资源池成员</p>
              <p className="mt-1 text-2xl font-bold text-[var(--foreground)]">
                {heatmap.summary.totalResources}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--muted)] text-[var(--foreground)]">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">6 周平均负载率</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                {heatmap.summary.avgUtilizationPct}%
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--primary)]">
              <Gauge className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">过载预警格数</p>
              <p
                className={cn(
                  "mt-1 text-2xl font-bold tabular-nums",
                  heatmap.summary.overloadedCellCount > 0
                    ? "text-[var(--status-danger)]"
                    : "text-[var(--foreground)]"
                )}
              >
                {heatmap.summary.overloadedCellCount}
              </p>
            </div>
            <div
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl",
                heatmap.summary.overloadedCellCount > 0
                  ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                  : "bg-[var(--status-success-bg)] text-[var(--status-success)]"
              )}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">当前分配项</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                {allocations.length}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--status-info-bg)] text-[var(--status-info)]">
              <CalendarRange className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Resource Negotiation Queue & Role Placeholders */}
      {pendingQueue.length > 0 ? (
        <Card className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
          <CardHeader className="pb-2.5">
            <CardTitle className="flex items-center gap-2 text-sm text-[var(--status-warning)]">
              <Users className="h-4 w-4 text-[var(--status-warning)]" />
              资源协商队列与通用岗位占位（{pendingQueue.length}）
            </CardTitle>
            <CardDescription>
              展示申请中（PROPOSED）及未指派具体成员的岗位占位；PMO+ 可直接补派成员并确认锁定
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingQueue.map((alloc) => {
              const selectedMember = queueAssigneeMap[alloc.id] ?? alloc.userId ?? "";
              const statusVal = (alloc.status ?? "PROPOSED") as AllocationStatus;
              const roleName = alloc.jobRole?.name ?? alloc.roleLabel ?? "通用岗位";
              return (
                <div
                  key={alloc.id}
                  className="flex flex-col gap-2.5 rounded-lg border border-[var(--status-warning-border)] bg-[var(--card-solid)] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-[var(--secondary-foreground)]">
                        {alloc.project?.code ?? "PRJ"}
                      </span>
                      <span className="font-medium text-[var(--foreground)]">
                        {alloc.project?.name ?? "项目"}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-1.5 py-0.2 text-[10px] font-medium",
                          ALLOCATION_STATUS_STYLES[statusVal]
                        )}
                      >
                        {ALLOCATION_STATUS_LABELS[statusVal]}
                      </span>
                      {!alloc.userId ? (
                        <span className="rounded bg-[var(--muted)] px-1.5 py-0.2 text-[10px] font-medium text-[var(--foreground)]">
                          占位 · {roleName}
                        </span>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">
                          {alloc.user?.name ?? "成员"}
                          {alloc.jobRole?.name ? `（${alloc.jobRole.name}）` : ""}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] tabular-nums text-[var(--muted-foreground)]">
                      {alloc.startDate.slice(0, 10)} ~ {alloc.endDate.slice(0, 10)} ·{" "}
                      {alloc.allocatedHoursPerWeek}h/周
                      {alloc.notes ? ` · ${alloc.notes}` : ""}
                    </div>
                  </div>
                  {canAllocate ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {!alloc.userId ? (
                        <Select
                          value={selectedMember}
                          onChange={(e) => onQueueAssigneeChange(alloc.id, e.target.value)}
                          className="h-8 w-40 text-xs"
                          aria-label="指派具体成员"
                        >
                          <option value="">选择成员补派…</option>
                          {profiles.map((p) => (
                            <option key={p.userId} value={p.userId}>
                              {p.user.name}
                              {p.jobRole?.name ? ` · ${p.jobRole.name}` : ""}
                            </option>
                          ))}
                        </Select>
                      ) : null}
                      {!alloc.userId && selectedMember && !canManage ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled={busyAllocId === alloc.id}
                          onClick={() => onUpdateNegotiation(alloc, { userId: selectedMember })}
                        >
                          指派成员
                        </Button>
                      ) : null}
                      {canManage ? (
                        <Button
                          size="sm"
                          className="h-8 text-xs"
                          disabled={busyAllocId === alloc.id || (!alloc.userId && !selectedMember)}
                          onClick={() =>
                            onUpdateNegotiation(alloc, {
                              ...(alloc.userId ? {} : { userId: selectedMember }),
                              status: "CONFIRMED",
                            })
                          }
                        >
                          确认锁定
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                        disabled={busyAllocId === alloc.id}
                        onClick={() => onDeleteAllocation(alloc.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={deptFilter}
            onChange={(e) => onDeptFilterChange(e.target.value)}
            className="w-44"
            aria-label="按部门筛选"
          >
            <option value="ALL">全部部门</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
            <option value="UNASSIGNED">未分配部门</option>
          </Select>
          <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onWeekAnchorChange((prev) => addDaysKey(prev, -42))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              上6周
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2.5 text-xs"
              onClick={() => onWeekAnchorChange(() => initialWeekAnchor)}
            >
              本周起
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onWeekAnchorChange((prev) => addDaysKey(prev, 42))}
            >
              下6周
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px]">
            {(
              [
                { id: "combined", label: "三层叠加" },
                { id: "allocation", label: "规划分配" },
                { id: "task", label: "WBS 负荷" },
                { id: "actual", label: "实际填报" },
              ] as const
            ).map((layer) => (
              <button
                key={layer.id}
                type="button"
                onClick={() => onHeatmapLayerChange(layer.id)}
                className={cn(
                  "rounded-md px-2 py-1 font-medium transition-colors",
                  heatmapLayer === layer.id
                    ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                {layer.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted-foreground)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-[var(--border)] bg-[var(--muted)]" />
            空闲 0%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-[var(--status-info-border)] bg-[var(--status-info-bg)]" />
            &lt;70% 低负载
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-[var(--status-success-border)] bg-[var(--status-success-bg)]" />
            70–100% 合理
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]" />
            &gt;100% 过载
          </span>
        </div>
      </div>

      {/* Heatmap Grid */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="sticky left-0 z-10 w-60 border-r border-[var(--border)] bg-[var(--muted)] px-4 py-3 font-medium">
                  成员 / 部门 / 岗位
                </th>
                <th className="w-20 px-3 py-3 text-center font-medium">周产能</th>
                {heatmap.weeks.map((week) => (
                  <th
                    key={week.weekStart}
                    className={cn(
                      "px-2 py-3 text-center font-medium",
                      week.isCurrentWeek &&
                        "bg-[var(--secondary)]/70 text-[var(--secondary-foreground)]"
                    )}
                  >
                    <div className="font-semibold">
                      {week.label} 周{week.isCurrentWeek ? " (本周)" : ""}
                    </div>
                    <div className="mt-0.5 text-[10px] font-normal opacity-75">
                      {week.weekStart.slice(5)}~{week.weekEnd.slice(5)}
                    </div>
                  </th>
                ))}
                <th className="w-24 px-3 py-3 text-center font-medium">均值</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {heatmap.rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-4">
                    <EmptyState
                      compact
                      title="暂无匹配的资源成员"
                      description="可调整部门筛选或先完善成员资源档案。"
                    />
                  </td>
                </tr>
              ) : (
                heatmap.rows.map((row) => (
                  <tr key={row.userId} className="hover:bg-[var(--muted)]/50">
                    <td className="sticky left-0 z-10 border-r border-[var(--border)] bg-[var(--card)] px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-[var(--primary-foreground)] shadow-sm">
                          {getInitials(row.userName)}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--foreground)]">
                            {row.userName}
                          </div>
                          <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                            {row.departmentName ?? "未分配部门"}
                            {row.jobRoleName ? ` · ${row.jobRoleName}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center text-xs tabular-nums text-[var(--muted-foreground)]">
                      {row.weeklyCapacityHours}h
                    </td>
                    {row.cells.map((cell) => {
                      const weekMeta = heatmap.weeks.find((w) => w.weekStart === cell.weekStart);
                      // 休假冲突：整周无可用工时但存在排期（后端 utilizationPct === 999）
                      const leaveConflict = cell.capacityHours === 0 && cell.allocatedHours > 0;
                      return (
                        <td
                          key={cell.weekStart}
                          className={cn(
                            "p-1.5",
                            weekMeta?.isCurrentWeek && "bg-[var(--secondary)]/30"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectCell({ row, cell })}
                            title={
                              [
                                leaveConflict ? "休假冲突：整周无可用工时但存在排期，请协调改期" : "",
                                ...(cell.calendarNotes ?? []),
                              ]
                                .filter(Boolean)
                                .join("；") || undefined
                            }
                            className={cn(
                              "flex w-full flex-col items-center justify-center rounded-lg border px-2 py-2 text-center transition-colors",
                              UTIL_CELL_STYLES[cell.level]
                            )}
                          >
                            {heatmapLayer === "task" ? (
                              <>
                                <span className="text-sm tabular-nums leading-tight">
                                  {cell.taskUtilizationPct ?? 0}%
                                </span>
                                <span className="mt-0.5 text-[10px] tabular-nums opacity-80">
                                  WBS {cell.taskDemandHours ?? 0}h / {cell.capacityHours}h
                                </span>
                              </>
                            ) : heatmapLayer === "actual" ? (
                              <>
                                <span className="text-sm tabular-nums leading-tight">
                                  {cell.actualUtilizationPct ?? 0}%
                                </span>
                                <span className="mt-0.5 text-[10px] tabular-nums opacity-80">
                                  实 {cell.actualHours ?? 0}h / {cell.capacityHours}h
                                </span>
                              </>
                            ) : (
                              <>
                                <span
                                  className={cn(
                                    "text-sm leading-tight",
                                    leaveConflict
                                      ? "font-semibold text-[var(--status-danger)]"
                                      : "tabular-nums"
                                  )}
                                >
                                  {leaveConflict ? "休假冲突" : `${cell.utilizationPct}%`}
                                </span>
                                <span className="mt-0.5 text-[10px] tabular-nums opacity-80">
                                  {cell.allocatedHours}h / {cell.capacityHours}h
                                </span>
                                {heatmapLayer === "combined" &&
                                ((cell.taskDemandHours ?? 0) > 0 || (cell.actualHours ?? 0) > 0) ? (
                                  <span className="mt-0.5 flex gap-1.5 text-[9px] tabular-nums opacity-75">
                                    <span>任{cell.taskDemandHours ?? 0}</span>
                                    <span>实{cell.actualHours ?? 0}</span>
                                  </span>
                                ) : null}
                              </>
                            )}
                            {(cell.deductedHours ?? 0) > 0 ? (
                              <span className="mt-0.5 rounded bg-[var(--status-warning-bg)] px-1 py-0 text-[9px] font-medium tabular-nums text-[var(--status-warning)]">
                                -{cell.deductedHours}h
                              </span>
                            ) : null}
                          </button>
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-center">
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                          row.avgUtilizationPct > 100
                            ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                            : row.avgUtilizationPct >= 70
                              ? "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                              : "bg-[var(--muted)] text-[var(--muted-foreground)]"
                        )}
                      >
                        {row.avgUtilizationPct}%
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
