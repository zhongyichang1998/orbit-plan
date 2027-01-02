import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buildApprovalsProjectFilter } from "@/lib/project-access";
import { formatUtcDateKey } from "@/lib/date-key";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import { buildWeekBuckets, computeCapacityHeatmap } from "@/lib/resource-capacity";
import { isPendingDemandStatus } from "@/lib/dashboard-role";
import {
  serializeAllocation,
  serializeProject,
  serializeRaidItem,
  serializeResourceProfile,
  serializeWbsTask,
} from "@/lib/serializers";
import { DashboardOverview } from "@/components/dashboard/dashboard-overview";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const workspaceId = auth.activeWorkspace.id;
  const ownProjectScope = auth.permissions.canManagePortfolio
    ? {}
    : {
        OR: [
          { ownerId: auth.user.id },
          { projectMembers: { some: { userId: auth.user.id } } },
        ],
      };
  const pendingChangeWhere: Prisma.RaidItemWhereInput = {
    type: "CHANGE" as const,
    changeApprovalStatus: "SUBMITTED" as const,
    project: { workspaceId, status: { notIn: ["CANCELLED", "ARCHIVED"] } },
  };

  const [
    projectsRaw,
    upcomingMilestonesRaw,
    myTasksRaw,
    highRaidRaw,
    pendingTimesheetCount,
    membersRaw,
    profilesRaw,
    allocationsRaw,
    workspaceHolidaysRaw,
    userTimeOffsRaw,
    ppmOverview,
    pendingChangeItemsRaw,
    pendingChangeCount,
    myProjectsRaw,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { workspaceId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        tasks: { select: { type: true, status: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.wbsTask.findMany({
      where: {
        project: { workspaceId, status: { notIn: ["CANCELLED", "ARCHIVED"] }, ...ownProjectScope },
        type: "MILESTONE",
        status: { not: "DONE" },
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { endDate: "asc" },
      take: 6,
    }),
    prisma.wbsTask.findMany({
      where: {
        project: { workspaceId, status: { notIn: ["CANCELLED", "ARCHIVED"] } },
        assigneeId: auth.user.id,
        type: { not: "PHASE" },
        status: { not: "DONE" },
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { endDate: "asc" },
      take: 6,
    }),
    prisma.raidItem.findMany({
      where: {
        project: { workspaceId, status: { notIn: ["CANCELLED", "ARCHIVED"] }, ...ownProjectScope },
        status: { in: ["OPEN", "IN_PROGRESS"] },
        severity: { in: ["HIGH", "CRITICAL"] },
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ severity: "desc" }, { dueDate: "asc" }],
      take: 6,
    }),
    auth.permissions.canApproveTimesheet
      ? prisma.timesheetProjectApproval.count({
          where: {
            status: "SUBMITTED",
            timesheet: { workspaceId, userId: { not: auth.user.id } },
            ...buildApprovalsProjectFilter({
              workspaceType: auth.activeWorkspace.type,
              canApproveTimesheet: auth.permissions.canApproveTimesheet,
              isPmoPlus: auth.permissions.canManagePortfolio,
              userId: auth.user.id,
            }),
          },
        })
      : Promise.resolve(0),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    }),
    prisma.resourceProfile.findMany({
      where: { workspaceId },
      include: {
        department: { select: { id: true, name: true, code: true } },
        jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
      },
    }),
    prisma.resourceAllocation.findMany({
      where: {
        workspaceId,
        project: { status: { in: ["PLANNING", "ACTIVE"] } },
      },
      include: {
        project: { select: { id: true, code: true, name: true, status: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.workspaceHoliday.findMany({
      where: { workspaceId },
      select: { date: true, name: true, isWorkday: true },
    }),
    prisma.userTimeOff.findMany({
      where: { workspaceId },
      select: { userId: true, startDate: true, endDate: true, reason: true },
    }),
    loadWorkspacePpmOverview(workspaceId),
    prisma.raidItem.findMany({
      where: pendingChangeWhere,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
    prisma.raidItem.count({ where: pendingChangeWhere }),
    prisma.project.findMany({
      where: {
        workspaceId,
        OR: [
          { ownerId: auth.user.id },
          { projectMembers: { some: { userId: auth.user.id } } },
        ],
      },
      select: { id: true },
    }),
  ]);

  const projects = projectsRaw.map(serializeProject);
  const upcomingMilestones = upcomingMilestonesRaw.map(serializeWbsTask);
  const myTasks = myTasksRaw.map(serializeWbsTask);
  const highRaidItems = highRaidRaw.map(serializeRaidItem);
  const pendingChanges = pendingChangeItemsRaw.map(serializeRaidItem);
  const pendingDemandsAll = ppmOverview.demands.filter((d) => isPendingDemandStatus(d.status));
  const pendingDemandBudgetTotal = pendingDemandsAll.reduce(
    (sum, d) => sum + Math.max(0, d.estimatedBudget ?? 0),
    0
  );

  const profileMap = new Map(profilesRaw.map((p) => [p.userId, p]));
  const resourceProfiles = membersRaw.map((m) =>
    serializeResourceProfile(
      { workspaceId: m.workspaceId, userId: m.userId, user: m.user },
      profileMap.get(m.userId) ?? null
    )
  );
  const currentWeekHeatmap = computeCapacityHeatmap(
    resourceProfiles,
    allocationsRaw.map(serializeAllocation),
    buildWeekBuckets(new Date(), 1),
    { holidays: workspaceHolidaysRaw, timeOffs: userTimeOffsRaw }
  );

  return (
    <DashboardOverview
      todayUtcKey={formatUtcDateKey(new Date().toISOString())}
      workspaceName={auth.activeWorkspace.name}
      workspaceRole={auth.activeWorkspace.role}
      workspaceType={auth.activeWorkspace.type}
      canManagePortfolio={auth.permissions.canManagePortfolio}
      projects={projects}
      upcomingMilestones={upcomingMilestones}
      myTasks={myTasks}
      highRaidItems={highRaidItems}
      pendingTimesheetCount={pendingTimesheetCount}
      canApproveTimesheet={auth.permissions.canApproveTimesheet}
      avgUtilizationPct={currentWeekHeatmap.summary.avgUtilizationPct}
      overloadedResourceCount={currentWeekHeatmap.summary.overloadedResourceCount}
      myProjectIds={myProjectsRaw.map((p) => p.id)}
      pendingDemands={pendingDemandsAll.slice(0, 6)}
      pendingDemandBudgetTotal={pendingDemandBudgetTotal}
      pendingChanges={pendingChanges}
      pendingChangeCount={pendingChangeCount}
      summary={ppmOverview.summary}
      projectFinancials={ppmOverview.projectFinancials}
    />
  );
}
