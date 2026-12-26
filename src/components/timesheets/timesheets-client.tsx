"use client";

import * as React from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { getWeekDates } from "@/lib/timesheet";
import type {
  BudgetType,
  TimesheetDTO,
  TimesheetProjectApprovalDTO,
  TimesheetStatus,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import {
  addDaysKey,
  buildRowsFromTimesheet,
  round1,
  type ApprovalFilter,
  type ApprovalTimesheetItem,
  type HistoryItem,
  type MatrixRow,
  type ProjectOption,
  type TaskOption,
  type TimesheetTab,
} from "@/components/timesheets/timesheet-helpers";
import { TimesheetMatrixTab } from "@/components/timesheets/timesheet-matrix-tab";
import { TimesheetApprovalsTab } from "@/components/timesheets/timesheet-approvals-tab";
import { TimesheetDialogs } from "@/components/timesheets/timesheet-dialogs";

interface TimesheetsClientProps {
  currentUserId: string;
  canEdit: boolean;
  canApprove: boolean;
  isPmoPlus: boolean;
  financialClosedThrough: string | null;
  initialWeekStart: string;
  initialCapacityHours: number;
  initialTimesheet: TimesheetDTO | null;
  initialHistory: HistoryItem[];
  initialPendingCount: number;
  initialApprovals: ApprovalTimesheetItem[];
  projects: ProjectOption[];
  tasks: TaskOption[];
}

export function TimesheetsClient({
  currentUserId,
  canEdit,
  canApprove,
  isPmoPlus,
  financialClosedThrough,
  initialWeekStart,
  initialCapacityHours,
  initialTimesheet,
  initialHistory,
  initialPendingCount,
  initialApprovals,
  projects,
  tasks,
}: TimesheetsClientProps) {
  const [activeTab, setActiveTab] = React.useState<TimesheetTab>("mine");
  const [weekStart, setWeekStart] = React.useState(initialWeekStart);
  const [capacityHours, setCapacityHours] = React.useState(initialCapacityHours);
  const [timesheet, setTimesheet] = React.useState<TimesheetDTO | null>(initialTimesheet);
  const [history, setHistory] = React.useState<HistoryItem[]>(initialHistory);
  const [rows, setRows] = React.useState<MatrixRow[]>(() =>
    buildRowsFromTimesheet(initialTimesheet)
  );
  const [loadingWeek, setLoadingWeek] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [pendingCount, setPendingCount] = React.useState(initialPendingCount);
  const [approvalFilter, setApprovalFilter] = React.useState<ApprovalFilter>("SUBMITTED");
  const [approvals, setApprovals] = React.useState<ApprovalTimesheetItem[]>(initialApprovals);
  const [loadingApprovals, setLoadingApprovals] = React.useState(false);
  const [reviewBusyId, setReviewBusyId] = React.useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = React.useState<ApprovalTimesheetItem | null>(null);
  const [rejectComment, setRejectComment] = React.useState("");
  const [reopenTarget, setReopenTarget] = React.useState<ApprovalTimesheetItem | null>(null);
  const [reopenComment, setReopenComment] = React.useState("");

  const weekDates = React.useMemo(() => getWeekDates(weekStart), [weekStart]);
  const weekEnd = weekDates[6] ?? weekStart;

  const closedDateKey = financialClosedThrough ? financialClosedThrough.slice(0, 10) : null;
  const isPeriodClosed = Boolean(closedDateKey && weekStart <= closedDateKey);

  const status: TimesheetStatus = timesheet?.status ?? "DRAFT";
  const projectApprovals: TimesheetProjectApprovalDTO[] = React.useMemo(
    () => timesheet?.projectApprovals ?? [],
    [timesheet]
  );
  const sliceByProject = React.useMemo(() => {
    const map = new Map<string, TimesheetProjectApprovalDTO>();
    for (const pa of projectApprovals) map.set(pa.projectId, pa);
    return map;
  }, [projectApprovals]);

  const isRowLocked = React.useCallback(
    (projectId: string) => {
      if (isPeriodClosed || !canEdit) return true;
      const sliceStatus = sliceByProject.get(projectId)?.status;
      return sliceStatus === "SUBMITTED" || sliceStatus === "APPROVED";
    },
    [isPeriodClosed, canEdit, sliceByProject]
  );

  const isAllLocked =
    isPeriodClosed ||
    !canEdit ||
    (rows.length > 0 &&
      rows.every((r) => isRowLocked(r.projectId)) &&
      projects.every((p) => {
        const s = sliceByProject.get(p.id)?.status;
        return s === "SUBMITTED" || s === "APPROVED";
      }));

  const hasUnlockedHours = React.useMemo(
    () =>
      !isPeriodClosed &&
      canEdit &&
      rows.some((r) => {
        if (isRowLocked(r.projectId)) return false;
        return weekDates.some((d) => {
          const val = Number.parseFloat(r.days[d] ?? "");
          return Number.isFinite(val) && val > 0;
        });
      }),
    [isPeriodClosed, canEdit, rows, isRowLocked, weekDates]
  );

  const tasksByProject = React.useMemo(() => {
    const map = new Map<string, TaskOption[]>();
    for (const t of tasks) {
      const list = map.get(t.projectId) ?? [];
      list.push(t);
      map.set(t.projectId, list);
    }
    return map;
  }, [tasks]);

  const dailyTotals = React.useMemo(() => {
    const totals: Record<string, number> = {};
    for (const d of weekDates) totals[d] = 0;
    for (const row of rows) {
      for (const d of weekDates) {
        const val = Number.parseFloat(row.days[d] ?? "");
        if (Number.isFinite(val) && val > 0) totals[d] = round1(totals[d] + val);
      }
    }
    return totals;
  }, [rows, weekDates]);

  const weeklyTotal = React.useMemo(
    () => round1(weekDates.reduce((sum, d) => sum + (dailyTotals[d] ?? 0), 0)),
    [dailyTotals, weekDates]
  );

  const loadWeek = async (targetWeekStart: string) => {
    setLoadingWeek(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/timesheets?scope=mine&weekStart=${targetWeekStart}`);
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "加载工时单失败" });
        return;
      }
      setWeekStart(data.weekStart as string);
      setCapacityHours(data.capacityHours as number);
      setTimesheet(data.timesheet as TimesheetDTO | null);
      setHistory(data.history as HistoryItem[]);
      setPendingCount(data.pendingCount as number);
      setRows(buildRowsFromTimesheet(data.timesheet as TimesheetDTO | null));
    } catch {
      setFeedback({ type: "err", text: "网络异常，请重试" });
    } finally {
      setLoadingWeek(false);
    }
  };

  const loadApprovals = async (filter: ApprovalFilter) => {
    if (!canApprove) return;
    setLoadingApprovals(true);
    try {
      const res = await fetch(`/api/v1/timesheets?scope=approvals&status=${filter}`);
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "加载审批列表失败" });
        return;
      }
      setApprovals(data.timesheets as ApprovalTimesheetItem[]);
      setPendingCount(data.pendingCount as number);
    } finally {
      setLoadingApprovals(false);
    }
  };

  const addEmptyRow = () => {
    const firstUnlocked = projects.find((p) => !isRowLocked(p.id)) ?? projects[0];
    if (!firstUnlocked) return;
    const key = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setRows((prev) => [
      ...prev,
      {
        rowKey: key,
        projectId: firstUnlocked.id,
        taskId: "",
        billable: true,
        costType: "OPEX",
        days: {},
      },
    ]);
  };

  const importAssignedTasks = () => {
    const mine = tasks.filter(
      (t) => t.assigneeId === currentUserId && t.status !== "DONE" && !isRowLocked(t.projectId)
    );
    if (mine.length === 0) {
      setFeedback({ type: "ok", text: "当前暂无可填报的未完成指派任务" });
      return;
    }

    let added = 0;
    setRows((prev) => {
      const existingPairs = new Set(prev.map((r) => `${r.projectId}__${r.taskId}`));
      const next = [...prev];
      for (const task of mine) {
        const pair = `${task.projectId}__${task.id}`;
        if (existingPairs.has(pair)) continue;
        existingPairs.add(pair);
        next.push({
          rowKey: `imp-${task.id}`,
          projectId: task.projectId,
          taskId: task.id,
          billable: true,
          costType: "OPEX",
          days: {},
        });
        added += 1;
      }
      return next;
    });

    setFeedback({
      type: "ok",
      text: added > 0 ? `已导入 ${added} 条指派任务行` : "指派任务已在当前工时表中",
    });
  };

  const copyLastWeekRows = async () => {
    const lastWeekStart = addDaysKey(weekStart, -7);
    setLoadingWeek(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/timesheets?scope=mine&weekStart=${lastWeekStart}`);
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "读取上周工时单失败" });
        return;
      }
      const prevTs = data.timesheet as TimesheetDTO | null;
      if (!prevTs || prevTs.entries.length === 0) {
        setFeedback({ type: "ok", text: `上周（${lastWeekStart}）无工时记录可复制` });
        return;
      }
      const activeProjectIds = new Set(projects.map((p) => p.id));
      let added = 0;
      setRows((prev) => {
        const existingKeys = new Set(
          prev.map((r) => `${r.projectId}__${r.taskId}__${r.billable ? "1" : "0"}__${r.costType}`)
        );
        const next = [...prev];
        for (const e of prevTs.entries) {
          if (!activeProjectIds.has(e.projectId) || isRowLocked(e.projectId)) continue;
          const taskId = e.taskId ?? "";
          const costType: BudgetType = e.costType === "CAPEX" ? "CAPEX" : "OPEX";
          const key = `${e.projectId}__${taskId}__${e.billable ? "1" : "0"}__${costType}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          next.push({
            rowKey: `cpy-${key}-${Date.now()}`,
            projectId: e.projectId,
            taskId,
            billable: e.billable,
            costType,
            days: {},
          });
          added += 1;
        }
        return next;
      });
      setFeedback({
        type: "ok",
        text:
          added > 0
            ? `已从上周（${lastWeekStart}）复制 ${added} 条项目行（工时待填写）`
            : "上周可用项目行均已在当前工时表中",
      });
    } catch {
      setFeedback({ type: "err", text: "网络异常，复制上周项目行失败" });
    } finally {
      setLoadingWeek(false);
    }
  };

  const buildEntriesPayload = () => {
    const entries: Array<{
      projectId: string;
      taskId: string | null;
      workDate: string;
      hours: number;
      billable: boolean;
      costType: BudgetType;
    }> = [];
    for (const row of rows) {
      if (!row.projectId || isRowLocked(row.projectId)) continue;
      for (const dateKey of weekDates) {
        const raw = row.days[dateKey];
        if (!raw || raw.trim() === "") continue;
        const hours = Number.parseFloat(raw);
        if (!Number.isFinite(hours) || hours <= 0) continue;
        entries.push({
          projectId: row.projectId,
          taskId: row.taskId || null,
          workDate: dateKey,
          hours: round1(hours),
          billable: row.billable,
          costType: row.costType,
        });
      }
    }
    return entries;
  };

  const saveDraftInternal = async (): Promise<TimesheetDTO | null> => {
    const res = await fetch("/api/v1/timesheets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekStart, entries: buildEntriesPayload() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: data.error ?? "保存草稿失败" });
      return null;
    }
    const saved = data.timesheet as TimesheetDTO;
    setTimesheet(saved);
    setRows(buildRowsFromTimesheet(saved));
    setHistory((prev) => {
      const rest = prev.filter((h) => h.weekStart.slice(0, 10) !== weekStart);
      return [
        {
          id: saved.id,
          weekStart: saved.weekStart,
          status: saved.status,
          totalHours: saved.totalHours,
          submittedAt: saved.submittedAt,
          reviewComment: saved.reviewComment,
        },
        ...rest,
      ].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
    });
    return saved;
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveDraftInternal();
      if (saved) setFeedback({ type: "ok", text: `草稿已保存（本周合计 ${saved.totalHours}h）` });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForApproval = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const saved = await saveDraftInternal();
      if (!saved) return;
      if (saved.totalHours <= 0) {
        setFeedback({ type: "err", text: "请先录入大于 0 的工时后再提交审批" });
        return;
      }
      const res = await fetch(`/api/v1/timesheets/${saved.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SUBMIT" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "提交审批失败" });
        return;
      }
      const updated = data.timesheet as TimesheetDTO;
      setTimesheet(updated);
      setRows(buildRowsFromTimesheet(updated));
      setHistory((prev) =>
        prev.map((h) =>
          h.id === updated.id
            ? { ...h, status: updated.status, submittedAt: updated.submittedAt }
            : h
        )
      );
      if (canApprove) void loadApprovals(approvalFilter);
      setFeedback({ type: "ok", text: "已按项目拆分提交工时审批，已通知对应项目负责人" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecall = async (projectId?: string) => {
    if (!timesheet) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/timesheets/${timesheet.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RECALL", ...(projectId ? { projectId } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "撤回失败" });
        return;
      }
      const updated = data.timesheet as TimesheetDTO;
      setTimesheet(updated);
      setRows(buildRowsFromTimesheet(updated));
      setHistory((prev) =>
        prev.map((h) => (h.id === updated.id ? { ...h, status: updated.status } : h))
      );
      if (canApprove) void loadApprovals(approvalFilter);
      setFeedback({
        type: "ok",
        text: projectId
          ? "已撤回该项目工时分片为草稿，可继续编辑"
          : "已撤回待审工时分片为草稿，可继续编辑",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (item: ApprovalTimesheetItem) => {
    setReviewBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/timesheets/${item.timesheetId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "APPROVE", projectId: item.projectId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "审批通过失败" });
        return;
      }
      await loadApprovals(approvalFilter);
      if (item.timesheetId === timesheet?.id) {
        const updated = data.timesheet as TimesheetDTO;
        setTimesheet(updated);
        setRows(buildRowsFromTimesheet(updated));
      }
      setFeedback({
        type: "ok",
        text: `已批准「${item.user?.name ?? "成员"}」在「${item.project.code}」的 ${item.totalHours}h 工时并固化费率`,
      });
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setReviewBusyId(rejectTarget.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/timesheets/${rejectTarget.timesheetId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REJECT",
          projectId: rejectTarget.projectId,
          comment: rejectComment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "驳回失败" });
        return;
      }
      setRejectTarget(null);
      setRejectComment("");
      await loadApprovals(approvalFilter);
      if (rejectTarget.timesheetId === timesheet?.id) {
        const updated = data.timesheet as TimesheetDTO;
        setTimesheet(updated);
        setRows(buildRowsFromTimesheet(updated));
      }
      setFeedback({ type: "ok", text: "已驳回该项目工时分片并通知填报人修改" });
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleConfirmReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenTarget) return;
    setReviewBusyId(reopenTarget.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/timesheets/${reopenTarget.timesheetId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REOPEN",
          projectId: reopenTarget.projectId,
          comment: reopenComment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "冲红重开失败" });
        return;
      }
      setReopenTarget(null);
      setReopenComment("");
      await loadApprovals(approvalFilter);
      if (reopenTarget.timesheetId === timesheet?.id) {
        const updated = data.timesheet as TimesheetDTO;
        setTimesheet(updated);
        setRows(buildRowsFromTimesheet(updated));
      }
      setFeedback({ type: "ok", text: "已冲红重开该项目工时分片，费率快照已清除并退回草稿" });
    } finally {
      setReviewBusyId(null);
    }
  };

  const capacityPct =
    capacityHours > 0 ? Math.min(100, Math.round((weeklyTotal / capacityHours) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">
            工时填报与审批
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            按自然周（周一至周日）填报项目与 WBS 任务工时，联动项目成本与实际工时统计
          </p>
        </div>
      </div>

      {feedback ? (
        <div
          className={cn(
            "flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs",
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

      <AnimatedTabs<TimesheetTab>
        variant="underline"
        ariaLabel="工时模块标签切换"
        value={activeTab}
        onChange={(next) => {
          setActiveTab(next);
          if (next === "approvals") void loadApprovals(approvalFilter);
        }}
        items={[
          { value: "mine", label: "我的工时表", icon: Clock },
          ...(canApprove
            ? [
                {
                  value: "approvals" as const,
                  label: "工时审批",
                  icon: CheckCircle2,
                  badge: pendingCount,
                  badgeTone: "danger" as const,
                },
              ]
            : []),
        ]}
      />

      {activeTab === "mine" ? (
        <TimesheetMatrixTab
          initialWeekStart={initialWeekStart}
          weekStart={weekStart}
          weekDates={weekDates}
          weekEnd={weekEnd}
          status={status}
          timesheet={timesheet}
          projectApprovals={projectApprovals}
          sliceByProject={sliceByProject}
          rows={rows}
          projects={projects}
          tasksByProject={tasksByProject}
          history={history}
          dailyTotals={dailyTotals}
          weeklyTotal={weeklyTotal}
          capacityHours={capacityHours}
          capacityPct={capacityPct}
          closedDateKey={closedDateKey}
          isPeriodClosed={isPeriodClosed}
          canEdit={canEdit}
          isAllLocked={isAllLocked}
          hasUnlockedHours={hasUnlockedHours}
          loadingWeek={loadingWeek}
          saving={saving}
          submitting={submitting}
          isRowLocked={isRowLocked}
          onLoadWeek={(w) => void loadWeek(w)}
          onRecall={(pid) => void handleRecall(pid)}
          onImportAssignedTasks={importAssignedTasks}
          onCopyLastWeekRows={() => void copyLastWeekRows()}
          onAddEmptyRow={addEmptyRow}
          onSaveDraft={() => void handleSaveDraft()}
          onSubmitForApproval={() => void handleSubmitForApproval()}
          onUpdateRowField={(rowKey, patch) =>
            setRows((prev) => prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)))
          }
          onUpdateCellValue={(rowKey, dateKey, value) =>
            setRows((prev) =>
              prev.map((r) =>
                r.rowKey === rowKey ? { ...r, days: { ...r.days, [dateKey]: value } } : r
              )
            )
          }
          onRemoveRow={(rowKey) => setRows((prev) => prev.filter((r) => r.rowKey !== rowKey))}
        />
      ) : null}

      {activeTab === "approvals" && canApprove ? (
        <TimesheetApprovalsTab
          approvalFilter={approvalFilter}
          pendingCount={pendingCount}
          loadingApprovals={loadingApprovals}
          approvals={approvals}
          closedDateKey={closedDateKey}
          isPmoPlus={isPmoPlus}
          reviewBusyId={reviewBusyId}
          onFilterChange={(filter) => {
            setApprovalFilter(filter);
            void loadApprovals(filter);
          }}
          onApprove={(item) => void handleApprove(item)}
          onRequestReject={(item) => {
            setRejectTarget(item);
            setRejectComment("");
          }}
          onRequestReopen={(item) => {
            setReopenTarget(item);
            setReopenComment("");
          }}
        />
      ) : null}

      <TimesheetDialogs
        rejectTarget={rejectTarget}
        rejectComment={rejectComment}
        onRejectCommentChange={setRejectComment}
        onCloseReject={() => setRejectTarget(null)}
        onConfirmReject={handleConfirmReject}
        reopenTarget={reopenTarget}
        reopenComment={reopenComment}
        onReopenCommentChange={setReopenComment}
        onCloseReopen={() => setReopenTarget(null)}
        onConfirmReopen={handleConfirmReopen}
        reviewBusyId={reviewBusyId}
      />
    </div>
  );
}
