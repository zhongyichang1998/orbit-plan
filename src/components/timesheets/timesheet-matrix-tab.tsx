"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  TIMESHEET_STATUS_LABELS,
  TIMESHEET_STATUS_STYLES,
  type BudgetType,
  type TimesheetDTO,
  type TimesheetProjectApprovalDTO,
  type TimesheetStatus,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import {
  isDateClosed,
  isWeekPartiallyClosed,
} from "@/lib/timesheets/client-close-lock";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import {
  DAY_LABELS,
  addDaysKey,
  round1,
  type HistoryItem,
  type MatrixRow,
  type ProjectOption,
  type TaskOption,
} from "@/components/timesheets/timesheet-helpers";

interface TimesheetMatrixTabProps {
  initialWeekStart: string;
  weekStart: string;
  weekDates: string[];
  weekEnd: string;
  status: TimesheetStatus;
  timesheet: TimesheetDTO | null;
  projectApprovals: TimesheetProjectApprovalDTO[];
  sliceByProject: Map<string, TimesheetProjectApprovalDTO>;
  rows: MatrixRow[];
  projects: ProjectOption[];
  tasksByProject: Map<string, TaskOption[]>;
  history: HistoryItem[];
  dailyTotals: Record<string, number>;
  weeklyTotal: number;
  capacityHours: number;
  capacityPct: number;
  closedDateKey: string | null;
  isPeriodClosed: boolean;
  canEdit: boolean;
  isAllLocked: boolean;
  hasUnlockedHours: boolean;
  loadingWeek: boolean;
  saving: boolean;
  submitting: boolean;
  isRowLocked: (projectId: string) => boolean;
  onLoadWeek: (targetWeekStart: string) => void;
  onRecall: (projectId?: string) => void;
  onImportAssignedTasks: () => void;
  onCopyLastWeekRows: () => void;
  onAddEmptyRow: () => void;
  onSaveDraft: () => void;
  onSubmitForApproval: () => void;
  onUpdateRowField: (rowKey: string, patch: Partial<MatrixRow>) => void;
  onUpdateCellValue: (rowKey: string, dateKey: string, value: string) => void;
  onRemoveRow: (rowKey: string) => void;
}

