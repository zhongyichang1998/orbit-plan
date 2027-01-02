import { Prisma, type WebhookDeliveryStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  matchesWebhookEvent,
  signWebhookPayload,
  validateWebhookUrlWithDns,
} from "@/lib/webhook";
import { serializeWebhookDelivery } from "@/lib/serializers";
import type { WebhookDeliveryDTO } from "@/types/domain";

function toJsonValue(
  value: Record<string, unknown> | null | undefined
): Prisma.InputJsonValue | undefined {
  if (!value) return undefined;
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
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
        // 保存期（POST/PATCH /api/v1/webhooks）仅做静态 URL/IP 校验，兼容 dryRun 与测试占位域名；
        // 真实外发期强制 DNS 校验并禁用重定向（接受 Node 原生 fetch 二次解析的已知边界）。
        const urlCheck = await validateWebhookUrlWithDns(endpoint.url, { allowLocal });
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
            redirect: "error",
            signal: AbortSignal.timeout(timeoutMs),
          });
          statusCode = res.status;
          if (res.ok) {
            const text = await res.text().catch(() => "");
            responseSnippet = text ? text.slice(0, 200) : null;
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
  const urlCheck = await validateWebhookUrlWithDns(endpoint.url, { allowLocal });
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
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    statusCode = res.status;
    if (res.ok) {
      const text = await res.text().catch(() => "");
      responseSnippet = text ? text.slice(0, 200) : null;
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
