import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

const addMemberSchema = z.object({
  userId: z.string().min(1, "请选择成员"),
  role: z.enum(["PM", "MEMBER"]).optional().default("MEMBER"),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const members = await prisma.projectMember.findMany({
    where: { projectId },
    include: {
      user: { select: { id: true, name: true, email: true, avatarUrl: true } },
    },
    orderBy: { joinedAt: "asc" },
  });

  return NextResponse.json({
    members: members.map((m) => ({
      id: m.id,
      projectId: m.projectId,
      userId: m.userId,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
      user: m.user,
    })),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, ownerId: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const canManage =
    auth.permissions.canManagePortfolio ||
    (auth.permissions.canCreateProject && project.ownerId === auth.user.id);
  if (!canManage) {
    return NextResponse.json({ error: "仅项目负责人或 PMO 及以上角色可维护项目成员" }, { status: 403 });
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

    const wsMember = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: auth.activeWorkspace.id,
          userId: parsed.data.userId,
        },
      },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });
    if (!wsMember) {
      return NextResponse.json({ error: "所选用户不是当前空间成员" }, { status: 400 });
    }

    const saved = await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: parsed.data.userId } },
      update: { role: parsed.data.role },
      create: { projectId, userId: parsed.data.userId, role: parsed.data.role },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "MEMBER_ADDED",
        entityType: "PROJECT",
        entityId: project.id,
        entityLabel: project.code,
        summary: `将「${saved.user.name}」加入项目「${project.name}」（角色：${saved.role}）`,
        metadata: { projectId, userId: saved.userId, role: saved.role },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json(
      {
        member: {
          id: saved.id,
          projectId: saved.projectId,
          userId: saved.userId,
          role: saved.role,
          joinedAt: saved.joinedAt.toISOString(),
          user: saved.user,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Add project member error:", error);
    return NextResponse.json({ error: "添加项目成员失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) {
    return NextResponse.json({ error: "缺少 userId 参数" }, { status: 400 });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, ownerId: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const canManage =
    auth.permissions.canManagePortfolio ||
    (auth.permissions.canCreateProject && project.ownerId === auth.user.id);
  if (!canManage) {
    return NextResponse.json({ error: "仅项目负责人或 PMO 及以上角色可移除项目成员" }, { status: 403 });
  }

  if (userId === project.ownerId) {
    return NextResponse.json({ error: "不能移除当前项目负责人，请先变更负责人" }, { status: 400 });
  }

  await prisma.projectMember.deleteMany({
    where: { projectId, userId },
  });

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "MEMBER_REMOVED",
      entityType: "PROJECT",
      entityId: project.id,
      entityLabel: project.code,
      summary: `将成员 (${userId}) 移出项目「${project.name}」`,
      metadata: { projectId, userId },
      ...getRequestAuditMeta(req),
    },
  });

  return NextResponse.json({ ok: true });
}
