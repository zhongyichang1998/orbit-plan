import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ timeOffId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "只读角色无权删除休假记录" }, { status: 403 });
  }

  const workspaceId = auth.activeWorkspace.id;
  const { timeOffId } = await context.params;
  const existing = await prisma.userTimeOff.findFirst({
    where: { id: timeOffId, workspaceId },
    include: { user: { select: { name: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "休假记录不存在" }, { status: 404 });
  }

  if (existing.userId !== auth.user.id && !auth.permissions.canManagePortfolio) {
    return NextResponse.json(
      { error: "仅本人或 PMO 及以上角色可删除该休假记录" },
      { status: 403 }
    );
  }

  await prisma.userTimeOff.delete({ where: { id: timeOffId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId,
      actorId: auth.user.id,
      action: "CALENDAR_UPDATED",
      entityType: "RESOURCE",
      entityId: existing.id,
      entityLabel: existing.user.name,
      summary: `移除个人休假记录：${existing.user.name} ${existing.startDate.toISOString().slice(0, 10)} ~ ${existing.endDate.toISOString().slice(0, 10)}`,
      metadata: {
        removed: true,
        userId: existing.userId,
        startDate: existing.startDate.toISOString().slice(0, 10),
        endDate: existing.endDate.toISOString().slice(0, 10),
      },
      ...getRequestAuditMeta(req),
    },
  });

  return NextResponse.json({ ok: true });
}
