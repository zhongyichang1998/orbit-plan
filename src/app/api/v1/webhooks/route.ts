import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { getRequestAuditMeta, recordAuditLog } from "@/lib/governance";
import { serializeWebhookDelivery, serializeWebhookEndpoint } from "@/lib/serializers";
import {
  WEBHOOK_EVENT_CATALOG,
  generateWebhookSecret,
  validateWebhookUrl,
} from "@/lib/webhook";

export const dynamic = "force-dynamic";

const createWebhookSchema = z.object({
  name: z.string().trim().min(1, "请输入 Webhook 名称").max(100),
  url: z.string().trim().min(1, "请输入回调 URL").max(500),
  events: z.array(z.string().trim().min(1).max(60)).min(1, "请至少订阅一个事件").max(20),
  active: z.boolean().optional().default(true),
  description: z.string().trim().max(300).nullable().optional(),
  secret: z.string().trim().min(12, "自定义密钥至少 12 位").max(128).optional(),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManageWorkspace) {
    return NextResponse.json(
      { error: "仅管理员或所有者可管理 Webhook 集成" },
      { status: 403 }
    );
  }

  const workspaceId = auth.activeWorkspace.id;
  const [endpoints, deliveries] = await Promise.all([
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
  ]);

  return NextResponse.json({
    endpoints: endpoints.map(serializeWebhookEndpoint),
    recentDeliveries: deliveries.map(serializeWebhookDelivery),
    eventCatalog: WEBHOOK_EVENT_CATALOG,
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManageWorkspace) {
    return NextResponse.json(
      { error: "仅管理员或所有者可创建 Webhook 端点" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const allowLocal = process.env.ALLOW_LOCAL_WEBHOOKS === "1";
    const urlCheck = validateWebhookUrl(parsed.data.url, { allowLocal });
    if (!urlCheck.ok) {
      return NextResponse.json({ error: urlCheck.error }, { status: 400 });
    }

    const plainSecret = parsed.data.secret || generateWebhookSecret();
    const created = await prisma.webhookEndpoint.create({
      data: {
        workspaceId: auth.activeWorkspace.id,
        name: parsed.data.name,
        url: urlCheck.url,
        secret: plainSecret,
        events: [...new Set(parsed.data.events)],
        active: parsed.data.active,
        description: parsed.data.description ?? null,
        createdById: auth.user.id,
      },
      include: { createdBy: { select: { id: true, name: true, email: true } } },
    });

    const reqMeta = getRequestAuditMeta(req);
    await recordAuditLog({
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "WEBHOOK_CREATED",
      entityType: "WEBHOOK",
      entityId: created.id,
      entityLabel: created.name,
      summary: `创建 Webhook 端点「${created.name}」（订阅 ${created.events.length} 类事件）`,
      metadata: { url: created.url, events: created.events, active: created.active },
      ...reqMeta,
    });

    return NextResponse.json(
      {
        endpoint: serializeWebhookEndpoint(created),
        plainSecret,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create webhook error:", error);
    return NextResponse.json({ error: "创建 Webhook 失败" }, { status: 500 });
  }
}
