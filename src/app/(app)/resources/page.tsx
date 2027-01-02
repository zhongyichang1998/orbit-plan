import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  serializeAllocation,
  serializeDepartment,
  serializeJobRole,
  serializeResourceProfile,
  serializeUserTimeOff,
  serializeWorkspaceHoliday,
} from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import { selectTrueLeafTasks } from "@/lib/project-governance";
import { ResourcesClient } from "@/components/resources/resources-client";
import {
  redactAllocationRates,
  redactJobRoleRates,
  redactProfileRates,
  shouldRedactResourceRates,
} from "@/lib/resource-redaction";
import type { ProjectStatus, TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function ResourcesPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  if (auth.activeWorkspace.type === "PERSONAL") {
    redirect("/my-day");
  }

  const workspaceId = auth.activeWorkspace.id;
  const redactRates = shouldRedactResourceRates(auth);

  const [
    members,
    rawProfiles,
    departments,
    jobRoles,
    allocations,
    projects,
    wbsTasksRaw,
    timesheetEntriesRaw,
    holidaysRaw,
    timeOffsRaw,
  ] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: { select: { id: true, name: true, email: true, avatarUrl: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.resourceProfile.findMany({
      where: { workspaceId },
      include: {
        department: { select: { id: true, name: true, code: true } },
        jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
      },
    }),
    prisma.department.findMany({
      where: { workspaceId },
      include: { _count: { select: { resourceProfiles: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.jobRole.findMany({
      where: { workspaceId },
      include: { _count: { select: { resourceProfiles: true } } },
      orderBy: redactRates ? [{ name: "asc" }] : [{ hourlyRate: "desc" }, { name: "asc" }],
    }),
    prisma.resourceAllocation.findMany({
      where: {
        workspaceId,
        project: { status: { in: ["PLANNING", "ACTIVE"] } },
      },
      include: {
        project: { select: { id: true, code: true, name: true, status: true } },
        user: { select: { id: true, name: true, email: true } },
        jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
      },
      orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
    }),
    prisma.project.findMany({
      where: { workspaceId, status: { in: ["PLANNING", "ACTIVE"] } },
      select: { id: true, code: true, name: true, status: true },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.wbsTask.findMany({
      where: {
        project: { workspaceId, status: { in: ["PLANNING", "ACTIVE"] } },
      },
      select: {
        id: true,
        parentId: true,
        projectId: true,
        wbsCode: true,
        title: true,
        assigneeId: true,
        status: true,
        type: true,
        startDate: true,
        endDate: true,
        estimatedHours: true,
        project: { select: { code: true, name: true, status: true } },
      },
    }),
    prisma.timesheetEntry.findMany({
      where: {
        timesheet: { workspaceId },
      },
      select: {
        projectId: true,
        workDate: true,
        hours: true,
        project: { select: { code: true, name: true } },
        timesheet: {
          select: {
            userId: true,
            status: true,
            projectApprovals: { select: { projectId: true, status: true } },
          },
        },
      },
    }),
    prisma.workspaceHoliday.findMany({
      where: { workspaceId },
      orderBy: { date: "asc" },
    }),
    prisma.userTimeOff.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const profileMap = new Map(rawProfiles.map((p) => [p.userId, p]));
  const profiles = members.map((m) =>
    redactProfileRates(
      serializeResourceProfile(
        { workspaceId: m.workspaceId, userId: m.userId, user: m.user },
        profileMap.get(m.userId) ?? null
      ),
      redactRates
    )
  );
  const serializedJobRoles = jobRoles.map((r) => redactJobRoleRates(serializeJobRole(r), redactRates));
  const serializedAllocations = allocations.map((a) =>
    redactAllocationRates(serializeAllocation(a), redactRates)
  );

  const wbsTaskOverlays = selectTrueLeafTasks(wbsTasksRaw)
    .filter((t) => t.status !== "DONE" && Boolean(t.assigneeId))
    .map((t) => ({
      id: t.id,
      parentId: t.parentId,
      projectId: t.projectId,
      projectCode: t.project.code,
      projectName: t.project.name,
      projectStatus: t.project.status as ProjectStatus,
      wbsCode: t.wbsCode,
      title: t.title,
      assigneeId: t.assigneeId,
      status: t.status,
      type: t.type,
      startDate: t.startDate ? t.startDate.toISOString() : null,
      endDate: t.endDate ? t.endDate.toISOString() : null,
      estimatedHours: t.estimatedHours,
    }));

  const timesheetOverlays = timesheetEntriesRaw.map((e) => {
    const matched = e.timesheet.projectApprovals.find((pa) => pa.projectId === e.projectId);
    return {
      userId: e.timesheet.userId,
      projectId: e.projectId,
      projectCode: e.project.code,
      projectName: e.project.name,
      workDate: e.workDate.toISOString(),
      hours: e.hours,
      status: (matched?.status ?? e.timesheet.status) as TimesheetStatus,
    };
  });

  return (
    <ResourcesClient
      initialProfiles={profiles}
      initialDepartments={departments.map(serializeDepartment)}
      initialJobRoles={serializedJobRoles}
      initialAllocations={serializedAllocations}
      initialHolidays={holidaysRaw.map(serializeWorkspaceHoliday)}
      initialTimeOffs={timeOffsRaw.map(serializeUserTimeOff)}
      wbsTaskOverlays={wbsTaskOverlays}
      timesheetOverlays={timesheetOverlays}
      projects={projects}
      initialWeekAnchor={formatUtcDateKey(normalizeWeekStart(new Date()))}
      currentUserId={auth.user.id}
      canEditTask={auth.permissions.canEditTask}
      canManage={auth.permissions.canManagePortfolio}
      canAllocate={auth.permissions.canCreateProject}
      ratesRedacted={redactRates}
    />
  );
}
