import { Prisma, type NotificationType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hasMinimumRole, type WorkspaceRole } from "@/lib/permissions";
import { dispatchWorkspaceWebhooks } from "@/lib/webhook-delivery";

export interface AuditLogInput {
  workspaceId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  entityLabel?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface NotificationInput {
  workspaceId: string;
  recipientIds: string[];
  actorId?: string | null;
  type: NotificationType;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  includeActor?: boolean;
}

export interface GovernanceEventInput {
  audit: AuditLogInput;
  notification?: Omit<NotificationInput, "workspaceId" | "actorId">;
  webhook?: {
    event: string;
    data: Record<string, unknown>;
  };
}

function toJsonValue(
  value: Record<string, unknown> | null | undefined
): Prisma.InputJsonValue | undefined {
  if (!value) return undefined;
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export function getRequestAuditMeta(request: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const forwarded = request.headers.get("x-forwarded-for");
  const ipAddress =
    forwarded?.split(",")[0]?.trim().slice(0, 64) ||
    request.headers.get("x-real-ip")?.trim().slice(0, 64) ||
    null;
  const userAgent = request.headers.get("user-agent")?.trim().slice(0, 240) || null;
  return { ipAddress, userAgent };
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        workspaceId: input.workspaceId,
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        entityLabel: input.entityLabel ?? null,
        summary: input.summary.slice(0, 500),
        metadata: toJsonValue(input.metadata),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  } catch (error) {
    console.error("Audit log write failed:", error);
  }
}

export async function createNotifications(input: NotificationInput): Promise<number> {
  try {
    const unique = new Set(input.recipientIds.filter(Boolean));
    if (!input.includeActor && input.actorId) {
      unique.delete(input.actorId);
    }
    const recipients = [...unique];
    if (recipients.length === 0) return 0;

    const result = await prisma.notification.createMany({
      data: recipients.map((recipientId) => ({
        workspaceId: input.workspaceId,
        recipientId,
        actorId: input.actorId ?? null,
        type: input.type,
        title: input.title.slice(0, 200),
        body: input.body ? input.body.slice(0, 1000) : null,
        linkUrl: input.linkUrl ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
      })),
    });
    return result.count;
  } catch (error) {
    console.error("Notification write failed:", error);
    return 0;
  }
}

export async function getWorkspaceManagerUserIds(
  workspaceId: string,
  minRole: WorkspaceRole = "PMO"
): Promise<string[]> {
  try {
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId },
      select: { userId: true, role: true },
    });
    return members
      .filter((m) => hasMinimumRole(m.role as WorkspaceRole, minRole))
      .map((m) => m.userId);
  } catch (error) {
    console.error("Query workspace managers failed:", error);
    return [];
  }
}

export async function emitGovernanceEvent(input: GovernanceEventInput): Promise<void> {
  const tasks: Array<Promise<unknown>> = [recordAuditLog(input.audit)];
  if (input.notification && input.notification.recipientIds.length > 0) {
    tasks.push(
      createNotifications({
        workspaceId: input.audit.workspaceId,
        actorId: input.audit.actorId,
        ...input.notification,
      })
    );
  }
  if (input.webhook) {
    tasks.push(
      dispatchWorkspaceWebhooks(
        input.audit.workspaceId,
        input.webhook.event,
        input.webhook.data
      )
    );
  }
  await Promise.allSettled(tasks);
}
