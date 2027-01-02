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
  serializeUserTimeOff,
  serializeWbsTask,
  serializeWorkspaceHoliday,
} from "@/lib/serializers";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { redactBaselineBudgetForNonManager, redactStatusReportForNonManager } from "@/lib/ppm-redaction";
import { evaluateProjectManageAccess } from "@/lib/project-governance";
import { computeTaskEffortSummary } from "@/lib/timesheet";
import { compareWbsCodes } from "@/lib/wbs";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import type { CrossProjectTaskRefDTO, ProjectStatus, RagStatus, TaskStatus, TaskType, TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const depTaskSelect = {
  id: true,
  projectId: true,
  wbsCode: true,
  title: true,
  type: true,
  status: true,
  startDate: true,
  endDate: true,
  project: {
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      ragStatus: true,
      programId: true,
    },
  },
} as const;

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ tab?: string; taskId?: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const { projectId } = await params;
  const { tab, taskId } = await searchParams;
  const allowedTabs = ["wbs", "kanban", "gantt", "finance", "raid", "deliverables", "reports"] as const;
  type AllowedTab = (typeof allowedTabs)[number];
  const initialTab: AllowedTab | undefined =
    tab && (allowedTabs as readonly string[]).includes(tab) ? (tab as AllowedTab) : undefined;
  const initialTaskId = taskId && taskId.trim() ? taskId.trim() : null;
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

  const viewerProjectMembership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: auth.user.id } },
    select: { role: true },
  });
  const canManageThisProject = evaluateProjectManageAccess({
    workspaceType: auth.activeWorkspace.type,
    canManagePortfolio: auth.permissions.canManagePortfolio,
    canEditTask: auth.permissions.canEditTask,
    userId: auth.user.id,
    projectOwnerId: project.ownerId,
    projectMemberRole: viewerProjectMembership?.role ?? null,
  }).ok;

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
    programMilestonesRaw,
    workspaceHolidaysRaw,
    userTimeOffsRaw,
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
      where: {
        OR: [
          { projectId },
          { predecessor: { projectId } },
          { successor: { projectId } },
        ],
      },
      include: {
        predecessor: { select: depTaskSelect },
        successor: { select: depTaskSelect },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.projectBaseline.findMany({
      where: { projectId },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true, email: true } },
        changeRaidItem: { select: { id: true, code: true, title: true } },
        snapshots: true,
        budgetSnapshots: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.raidItem.findMany({
      where: { projectId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        changeReviewedBy: { select: { id: true, name: true, email: true } },
      },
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
    project.programId
      ? prisma.wbsTask.findMany({
          where: {
            type: "MILESTONE",
            projectId: { not: projectId },
            project: {
              workspaceId,
              programId: project.programId,
              status: { in: ["PLANNING", "ACTIVE", "ON_HOLD"] },
            },
          },
          select: depTaskSelect,
          orderBy: [{ project: { code: "asc" } }, { endDate: "asc" }],
        })
      : Promise.resolve([]),
    prisma.workspaceHoliday.findMany({
      where: { workspaceId },
      orderBy: { date: "asc" },
    }),
    prisma.userTimeOff.findMany({
      where: { workspaceId },
      orderBy: { startDate: "asc" },
    }),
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

  const programMilestones: CrossProjectTaskRefDTO[] = programMilestonesRaw.map((t) => ({
    id: t.id,
    projectId: t.projectId,
    wbsCode: t.wbsCode,
    title: t.title,
    type: t.type as TaskType,
    status: t.status as TaskStatus,
    startDate: t.startDate ? t.startDate.toISOString() : null,
    endDate: t.endDate ? t.endDate.toISOString() : null,
    project: {
      id: t.project.id,
      code: t.project.code,
      name: t.project.name,
      status: t.project.status as ProjectStatus,
      ragStatus: t.project.ragStatus as RagStatus,
      programId: t.project.programId,
    },
  }));

  const canDeleteProject =
    auth.permissions.canManageWorkspace ||
    (auth.permissions.canCreateProject && project.ownerId === auth.user.id);

  const myProjectMembership = projectMembers.find((pm) => pm.userId === auth.user.id);
  const isProjectMember =
    auth.activeWorkspace.type === "PERSONAL" ||
    auth.permissions.canManagePortfolio ||
    project.ownerId === auth.user.id ||
    Boolean(myProjectMembership);

  // 仅项目管理者加载完整财务并触发周 EVM 快照写库；其余角色不序列化假零值 EVM（financeBundle 为 null）
  const financeBundle = canManageThisProject
    ? await loadProjectFinanceBundle(workspaceId, projectId, { ensureWeeklySnapshot: true })
    : null;
  const serializedBaselines = baselines.map(serializeBaseline);
  const initialBaselines = canManageThisProject
    ? serializedBaselines
    : serializedBaselines.map(redactBaselineBudgetForNonManager);
  const serializedReports = reports.map(serializeStatusReport);
  const initialReports = canManageThisProject
    ? serializedReports
    : serializedReports.map(redactStatusReportForNonManager);

  return (
    <ProjectWorkspace
      initialProject={serializeProject(project)}
      initialTasks={sortedTasks}
      initialDependencies={dependencies.map(serializeDependency)}
      initialBaselines={initialBaselines}
      initialRaidItems={raidItems.map(serializeRaidItem)}
      initialDeliverables={deliverables.map(serializeDeliverable)}
      initialReports={initialReports}
      effortSummary={effortSummary}
      financeBundle={financeBundle}
      programMilestones={programMilestones}
      workspaceHolidays={workspaceHolidaysRaw.map(serializeWorkspaceHoliday)}
      userTimeOffs={userTimeOffsRaw.map(serializeUserTimeOff)}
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
      canEditProject={canManageThisProject}
      canManagePortfolio={auth.permissions.canManagePortfolio}
      canDeleteProject={canDeleteProject}
      enforceDemandIntake={auth.activeWorkspace.enforceDemandIntake ?? true}
      isPersonal={auth.activeWorkspace.type === "PERSONAL"}
      initialTab={initialTab}
      initialTaskId={initialTaskId}
    />
  );
}
