import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { getRequestAuditMeta, recordAuditLog } from "@/lib/governance";
import { serializeWebhookEndpoint } from "@/lib/serializers";
import { generateWebhookSecret, validateWebhookUrl } from "@/lib/webhook";

export const dynamic = "force-dynamic";

const updateWebhookSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  url: z.string().trim().min(1).max(500).optional(),
  events: z.array(z.string().trim().min(1).max(60)).min(1).max(20).optional(),
  active: z.boolean().optional(),
  description: z.string().trim().max(300).nullable().optional(),
  rotateSecret: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ endpointId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManageWorkspace) {
    return NextResponse.json(
      { error: "仅管理员或所有者可修改 Webhook 配置" },
      { status: 403 }
    );
  }

  const { endpointId } = await context.params;
  const existing = await prisma.webhookEndpoint.findFirst({
    where: { id: endpointId, workspaceId: auth.activeWorkspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Webhook 端点不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    let nextUrl = existing.url;
    if (parsed.data.url !== undefined) {
      const allowLocal = process.env.ALLOW_LOCAL_WEBHOOKS === "1";
      const urlCheck = validateWebhookUrl(parsed.data.url, { allowLocal });
      if (!urlCheck.ok) {
        return NextResponse.json({ error: urlCheck.error }, { status: 400 });
      }
      nextUrl = urlCheck.url;
    }

    const rotatedSecret = parsed.data.rotateSecret ? generateWebhookSecret() : undefined;

    const updated = await prisma.webhookEndpoint.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.url !== undefined ? { url: nextUrl } : {}),
        ...(parsed.data.events !== undefined ? { events: [...new Set(parsed.data.events)] } : {}),
        ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(rotatedSecret ? { secret: rotatedSecret } : {}),
      },
      include: { createdBy: { select: { id: true, name: true, email: true } } },
    });

    const reqMeta = getRequestAuditMeta(req);
    await recordAuditLog({
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "WEBHOOK_UPDATED",
      entityType: "WEBHOOK",
      entityId: updated.id,
      entityLabel: updated.name,
      summary: rotatedSecret
        ? `轮换 Webhook 端点「${updated.name}」签名密钥`
        : `更新 Webhook 端点「${updated.name}」配置（${updated.active ? "已启用" : "已停用"}）`,
      metadata: {
        active: updated.active,
        rotateSecret: Boolean(rotatedSecret),
        events: updated.events,
      },
      ...reqMeta,
    });

    return NextResponse.json({
      endpoint: serializeWebhookEndpoint(updated),
      ...(rotatedSecret ? { plainSecret: rotatedSecret } : {}),
    });
  } catch (error) {
    console.error("Update webhook error:", error);
    return NextResponse.json({ error: "更新 Webhook 失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ endpointId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManageWorkspace) {
    return NextResponse.json(
      { error: "仅管理员或所有者可删除 Webhook 端点" },
      { status: 403 }
    );
  }

  const { endpointId } = await context.params;
  const existing = await prisma.webhookEndpoint.findFirst({
    where: { id: endpointId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, name: true, url: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Webhook 端点不存在" }, { status: 404 });
  }

  await prisma.webhookEndpoint.delete({ where: { id: existing.id } });

  const reqMeta = getRequestAuditMeta(req);
  await recordAuditLog({
    workspaceId: auth.activeWorkspace.id,
    actorId: auth.user.id,
    action: "WEBHOOK_DELETED",
    entityType: "WEBHOOK",
    entityId: existing.id,
    entityLabel: existing.name,
    summary: `删除 Webhook 端点「${existing.name}」`,
    metadata: { url: existing.url },
    ...reqMeta,
  });

  return NextResponse.json({ ok: true });
}
