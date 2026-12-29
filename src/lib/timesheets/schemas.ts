import { z } from "zod";

export const MS_PER_DAY = 86400000;
export const LOCKED_PROJECT_STATUSES = new Set([
  "PLANNING",
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
]);

/**
 * Lifecycle lock for timesheet reporting/submission.
 * ENTERPRISE blocks PLANNING + inactive statuses; PERSONAL is exempt from the PLANNING lock
 * (legacy inactive locks remain unchanged).
 */
export function isProjectTimesheetLocked(
  status: string,
  workspaceType: "PERSONAL" | "ENTERPRISE" = "ENTERPRISE"
): boolean {
  if (workspaceType === "PERSONAL" && status === "PLANNING") {
    return false;
  }
  return LOCKED_PROJECT_STATUSES.has(status);
}

export const timesheetInclude = {
  user: { select: { id: true, name: true, email: true } },
  reviewedBy: { select: { id: true, name: true, email: true } },
  entries: {
    include: {
      project: { select: { id: true, code: true, name: true } },
      task: { select: { id: true, wbsCode: true, title: true } },
    },
    orderBy: [{ workDate: "asc" as const }, { createdAt: "asc" as const }],
  },
  projectApprovals: {
    include: {
      project: { select: { id: true, code: true, name: true, ownerId: true } },
      reviewedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ project: { code: "asc" as const } }],
  },
};

export const entrySchema = z.object({
  projectId: z.string().min(1, "请选择项目"),
  taskId: z.string().nullable().optional(),
  workDate: z.string().min(1, "缺少日期"),
  hours: z.coerce
    .number()
    .gt(0, "单条工时必须大于 0")
    .max(24, "单条工时不能超过 24 小时"),
  billable: z.boolean().optional().default(true),
  costType: z.enum(["CAPEX", "OPEX"]).optional().default("OPEX"),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const putTimesheetSchema = z.object({
  weekStart: z.string().min(1, "缺少周起始日期"),
  entries: z.array(entrySchema).max(200),
});

export type PutTimesheetEntryInput = z.infer<typeof entrySchema>;
export type PutTimesheetInput = z.infer<typeof putTimesheetSchema>;

export function toUtcMidnight(input: string): Date | null {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map((v) => Number.parseInt(v, 10));
    const date = new Date(Date.UTC(y, m - 1, d));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
