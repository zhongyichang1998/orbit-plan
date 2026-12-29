import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  buildApprovalsProjectFilter,
  canApproveProjectTimesheet,
} from "@/lib/project-access";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
import { serializeTimesheet } from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import type { BudgetType, TimesheetStatus } from "@/types/domain";
import { round2, timesheetInclude } from "@/lib/timesheets/schemas";

export interface LoadApprovalsParams {
  workspaceId: string;
  userId: string;
  isPmoPlus: boolean;
  statusParam: string | null;
  workspaceType?: "PERSONAL" | "ENTERPRISE";
  canApproveTimesheet?: boolean;
}

export async function loadTimesheetApprovals({
  workspaceId,
  userId,
  isPmoPlus,
  statusParam,
  workspaceType = "ENTERPRISE",
  canApproveTimesheet = true,
}: LoadApprovalsParams) {
  const projectFilter = buildApprovalsProjectFilter({
    workspaceType,
    canApproveTimesheet,
    isPmoPlus,
    userId,
  });

  const where: Prisma.TimesheetProjectApprovalWhereInput = {
    timesheet: {
      workspaceId,
      ...(isPmoPlus ? {} : { userId: { not: userId } }),
    },
    ...projectFilter,
  };
  if (
    statusParam &&
    ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"].includes(statusParam)
  ) {
    where.status = statusParam as TimesheetStatus;
  } else if (statusParam === "ALL") {
    where.status = { in: ["SUBMITTED", "APPROVED", "REJECTED"] };
  }

  const pendingWhere: Prisma.TimesheetProjectApprovalWhereInput = {
    status: "SUBMITTED",
    timesheet: { workspaceId, userId: { not: userId } },
    ...projectFilter,
  };

  const shouldResolvePmProjects =
    workspaceType === "ENTERPRISE" &&
    !isPmoPlus &&
    canApproveTimesheet &&
    !projectFilter.id;

  const [approvals, pendingCount, profiles, pmProjectRows] = await Promise.all([
    prisma.timesheetProjectApproval.findMany({
      where,
      include: {
        project: { select: { id: true, code: true, name: true, ownerId: true } },
        reviewedBy: { select: { id: true, name: true, email: true } },
        timesheet: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            entries: {
              include: {
                project: { select: { id: true, code: true, name: true } },
                task: { select: { id: true, wbsCode: true, title: true } },
              },
              orderBy: [{ workDate: "asc" }, { createdAt: "asc" }],
            },
          },
        },
      },
      orderBy: [{ timesheet: { weekStart: "desc" } }, { submittedAt: "desc" }, { updatedAt: "desc" }],
    }),
    prisma.timesheetProjectApproval.count({ where: pendingWhere }),
    prisma.resourceProfile.findMany({
      where: { workspaceId },
      include: {
        department: { select: { name: true } },
        jobRole: { select: { name: true, hourlyRate: true } },
      },
    }),
    shouldResolvePmProjects
      ? prisma.projectMember.findMany({
          where: { userId, role: "PM" },
          select: { projectId: true },
        })
      : Promise.resolve([]),
  ]);

  const pmProjectIds = new Set(pmProjectRows.map((row) => row.projectId));
  const profileMap = new Map(profiles.map((p) => [p.userId, p]));
  const items = approvals.map((pa) => {
    const profile = profileMap.get(pa.timesheet.userId);
    const fallbackRate = getEffectiveHourlyRate({
      hourlyRateOverride: profile?.hourlyRateOverride ?? null,
      jobRole: profile?.jobRole ?? null,
    });
    const sliceEntries = pa.timesheet.entries.filter((e) => e.projectId === pa.projectId);
    const estimatedCost = round2(
      sliceEntries.reduce((sum, e) => {
        const rate =
          pa.status === "APPROVED" &&
          typeof e.unitRateSnapshot === "number" &&
          Number.isFinite(e.unitRateSnapshot)
            ? e.unitRateSnapshot
            : fallbackRate;
        return sum + e.hours * rate;
      }, 0)
    );
    const effectiveHourlyRate =
      pa.status === "APPROVED" && sliceEntries[0]?.unitRateSnapshot != null
        ? sliceEntries[0].unitRateSnapshot
        : fallbackRate;
    const isSelf = pa.timesheet.userId === userId;

    return {
      id: pa.id,
      timesheetId: pa.timesheetId,
      projectId: pa.projectId,
      project: pa.project,
      userId: pa.timesheet.userId,
      user: pa.timesheet.user,
      weekStart: pa.timesheet.weekStart.toISOString(),
      status: pa.status as TimesheetStatus,
      totalHours: pa.totalHours,
      submittedAt: pa.submittedAt ? pa.submittedAt.toISOString() : null,
      reviewedById: pa.reviewedById,
      reviewedBy: pa.reviewedBy ?? null,
      reviewedAt: pa.reviewedAt ? pa.reviewedAt.toISOString() : null,
      reviewComment: pa.reviewComment,
      departmentName: profile?.department?.name ?? null,
      jobRoleName: profile?.jobRole?.name ?? null,
      weeklyCapacityHours: profile?.weeklyCapacityHours ?? 40,
      weeklyTotalHours: pa.timesheet.totalHours,
      effectiveHourlyRate,
      estimatedCost,
      canReview: canApproveProjectTimesheet({
        workspaceType,
        canApproveTimesheet,
        isPmoPlus,
        userId,
        projectOwnerId: pa.project.ownerId,
        projectMemberRole: pmProjectIds.has(pa.projectId) ? "PM" : null,
        isSelf,
      }),
      canReopen: isPmoPlus && pa.status === "APPROVED",
      isSelf,
      entries: sliceEntries.map((e) => ({
        id: e.id,
        timesheetId: e.timesheetId,
        projectId: e.projectId,
        taskId: e.taskId,
        workDate: e.workDate.toISOString(),
        hours: e.hours,
        billable: e.billable,
        costType: (e.costType as BudgetType) ?? "OPEX",
        unitRateSnapshot: e.unitRateSnapshot ?? null,
        notes: e.notes,
        project: e.project,
        task: e.task ?? null,
      })),
    };
  });

  return { timesheets: items, pendingCount };
}

