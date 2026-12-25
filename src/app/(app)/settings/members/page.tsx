import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MembersClient } from "@/components/settings/members-client";

export const dynamic = "force-dynamic";

export default async function MembersSettingsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: {
      user: { select: { id: true, name: true, email: true, avatarUrl: true } },
    },
    orderBy: { joinedAt: "asc" },
  });

  return (
    <MembersClient
      workspaceId={auth.activeWorkspace.id}
      workspaceName={auth.activeWorkspace.name}
      currentUserId={auth.user.id}
      currentRole={auth.role}
      canManage={auth.permissions.canManageWorkspace}
      initialMembers={members.map((m) => ({
        id: m.id,
        workspaceId: m.workspaceId,
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        user: m.user,
      }))}
    />
  );
}
