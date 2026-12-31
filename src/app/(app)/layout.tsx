import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buildApprovalsProjectFilter } from "@/lib/project-access";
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

  const workspaceId = auth.activeWorkspace.id;
  const isEnterprise = auth.activeWorkspace.type === "ENTERPRISE";
  const canManagePortfolio = isEnterprise && auth.permissions.canManagePortfolio;
  const canApproveTimesheet = isEnterprise && auth.permissions.canApproveTimesheet;
  const approvalsProjectFilter = buildApprovalsProjectFilter({
    workspaceType: auth.activeWorkspace.type,
    canApproveTimesheet: auth.permissions.canApproveTimesheet,
    isPmoPlus: auth.permissions.canManagePortfolio,
    userId: auth.user.id,
  });

  const [initialUnreadNotifications, pendingDemands, pendingChanges, pendingTimesheets] =
    await Promise.all([
      prisma.notification.count({
        where: {
          workspaceId,
          recipientId: auth.user.id,
          readAt: null,
        },
      }),
      canManagePortfolio
        ? prisma.demandRequest.count({
            where: { workspaceId, status: { in: ["SUBMITTED", "REVIEWING"] } },
          })
        : Promise.resolve(0),
      canManagePortfolio
        ? prisma.raidItem.count({
            where: {
              project: { workspaceId, status: { notIn: ["CANCELLED", "ARCHIVED"] } },
              type: "CHANGE",
              changeApprovalStatus: "SUBMITTED",
            },
          })
        : Promise.resolve(0),
      canApproveTimesheet
        ? prisma.timesheetProjectApproval.count({
            where: {
              status: "SUBMITTED",
              timesheet: { workspaceId, userId: { not: auth.user.id } },
              ...approvalsProjectFilter,
            },
          })
        : Promise.resolve(0),
    ]);

  return (
    <NextIntlClientProvider locale={userLocale} messages={userMessages}>
      <AppShell
        auth={auth}
        initialUnreadNotifications={initialUnreadNotifications}
        navBadges={{ pendingDemands, pendingChanges, pendingTimesheets }}
      >
        {children}
      </AppShell>
    </NextIntlClientProvider>
  );
}
