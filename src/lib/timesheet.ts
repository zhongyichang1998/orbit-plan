import type {
  TaskEffortMetricDTO,
  TaskEffortSummaryDTO,
  TimesheetAction,
  TimesheetStatus,
} from "@/types/domain";

const MS_PER_DAY = 86400000;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Normalize any Date or YYYY-MM-DD string to UTC Monday 00:00:00.000Z.
 */
export function normalizeWeekStart(input: Date | string): Date {
  let year: number;
  let month: number;
  let day: number;

  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const [y, m, d] = input.trim().split("-").map((v) => Number.parseInt(v, 10));
    year = y;
    month = m - 1;
    day = d;
  } else {
    const d = input instanceof Date ? input : new Date(input);
    year = d.getUTCFullYear();
    month = d.getUTCMonth();
    day = d.getUTCDate();
  }

  const utcMidnight = new Date(Date.UTC(year, month, day));
  const dayOfWeek = utcMidnight.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return new Date(utcMidnight.getTime() + diffToMonday * MS_PER_DAY);
}

/**
 * Format Date or ISO string into UTC YYYY-MM-DD date key.
 */
export function formatUtcDateKey(input: Date | string): string {
  const d = input instanceof Date ? input : new Date(input);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getWeekDates(weekStart: Date | string): string[] {
  const monday = normalizeWeekStart(weekStart);
  return Array.from({ length: 7 }, (_, i) =>
    formatUtcDateKey(new Date(monday.getTime() + i * MS_PER_DAY))
  );
}

/**
 * Derive aggregate weekly Timesheet status from its project-level approval slices.
 */
export function deriveOverallTimesheetStatus(statuses: TimesheetStatus[]): TimesheetStatus {
  if (statuses.length === 0) return "DRAFT";
  if (statuses.every((s) => s === "APPROVED")) return "APPROVED";
  if (statuses.some((s) => s === "SUBMITTED")) return "SUBMITTED";
  if (statuses.some((s) => s === "REJECTED")) return "REJECTED";
  return "DRAFT";
}

export type TimesheetTransitionResult =
  | { ok: true; nextStatus: TimesheetStatus }
  | { ok: false; error: string; httpStatus: number };

/**
 * Validate timesheet approval state transitions with strict ownership, anti-self-approval,
 * reopen (PMO/ADMIN), and RBAC guards.
 */
export function validateTimesheetTransition(
  currentStatus: TimesheetStatus,
  action: TimesheetAction,
  ctx: {
    isOwner: boolean;
    canApprove: boolean;
    canReopen?: boolean;
    totalHours: number;
    comment?: string | null;
  }
): TimesheetTransitionResult {
  if (action === "SUBMIT") {
    if (!ctx.isOwner) {
      return { ok: false, error: "仅工时本人可提交审批", httpStatus: 403 };
    }
    if (currentStatus !== "DRAFT" && currentStatus !== "REJECTED") {
      return { ok: false, error: "当前状态不允许重复提交", httpStatus: 400 };
    }
    if (ctx.totalHours <= 0) {
      return { ok: false, error: "工时总计必须大于 0 才能提交审批", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "SUBMITTED" };
  }

  if (action === "RECALL") {
    if (!ctx.isOwner) {
      return { ok: false, error: "仅工时本人可撤回审批", httpStatus: 403 };
    }
    if (currentStatus !== "SUBMITTED") {
      return { ok: false, error: "仅待审批状态的工时单可撤回", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "DRAFT" };
  }

  if (action === "APPROVE") {
    if (ctx.isOwner) {
      return { ok: false, error: "严禁审批本人提交的工时单", httpStatus: 403 };
    }
    if (!ctx.canApprove) {
      return { ok: false, error: "仅项目负责人或 PMO 及以上角色可审批工时", httpStatus: 403 };
    }
    if (currentStatus !== "SUBMITTED") {
      return { ok: false, error: "仅待审批状态的工时单可执行批准", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "APPROVED" };
  }

  if (action === "REJECT") {
    if (ctx.isOwner) {
      return { ok: false, error: "严禁审批本人提交的工时单", httpStatus: 403 };
    }
    if (!ctx.canApprove) {
      return { ok: false, error: "仅项目负责人或 PMO 及以上角色可驳回工时", httpStatus: 403 };
    }
    if (currentStatus !== "SUBMITTED") {
      return { ok: false, error: "仅待审批状态的工时单可执行驳回", httpStatus: 400 };
    }
    if (!ctx.comment || !ctx.comment.trim()) {
      return { ok: false, error: "驳回工时单必须填写原因说明", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "REJECTED" };
  }

  if (action === "REOPEN") {
    if (!ctx.canReopen) {
      return { ok: false, error: "仅 PMO 或管理员可执行工时冲红重开", httpStatus: 403 };
    }
    if (currentStatus !== "APPROVED") {
      return { ok: false, error: "仅已批准状态的工时单可执行冲红重开", httpStatus: 400 };
    }
    if (!ctx.comment || !ctx.comment.trim()) {
      return { ok: false, error: "冲红重开工时单必须填写原因说明", httpStatus: 400 };
    }
    return { ok: true, nextStatus: "DRAFT" };
  }

  return { ok: false, error: "不支持的审批动作", httpStatus: 400 };
}

/**
 * Compute planned vs actual (approved/pending) effort across WBS tasks and project totals.
 * Parent/PHASE nodes recursively aggregate their subtree's effective estimatedHours so static
 * stale parent estimates never skew burn rates or project totals.
 */
export function computeTaskEffortSummary(
  tasks: Array<{
    id: string;
    type: string;
    estimatedHours: number | null;
    parentId?: string | null;
  }>,
  entries: Array<{ taskId: string | null; hours: number; status: TimesheetStatus }>
): TaskEffortSummaryDTO {
  const byTaskId: Record<string, TaskEffortMetricDTO> = {};
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const parentByTaskId = new Map<string, string | null>();
  const childrenMap = new Map<string | null, string[]>();

  for (const task of tasks) {
    const parentKey = task.parentId && taskById.has(task.parentId) ? task.parentId : null;
    parentByTaskId.set(task.id, parentKey);
    const list = childrenMap.get(parentKey) ?? [];
    list.push(task.id);
    childrenMap.set(parentKey, list);
  }

  const effectiveEstMap = new Map<string, number>();
  const computing = new Set<string>();

  const resolveEstimatedHours = (taskId: string): number => {
    const cached = effectiveEstMap.get(taskId);
    if (cached !== undefined) return cached;
    if (computing.has(taskId)) return 0;
    computing.add(taskId);

    const task = taskById.get(taskId);
    const children = childrenMap.get(taskId) ?? [];
    let value: number;
    if (children.length > 0) {
      value = round1(children.reduce((sum, cid) => sum + resolveEstimatedHours(cid), 0));
    } else if (!task || task.type === "PHASE") {
      value = 0;
    } else {
      value = round1(Math.max(0, task.estimatedHours ?? 0));
    }
    computing.delete(taskId);
    effectiveEstMap.set(taskId, value);
    return value;
  };

  for (const task of tasks) {
    const est = resolveEstimatedHours(task.id);
    byTaskId[task.id] = {
      taskId: task.id,
      estimatedHours: est,
      approvedHours: 0,
      pendingHours: 0,
      totalLoggedHours: 0,
      varianceHours: round1(-est),
      burnRatePct: 0,
    };
  }

  const roots = childrenMap.get(null) ?? [];
  const totalEstimatedHours = round1(
    roots.reduce((sum, rid) => sum + (effectiveEstMap.get(rid) ?? 0), 0)
  );

  let approvedHours = 0;
  let pendingHours = 0;

  for (const entry of entries) {
    if (entry.status === "REJECTED") continue;
    const isApproved = entry.status === "APPROVED";
    if (isApproved) approvedHours += entry.hours;
    else pendingHours += entry.hours;

    let curId: string | null = entry.taskId;
    const visited = new Set<string>();
    while (curId && !visited.has(curId)) {
      visited.add(curId);
      const m = byTaskId[curId];
      if (m) {
        if (isApproved) m.approvedHours = round1(m.approvedHours + entry.hours);
        else m.pendingHours = round1(m.pendingHours + entry.hours);
      }
      curId = parentByTaskId.get(curId) ?? null;
    }
  }

  for (const m of Object.values(byTaskId)) {
    m.totalLoggedHours = round1(m.approvedHours + m.pendingHours);
    m.varianceHours = round1(m.totalLoggedHours - m.estimatedHours);
    m.burnRatePct =
      m.estimatedHours > 0 ? Math.round((m.totalLoggedHours / m.estimatedHours) * 100) : 0;
  }

  return {
    byTaskId,
    totalEstimatedHours,
    totalLoggedHours: round1(approvedHours + pendingHours),
    approvedHours: round1(approvedHours),
    pendingHours: round1(pendingHours),
  };
}
