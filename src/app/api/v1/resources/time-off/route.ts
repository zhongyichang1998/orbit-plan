import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { serializeUserTimeOff } from "@/lib/serializers";
import { toUtcDay } from "@/lib/work-calendar";

export const dynamic = "force-dynamic";

const createTimeOffSchema = z.object({
  userId: z.string().min(1).optional(),
  startDate: z.string().min(1, "请选择开始日期"),
  endDate: z.string().min(1, "请选择结束日期"),
  reason: z.string().trim().max(120).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const userId = req.nextUrl.searchParams.get("userId");
  const timeOffs = await prisma.userTimeOff.findMany({
    where: {
      workspaceId: auth.activeWorkspace.id,
      ...(userId ? { userId } : {}),
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({
    timeOffs: timeOffs.map(serializeUserTimeOff),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "只读角色无权登记休假" }, { status: 403 });
  }

  const workspaceId = auth.activeWorkspace.id;

  try {
    const body = await req.json();
    const parsed = createTimeOffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const targetUserId = parsed.data.userId || auth.user.id;
    if (targetUserId !== auth.user.id && !auth.permissions.canManagePortfolio) {
      return NextResponse.json(
        { error: "仅 PMO 及以上角色可代其他成员登记休假" },
        { status: 403 }
      );
    }

    const startDate = toUtcDay(parsed.data.startDate);
    const endDate = toUtcDay(parsed.data.endDate);
    if (!startDate || !endDate) {
      return NextResponse.json({ error: "日期格式不正确" }, { status: 400 });
    }
    if (endDate.getTime() < startDate.getTime()) {
      return NextResponse.json({ error: "结束日期不能早于开始日期" }, { status: 400 });
    }

    const member = await prisma.workspaceMember.findFirst({
      where: { workspaceId, userId: targetUserId },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    if (!member) {
      return NextResponse.json({ error: "成员不存在或不属于当前空间" }, { status: 404 });
    }

    const created = await prisma.userTimeOff.create({
      data: {
        workspaceId,
        userId: targetUserId,
        startDate,
        endDate,
        reason: parsed.data.reason || null,
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "CALENDAR_UPDATED",
        entityType: "RESOURCE",
        entityId: created.id,
        entityLabel: member.user.name,
        summary: `登记个人休假：${member.user.name} ${startDate.toISOString().slice(0, 10)} ~ ${endDate.toISOString().slice(0, 10)}${created.reason ? `（${created.reason}）` : ""}`,
        metadata: {
          userId: targetUserId,
          startDate: startDate.toISOString().slice(0, 10),
          endDate: endDate.toISOString().slice(0, 10),
          reason: created.reason,
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json(
      { timeOff: serializeUserTimeOff(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create user time-off error:", error);
    return NextResponse.json({ error: "登记个人休假失败" }, { status: 500 });
  }
}
