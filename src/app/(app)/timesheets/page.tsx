import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializeTimesheet } from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import { loadTimesheetApprovals, timesheetInclude } from "@/lib/timesheets";
import { TimesheetsClient } from "@/components/timesheets/timesheets-client";
import type { TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function TimesheetsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  if (auth.activeWorkspace.type === "PERSONAL") {
    redirect("/my-day");
  }

  const workspaceId = auth.activeWorkspace.id;
  const workspaceType = auth.activeWorkspace.type;
  const currentMonday = normalizeWeekStart(new Date());
  const currentWeekKey = formatUtcDateKey(currentMonday);
  const canApprove = auth.permissions.canApproveTimesheet;
  const isPmoPlus = auth.permissions.canManagePortfolio;

  // ENTERPRISE: only ACTIVE projects are writable; non-PMO+ only see owned/member projects
  const writableProjectWhere: Prisma.ProjectWhereInput = {
    workspaceId,
    status: "ACTIVE",
    ...(!isPmoPlus
      ? {
          OR: [
            { ownerId: auth.user.id },
            { projectMembers: { some: { userId: auth.user.id } } },
          ],
        }
      : {}),
  };

  const [
    currentTsRaw,
    historyRaw,
    myProfile,
    projects,
    tasks,
    approvals,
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
      where: writableProjectWhere,
      select: { id: true, code: true, name: true },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.wbsTask.findMany({
      where: {
        project: writableProjectWhere,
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
      ? loadTimesheetApprovals({
          workspaceId,
          userId: auth.user.id,
          isPmoPlus,
          statusParam: "SUBMITTED",
          workspaceType,
          canApproveTimesheet: canApprove,
        })
      : Promise.resolve({ timesheets: [], pendingCount: 0 }),
  ]);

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
      initialPendingCount={approvals.pendingCount}
      initialApprovals={approvals.timesheets}
      projects={projects}
      tasks={tasks}
    />
  );
}