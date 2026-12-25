import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializeProject } from "@/lib/serializers";
import { ProjectsClient } from "@/components/projects/projects-client";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const [projects, members] = await Promise.all([
    prisma.project.findMany({
      where: { workspaceId: auth.activeWorkspace.id },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        tasks: { select: { type: true, status: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId: auth.activeWorkspace.id },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  return (
    <ProjectsClient
      initialProjects={projects.map(serializeProject)}
      members={members.map((m) => ({
        id: m.id,
        workspaceId: m.workspaceId,
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        user: m.user,
      }))}
      currentUserId={auth.user.id}
      canCreate={auth.permissions.canCreateProject}
      isPersonal={auth.activeWorkspace.type === "PERSONAL"}
    />
  );
}
