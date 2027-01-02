import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { clearSessionCookie, requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { isDemoUserEmail } from "@/lib/demo-accounts";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { sessionId } = await context.params;
  if (
    isDemoUserEmail(auth.user.email) &&
    process.env.ALLOW_DEMO_PASSWORD_CHANGE !== "1" &&
    sessionId !== auth.sessionId
  ) {
    return NextResponse.json({ error: "公开演示账号不支持注销其他访客会话" }, { status: 403 });
  }

  const existing = await prisma.session.findFirst({
    where: {
      id: sessionId,
      userId: auth.user.id,
    },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "会话不存在" }, { status: 404 });
  }

  await prisma.session.delete({ where: { id: sessionId } });

  const isCurrent = sessionId === auth.sessionId;
  if (isCurrent) {
    await clearSessionCookie();
  }

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "SESSION_REVOKED",
      entityType: "USER",
      entityId: sessionId,
      entityLabel: auth.user.email,
      summary: isCurrent ? "主动注销当前登录会话" : "吊销其他设备登录会话",
      metadata: { isCurrent },
      ...getRequestAuditMeta(req),
    },
  });

  return NextResponse.json({ ok: true });
}