export function TimesheetMatrixTab({
  initialWeekStart,
  weekStart,
  weekDates,
  weekEnd,
  status,
  timesheet,
  projectApprovals,
  sliceByProject,
  rows,
  projects,
  tasksByProject,
  history,
  dailyTotals,
  weeklyTotal,
  capacityHours,
  capacityPct,
  closedDateKey,
  isPeriodClosed,
  canEdit,
  isAllLocked,
  hasUnlockedHours,
  loadingWeek,
  saving,
  submitting,
  isRowLocked,
  onLoadWeek,
  onRecall,
  onImportAssignedTasks,
  onCopyLastWeekRows,
  onAddEmptyRow,
  onSaveDraft,
  onSubmitForApproval,
  onUpdateRowField,
  onUpdateCellValue,
  onRemoveRow,
}: TimesheetMatrixTabProps) {
  return (
    <div key="mine" className="orbit-panel-in space-y-5">
      {/* Week Toolbar */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                disabled={loadingWeek}
                onClick={() => onLoadWeek(addDaysKey(weekStart, -7))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                上周
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2.5 text-xs"
                disabled={loadingWeek}
                onClick={() => onLoadWeek(initialWeekStart)}
              >
                本周
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                disabled={loadingWeek}
                onClick={() => onLoadWeek(addDaysKey(weekStart, 7))}
              >
                下周
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="text-sm font-semibold tabular-nums text-[var(--foreground)]">
              {weekStart} ~ {weekEnd}
            </div>
            <span
              className={cn(
                "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                TIMESHEET_STATUS_STYLES[status]
              )}
            >
              {TIMESHEET_STATUS_LABELS[status]}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-40 space-y-1">
              <div className="flex justify-between text-[11px] tabular-nums">
                <span className="text-[var(--muted-foreground)]">本周填报</span>
                <span
                  className={cn(
                    "font-semibold",
                    weeklyTotal > capacityHours ? "text-[var(--status-danger)]" : "text-[var(--foreground)]"
                  )}
                >
                  {weeklyTotal}h / {capacityHours}h
                </span>
              </div>
              <Progress value={capacityPct} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Status & Closed Period Banners */}
      {isPeriodClosed ? (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
          <span>
            当前周已处于财务关账期间（关账截止日：{closedDateKey}），禁止新增、修改、提交、审批或冲红重开。
          </span>
        </div>
      ) : isWeekPartiallyClosed(weekDates, closedDateKey) ? (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning)]">
          <Lock className="h-4 w-4 shrink-0 text-[var(--status-warning)]" />
          <span>
            本周含已关账日期（截止 {closedDateKey}），仅开放日期可编辑
          </span>
        </div>
      ) : null}

      {projectApprovals.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs">
          <span className="font-medium text-[var(--muted-foreground)]">按项目审批状态：</span>
          {projectApprovals.map((pa) => (
            <div
              key={pa.id}
              className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1"
              title={pa.reviewComment ?? undefined}
            >
              <span className="font-mono font-semibold text-[var(--foreground)]">
                {pa.project?.code ?? "PRJ"}
              </span>
              <span className="tabular-nums text-[var(--muted-foreground)]">{pa.totalHours}h</span>
              <span
                className={cn(
                  "rounded-full border px-1.5 py-0.2 text-[10px] font-medium",
                  TIMESHEET_STATUS_STYLES[pa.status]
                )}
              >
                {TIMESHEET_STATUS_LABELS[pa.status]}
              </span>
              {pa.status === "REJECTED" && pa.reviewComment ? (
                <span className="text-[11px] text-[var(--status-danger)]">（{pa.reviewComment}）</span>
              ) : null}
              {pa.status === "SUBMITTED" && !isPeriodClosed && canEdit ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onRecall(pa.projectId)}
                  className="ml-0.5 inline-flex items-center gap-0.5 rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-warning)] transition hover:brightness-95"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  撤回
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <>
          {status === "REJECTED" && timesheet?.reviewComment ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" />
              <div>
                <div className="font-semibold">
                  审批已驳回（审核人：{timesheet.reviewedBy?.name ?? "项目经理"}）
                </div>
                <div className="mt-0.5">驳回原因：{timesheet.reviewComment}</div>
              </div>
            </div>
          ) : null}
          {status === "SUBMITTED" && !isPeriodClosed ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning)]">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0 text-[var(--status-warning)]" />
                <span>该周工时单已提交审批并暂时锁定，如需修改请先撤回为草稿。</span>
              </div>
              {canEdit ? (
                <Button size="sm" variant="outline" disabled={submitting} onClick={() => onRecall()}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  撤回修改
                </Button>
              ) : null}
            </div>
          ) : null}
          {status === "APPROVED" ? (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-3 text-xs text-[var(--status-success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
              <span>
                该周工时已获批准并计入项目实际工时统计（审核人：
                {timesheet?.reviewedBy?.name ?? "项目经理"}）。
              </span>
            </div>
          ) : null}
        </>
      )}

      {/* Matrix Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={isAllLocked || projects.length === 0}
            onClick={onImportAssignedTasks}
          >
            <Sparkles className="h-3.5 w-3.5" />
            一键导入指派任务
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isAllLocked || loadingWeek || projects.length === 0}
            onClick={onCopyLastWeekRows}
          >
            <Copy className="h-3.5 w-3.5" />
            复制上周项目行
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isAllLocked || projects.length === 0}
            onClick={onAddEmptyRow}
          >
            <Plus className="h-3.5 w-3.5" />
            添加一行
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={isPeriodClosed || !canEdit || saving || submitting}
            onClick={onSaveDraft}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "保存中…" : "保存草稿"}
          </Button>
          <Button
            size="sm"
            disabled={isPeriodClosed || !canEdit || saving || submitting || !hasUnlockedHours}
            onClick={onSubmitForApproval}
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? "提交中…" : "提交审批"}
          </Button>
        </div>
      </div>

      {/* Weekly Matrix */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] border-collapse text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)]/70 text-[var(--muted-foreground)]">
              <tr>
                <th className="min-w-[220px] px-3 py-3 font-medium">项目</th>
                <th className="min-w-[220px] px-2 py-3 font-medium">WBS 任务（可选）</th>
                <th className="w-24 whitespace-nowrap px-1.5 py-3 text-center font-medium">
                  成本类型
                </th>
                <th className="w-11 whitespace-nowrap px-1.5 py-3 text-center font-medium">计费</th>
                {weekDates.map((dateKey, idx) => (
                  <th key={dateKey} className="w-16 px-1 py-3 text-center font-medium">
                    <div className="font-semibold text-[var(--foreground)]">{DAY_LABELS[idx]}</div>
                    <div className="mt-0.5 text-[10px] font-normal tabular-nums">
                      {dateKey.slice(5)}
                    </div>
                  </th>
                ))}
                <th className="w-14 whitespace-nowrap px-2 py-3 text-right font-medium">小计</th>
                <th className="w-10 px-2 py-3 text-center font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={13}
                    className="py-12 text-center text-sm text-[var(--muted-foreground)]"
                  >
                    本周暂未添加工时行，点击「一键导入指派任务」或「添加一行」开始录入
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const projectTasks = tasksByProject.get(row.projectId) ?? [];
                  const rowLocked = isRowLocked(row.projectId);
                  // 冻结行保护：含已关账非零工时的行禁止改元数据（项目/任务/计费/成本类型）与删除，仅开放期单元格可编辑
                  const rowHasClosedHours = weekDates.some((d) => {
                    const v = Number.parseFloat(row.days[d] ?? "");
                    return isDateClosed(d, closedDateKey) && Number.isFinite(v) && v > 0;
                  });
                  const rowMetaLocked = rowLocked || rowHasClosedHours;
                  const rowSliceStatus = sliceByProject.get(row.projectId)?.status;
                  const rowTotal = round1(
                    weekDates.reduce((sum, d) => {
                      const v = Number.parseFloat(row.days[d] ?? "");
                      return Number.isFinite(v) && v > 0 ? sum + v : sum;
                    }, 0)
                  );

                  return (
                    <tr
                      key={row.rowKey}
                      className={cn(rowLocked ? "bg-[var(--muted)]/60" : "hover:bg-[var(--muted)]/45")}
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <Select
                            value={row.projectId}
                            disabled={rowMetaLocked}
                            onChange={(e) =>
                              onUpdateRowField(row.rowKey, {
                                projectId: e.target.value,
                                taskId: "",
                              })
                            }
                            className="h-8 text-xs"
                          >
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.code} · {p.name}
                              </option>
                            ))}
                          </Select>
                          {rowLocked && rowSliceStatus ? (
                            <span
                              title={`该项目分片已锁定（${TIMESHEET_STATUS_LABELS[rowSliceStatus]}）`}
                            >
                              <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <Select
                          value={row.taskId}
                          disabled={rowMetaLocked}
                          onChange={(e) => onUpdateRowField(row.rowKey, { taskId: e.target.value })}
                          className="h-8 text-xs"
                        >
                          <option value="">（不关联具体任务）</option>
                          {projectTasks.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.wbsCode} {t.title}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-1.5 py-2">
                        <Select
                          value={row.costType}
                          disabled={rowMetaLocked}
                          onChange={(e) =>
                            onUpdateRowField(row.rowKey, {
                              costType: e.target.value as BudgetType,
                            })
                          }
                          className="h-8 text-[11px]"
                          aria-label="成本类型"
                        >
                          <option value="OPEX">OPEX</option>
                          <option value="CAPEX">CAPEX</option>
                        </Select>
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          disabled={rowMetaLocked}
                          checked={row.billable}
                          onChange={(e) =>
                            onUpdateRowField(row.rowKey, { billable: e.target.checked })
                          }
                          className="rounded border-[var(--border)]"
                          aria-label="是否计费工时"
                        />
                      </td>
                      {weekDates.map((dateKey) => (
                        <td key={dateKey} className="px-1 py-2">
                          <Input
                            type="number"
                            min={0}
                            max={24}
                            step={0.5}
                            disabled={rowLocked || isDateClosed(dateKey, closedDateKey)}
                            value={row.days[dateKey] ?? ""}
                            placeholder="0"
                            onChange={(e) =>
                              onUpdateCellValue(row.rowKey, dateKey, e.target.value)
                            }
                            className="h-8 px-1.5 text-center text-xs tabular-nums"
                          />
                        </td>
                      ))}
                      <td className="px-2 py-2 text-right font-semibold tabular-nums text-[var(--foreground)]">
                        {rowTotal}h
                      </td>
                      <td className="px-2 py-2 text-center">
                        {!rowMetaLocked ? (
                          <button
                            type="button"
                            onClick={() => onRemoveRow(row.rowKey)}
                            aria-label="删除行"
                            className="rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="border-t border-[var(--border)] bg-[var(--muted)] font-semibold">
              <tr>
                <td colSpan={4} className="px-3 py-2.5 text-right text-[var(--muted-foreground)]">
                  每日合计
                </td>
                {weekDates.map((dateKey) => {
                  const val = dailyTotals[dateKey] ?? 0;
                  const over = val > 24;
                  return (
                    <td
                      key={dateKey}
                      className={cn(
                        "px-1.5 py-2.5 text-center tabular-nums",
                        over
                          ? "text-[var(--status-danger)]"
                          : val > 0
                            ? "text-[var(--foreground)]"
                            : "text-[var(--muted-foreground)]"
                      )}
                    >
                      {val}h
                    </td>
                  );
                })}
                <td
                  className={cn(
                    "px-2 py-2.5 text-right tabular-nums",
                    weeklyTotal > capacityHours
                      ? "text-[var(--status-danger)]"
                      : "text-[var(--secondary-foreground)]"
                  )}
                >
                  {weeklyTotal}h
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      {/* Recent History Strip */}
      {history.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">近期填报记录</CardTitle>
            <CardDescription>点击任意周可快速切换查看或继续编辑</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {history.map((item) => {
              const key = item.weekStart.slice(0, 10);
              const active = key === weekStart;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onLoadWeek(key)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    active
                      ? "border-[var(--primary)] bg-[var(--secondary)]/60"
                      : "border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]"
                  )}
                >
                  <span className="font-mono tabular-nums">{key}</span>
                  <span className="font-semibold tabular-nums">{item.totalHours}h</span>
                  <span
                    className={cn(
                      "rounded-full border px-1.5 py-0.5 text-[10px]",
                      TIMESHEET_STATUS_STYLES[item.status]
                    )}
                  >
                    {TIMESHEET_STATUS_LABELS[item.status]}
                  </span>
                </button>
              );
            })}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
