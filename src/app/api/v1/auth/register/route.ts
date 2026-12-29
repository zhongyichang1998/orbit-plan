import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { createSession, setSessionCookie, slugifyWorkspaceName } from "@/lib/auth";
import { checkRateLimitShared, extractClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  name: z.string().trim().min(1, "请输入姓名").max(60),
  email: z.string().trim().email("请输入有效的邮箱地址").max(120),
  password: z.string().min(8, "密码至少需要 8 位").max(128),
});

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const rate = await checkRateLimitShared(`register:${clientIp}`, {
      limit: 15,
      windowMs: 10 * 60 * 1000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `注册请求过于频繁，请 ${rate.retryAfterSeconds} 秒后再试` },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "该邮箱已被注册，请直接登录" }, { status: 409 });
    }

    const passwordHash = hashPassword(parsed.data.password);

    const { user, workspace } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          name: parsed.data.name,
          passwordHash,
          locale: "zh-CN",
        },
      });

      const personalWs = await tx.workspace.create({
        data: {
          name: `${parsed.data.name}的个人空间`,
          slug: slugifyWorkspaceName(`${parsed.data.name}-personal`),
          type: "PERSONAL",
          description: "用于个人日常待办、周计划与轻量化目标管理。",
        },
      });

      await tx.workspaceMember.create({
        data: {
          workspaceId: personalWs.id,
          userId: createdUser.id,
          role: "OWNER",
        },
      });

      return { user: createdUser, workspace: personalWs };
    });

    const { token, expiresAt } = await createSession(user.id, workspace.id);
    await setSessionCookie(token, expiresAt);

    return NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          locale: user.locale,
        },
        activeWorkspaceId: workspace.id,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Register error:", error);
    return NextResponse.json({ error: "注册失败，请稍后重试" }, { status: 500 });
  }
}
