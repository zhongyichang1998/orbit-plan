import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  serializeBaseline,
  serializeDeliverable,
  serializeDependency,
  serializePortfolio,
  serializeProgram,
  serializeProject,
  serializeRaidItem,
  serializeStatusReport,
  serializeWbsTask,
} from "@/lib/serializers";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { computeTaskEffortSummary } from "@/lib/timesheet";
import { compareWbsCodes } from "@/lib/wbs";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import type { TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const { projectId } = await params;
  const workspaceId = auth.activeWorkspace.id;

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      portfolio: { select: { id: true, code: true, name: true } },
      program: { select: { id: true, code: true, name: true } },
      sourceDemand: { select: { id: true } },
      tasks: {
        include: { assignee: { select: { id: true, name: true, email: true } } },
      },
    },
  });

  if (!project) notFound();

  const [
    members,
    projectMembers,
    portfolios,
    programs,
    dependencies,
    baselines,
    raidItems,
    deliverables,
    reports,
    timesheetEntries,
    financeBundle,
  ] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.projectMember.findMany({
      where: { projectId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.portfolio.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.program.findMany({
      where: { workspaceId },
      include: { portfolio: { select: { id: true, code: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.taskDependency.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.projectBaseline.findMany({
      where: { projectId },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        snapshots: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.raidItem.findMany({
      where: { projectId },
      include: { owner: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.deliverable.findMany({
      where: { projectId },
      include: {
        task: { select: { id: true, wbsCode: true, title: true } },
        owner: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    }),
    prisma.statusReport.findMany({
      where: { projectId },
      include: { author: { select: { id: true, name: true, email: true } } },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.timesheetEntry.findMany({
      where: { projectId },
      select: {
        taskId: true,
        hours: true,
        timesheet: {
          select: {
            status: true,
            projectApprovals: { where: { projectId }, select: { status: true } },
          },
        },
      },
    }),
    loadProjectFinanceBundle(workspaceId, projectId, { ensureWeeklySnapshot: true }),
  ]);

  const sortedTasks = [...project.tasks]
    .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
    .map(serializeWbsTask);

  const effortSummary = computeTaskEffortSummary(
    project.tasks.map((t) => ({
      id: t.id,
      type: t.type,
      estimatedHours: t.estimatedHours,
      parentId: t.parentId,
    })),
    timesheetEntries.map((e) => ({
      taskId: e.taskId,
      hours: e.hours,
      status: (e.timesheet.projectApprovals[0]?.status ?? e.timesheet.status) as TimesheetStatus,
    }))
  );

  const canDeleteProject =
    auth.permissions.canManageWorkspace ||
    (auth.permissions.canCreateProject && project.ownerId === auth.user.id);

  const isProjectMember =
    auth.activeWorkspace.type === "PERSONAL" ||
    auth.permissions.canManagePortfolio ||
    project.ownerId === auth.user.id ||
    projectMembers.some((pm) => pm.userId === auth.user.id);

  return (
    <ProjectWorkspace
      initialProject={serializeProject(project)}
      initialTasks={sortedTasks}
      initialDependencies={dependencies.map(serializeDependency)}
      initialBaselines={baselines.map(serializeBaseline)}
      initialRaidItems={raidItems.map(serializeRaidItem)}
      initialDeliverables={deliverables.map(serializeDeliverable)}
      initialReports={reports.map(serializeStatusReport)}
      effortSummary={effortSummary}
      financeBundle={financeBundle!}
      members={members.map((m) => ({
        id: m.id,
        workspaceId: m.workspaceId,
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        user: m.user,
      }))}
      initialProjectMembers={projectMembers.map((pm) => ({
        id: pm.id,
        projectId: pm.projectId,
        userId: pm.userId,
        role: pm.role,
        joinedAt: pm.joinedAt.toISOString(),
        user: pm.user,
      }))}
      portfolios={portfolios.map(serializePortfolio)}
      programs={programs.map(serializeProgram)}
      currentUserId={auth.user.id}
      canEditTask={auth.permissions.canEditTask && isProjectMember}
      canEditProject={auth.permissions.canCreateProject}
      canManagePortfolio={auth.permissions.canManagePortfolio}
      canDeleteProject={canDeleteProject}
      enforceDemandIntake={auth.activeWorkspace.enforceDemandIntake ?? true}
      isPersonal={auth.activeWorkspace.type === "PERSONAL"}
    />
  );
}
