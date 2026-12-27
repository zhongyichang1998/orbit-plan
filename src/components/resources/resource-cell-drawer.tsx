"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import {
  ALLOCATION_STATUS_LABELS,
  ALLOCATION_STATUS_STYLES,
  type AllocationStatus,
  type CapacityCellDTO,
  type ResourceAllocationDTO,
  type ResourceHeatmapRowDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";

interface ResourceCellDrawerProps {
  data: { row: ResourceHeatmapRowDTO; cell: CapacityCellDTO } | null;
  allocations: ResourceAllocationDTO[];
  busyAllocId: string | null;
  canAllocate: boolean;
  canManage: boolean;
  hasProjects: boolean;
  onClose: () => void;
  onAdjustAllocationHours: (allocationId: string, nextHours: number) => void;
  onUpdateNegotiation: (
    alloc: ResourceAllocationDTO,
    patch: { userId?: string | null; status?: AllocationStatus }
  ) => void;
  onDeleteAllocation: (allocationId: string) => void;
  onOpenAllocModal: (userId: string, startKey: string) => void;
}

export function ResourceCellDrawer({
  data,
  allocations,
  busyAllocId,
  canAllocate,
  canManage,
  hasProjects,
  onClose,
  onAdjustAllocationHours,
  onUpdateNegotiation,
  onDeleteAllocation,
  onOpenAllocModal,
}: ResourceCellDrawerProps) {
  return (
    <Drawer
      open={Boolean(data)}
      onClose={onClose}
      title={data ? `${data.row.userName} · ${data.cell.weekStart.slice(5)} 周负载明细` : ""}
      subtitle={
        data
          ? `本周分配 ${data.cell.allocatedHours}h / 标准产能 ${data.cell.capacityHours}h（${data.cell.utilizationPct}%）`
          : undefined
      }
    >
      {data ? (
        <div className="space-y-4">
          {data.cell.level === "OVERLOADED" ? (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" />
              <span>
                该成员本周负载已超出标准产能（{data.cell.allocatedHours}h &gt;{" "}
                {data.cell.capacityHours}h），建议下调跨项目工时投入或调整排期。
              </span>
            </div>
          ) : null}

          {data.cell.calendarNotes && data.cell.calendarNotes.length > 0 ? (
            <div className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
              <div className="font-semibold">
                工作日历与休假调整
                {(data.cell.deductedHours ?? 0) > 0
                  ? `（净扣减 ${data.cell.deductedHours}h）`
                  : ""}
              </div>
              <ul className="mt-1 space-y-0.5 pl-4 text-[11px] text-[var(--status-warning)]">
                {data.cell.calendarNotes.map((note, idx) => (
                  <li key={`${note}-${idx}`} className="list-disc">
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="space-y-2.5">
            {data.cell.items.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border)] py-8 text-center text-xs text-[var(--muted-foreground)]">
                该周暂未分配项目工时
              </div>
            ) : (
              data.cell.items.map((item) => {
                const raw = allocations.find((a) => a.id === item.allocationId);
                return (
                  <div
                    key={item.allocationId}
                    className="space-y-2 rounded-lg border border-[var(--border)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/projects/${item.projectId}`}
                            className="truncate text-sm font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                          >
                            {item.projectName}
                          </Link>
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0.2 text-[10px] font-medium",
                              ALLOCATION_STATUS_STYLES[(item.status ?? "CONFIRMED") as AllocationStatus]
                            )}
                          >
                            {ALLOCATION_STATUS_LABELS[(item.status ?? "CONFIRMED") as AllocationStatus]}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {item.projectCode}
                          {item.roleLabel ? ` · ${item.roleLabel}` : ""}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--secondary)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--secondary-foreground)]">
                        {item.hours}h
                      </span>
                    </div>
                    {raw ? (
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        区间：{raw.startDate.slice(0, 10)} ~ {raw.endDate.slice(0, 10)}（设定{" "}
                        {raw.allocatedHoursPerWeek}h/周）
                      </div>
                    ) : null}
                    {canAllocate && raw ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[var(--muted-foreground)]">
                            快速调整:
                          </span>
                          <Input
                            type="number"
                            min={1}
                            max={100}
                            step={1}
                            defaultValue={raw.allocatedHoursPerWeek}
                            className="h-7 w-20 text-xs tabular-nums"
                            onBlur={(e) => {
                              const val = Number(e.target.value);
                              if (val !== raw.allocatedHoursPerWeek) {
                                onAdjustAllocationHours(raw.id, val);
                              }
                            }}
                          />
                          <span className="text-[11px] text-[var(--muted-foreground)]">h/周</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {canManage && raw.status === "PROPOSED" ? (
                            <Button
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={busyAllocId === raw.id}
                              onClick={() => onUpdateNegotiation(raw, { status: "CONFIRMED" })}
                            >
                              确认锁定
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                            onClick={() => onDeleteAllocation(raw.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            移除
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          <div className="space-y-2 border-t border-[var(--border)] pt-3">
            <div className="text-xs font-semibold text-[var(--foreground)]">
              WBS 任务负荷明细（{data.cell.taskDemandHours ?? 0}h）
            </div>
            {(data.cell.taskItems ?? []).length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">该周暂无未完成指派任务负荷</p>
            ) : (
              (data.cell.taskItems ?? []).map((ti) => (
                <div
                  key={ti.taskId}
                  className="flex items-center justify-between rounded-lg bg-[var(--status-info-bg)] px-3 py-1.5 text-xs"
                >
                  <span className="truncate pr-2 text-[var(--foreground)]">
                    <span className="font-mono text-[10px] text-[var(--status-info)]">
                      {ti.projectCode} {ti.wbsCode}
                    </span>{" "}
                    {ti.title}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-[var(--status-info)]">
                    {ti.hours}h
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2 border-t border-[var(--border)] pt-3">
            <div className="text-xs font-semibold text-[var(--foreground)]">
              工时实际填报明细（{data.cell.actualHours ?? 0}h）
            </div>
            {(data.cell.actualItems ?? []).length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">该周暂无工时填报记录</p>
            ) : (
              (data.cell.actualItems ?? []).map((ai) => (
                <div
                  key={ai.projectId}
                  className="flex items-center justify-between rounded-lg bg-[var(--status-success-bg)] px-3 py-1.5 text-xs"
                >
                  <span className="truncate pr-2 text-[var(--foreground)]">
                    <span className="font-mono text-[10px] text-[var(--status-success)]">{ai.projectCode}</span>{" "}
                    {ai.projectName}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-[var(--status-success)]">
                    {ai.hours}h
                  </span>
                </div>
              ))
            )}
          </div>

          {canAllocate && hasProjects ? (
            <Button
              className="w-full"
              variant="outline"
              onClick={() => onOpenAllocModal(data.row.userId, data.cell.weekStart)}
            >
              <Plus className="h-4 w-4" />
              为该成员新增项目分配
            </Button>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}
