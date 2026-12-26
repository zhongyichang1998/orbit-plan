"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { formatUtcDateKey, getWeekDates } from "@/lib/timesheet";
import {
  getInitials,
  TIMESHEET_STATUS_LABELS,
  TIMESHEET_STATUS_STYLES,
  type BudgetType,
  type TimesheetDTO,
  type TimesheetProjectApprovalDTO,
  type TimesheetStatus,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AnimatedTabs } from "@/components/ui/animated-tabs";

type TimesheetTab = "mine" | "approvals";
type ApprovalFilter = "SUBMITTED" | "APPROVED" | "REJECTED" | "ALL";

interface ProjectOption {
  id: string;
  code: string;
  name: string;
}

interface TaskOption {
  id: string;
  projectId: string;
  wbsCode: string;
  title: string;
  assigneeId: string | null;
  status: string;
}

interface HistoryItem {
  id: string;
  weekStart: string;
  status: TimesheetStatus;
  totalHours: number;
  submittedAt: string | null;
  reviewComment: string | null;
}

interface ApprovalTimesheetItem {
  id: string;
  timesheetId: string;
  projectId: string;
  project: { id: string; code: string; name: string; ownerId?: string | null };
  userId: string;
  user: { id: string; name: string; email: string };
  weekStart: string;
  status: TimesheetStatus;
  totalHours: number;
  submittedAt: string | null;
  reviewedById: string | null;
  reviewedBy: { id: string; name: string; email: string } | null;
  reviewedAt: string | null;
  reviewComment: string | null;
  departmentName: string | null;
  jobRoleName: string | null;
  weeklyCapacityHours: number;
  weeklyTotalHours: number;
  effectiveHourlyRate: number;
  estimatedCost: number;
  canReview: boolean;
  canReopen: boolean;
  isSelf: boolean;
  entries: TimesheetDTO["entries"];
}

interface MatrixRow {
  rowKey: string;
  projectId: string;
  taskId: string;
  billable: boolean;
  costType: BudgetType;
  days: Record<string, string>;
}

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

