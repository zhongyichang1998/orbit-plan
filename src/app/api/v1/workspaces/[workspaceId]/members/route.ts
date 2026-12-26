import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageWorkspace } from "@/lib/permissions";
import { hashPassword } from "@/lib/password";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

const addMemberSchema = z.object({
  email: z.string().trim().email("请输入有效的邮箱地址").max(120),
  name: z.string().trim().min(1).max(60).optional(),
  password: z.string().min(8, "初始密码至少 8 位").max(128).optional(),
  role: z.enum(["OWNER", "ADMIN", "PMO", "PROJECT_MANAGER", "MEMBER", "VIEWER"]).default("MEMBER"),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { workspaceId } = await context.params;
  const selfMembership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId: auth.user.id },
    },
  });

  if (!selfMembership) {
    return NextResponse.json({ error: "无权访问该工作空间" }, { status: 403 });
  }

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    include: {
      user: {
        select: { id: true, name: true, email: true, avatarUrl: true },
      },
    },
    orderBy: { joinedAt: "asc" },
  });

  return NextResponse.json({
    members: members.map((m) => ({
      id: m.id,
      workspaceId: m.workspaceId,
      userId: m.userId,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
      user: m.user,
    })),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { workspaceId } = await context.params;
  const selfMembership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId: auth.user.id },
    },
    include: { workspace: true },
  });

  if (!selfMembership) {
    return NextResponse.json({ error: "无权访问该工作空间" }, { status: 403 });
  }
  if (!canManageWorkspace(selfMembership.role)) {
    return NextResponse.json({ error: "仅管理员或所有者可添加成员" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = addMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (parsed.data.role === "OWNER" && selfMembership.role !== "OWNER") {
      return NextResponse.json({ error: "仅所有者可授予 OWNER 角色" }, { status: 403 });
    }

    const email = parsed.data.email.toLowerCase();
    let user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      const displayName = parsed.data.name?.trim() || email.split("@")[0] || "新成员";
      const tempPassword = parsed.data.password || "Orbit1234!";
      user = await prisma.user.create({
        data: {
          email,
          name: displayName,
          passwordHash: hashPassword(tempPassword),
          locale: "zh-CN",
          mustChangePassword: true,
        },
      });
    }

    const existingMember = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId, userId: user.id },
      },
    });

    if (existingMember) {
      return NextResponse.json({ error: "该用户已在当前工作空间中" }, { status: 409 });
    }

    const created = await prisma.workspaceMember.create({
      data: {
        workspaceId,
        userId: user.id,
        role: parsed.data.role,
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
      },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "MEMBER_ADDED",
        entityType: "MEMBER",
        entityId: created.userId,
        entityLabel: created.user.email,
        summary: `添加成员 ${created.user.name}（${created.user.email}）加入空间，角色：${created.role}`,
        metadata: { role: created.role, email: created.user.email },
        ...getRequestAuditMeta(req),
      },
      notification: {
        recipientIds: [created.userId],
        type: "MEMBER_CHANGED",
        title: `你已加入工作空间「${selfMembership.workspace.name}」`,
        body: `分配角色：${created.role}，可点击空间切换器进入协作。`,
        linkUrl: "/dashboard",
        entityType: "MEMBER",
        entityId: created.id,
      },
      webhook: {
        event: "member.changed",
        data: {
          action: "ADDED",
          userId: created.userId,
          email: created.user.email,
          name: created.user.name,
          role: created.role,
        },
      },
    });

    return NextResponse.json(
      {
        member: {
          id: created.id,
          workspaceId: created.workspaceId,
          userId: created.userId,
          role: created.role,
          joinedAt: created.joinedAt.toISOString(),
          user: created.user,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Add member error:", error);
    return NextResponse.json({ error: "添加成员失败" }, { status: 500 });
  }
}
