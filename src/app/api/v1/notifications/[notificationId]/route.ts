import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeNotification } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  read: z.boolean(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ notificationId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { notificationId } = await context.params;
  const existing = await prisma.notification.findFirst({
    where: {
      id: notificationId,
      workspaceId: auth.activeWorkspace.id,
      recipientId: auth.user.id,
    },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "通知不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: parsed.data.read ? new Date() : null },
      include: { actor: { select: { id: true, name: true, email: true } } },
    });

    const unreadCount = await prisma.notification.count({
      where: {
        workspaceId: auth.activeWorkspace.id,
        recipientId: auth.user.id,
        readAt: null,
      },
    });

    return NextResponse.json({
      notification: serializeNotification(updated),
      unreadCount,
    });
  } catch (error) {
    console.error("Update notification error:", error);
    return NextResponse.json({ error: "更新通知失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ notificationId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { notificationId } = await context.params;
  const existing = await prisma.notification.findFirst({
    where: {
      id: notificationId,
      workspaceId: auth.activeWorkspace.id,
      recipientId: auth.user.id,
    },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "通知不存在或无权访问" }, { status: 404 });
  }

  await prisma.notification.delete({ where: { id: existing.id } });
  const unreadCount = await prisma.notification.count({
    where: {
      workspaceId: auth.activeWorkspace.id,
      recipientId: auth.user.id,
      readAt: null,
    },
  });

  return NextResponse.json({ ok: true, unreadCount });
}
