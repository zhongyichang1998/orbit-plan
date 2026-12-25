import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
import { serializeTimesheet } from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import { TimesheetsClient } from "@/components/timesheets/timesheets-client";
import type { TimesheetStatus } from "@/types/domain";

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
      where: { workspaceId, status: { not: "ARCHIVED" } },
      select: { id: true, code: true, name: true },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.wbsTask.findMany({
      where: { project: { workspaceId, status: { not: "ARCHIVED" } }, type: { not: "PHASE" } },
      select: { id: true, projectId: true, wbsCode: true, title: true, assigneeId: true, status: true },
      orderBy: [{ wbsCode: "asc" }],
    }),
    canApprove
      ? prisma.timesheet.count({ where: { workspaceId, status: "SUBMITTED" } })
      : Promise.resolve(0),
    canApprove
      ? prisma.timesheet.findMany({
          where: { workspaceId, status: "SUBMITTED" },
          include: timesheetInclude,
          orderBy: [{ weekStart: "desc" }, { submittedAt: "desc" }],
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
  const initialApprovals = approvalsRaw.map((ts) => {
    const profile = profileMap.get(ts.userId);
    const effectiveHourlyRate = getEffectiveHourlyRate({
      hourlyRateOverride: profile?.hourlyRateOverride ?? null,
      jobRole: profile?.jobRole ?? null,
    });
    return {
      ...serializeTimesheet(ts),
      departmentName: profile?.department?.name ?? null,
      jobRoleName: profile?.jobRole?.name ?? null,
      weeklyCapacityHours: profile?.weeklyCapacityHours ?? 40,
      effectiveHourlyRate,
      estimatedCost: Math.round(ts.totalHours * effectiveHourlyRate * 100) / 100,
    };
  });

  return (
    <TimesheetsClient
      currentUserId={auth.user.id}
      canEdit={auth.permissions.canEditTask}
      canApprove={canApprove}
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
