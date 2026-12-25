import { Prisma, type NotificationType, type WebhookDeliveryStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hasMinimumRole, type WorkspaceRole } from "@/lib/permissions";
import {
  matchesWebhookEvent,
  signWebhookPayload,
  validateWebhookUrl,
} from "@/lib/webhook";
import { serializeWebhookDelivery } from "@/lib/serializers";
import type { WebhookDeliveryDTO } from "@/types/domain";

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

function getWebhookTimeoutMs(defaultMs: number): number {
  const raw = Number.parseInt(process.env.WEBHOOK_TIMEOUT_MS ?? "", 10);
  if (Number.isFinite(raw) && raw >= 500 && raw <= 15000) {
    return raw;
  }
  return defaultMs;
}

export async function dispatchWorkspaceWebhooks(
  workspaceId: string,
  event: string,
  data: Record<string, unknown>
): Promise<void> {
  try {
    const endpoints = await prisma.webhookEndpoint.findMany({
      where: { workspaceId, active: true },
    });
    const matched = endpoints.filter((ep) => matchesWebhookEvent(ep.events, event));
    if (matched.length === 0) return;

    const allowLocal = process.env.ALLOW_LOCAL_WEBHOOKS === "1";
    const timeoutMs = Math.min(getWebhookTimeoutMs(3000), 5000);
    const timestamp = new Date().toISOString();
    const payloadObj = {
      event,
      workspaceId,
      timestamp,
      data,
    };
    const payloadJson = JSON.stringify(payloadObj);

    await Promise.allSettled(
      matched.map(async (endpoint) => {
        const started = Date.now();
        const urlCheck = validateWebhookUrl(endpoint.url, { allowLocal });
        if (!urlCheck.ok) {
          await prisma.webhookDelivery.create({
            data: {
              endpointId: endpoint.id,
              workspaceId,
              event,
              status: "FAILED",
              durationMs: 0,
              requestPayload: toJsonValue(payloadObj),
              errorMessage: `SSRF 安全拦截：${urlCheck.error}`,
            },
          });
          return;
        }

        const signature = signWebhookPayload(payloadJson, endpoint.secret, timestamp);
        let status: WebhookDeliveryStatus = "FAILED";
        let statusCode: number | null = null;
        let responseSnippet: string | null = null;
        let errorMessage: string | null = null;

        try {
          const res = await fetch(urlCheck.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": "OrbitPlan-Webhook/1.0",
              "X-OrbitPlan-Event": event,
              "X-OrbitPlan-Timestamp": timestamp,
              "X-OrbitPlan-Signature": signature,
            },
            body: payloadJson,
            signal: AbortSignal.timeout(timeoutMs),
          });
          statusCode = res.status;
          const text = await res.text().catch(() => "");
          responseSnippet = text ? text.slice(0, 500) : null;
          if (res.ok) {
            status = "SUCCESS";
          } else {
            errorMessage = `目标服务返回 HTTP ${res.status}`;
          }
        } catch (err) {
          errorMessage = err instanceof Error ? err.message.slice(0, 300) : "Webhook 请求失败";
        }

        const durationMs = Date.now() - started;
        await prisma.$transaction([
          prisma.webhookDelivery.create({
            data: {
              endpointId: endpoint.id,
              workspaceId,
              event,
              status,
              statusCode,
              durationMs,
              requestPayload: toJsonValue(payloadObj),
              responseSnippet,
              errorMessage,
            },
          }),
          prisma.webhookEndpoint.update({
            where: { id: endpoint.id },
            data: {
              lastTriggeredAt: new Date(),
              lastStatusCode: statusCode,
            },
          }),
        ]);
      })
    );
  } catch (error) {
    console.error("Dispatch workspace webhooks failed:", error);
  }
}

