import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createSession, setSessionCookie } from "@/lib/auth";
import { checkRateLimitShared, extractClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email("请输入有效的邮箱地址"),
  password: z.string().min(1, "请输入密码"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const clientIp = extractClientIp(req);
    const rate = await checkRateLimitShared(`login:${clientIp}:${email}`, {
      limit: 30,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `登录尝试过于频繁，请 ${rate.retryAfterSeconds} 秒后再试` },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          include: { workspace: true },
          orderBy: { joinedAt: "asc" },
        },
      },
    });

    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json({ error: "邮箱或密码不正确" }, { status: 401 });
    }

    const defaultWorkspace =
      user.memberships.find((m) => m.workspace.type === "PERSONAL")?.workspace ??
      user.memberships[0]?.workspace;

    const { token, expiresAt } = await createSession(user.id, defaultWorkspace?.id ?? null);
    await setSessionCookie(token, expiresAt);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        locale: user.locale,
        mustChangePassword: user.mustChangePassword,
      },
      activeWorkspaceId: defaultWorkspace?.id ?? null,
      activeWorkspaceType: defaultWorkspace?.type ?? "PERSONAL",
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "登录失败，请稍后重试" }, { status: 500 });
  }
}
