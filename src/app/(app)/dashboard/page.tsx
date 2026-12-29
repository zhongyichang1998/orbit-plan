import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buildApprovalsProjectFilter } from "@/lib/project-access";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import { buildWeekBuckets, computeCapacityHeatmap } from "@/lib/resource-capacity";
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

  const [
    projectsRaw,
    allTasksCount,
    upcomingMilestonesRaw,
    myTasksRaw,
    highRaidRaw,
    pendingTimesheetCount,
    membersRaw,
    profilesRaw,
    allocationsRaw,
    ppmOverview,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { workspaceId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        tasks: { select: { type: true, status: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.wbsTask.count({
      where: { project: { workspaceId }, type: { not: "PHASE" } },
    }),
    prisma.wbsTask.findMany({
      where: {
        project: { workspaceId },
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
        project: { workspaceId },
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
        project: { workspaceId },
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
    loadWorkspacePpmOverview(workspaceId),
  ]);

  const projects = projectsRaw.map(serializeProject);
  const activeProjects = projects.filter((p) => p.status === "ACTIVE");
  const avgProgress = ppmOverview.summary.avgProgress;
  const upcomingMilestones = upcomingMilestonesRaw.map(serializeWbsTask);
  const myTasks = myTasksRaw.map(serializeWbsTask);
  const highRaidItems = highRaidRaw.map(serializeRaidItem);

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
    buildWeekBuckets(new Date(), 1)
  );

  return (
    <DashboardOverview
      workspaceName={auth.activeWorkspace.name}
      projects={projects}
      activeProjectCount={activeProjects.length}
      allTasksCount={allTasksCount}
      avgProgress={avgProgress}
      upcomingMilestones={upcomingMilestones}
      myTasks={myTasks}
      highRaidItems={highRaidItems}
      pendingTimesheetCount={pendingTimesheetCount}
      canApproveTimesheet={auth.permissions.canApproveTimesheet}
      avgUtilizationPct={currentWeekHeatmap.summary.avgUtilizationPct}
      overloadedResourceCount={currentWeekHeatmap.summary.overloadedResourceCount}
      ppmSummary={{
        overallCpi: ppmOverview.summary.overallCpi,
        overallSpi: ppmOverview.summary.overallSpi,
        overallHealth: ppmOverview.summary.overallHealth,
        pendingDemandCount: ppmOverview.summary.pendingDemandCount,
        portfolioCount: ppmOverview.summary.portfolioCount,
        ragCounts: ppmOverview.summary.ragCounts,
      }}
    />
  );
}
