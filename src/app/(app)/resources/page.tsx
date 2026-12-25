import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  serializeAllocation,
  serializeDepartment,
  serializeJobRole,
  serializeResourceProfile,
} from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import { ResourcesClient } from "@/components/resources/resources-client";

export const dynamic = "force-dynamic";

export default async function ResourcesPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  if (auth.activeWorkspace.type === "PERSONAL") {
    redirect("/my-day");
  }

  const workspaceId = auth.activeWorkspace.id;

  const [members, rawProfiles, departments, jobRoles, allocations, projects] =
    await Promise.all([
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
        orderBy: [{ hourlyRate: "desc" }, { name: "asc" }],
      }),
      prisma.resourceAllocation.findMany({
        where: { workspaceId },
        include: {
          project: { select: { id: true, code: true, name: true, status: true } },
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
      }),
      prisma.project.findMany({
        where: { workspaceId, status: { not: "ARCHIVED" } },
        select: { id: true, code: true, name: true, status: true },
        orderBy: [{ updatedAt: "desc" }],
      }),
    ]);

  const profileMap = new Map(rawProfiles.map((p) => [p.userId, p]));
  const profiles = members.map((m) =>
    serializeResourceProfile(
      { workspaceId: m.workspaceId, userId: m.userId, user: m.user },
      profileMap.get(m.userId) ?? null
    )
  );

  return (
    <ResourcesClient
      initialProfiles={profiles}
      initialDepartments={departments.map(serializeDepartment)}
      initialJobRoles={jobRoles.map(serializeJobRole)}
      initialAllocations={allocations.map(serializeAllocation)}
      projects={projects}
      initialWeekAnchor={formatUtcDateKey(normalizeWeekStart(new Date()))}
      canManage={auth.permissions.canManagePortfolio}
      canAllocate={auth.permissions.canCreateProject}
    />
  );
}
