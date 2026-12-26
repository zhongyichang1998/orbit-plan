import { formatUtcDateKey } from "@/lib/timesheet";
import type { BudgetType, TimesheetDTO, TimesheetStatus } from "@/types/domain";

export type TimesheetTab = "mine" | "approvals";
export type ApprovalFilter = "SUBMITTED" | "APPROVED" | "REJECTED" | "ALL";

export interface ProjectOption {
  id: string;
  code: string;
  name: string;
}

export interface TaskOption {
  id: string;
  projectId: string;
  wbsCode: string;
  title: string;
  assigneeId: string | null;
  status: string;
}

export interface HistoryItem {
  id: string;
  weekStart: string;
  status: TimesheetStatus;
  totalHours: number;
  submittedAt: string | null;
  reviewComment: string | null;
}

export interface ApprovalTimesheetItem {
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

export interface MatrixRow {
  rowKey: string;
  projectId: string;
  taskId: string;
  billable: boolean;
  costType: BudgetType;
  days: Record<string, string>;
}

const MS_PER_DAY = 86400000;
export const DAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export function addDaysKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map((v) => Number.parseInt(v, 10));
  return formatUtcDateKey(new Date(Date.UTC(y, m - 1, d) + days * MS_PER_DAY));
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function buildRowsFromTimesheet(ts: TimesheetDTO | null): MatrixRow[] {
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
