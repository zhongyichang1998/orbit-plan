import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import { PortfoliosClient } from "@/components/ppm/portfolios-client";

export const dynamic = "force-dynamic";

export default async function PortfoliosPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  if (auth.activeWorkspace.type === "PERSONAL") {
    redirect("/my-day");
  }

  const workspaceId = auth.activeWorkspace.id;

  const [overview, membersRaw] = await Promise.all([
    loadWorkspacePpmOverview(workspaceId),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  return (
    <PortfoliosClient
      initialSummary={overview.summary}
      initialPortfolios={overview.portfolios}
      initialPrograms={overview.programs}
      initialDemands={overview.demands}
      projectFinancials={overview.projectFinancials}
      members={membersRaw.map((m) => ({
        id: m.id,
        workspaceId: m.workspaceId,
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        user: m.user,
      }))}
      currentUserId={auth.user.id}
      canCreateDemand={auth.permissions.canEditTask}
      canManagePortfolio={auth.permissions.canManagePortfolio}
    />
  );
}
