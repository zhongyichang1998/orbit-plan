import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import { computeRoleCapacityForecast } from "@/lib/resource-capacity";
import {
  serializeAllocation,
  serializeJobRole,
  serializeResourceProfile,
} from "@/lib/serializers";
import { PortfoliosClient } from "@/components/ppm/portfolios-client";

export const dynamic = "force-dynamic";

export default async function PortfoliosPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; demandId?: string; filter?: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  if (auth.activeWorkspace.type === "PERSONAL") {
    redirect("/my-day");
  }

  const { tab, demandId, filter } = await searchParams;
  const initialTab =
    demandId || tab === "demands" ? "demands" : tab === "manage" ? "manage" : "cockpit";
  const workspaceId = auth.activeWorkspace.id;

  const [overview, membersRaw, jobRolesRaw, profilesRaw, allocationsRaw, holidaysRaw, timeOffsRaw] = await Promise.all([
    loadWorkspacePpmOverview(workspaceId),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.jobRole.findMany({
      where: { workspaceId },
      include: { _count: { select: { resourceProfiles: true } } },
      orderBy: [{ hourlyRate: "desc" }, { name: "asc" }],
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
        jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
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
  ]);

  const profileMap = new Map(profilesRaw.map((p) => [p.userId, p]));
  const profiles = membersRaw.map((m) =>
    serializeResourceProfile(
      { workspaceId: m.workspaceId, userId: m.userId, user: m.user },
      profileMap.get(m.userId) ?? null
    )
  );
  const jobRoles = jobRolesRaw.map(serializeJobRole);
  const roleCapacityForecast = computeRoleCapacityForecast(
    profiles,
    allocationsRaw.map(serializeAllocation),
    jobRoles,
    new Date(),
    12,
    { holidays: holidaysRaw, timeOffs: timeOffsRaw }
  );

  return (
    <PortfoliosClient
      initialSummary={overview.summary}
      initialPortfolios={overview.portfolios}
      initialPrograms={overview.programs}
      initialDemands={overview.demands}
      projectFinancials={overview.projectFinancials}
      jobRoles={jobRoles}
      roleCapacityForecast={roleCapacityForecast}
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
      initialTab={initialTab}
      initialKillOnly={filter === "kill"}
    />
  );
}
