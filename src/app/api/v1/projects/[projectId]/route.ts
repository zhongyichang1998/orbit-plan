import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import {
  parseOptionalDate,
  serializeProject,
  serializeWbsTask,
} from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

const updateProjectSchema = z.object({
  name: z.string().trim().min(1, "项目名称不能为空").max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"]).optional(),
  ragStatus: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional(),
  ownerId: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  portfolioId: z.string().nullable().optional(),
  programId: z.string().nullable().optional(),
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
    include: {
      owner: { select: { id: true, name: true, email: true } },
      portfolio: { select: { id: true, code: true, name: true } },
      program: { select: { id: true, code: true, name: true } },
      tasks: {
        include: {
          assignee: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: { joinedAt: "asc" },
  });

  const sortedTasks = [...project.tasks]
    .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
    .map(serializeWbsTask);

  return NextResponse.json({
    project: serializeProject(project),
    tasks: sortedTasks,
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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "当前角色无权修改项目属性" }, { status: 403 });
  }

  const { projectId } = await context.params;
  const existing = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (parsed.data.ownerId) {
      const member = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: auth.activeWorkspace.id,
            userId: parsed.data.ownerId,
          },
        },
        select: { userId: true },
      });
      if (!member) {
        return NextResponse.json({ error: "所选负责人不是当前空间成员" }, { status: 400 });
      }
    }

    let portfolioUpdate: string | null | undefined = parsed.data.portfolioId;
    const programUpdate: string | null | undefined = parsed.data.programId;

    if (programUpdate) {
      const program = await prisma.program.findFirst({
        where: { id: programUpdate, workspaceId: auth.activeWorkspace.id },
        select: { id: true, portfolioId: true },
      });
      if (!program) {
        return NextResponse.json({ error: "所选项目群不存在或不属于当前空间" }, { status: 400 });
      }
      if (portfolioUpdate === undefined && program.portfolioId) {
        portfolioUpdate = program.portfolioId;
      }
    }

    if (portfolioUpdate) {
      const portfolio = await prisma.portfolio.findFirst({
        where: { id: portfolioUpdate, workspaceId: auth.activeWorkspace.id },
        select: { id: true },
      });
      if (!portfolio) {
        return NextResponse.json({ error: "所选项目组合不存在或不属于当前空间" }, { status: 400 });
      }
    }

    const startDate = parseOptionalDate(parsed.data.startDate);
    const endDate = parseOptionalDate(parsed.data.endDate);

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.ragStatus !== undefined ? { ragStatus: parsed.data.ragStatus } : {}),
        ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.ownerId !== undefined ? { ownerId: parsed.data.ownerId } : {}),
        ...(portfolioUpdate !== undefined ? { portfolioId: portfolioUpdate || null } : {}),
        ...(programUpdate !== undefined ? { programId: programUpdate || null } : {}),
        ...(startDate !== undefined ? { startDate } : {}),
        ...(endDate !== undefined ? { endDate } : {}),
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        portfolio: { select: { id: true, code: true, name: true } },
        program: { select: { id: true, code: true, name: true } },
        tasks: { select: { type: true, status: true } },
      },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "PROJECT_UPDATED",
        entityType: "PROJECT",
        entityId: updated.id,
        entityLabel: updated.code,
        summary: `更新项目「${updated.name}」（状态：${updated.status}，健康度：${updated.ragStatus}）`,
        metadata: {
          code: updated.code,
          status: updated.status,
          ragStatus: updated.ragStatus,
          priority: updated.priority,
        },
        ...getRequestAuditMeta(req),
      },
      webhook: {
        event: "project.updated",
        data: {
          projectId: updated.id,
          code: updated.code,
          name: updated.name,
          status: updated.status,
          ragStatus: updated.ragStatus,
        },
      },
    });

    return NextResponse.json({ project: serializeProject(updated) });
  } catch (error) {
    console.error("Update project error:", error);
    return NextResponse.json({ error: "更新项目失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const existing = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, ownerId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const canDelete =
    auth.permissions.canManageWorkspace ||
    (auth.permissions.canCreateProject && existing.ownerId === auth.user.id);

  if (!canDelete) {
    return NextResponse.json({ error: "仅空间管理员或项目负责人可删除项目" }, { status: 403 });
  }

  await prisma.project.delete({ where: { id: projectId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "PROJECT_DELETED",
      entityType: "PROJECT",
      entityId: existing.id,
      entityLabel: existing.code,
      summary: `删除项目「${existing.name}」（${existing.code}）`,
      metadata: { code: existing.code, name: existing.name },
      ...getRequestAuditMeta(req),
    },
    webhook: {
      event: "project.deleted",
      data: {
        projectId: existing.id,
        code: existing.code,
        name: existing.name,
      },
    },
  });

  return NextResponse.json({ ok: true });
}
