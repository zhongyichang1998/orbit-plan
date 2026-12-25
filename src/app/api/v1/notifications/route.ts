import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeNotification } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const batchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("MARK_ALL_READ") }),
  z.object({
    action: z.literal("MARK_READ"),
    ids: z.array(z.string().min(1)).min(1).max(100),
  }),
]);

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const filter = req.nextUrl.searchParams.get("filter") === "unread" ? "unread" : "all";
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(req.nextUrl.searchParams.get("limit") ?? "30", 10) || 30)
  );

  const baseWhere = {
    workspaceId: auth.activeWorkspace.id,
    recipientId: auth.user.id,
  };

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: filter === "unread" ? { ...baseWhere, readAt: null } : baseWhere,
      include: {
        actor: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      take: limit,
    }),
    prisma.notification.count({ where: { ...baseWhere, readAt: null } }),
  ]);

  return NextResponse.json({
    notifications: notifications.map(serializeNotification),
    unreadCount,
  });
}

export async function PATCH(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  try {
    const body = await req.json();
    const parsed = batchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const baseWhere = {
      workspaceId: auth.activeWorkspace.id,
      recipientId: auth.user.id,
    };

    const now = new Date();
    if (parsed.data.action === "MARK_ALL_READ") {
      await prisma.notification.updateMany({
        where: { ...baseWhere, readAt: null },
        data: { readAt: now },
      });
    } else {
      await prisma.notification.updateMany({
        where: { ...baseWhere, id: { in: parsed.data.ids }, readAt: null },
        data: { readAt: now },
      });
    }

    const unreadCount = await prisma.notification.count({
      where: { ...baseWhere, readAt: null },
    });

    return NextResponse.json({ ok: true, unreadCount });
  } catch (error) {
    console.error("Batch update notifications error:", error);
    return NextResponse.json({ error: "更新通知状态失败" }, { status: 500 });
  }
}
