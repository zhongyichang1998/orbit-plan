import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageWorkspace } from "@/lib/permissions";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { acquireAdvisoryLock } from "@/lib/db-lock";

class MemberGuardError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export const dynamic = "force-dynamic";

const updateMemberSchema = z.object({
  role: z.enum(["OWNER", "ADMIN", "PMO", "PROJECT_MANAGER", "MEMBER", "VIEWER"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string; memberId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { workspaceId, memberId } = await context.params;
  const selfMembership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: auth.user.id } },
  });

  if (!selfMembership) {
    return NextResponse.json({ error: "无权访问该工作空间" }, { status: 403 });
  }
  if (!canManageWorkspace(selfMembership.role)) {
    return NextResponse.json({ error: "仅管理员或所有者可修改成员角色" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = updateMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const target = await prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });
    if (!target) {
      return NextResponse.json({ error: "未找到该成员" }, { status: 404 });
    }

    if ((target.role === "OWNER" || parsed.data.role === "OWNER") && selfMembership.role !== "OWNER") {
      return NextResponse.json({ error: "仅所有者可调整 OWNER 角色" }, { status: 403 });
    }

    const touchesOwner = target.role === "OWNER" || parsed.data.role === "OWNER";
    const updateData = {
      where: { id: memberId },
      data: { role: parsed.data.role },
      include: {
        user: { select: { id: true, name: true, email: true, avatarUrl: true } },
      },
    };
    const updated = touchesOwner
      ? await prisma.$transaction(async (tx) => {
          await acquireAdvisoryLock(tx, `ws_owners:${workspaceId}`);
          if (target.role === "OWNER" && parsed.data.role !== "OWNER") {
            const ownerCount = await tx.workspaceMember.count({
              where: { workspaceId, role: "OWNER" },
            });
            if (ownerCount <= 1) {
              throw new MemberGuardError(400, "工作空间至少需要保留一名所有者");
            }
          }
          return tx.workspaceMember.update(updateData);
        })
      : await prisma.workspaceMember.update(updateData);

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "MEMBER_ROLE_UPDATED",
        entityType: "MEMBER",
        entityId: updated.userId,
        entityLabel: updated.user.email,
        summary: `将成员 ${updated.user.name} 角色从 ${target.role} 变更为 ${updated.role}`,
        metadata: { email: updated.user.email, previousRole: target.role, nextRole: updated.role },
        ...getRequestAuditMeta(req),
      },
      notification: {
        recipientIds: [updated.userId],
        type: "MEMBER_CHANGED",
        title: `你的工作空间权限已调整为 ${updated.role}`,
        body: `操作人：${auth.user.name}（原角色：${target.role}）`,
        linkUrl: "/settings",
        entityType: "MEMBER",
        entityId: updated.id,
      },
      webhook: {
        event: "member.changed",
        data: {
          action: "ROLE_UPDATED",
          userId: updated.userId,
          email: updated.user.email,
          previousRole: target.role,
          role: updated.role,
        },
      },
    });

    return NextResponse.json({
      member: {
        id: updated.id,
        workspaceId: updated.workspaceId,
        userId: updated.userId,
        role: updated.role,
        joinedAt: updated.joinedAt.toISOString(),
        user: updated.user,
      },
    });
  } catch (error) {
    if (error instanceof MemberGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Update member role error:", error);
    return NextResponse.json({ error: "更新角色失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string; memberId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { workspaceId, memberId } = await context.params;
  const selfMembership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: auth.user.id } },
  });

  if (!selfMembership) {
    return NextResponse.json({ error: "无权访问该工作空间" }, { status: 403 });
  }
  if (!canManageWorkspace(selfMembership.role)) {
    return NextResponse.json({ error: "仅管理员或所有者可移除成员" }, { status: 403 });
  }

  try {
    const target = await prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
      include: { user: { select: { email: true, name: true } } },
    });
    if (!target) {
      return NextResponse.json({ error: "未找到该成员" }, { status: 404 });
    }

    if (target.role === "OWNER") {
      if (selfMembership.role !== "OWNER") {
        return NextResponse.json({ error: "仅所有者可移除 OWNER 成员" }, { status: 403 });
      }
      await prisma.$transaction(async (tx) => {
        await acquireAdvisoryLock(tx, `ws_owners:${workspaceId}`);
        const ownerCount = await tx.workspaceMember.count({
          where: { workspaceId, role: "OWNER" },
        });
        if (ownerCount <= 1) {
          throw new MemberGuardError(400, "无法移除工作空间最后一名所有者");
        }
        await tx.workspaceMember.delete({ where: { id: memberId } });
      });
    } else {
      await prisma.workspaceMember.delete({ where: { id: memberId } });
    }

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "MEMBER_REMOVED",
        entityType: "MEMBER",
        entityId: target.userId,
        entityLabel: target.user.email,
        summary: `将成员 ${target.user.name}（${target.user.email}）移出工作空间`,
        metadata: { email: target.user.email, role: target.role },
        ...getRequestAuditMeta(req),
      },
      webhook: {
        event: "member.changed",
        data: {
          action: "REMOVED",
          userId: target.userId,
          email: target.user.email,
          role: target.role,
        },
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof MemberGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Delete member error:", error);
    return NextResponse.json({ error: "移除成员失败" }, { status: 500 });
  }
}
