import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ holidayId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio && !auth.permissions.canManageWorkspace) {
    return NextResponse.json(
      { error: "仅 PMO 或空间管理员可删除企业节假日" },
      { status: 403 }
    );
  }

  const workspaceId = auth.activeWorkspace.id;
  const { holidayId } = await context.params;
  const existing = await prisma.workspaceHoliday.findFirst({
    where: { id: holidayId, workspaceId },
  });
  if (!existing) {
    return NextResponse.json({ error: "日历记录不存在" }, { status: 404 });
  }

  await prisma.workspaceHoliday.delete({ where: { id: holidayId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId,
      actorId: auth.user.id,
      action: "CALENDAR_UPDATED",
      entityType: "WORKSPACE",
      entityId: existing.id,
      entityLabel: existing.date.toISOString().slice(0, 10),
      summary: `移除企业工作日历记录：${existing.date.toISOString().slice(0, 10)} ${existing.name}`,
      metadata: {
        removed: true,
        date: existing.date.toISOString().slice(0, 10),
        name: existing.name,
      },
      ...getRequestAuditMeta(req),
    },
  });

  return NextResponse.json({ ok: true });
}
