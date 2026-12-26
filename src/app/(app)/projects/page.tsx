import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializePortfolio, serializeProgram, serializeProject } from "@/lib/serializers";
import { ProjectsClient } from "@/components/projects/projects-client";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const workspaceId = auth.activeWorkspace.id;

  const [projects, members, portfolios, programs] = await Promise.all([
    prisma.project.findMany({
      where: { workspaceId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        portfolio: { select: { id: true, code: true, name: true } },
        program: { select: { id: true, code: true, name: true } },
        sourceDemand: { select: { id: true } },
        tasks: { select: { type: true, status: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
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
      portfolios={portfolios.map(serializePortfolio)}
      programs={programs.map(serializeProgram)}
      currentUserId={auth.user.id}
      canCreate={auth.permissions.canCreateProject}
      canManagePortfolio={auth.permissions.canManagePortfolio}
      enforceDemandIntake={auth.activeWorkspace.enforceDemandIntake ?? true}
      isPersonal={auth.activeWorkspace.type === "PERSONAL"}
    />
  );
}