export interface LoadMyWeekParams {
  workspaceId: string;
  userId: string;
  isPmoPlus: boolean;
  canApproveTimesheet: boolean;
  weekStartParam: string | null;
  workspaceType?: "PERSONAL" | "ENTERPRISE";
}

export async function loadMyTimesheetWeek({
  workspaceId,
  userId,
  isPmoPlus,
  canApproveTimesheet,
  weekStartParam,
  workspaceType = "ENTERPRISE",
}: LoadMyWeekParams) {
  const normalizedWeekStart = normalizeWeekStart(weekStartParam ?? new Date());
  const weekStartKey = formatUtcDateKey(normalizedWeekStart);

  const [current, history, profile, pendingCount] = await Promise.all([
    prisma.timesheet.findUnique({
      where: {
        workspaceId_userId_weekStart: {
          workspaceId,
          userId,
          weekStart: normalizedWeekStart,
        },
      },
      include: timesheetInclude,
    }),
    prisma.timesheet.findMany({
      where: { workspaceId, userId },
      orderBy: { weekStart: "desc" },
      take: 8,
      select: {
        id: true,
        weekStart: true,
        status: true,
        totalHours: true,
        submittedAt: true,
        reviewComment: true,
      },
    }),
    prisma.resourceProfile.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { weeklyCapacityHours: true },
    }),
    canApproveTimesheet
      ? prisma.timesheetProjectApproval.count({
          where: {
            status: "SUBMITTED",
            timesheet: { workspaceId, userId: { not: userId } },
            ...buildApprovalsProjectFilter({
              workspaceType,
              canApproveTimesheet,
              isPmoPlus,
              userId,
            }),
          },
        })
      : Promise.resolve(0),
  ]);

  return {
    weekStart: weekStartKey,
    capacityHours: profile?.weeklyCapacityHours ?? 40,
    pendingCount,
    timesheet: current ? serializeTimesheet(current) : null,
    history: history.map((h) => ({
      id: h.id,
      weekStart: h.weekStart.toISOString(),
      status: h.status as TimesheetStatus,
      totalHours: h.totalHours,
      submittedAt: h.submittedAt ? h.submittedAt.toISOString() : null,
      reviewComment: h.reviewComment,
    })),
  };
}
