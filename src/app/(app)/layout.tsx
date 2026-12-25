import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await getAuthContext();
  if (!auth) {
    redirect("/login");
  }

  const initialUnreadNotifications = await prisma.notification.count({
    where: {
      workspaceId: auth.activeWorkspace.id,
      recipientId: auth.user.id,
      readAt: null,
    },
  });

  return (
    <AppShell auth={auth} initialUnreadNotifications={initialUnreadNotifications}>
      {children}
    </AppShell>
  );
}
