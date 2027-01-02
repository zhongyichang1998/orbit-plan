import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { checkRateLimitShared } from "@/lib/rate-limit";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { isDemoUserEmail } from "@/lib/demo-accounts";

export const dynamic = "force-dynamic";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "请输入当前密码").max(128),
  newPassword: z
    .string()
    .min(8, "新密码长度至少 8 位")
    .max(128, "新密码长度不能超过 128 位")
    .refine((v) => v.trim().length >= 8, "新密码不能为纯空格且至少包含 8 个非空字符"),
  revokeOtherSessions: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (isDemoUserEmail(auth.user.email) && process.env.ALLOW_DEMO_PASSWORD_CHANGE !== "1") {
    return NextResponse.json({ error: "公开演示账号不支持修改密码" }, { status: 403 });
  }

  try {
    const rate = await checkRateLimitShared(`password:${auth.user.id}`, {
      limit: 10,
      windowMs: 10 * 60 * 1000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `修改密码尝试过于频繁，请 ${rate.retryAfterSeconds} 秒后再试` },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: auth.user.id },
      select: { id: true, email: true, passwordHash: true },
    });
    if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return NextResponse.json({ error: "当前密码不正确" }, { status: 401 });
    }

    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return NextResponse.json({ error: "新密码不能与当前密码相同" }, { status: 400 });
    }

    const revokedCount = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.user.id },
        data: {
          passwordHash: hashPassword(parsed.data.newPassword),
          mustChangePassword: false,
        },
      });

      if (parsed.data.revokeOtherSessions) {
        const deleted = await tx.session.deleteMany({
          where: {
            userId: auth.user.id,
            id: { not: auth.sessionId },
          },
        });
        return deleted.count;
      }

      return 0;
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "PASSWORD_CHANGED",
        entityType: "USER",
        entityId: auth.user.id,
        entityLabel: user.email,
        summary: `修改登录密码${revokedCount > 0 ? `并吊销其他 ${revokedCount} 个活跃会话` : ""}`,
        metadata: {
          revokeOtherSessions: parsed.data.revokeOtherSessions,
          revokedCount,
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json({ ok: true, revokedCount });
  } catch (error) {
    console.error("Change password error:", error);
    return NextResponse.json({ error: "修改密码失败，请稍后重试" }, { status: 500 });
  }
}