export async function deliverWebhookTest(
  endpoint: {
    id: string;
    name: string;
    url: string;
    secret: string;
  },
  workspaceId: string,
  actor: { id: string; name: string; email: string },
  options?: { dryRun?: boolean }
): Promise<{
  delivery: WebhookDeliveryDTO;
  signaturePreview: string;
  timestamp: string;
}> {
  const dryRun = options?.dryRun ?? true;
  const event = "webhook.ping";
  const timestamp = new Date().toISOString();
  const payloadObj: Record<string, unknown> = {
    event,
    workspaceId,
    timestamp,
    data: {
      message: "星轨 OrbitPlan Webhook 连通性测试事件",
      endpointId: endpoint.id,
      endpointName: endpoint.name,
      triggeredBy: {
        id: actor.id,
        name: actor.name,
        email: actor.email,
      },
      dryRun,
    },
  };
  const payloadJson = JSON.stringify(payloadObj);
  const signature = signWebhookPayload(payloadJson, endpoint.secret, timestamp);

  if (dryRun) {
    const created = await prisma.webhookDelivery.create({
      data: {
        endpointId: endpoint.id,
        workspaceId,
        event,
        status: "SKIPPED",
        statusCode: null,
        durationMs: 0,
        requestPayload: toJsonValue(payloadObj),
        responseSnippet: "演练模式：已生成合法 HMAC-SHA256 签名载荷，未发起外部网络请求",
        errorMessage: null,
      },
      include: {
        endpoint: { select: { id: true, name: true, url: true } },
      },
    });

    return {
      delivery: serializeWebhookDelivery(created),
      signaturePreview: signature,
      timestamp,
    };
  }

  const allowLocal = process.env.ALLOW_LOCAL_WEBHOOKS === "1";
  const urlCheck = validateWebhookUrl(endpoint.url, { allowLocal });
  if (!urlCheck.ok) {
    const failed = await prisma.webhookDelivery.create({
      data: {
        endpointId: endpoint.id,
        workspaceId,
        event,
        status: "FAILED",
        durationMs: 0,
        requestPayload: toJsonValue(payloadObj),
        errorMessage: `SSRF 安全拦截：${urlCheck.error}`,
      },
      include: {
        endpoint: { select: { id: true, name: true, url: true } },
      },
    });
    return {
      delivery: serializeWebhookDelivery(failed),
      signaturePreview: signature,
      timestamp,
    };
  }

  const timeoutMs = getWebhookTimeoutMs(5000);
  const started = Date.now();
  let status: WebhookDeliveryStatus = "FAILED";
  let statusCode: number | null = null;
  let responseSnippet: string | null = null;
  let errorMessage: string | null = null;

  try {
    const res = await fetch(urlCheck.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "OrbitPlan-Webhook/1.0",
        "X-OrbitPlan-Event": event,
        "X-OrbitPlan-Timestamp": timestamp,
        "X-OrbitPlan-Signature": signature,
      },
      body: payloadJson,
      signal: AbortSignal.timeout(timeoutMs),
    });
    statusCode = res.status;
    const text = await res.text().catch(() => "");
    responseSnippet = text ? text.slice(0, 500) : null;
    if (res.ok) {
      status = "SUCCESS";
    } else {
      errorMessage = `目标服务返回 HTTP ${res.status}`;
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message.slice(0, 300) : "Webhook 请求超时或网络失败";
  }

  const durationMs = Date.now() - started;
  const [created] = await prisma.$transaction([
    prisma.webhookDelivery.create({
      data: {
        endpointId: endpoint.id,
        workspaceId,
        event,
        status,
        statusCode,
        durationMs,
        requestPayload: toJsonValue(payloadObj),
        responseSnippet,
        errorMessage,
      },
      include: {
        endpoint: { select: { id: true, name: true, url: true } },
      },
    }),
    prisma.webhookEndpoint.update({
      where: { id: endpoint.id },
      data: {
        lastTriggeredAt: new Date(),
        lastStatusCode: statusCode,
      },
    }),
  ]);

  return {
    delivery: serializeWebhookDelivery(created),
    signaturePreview: signature,
    timestamp,
  };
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
