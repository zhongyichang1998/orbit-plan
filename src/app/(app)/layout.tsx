import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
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

  const userLocale = auth.user.locale === "en-US" ? "en-US" : "zh-CN";
  const userMessages = (await import(`../../../messages/${userLocale}.json`)).default;

  const initialUnreadNotifications = await prisma.notification.count({
    where: {
      workspaceId: auth.activeWorkspace.id,
      recipientId: auth.user.id,
      readAt: null,
    },
  });

  return (
    <NextIntlClientProvider locale={userLocale} messages={userMessages}>
      <AppShell auth={auth} initialUnreadNotifications={initialUnreadNotifications}>
        {children}
      </AppShell>
    </NextIntlClientProvider>
  );
}
