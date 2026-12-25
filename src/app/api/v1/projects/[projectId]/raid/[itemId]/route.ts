import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeRaidItem } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateRaidSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["OPEN", "IN_PROGRESS", "MITIGATED", "RESOLVED", "CLOSED"]).optional(),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  probability: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).nullable().optional(),
  mitigationPlan: z.string().trim().max(2000).nullable().optional(),
  ownerId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; itemId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权更新 RAID 记录" }, { status: 403 });
  }

  const { projectId, itemId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.raidItem.findFirst({
    where: { id: itemId, projectId },
  });
  if (!existing) {
    return NextResponse.json({ error: "RAID 记录不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateRaidSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const updated = await prisma.raidItem.update({
      where: { id: itemId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.severity !== undefined ? { severity: parsed.data.severity } : {}),
        ...(parsed.data.probability !== undefined ? { probability: parsed.data.probability } : {}),
        ...(parsed.data.mitigationPlan !== undefined
          ? { mitigationPlan: parsed.data.mitigationPlan }
          : {}),
        ...(parsed.data.ownerId !== undefined ? { ownerId: parsed.data.ownerId } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
      },
      include: { owner: { select: { id: true, name: true, email: true } } },
    });

    return NextResponse.json({ item: serializeRaidItem(updated) });
  } catch (error) {
    console.error("Update RAID item error:", error);
    return NextResponse.json({ error: "更新 RAID 记录失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; itemId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, itemId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.raidItem.findFirst({
    where: { id: itemId, projectId },
    select: { id: true, ownerId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "RAID 记录不存在" }, { status: 404 });
  }

  if (!auth.permissions.canCreateProject && existing.ownerId !== auth.user.id) {
    return NextResponse.json({ error: "仅项目经理及以上或记录负责人可删除" }, { status: 403 });
  }

  await prisma.raidItem.delete({ where: { id: itemId } });
  return NextResponse.json({ ok: true });
}
