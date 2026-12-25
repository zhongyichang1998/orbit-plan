import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  serializeAuditLog,
  serializeNotification,
  serializeWebhookDelivery,
  serializeWebhookEndpoint,
} from "@/lib/serializers";
import { WEBHOOK_EVENT_CATALOG } from "@/lib/webhook";
import { GovernanceClient } from "@/components/governance/governance-client";

export const dynamic = "force-dynamic";

export default async function GovernancePage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const workspaceId = auth.activeWorkspace.id;
  const canViewAudit = auth.permissions.canManagePortfolio;
  const canManageWebhooks = auth.permissions.canManageWorkspace;
  const canEditTask = auth.permissions.canEditTask;

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    projectsRaw,
    notificationsRaw,
    unreadCount,
    auditResult,
    webhookResult,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { workspaceId },
      select: { id: true, code: true, name: true, status: true },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.notification.findMany({
      where: { workspaceId, recipientId: auth.user.id },
      include: { actor: { select: { id: true, name: true, email: true } } },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
    }),
    prisma.notification.count({
      where: { workspaceId, recipientId: auth.user.id, readAt: null },
    }),
    canViewAudit
      ? Promise.all([
          prisma.auditLog.findMany({
            where: { workspaceId },
            include: { actor: { select: { id: true, name: true, email: true } } },
            orderBy: [{ createdAt: "desc" }],
            take: 25,
          }),
          prisma.auditLog.count({ where: { workspaceId } }),
          prisma.auditLog.count({ where: { workspaceId, createdAt: { gte: since24h } } }),
          prisma.auditLog.groupBy({
            by: ["actorId"],
            where: { workspaceId, actorId: { not: null } },
          }),
        ])
      : Promise.resolve(null),
    canManageWebhooks
      ? Promise.all([
          prisma.webhookEndpoint.findMany({
            where: { workspaceId },
            include: { createdBy: { select: { id: true, name: true, email: true } } },
            orderBy: [{ createdAt: "desc" }],
          }),
          prisma.webhookDelivery.findMany({
            where: { workspaceId },
            include: { endpoint: { select: { id: true, name: true, url: true } } },
            orderBy: [{ createdAt: "desc" }],
            take: 30,
          }),
        ])
      : Promise.resolve(null),
  ]);

  let dbConnected = true;
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    dbConnected = false;
  }

  const readiness = {
    dbConnected,
    hasAuthSecret: Boolean(
      process.env.AUTH_SECRET &&
        process.env.AUTH_SECRET.length >= 16 &&
        process.env.AUTH_SECRET !== "change-me-to-a-strong-random-secret"
    ),
    httpsConfigured: (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://"),
    securityHeadersEnabled: true,
    webhookLocalBlocked: process.env.ALLOW_LOCAL_WEBHOOKS !== "1",
    rateLimitEnabled: true,
    defaultLocale: process.env.DEFAULT_LOCALE || "zh-CN",
  };

  return (
    <Suspense fallback={null}>
      <GovernanceClient
        workspaceName={auth.activeWorkspace.name}
        workspaceType={auth.activeWorkspace.type}
        canViewAudit={canViewAudit}
        canManageWebhooks={canManageWebhooks}
        canEditTask={canEditTask}
        projects={projectsRaw}
        initialNotifications={notificationsRaw.map(serializeNotification)}
        initialUnreadCount={unreadCount}
        initialAuditLogs={auditResult ? auditResult[0].map(serializeAuditLog) : []}
        initialAuditTotal={auditResult ? auditResult[1] : 0}
        initialAuditSummary={
          auditResult
            ? {
                totalCount: auditResult[1],
                last24hCount: auditResult[2],
                uniqueActorsCount: auditResult[3].length,
              }
            : { totalCount: 0, last24hCount: 0, uniqueActorsCount: 0 }
        }
        initialEndpoints={webhookResult ? webhookResult[0].map(serializeWebhookEndpoint) : []}
        initialDeliveries={webhookResult ? webhookResult[1].map(serializeWebhookDelivery) : []}
        eventCatalog={WEBHOOK_EVENT_CATALOG}
        readiness={readiness}
      />
    </Suspense>
  );
}
