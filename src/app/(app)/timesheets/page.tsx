import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
import { serializeTimesheet } from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import { TimesheetsClient } from "@/components/timesheets/timesheets-client";
import type { BudgetType, TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const timesheetInclude = {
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

export default async function TimesheetsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  if (auth.activeWorkspace.type === "PERSONAL") {
    redirect("/my-day");
  }

  const workspaceId = auth.activeWorkspace.id;
  const currentMonday = normalizeWeekStart(new Date());
  const currentWeekKey = formatUtcDateKey(currentMonday);
  const canApprove = auth.permissions.canApproveTimesheet;
  const isPmoPlus = auth.permissions.canManagePortfolio;

  const [
    currentTsRaw,
    historyRaw,
    myProfile,
    projects,
    tasks,
    pendingCount,
    approvalsRaw,
    allProfiles,
  ] = await Promise.all([
    prisma.timesheet.findUnique({
      where: {
        workspaceId_userId_weekStart: {
          workspaceId,
          userId: auth.user.id,
          weekStart: currentMonday,
        },
      },
      include: timesheetInclude,
    }),
    prisma.timesheet.findMany({
      where: { workspaceId, userId: auth.user.id },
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
      where: { workspaceId_userId: { workspaceId, userId: auth.user.id } },
      select: { weeklyCapacityHours: true },
    }),
    prisma.project.findMany({
      where: { workspaceId, status: { in: ["PLANNING", "ACTIVE"] } },
      select: { id: true, code: true, name: true },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.wbsTask.findMany({
      where: {
        project: { workspaceId, status: { in: ["PLANNING", "ACTIVE"] } },
        type: { not: "PHASE" },
      },
      select: {
        id: true,
        projectId: true,
        wbsCode: true,
        title: true,
        assigneeId: true,
        status: true,
      },
      orderBy: [{ wbsCode: "asc" }],
    }),
    canApprove
      ? prisma.timesheetProjectApproval.count({
          where: {
            status: "SUBMITTED",
            timesheet: { workspaceId, userId: { not: auth.user.id } },
            ...(!isPmoPlus ? { project: { ownerId: auth.user.id } } : {}),
          },
        })
      : Promise.resolve(0),
    canApprove
      ? prisma.timesheetProjectApproval.findMany({
          where: {
            status: "SUBMITTED",
            timesheet: { workspaceId, ...(!isPmoPlus ? { userId: { not: auth.user.id } } : {}) },
            ...(!isPmoPlus ? { project: { ownerId: auth.user.id } } : {}),
          },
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
          orderBy: [{ timesheet: { weekStart: "desc" } }, { submittedAt: "desc" }],
        })
      : Promise.resolve([]),
    canApprove
      ? prisma.resourceProfile.findMany({
          where: { workspaceId },
          include: {
            department: { select: { name: true } },
            jobRole: { select: { name: true, hourlyRate: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const profileMap = new Map(allProfiles.map((p) => [p.userId, p]));
  const initialApprovals = approvalsRaw.map((pa) => {
    const profile = profileMap.get(pa.timesheet.userId);
    const fallbackRate = getEffectiveHourlyRate({
      hourlyRateOverride: profile?.hourlyRateOverride ?? null,
      jobRole: profile?.jobRole ?? null,
    });
    const sliceEntries = pa.timesheet.entries.filter((e) => e.projectId === pa.projectId);
    const estimatedCost =
      Math.round(
        sliceEntries.reduce((sum, e) => {
          const rate =
            pa.status === "APPROVED" &&
            typeof e.unitRateSnapshot === "number" &&
            Number.isFinite(e.unitRateSnapshot)
              ? e.unitRateSnapshot
              : fallbackRate;
          return sum + e.hours * rate;
        }, 0) * 100
      ) / 100;
    const isSelf = pa.timesheet.userId === auth.user.id;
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
      effectiveHourlyRate:
        pa.status === "APPROVED" && sliceEntries[0]?.unitRateSnapshot != null
          ? sliceEntries[0].unitRateSnapshot
          : fallbackRate,
      estimatedCost,
      canReview: !isSelf && (isPmoPlus || pa.project.ownerId === auth.user.id),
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

  return (
    <TimesheetsClient
      currentUserId={auth.user.id}
      canEdit={auth.permissions.canEditTask}
      canApprove={canApprove}
      isPmoPlus={isPmoPlus}
      financialClosedThrough={auth.activeWorkspace.financialClosedThrough ?? null}
      initialWeekStart={currentWeekKey}
      initialCapacityHours={myProfile?.weeklyCapacityHours ?? 40}
      initialTimesheet={currentTsRaw ? serializeTimesheet(currentTsRaw) : null}
      initialHistory={historyRaw.map((h) => ({
        id: h.id,
        weekStart: h.weekStart.toISOString(),
        status: h.status as TimesheetStatus,
        totalHours: h.totalHours,
        submittedAt: h.submittedAt ? h.submittedAt.toISOString() : null,
        reviewComment: h.reviewComment,
      }))}
      initialPendingCount={pendingCount}
      initialApprovals={initialApprovals}
      projects={projects}
      tasks={tasks}
    />
  );
}
