"use client";

import * as React from "react";
import { Check, Lock, RotateCcw, ShieldAlert, XCircle } from "lucide-react";
import {
  getInitials,
  TIMESHEET_STATUS_LABELS,
  TIMESHEET_STATUS_STYLES,
  type BudgetType,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  addDaysKey,
  round1,
  type ApprovalFilter,
  type ApprovalTimesheetItem,
} from "@/components/timesheets/timesheet-helpers";

interface TimesheetApprovalsTabProps {
  approvalFilter: ApprovalFilter;
  pendingCount: number;
  loadingApprovals: boolean;
  approvals: ApprovalTimesheetItem[];
  closedDateKey: string | null;
  isPmoPlus: boolean;
  reviewBusyId: string | null;
  onFilterChange: (filter: ApprovalFilter) => void;
  onApprove: (item: ApprovalTimesheetItem) => void;
  onRequestReject: (item: ApprovalTimesheetItem) => void;
  onRequestReopen: (item: ApprovalTimesheetItem) => void;
}

export function TimesheetApprovalsTab({
  approvalFilter,
  pendingCount,
  loadingApprovals,
  approvals,
  closedDateKey,
  isPmoPlus,
  reviewBusyId,
  onFilterChange,
  onApprove,
  onRequestReject,
  onRequestReopen,
}: TimesheetApprovalsTabProps) {
  return (
    <div key="approvals" className="orbit-panel-in space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "SUBMITTED", label: "待审批" },
            { key: "APPROVED", label: "已批准" },
            { key: "REJECTED", label: "已驳回" },
            { key: "ALL", label: "全部" },
          ] as const
        ).map((opt) => (
          <Button
            key={opt.key}
            size="sm"
            variant={approvalFilter === opt.key ? "default" : "outline"}
            onClick={() => onFilterChange(opt.key)}
          >
            {opt.label}
            {opt.key === "SUBMITTED" && pendingCount > 0 ? ` (${pendingCount})` : ""}
          </Button>
        ))}
      </div>

      {loadingApprovals ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : approvals.length === 0 ? (
        <EmptyState
          compact
          title="当前筛选下暂无工时审批分片"
          description="可切换状态筛选查看历史审批记录。"
        />
      ) : (
        <div className="space-y-4">
          {approvals.map((item) => {
            const grouped = new Map<
              string,
              {
                taskLabel: string;
                billable: boolean;
                costType: BudgetType;
                hours: number;
                unitRateSnapshot: number | null;
              }
            >();
            for (const e of item.entries) {
              const costType: BudgetType = e.costType === "CAPEX" ? "CAPEX" : "OPEX";
              const key = `${e.taskId ?? ""}__${e.billable ? "1" : "0"}__${costType}`;
              const cur = grouped.get(key);
              if (cur) {
                cur.hours = round1(cur.hours + e.hours);
              } else {
                grouped.set(key, {
                  taskLabel: e.task ? `${e.task.wbsCode} ${e.task.title}` : "未关联具体任务",
                  billable: e.billable,
                  costType,
                  hours: round1(e.hours),
                  unitRateSnapshot: e.unitRateSnapshot ?? null,
                });
              }
            }
            const groupedRows = Array.from(grouped.values());
            const wkStart = item.weekStart.slice(0, 10);
            const wkEnd = addDaysKey(wkStart, 6);
            const sliceClosed = Boolean(closedDateKey && wkStart <= closedDateKey);

            return (
              <Card key={item.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-[var(--primary-foreground)] shadow-sm">
                        {getInitials(item.user?.name ?? "OP")}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-base">{item.user?.name}</CardTitle>
                          <span className="rounded-md border border-[var(--primary)]/25 bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--secondary-foreground)]">
                            {item.project.code} · {item.project.name}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                              TIMESHEET_STATUS_STYLES[item.status]
                            )}
                          >
                            {TIMESHEET_STATUS_LABELS[item.status]}
                          </span>
                          {item.status === "APPROVED" ? (
                            <span className="rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-success)]">
                              已固化费率 ¥{item.effectiveHourlyRate}/h
                            </span>
                          ) : null}
                        </div>
                        <CardDescription className="mt-0.5">
                          {item.departmentName ?? "未分配部门"}
                          {item.jobRoleName ? ` · ${item.jobRoleName}` : ""} · 周期 {wkStart} ~{" "}
                          {wkEnd}
                        </CardDescription>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <div className="text-right">
                        <div className="text-[var(--muted-foreground)]">
                          本项目 / 周总工时 / 产能
                        </div>
                        <div
                          className={cn(
                            "mt-0.5 flex items-center justify-end font-semibold tabular-nums",
                            item.weeklyTotalHours > item.weeklyCapacityHours
                              ? "text-[var(--status-danger)]"
                              : "text-[var(--foreground)]"
                          )}
                        >
                          <span>
                            {item.totalHours}h / {item.weeklyTotalHours}h /{" "}
                            {item.weeklyCapacityHours}h
                          </span>
                          {item.weeklyTotalHours > item.weeklyCapacityHours ? (
                            <span className="ml-1.5 rounded bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]">
                              超产能
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[var(--muted-foreground)]">核算人力成本</div>
                        <div className="mt-0.5 font-semibold tabular-nums text-[var(--status-success)]">
                          ¥{item.estimatedCost.toLocaleString("zh-CN")}
                          <span className="ml-1 font-normal text-[var(--muted-foreground)]">
                            (¥{item.effectiveHourlyRate}/h)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]">
                        <tr>
                          <th className="px-3 py-2 font-medium">WBS 任务</th>
                          <th className="px-3 py-2 font-medium">成本归属</th>
                          <th className="px-3 py-2 font-medium">计费</th>
                          <th className="px-3 py-2 text-right font-medium">工时</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {groupedRows.map((gr, idx) => (
                          <tr key={`${item.id}-g-${idx}`}>
                            <td className="px-3 py-2 text-[var(--muted-foreground)]">
                              {gr.taskLabel}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={cn(
                                  "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                                  gr.costType === "CAPEX"
                                    ? "border-[var(--status-violet-border)] bg-[var(--status-violet-bg)] text-[var(--status-violet)]"
                                    : "border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]"
                                )}
                              >
                                {gr.costType}
                              </span>
                            </td>
                            <td className="px-3 py-2">{gr.billable ? "可计费" : "内部"}</td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {gr.hours}h
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {item.reviewComment ? (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)] px-3 py-2 text-xs text-[var(--foreground)]">
                      审核备注（{item.reviewedBy?.name ?? "PM"}）：{item.reviewComment}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {sliceClosed ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)]">
                        <Lock className="h-3 w-3" />
                        财务已关账，只读
                      </span>
                    ) : null}

                    {item.status === "SUBMITTED" && item.isSelf ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--status-warning)]">
                        <ShieldAlert className="h-3 w-3" />
                        禁止自审，需其他项目负责人或 PMO 审核
                      </span>
                    ) : null}

                    {item.status === "SUBMITTED" && item.canReview && !sliceClosed ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-[var(--status-danger-border)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                          disabled={reviewBusyId === item.id}
                          onClick={() => onRequestReject(item)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          驳回
                        </Button>
                        <Button
                          size="sm"
                          disabled={reviewBusyId === item.id}
                          onClick={() => onApprove(item)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          批准通过
                        </Button>
                      </>
                    ) : null}

                    {item.status === "APPROVED" && item.canReopen && isPmoPlus && !sliceClosed ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-[var(--status-warning-border)] text-[var(--status-warning)] hover:bg-[var(--status-warning-bg)]"
                        disabled={reviewBusyId === item.id}
                        onClick={() => onRequestReopen(item)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        冲红重开
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
