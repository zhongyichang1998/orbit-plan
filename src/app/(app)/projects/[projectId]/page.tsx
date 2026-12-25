import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializeProject, serializeWbsTask } from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { ProjectWorkspace } from "@/components/projects/project-workspace";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const { projectId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      tasks: {
        include: { assignee: { select: { id: true, name: true, email: true } } },
      },
    },
  });

  if (!project) notFound();

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: { joinedAt: "asc" },
  });

  const sortedTasks = [...project.tasks]
    .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
    .map(serializeWbsTask);

  const canDeleteProject =
    auth.permissions.canManageWorkspace ||
    (auth.permissions.canCreateProject && project.ownerId === auth.user.id);

  return (
    <ProjectWorkspace
      initialProject={serializeProject(project)}
      initialTasks={sortedTasks}
      members={members.map((m) => ({
        id: m.id,
        workspaceId: m.workspaceId,
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        user: m.user,
      }))}
      currentUserId={auth.user.id}
      canEditTask={auth.permissions.canEditTask}
      canEditProject={auth.permissions.canCreateProject}
      canDeleteProject={canDeleteProject}
    />
  );
}
