import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import {
  deliverWebhookTest,
  getRequestAuditMeta,
  recordAuditLog,
} from "@/lib/governance";

export const dynamic = "force-dynamic";

const testSchema = z.object({
  dryRun: z.boolean().optional().default(true),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ endpointId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManageWorkspace) {
    return NextResponse.json(
      { error: "仅管理员或所有者可测试 Webhook 端点" },
      { status: 403 }
    );
  }

  const { endpointId } = await context.params;
  const endpoint = await prisma.webhookEndpoint.findFirst({
    where: { id: endpointId, workspaceId: auth.activeWorkspace.id },
  });
  if (!endpoint) {
    return NextResponse.json({ error: "Webhook 端点不存在" }, { status: 404 });
  }

  try {
    const rawBody = await req.json().catch(() => ({}));
    const parsed = testSchema.safeParse(rawBody);
    const dryRun = parsed.success ? parsed.data.dryRun : true;

    const result = await deliverWebhookTest(
      endpoint,
      auth.activeWorkspace.id,
      {
        id: auth.user.id,
        name: auth.user.name,
        email: auth.user.email,
      },
      { dryRun }
    );

    const reqMeta = getRequestAuditMeta(req);
    await recordAuditLog({
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "WEBHOOK_TESTED",
      entityType: "WEBHOOK",
      entityId: endpoint.id,
      entityLabel: endpoint.name,
      summary: `${dryRun ? "演练模拟" : "真实推送"}测试 Webhook 端点「${endpoint.name}」（状态：${result.delivery.status}）`,
      metadata: {
        dryRun,
        deliveryStatus: result.delivery.status,
        statusCode: result.delivery.statusCode,
      },
      ...reqMeta,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Test webhook error:", error);
    return NextResponse.json({ error: "测试 Webhook 失败" }, { status: 500 });
  }
}
