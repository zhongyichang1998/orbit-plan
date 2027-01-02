import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import { computeRoleCapacityForecast } from "@/lib/resource-capacity";
import {
  serializeAllocation,
  serializeDemandRequest,
  serializeJobRole,
  serializeResourceProfile,
} from "@/lib/serializers";
import {
  redactAllocationRates,
  redactJobRoleRates,
  redactProfileRates,
  shouldRedactResourceRates,
} from "@/lib/resource-redaction";
import { createEmptyExecutiveSummary, redactDemandForNonPmo } from "@/lib/ppm-redaction";
import { demandInclude } from "@/lib/demand-convert";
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

  const canManagePortfolio = auth.permissions.canManagePortfolio;
  if (!canManagePortfolio && !auth.permissions.canEditTask) {
    redirect("/dashboard");
  }

  const { tab, demandId, filter } = await searchParams;
  const requestedTab =
    demandId || tab === "demands" ? "demands" : tab === "manage" ? "manage" : "cockpit";
  const initialTab = canManagePortfolio ? requestedTab : "demands";
  const workspaceId = auth.activeWorkspace.id;
  const redactRates = shouldRedactResourceRates(auth);
  const restrictToOwnDemands =
    auth.activeWorkspace.type === "ENTERPRISE" && !canManagePortfolio;

  const [
    overview,
    ownDemandsRaw,
    demandPortfolioOptions,
    demandProgramOptions,
    membersRaw,
    jobRolesRaw,
    profilesRaw,
    allocationsRaw,
    holidaysRaw,
    timeOffsRaw,
  ] = await Promise.all([
    canManagePortfolio ? loadWorkspacePpmOverview(workspaceId) : Promise.resolve(null),
    canManagePortfolio
      ? Promise.resolve([])
      : prisma.demandRequest.findMany({
          where: { workspaceId, ...(restrictToOwnDemands ? { requesterId: auth.user.id } : {}) },
          include: demandInclude,
          orderBy: [{ weightedScore: "desc" }, { createdAt: "desc" }],
        }),
    !canManagePortfolio && auth.permissions.canEditTask
      ? prisma.portfolio.findMany({
          where: { workspaceId },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    !canManagePortfolio && auth.permissions.canEditTask
      ? prisma.program.findMany({
          where: { workspaceId },
          select: { id: true, name: true, portfolioId: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.jobRole.findMany({
      where: { workspaceId },
      include: { _count: { select: { resourceProfiles: true } } },
      orderBy: canManagePortfolio ? [{ hourlyRate: "desc" }, { name: "asc" }] : { name: "asc" },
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
    redactProfileRates(
      serializeResourceProfile(
        { workspaceId: m.workspaceId, userId: m.userId, user: m.user },
        profileMap.get(m.userId) ?? null
      ),
      redactRates
    )
  );
  const jobRoles = jobRolesRaw.map((r) => redactJobRoleRates(serializeJobRole(r), redactRates));
  const allocations = allocationsRaw.map((a) =>
    redactAllocationRates(serializeAllocation(a), redactRates)
  );
  const roleCapacityForecast = computeRoleCapacityForecast(
    profiles,
    allocations,
    jobRoles,
    new Date(),
    12,
    { holidays: holidaysRaw, timeOffs: timeOffsRaw }
  );
  const demands = overview
    ? overview.demands
    : ownDemandsRaw.map(serializeDemandRequest).map(redactDemandForNonPmo);

  return (
    <PortfoliosClient
      initialSummary={overview ? overview.summary : createEmptyExecutiveSummary()}
      initialPortfolios={overview ? overview.portfolios : []}
      initialPrograms={overview ? overview.programs : []}
      initialDemands={demands}
      projectFinancials={overview ? overview.projectFinancials : []}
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
      canManagePortfolio={canManagePortfolio}
      demandPortfolioOptions={demandPortfolioOptions}
      demandProgramOptions={demandProgramOptions}
      initialTab={initialTab}
      initialKillOnly={canManagePortfolio && filter === "kill"}
    />
  );
}