const MS_PER_DAY = 86400000;
const DAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function addDaysKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map((v) => Number.parseInt(v, 10));
  return formatUtcDateKey(new Date(Date.UTC(y, m - 1, d) + days * MS_PER_DAY));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function buildRowsFromTimesheet(ts: TimesheetDTO | null): MatrixRow[] {
  if (!ts || ts.entries.length === 0) return [];
  const rowMap = new Map<string, MatrixRow>();

  for (const entry of ts.entries) {
    const taskId = entry.taskId ?? "";
    const costType: BudgetType = entry.costType === "CAPEX" ? "CAPEX" : "OPEX";
    const groupKey = `${entry.projectId}__${taskId}__${entry.billable ? "1" : "0"}__${costType}`;
    const dateKey = entry.workDate.slice(0, 10);
    const existing = rowMap.get(groupKey);
    if (existing) {
      const prev = Number.parseFloat(existing.days[dateKey] ?? "0") || 0;
      existing.days[dateKey] = String(round1(prev + entry.hours));
    } else {
      rowMap.set(groupKey, {
        rowKey: groupKey,
        projectId: entry.projectId,
        taskId,
        billable: entry.billable,
        costType,
        days: { [dateKey]: String(round1(entry.hours)) },
      });
    }
  }

  return Array.from(rowMap.values());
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

  // Approvals state
  const [pendingCount, setPendingCount] = React.useState(initialPendingCount);
  const [approvalFilter, setApprovalFilter] = React.useState<ApprovalFilter>("SUBMITTED");
  const [approvals, setApprovals] = React.useState<ApprovalTimesheetItem[]>(initialApprovals);
  const [loadingApprovals, setLoadingApprovals] = React.useState(false);
  const [reviewBusyId, setReviewBusyId] = React.useState<string | null>(null);

  // Reject & Reopen dialogs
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
    for (const pa of projectApprovals) {
      map.set(pa.projectId, pa);
    }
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
    (rows.length > 0 && rows.every((r) => isRowLocked(r.projectId)) && projects.every((p) => {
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
        if (Number.isFinite(val) && val > 0) {
          totals[d] = round1(totals[d] + val);
        }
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
      (t) =>
        t.assigneeId === currentUserId &&
        t.status !== "DONE" &&
        !isRowLocked(t.projectId)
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
          prev.map(
            (r) => `${r.projectId}__${r.taskId}__${r.billable ? "1" : "0"}__${r.costType}`
          )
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

  const updateRowField = (rowKey: string, patch: Partial<MatrixRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r))
    );
  };

  const updateCellValue = (rowKey: string, dateKey: string, value: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowKey === rowKey ? { ...r, days: { ...r.days, [dateKey]: value } } : r
      )
    );
  };

  const removeRow = (rowKey: string) => {
    setRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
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
      body: JSON.stringify({
        weekStart,
        entries: buildEntriesPayload(),
      }),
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
        text: projectId ? "已撤回该项目工时分片为草稿，可继续编辑" : "已撤回待审工时分片为草稿，可继续编辑",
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
      {/* Header */}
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

      {/* Tabs */}
      <AnimatedTabs<TimesheetTab>
        variant="underline"
        ariaLabel="工时模块标签切换"
        value={activeTab}
        onChange={(next) => {
          setActiveTab(next);
          if (next === "approvals") {
            void loadApprovals(approvalFilter);
          }
        }}
        items={[
          { value: "mine", label: "我的工时表", icon: Clock },
          ...(canApprove
            ? [{ value: "approvals" as const, label: "工时审批", icon: CheckCircle2, badge: pendingCount, badgeTone: "danger" as const }]
            : []),
        ]}
      />

      {/* Tab 1: My Timesheet */}
      {activeTab === "mine" ? (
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
                    onClick={() => loadWeek(addDaysKey(weekStart, -7))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    上周
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2.5 text-xs"
                    disabled={loadingWeek}
                    onClick={() => loadWeek(initialWeekStart)}
                  >
                    本周
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    disabled={loadingWeek}
                    onClick={() => loadWeek(addDaysKey(weekStart, 7))}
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
                        weeklyTotal > capacityHours ? "text-rose-600" : "text-[var(--foreground)]"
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
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
              <span>
                当前周已处于财务关账期间（关账截止日：{closedDateKey}），禁止新增、修改、提交、审批或冲红重开。
              </span>
            </div>
          ) : null}

          {projectApprovals.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs">
              <span className="font-medium text-[var(--muted-foreground)]">按项目审批状态：</span>
              {projectApprovals.map((pa) => (
                <div
                  key={pa.id}
                  className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border)] bg-slate-50/70 px-2.5 py-1"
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
                    <span className="text-[11px] text-rose-700">（{pa.reviewComment}）</span>
                  ) : null}
                  {pa.status === "SUBMITTED" && !isPeriodClosed && canEdit ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRecall(pa.projectId)}
                      className="ml-0.5 inline-flex items-center gap-0.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100"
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
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <div className="font-semibold">
                      审批已驳回（审核人：{timesheet.reviewedBy?.name ?? "项目经理"}）
                    </div>
                    <div className="mt-0.5">驳回原因：{timesheet.reviewComment}</div>
                  </div>
                </div>
              ) : null}
              {status === "SUBMITTED" && !isPeriodClosed ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                  <div className="flex items-center gap-2">
                    <Lock className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>该周工时单已提交审批并暂时锁定，如需修改请先撤回为草稿。</span>
                  </div>
                  {canEdit ? (
                    <Button size="sm" variant="outline" disabled={submitting} onClick={() => handleRecall()}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      撤回修改
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {status === "APPROVED" ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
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
                onClick={importAssignedTasks}
              >
                <Sparkles className="h-3.5 w-3.5" />
                一键导入指派任务
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isAllLocked || loadingWeek || projects.length === 0}
                onClick={() => void copyLastWeekRows()}
              >
                <Copy className="h-3.5 w-3.5" />
                复制上周项目行
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isAllLocked || projects.length === 0}
                onClick={addEmptyRow}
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
                onClick={handleSaveDraft}
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "保存中…" : "保存草稿"}
              </Button>
              <Button
                size="sm"
                disabled={isPeriodClosed || !canEdit || saving || submitting || !hasUnlockedHours}
                onClick={handleSubmitForApproval}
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
                <thead className="border-b border-[var(--border)] bg-slate-50/80 text-[var(--muted-foreground)]">
                  <tr>
                    <th className="min-w-[220px] px-3 py-3 font-medium">项目</th>
                    <th className="min-w-[220px] px-2 py-3 font-medium">WBS 任务（可选）</th>
                    <th className="w-24 whitespace-nowrap px-1.5 py-3 text-center font-medium">成本类型</th>
                    <th className="w-11 whitespace-nowrap px-1.5 py-3 text-center font-medium">计费</th>
                    {weekDates.map((dateKey, idx) => (
                      <th key={dateKey} className="w-16 px-1 py-3 text-center font-medium">
                        <div className="font-semibold text-[var(--foreground)]">
                          {DAY_LABELS[idx]}
                        </div>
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
                          className={cn(rowLocked ? "bg-slate-50/60" : "hover:bg-slate-50/40")}
                        >
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1.5">
                              <Select
                                value={row.projectId}
                                disabled={rowLocked}
                                onChange={(e) =>
                                  updateRowField(row.rowKey, {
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
                                <span title={`该项目分片已锁定（${TIMESHEET_STATUS_LABELS[rowSliceStatus]}）`}>
                                  <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-2 py-2">
                            <Select
                              value={row.taskId}
                              disabled={rowLocked}
                              onChange={(e) =>
                                updateRowField(row.rowKey, { taskId: e.target.value })
                              }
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
                              disabled={rowLocked}
                              onChange={(e) =>
                                updateRowField(row.rowKey, {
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
                              disabled={rowLocked}
                              checked={row.billable}
                              onChange={(e) =>
                                updateRowField(row.rowKey, { billable: e.target.checked })
                              }
                              className="rounded border-slate-300"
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
                                disabled={rowLocked}
                                value={row.days[dateKey] ?? ""}
                                placeholder="0"
                                onChange={(e) =>
                                  updateCellValue(row.rowKey, dateKey, e.target.value)
                                }
                                className="h-8 px-1.5 text-center text-xs tabular-nums"
                              />
                            </td>
                          ))}
                          <td className="px-2 py-2 text-right font-semibold tabular-nums text-[var(--foreground)]">
                            {rowTotal}h
                          </td>
                          <td className="px-2 py-2 text-center">
                            {!rowLocked ? (
                              <button
                                type="button"
                                onClick={() => removeRow(row.rowKey)}
                                aria-label="删除行"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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
                <tfoot className="border-t border-[var(--border)] bg-slate-50/70 font-semibold">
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
                              ? "text-rose-600"
                              : val > 0
                                ? "text-[var(--foreground)]"
                                : "text-slate-400"
                          )}
                        >
                          {val}h
                        </td>
                      );
                    })}
                    <td
                      className={cn(
                        "px-2 py-2.5 text-right tabular-nums",
                        weeklyTotal > capacityHours ? "text-rose-600" : "text-[var(--secondary-foreground)]"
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
                      onClick={() => loadWeek(key)}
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
      ) : null}

      {/* Tab 2: Approvals */}
      {activeTab === "approvals" && canApprove ? (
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
                onClick={() => {
                  setApprovalFilter(opt.key);
                  void loadApprovals(opt.key);
                }}
              >
                {opt.label}
                {opt.key === "SUBMITTED" && pendingCount > 0 ? ` (${pendingCount})` : ""}
              </Button>
            ))}
          </div>

          {loadingApprovals ? (
            <div className="py-12 text-center text-sm text-[var(--muted-foreground)]">
              加载审批队列中…
            </div>
          ) : approvals.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-[var(--muted-foreground)]">
                当前筛选下暂无工时审批分片
              </CardContent>
            </Card>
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
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-white shadow-sm">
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
                                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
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
                            <div className="text-[var(--muted-foreground)]">本项目 / 周总工时 / 产能</div>
                            <div
                              className={cn(
                                "mt-0.5 flex items-center justify-end font-semibold tabular-nums",
                                item.weeklyTotalHours > item.weeklyCapacityHours
                                  ? "text-rose-600"
                                  : "text-[var(--foreground)]"
                              )}
                            >
                              <span>
                                {item.totalHours}h / {item.weeklyTotalHours}h / {item.weeklyCapacityHours}h
                              </span>
                              {item.weeklyTotalHours > item.weeklyCapacityHours ? (
                                <span className="ml-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                                  超产能
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[var(--muted-foreground)]">核算人力成本</div>
                            <div className="mt-0.5 font-semibold tabular-nums text-emerald-700">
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
                          <thead className="border-b border-[var(--border)] bg-slate-50/70 text-[var(--muted-foreground)]">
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
                                        ? "border-violet-200 bg-violet-50 text-violet-700"
                                        : "border-slate-200 bg-slate-50 text-slate-600"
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
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                          审核备注（{item.reviewedBy?.name ?? "PM"}）：{item.reviewComment}
                        </div>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {sliceClosed ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600">
                            <Lock className="h-3 w-3" />
                            财务已关账，只读
                          </span>
                        ) : null}

                        {item.status === "SUBMITTED" && item.isSelf ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                            <ShieldAlert className="h-3 w-3" />
                            禁止自审，需其他项目负责人或 PMO 审核
                          </span>
                        ) : null}

                        {item.status === "SUBMITTED" && item.canReview && !sliceClosed ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-rose-200 text-rose-700 hover:bg-rose-50"
                              disabled={reviewBusyId === item.id}
                              onClick={() => {
                                setRejectTarget(item);
                                setRejectComment("");
                              }}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              驳回
                            </Button>
                            <Button
                              size="sm"
                              disabled={reviewBusyId === item.id}
                              onClick={() => handleApprove(item)}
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
                            className="border-amber-300 text-amber-800 hover:bg-amber-50"
                            disabled={reviewBusyId === item.id}
                            onClick={() => {
                              setReopenTarget(item);
                              setReopenComment("");
                            }}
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
      ) : null}

      {/* Reject Reason Dialog */}
      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="驳回项目工时分片"
        description={
          rejectTarget
            ? `请填写驳回原因，退回给「${rejectTarget.user?.name}」（项目 ${rejectTarget.project.code}）修改后重新提交`
            : undefined
        }
      >
        <form onSubmit={handleConfirmReject} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">
              驳回原因（必填）
            </label>
            <Textarea
              placeholder="例如：周三 4 小时未关联具体任务编号，请核对后重新提交。"
              value={rejectComment}
              onChange={(e) => setRejectComment(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={!rejectComment.trim() || reviewBusyId === rejectTarget?.id}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              确认驳回
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Reopen (冲红重开) Dialog */}
      <Dialog
        open={Boolean(reopenTarget)}
        onClose={() => setReopenTarget(null)}
        title="冲红重开已批准工时"
        description={
          reopenTarget
            ? `将「${reopenTarget.user?.name}」在「${reopenTarget.project.code}」的 ${reopenTarget.totalHours}h 工时退回草稿，同时清除当前费率快照并记录审计日志`
            : undefined
        }
      >
        <form onSubmit={handleConfirmReopen} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">
              冲红原因（必填，写入审计日志）
            </label>
            <Textarea
              placeholder="例如：CAPEX/OPEX 归属填错，需重新拆分后入账。"
              value={reopenComment}
              onChange={(e) => setReopenComment(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReopenTarget(null)}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={!reopenComment.trim() || reviewBusyId === reopenTarget?.id}
              className="bg-amber-600 text-white hover:bg-amber-700"
            >
              确认冲红重开
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
