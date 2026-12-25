import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeBaseline } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateBaselineSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; baselineId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可管理基线" }, { status: 403 });
  }

  const { projectId, baselineId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.projectBaseline.findFirst({
    where: { id: baselineId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "基线不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateBaselineSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.data.isActive === true) {
        await tx.projectBaseline.updateMany({
          where: { projectId },
          data: { isActive: false },
        });
      }
      return tx.projectBaseline.update({
        where: { id: baselineId },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
          ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        },
        include: {
          createdBy: { select: { id: true, name: true, email: true } },
          snapshots: true,
        },
      });
    });

    return NextResponse.json({ baseline: serializeBaseline(updated) });
  } catch (error) {
    console.error("Update baseline error:", error);
    return NextResponse.json({ error: "更新基线失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; baselineId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可删除基线" }, { status: 403 });
  }

  const { projectId, baselineId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.projectBaseline.findFirst({
    where: { id: baselineId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "基线不存在" }, { status: 404 });
  }

  await prisma.projectBaseline.delete({ where: { id: baselineId } });
  return NextResponse.json({ ok: true });
}
