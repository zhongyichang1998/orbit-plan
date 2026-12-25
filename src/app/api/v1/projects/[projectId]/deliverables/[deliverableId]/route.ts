import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeDeliverable } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateDeliverableSchema = z.object({
  taskId: z.string().nullable().optional(),
  name: z.string().trim().min(1).max(200).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  version: z.string().trim().min(1).max(24).optional(),
  status: z
    .enum(["NOT_STARTED", "IN_PROGRESS", "SUBMITTED", "APPROVED", "REJECTED"])
    .optional(),
  ownerId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  artifactUrl: z.string().trim().url("请输入有效的 URL 地址").nullable().optional().or(z.literal("")),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; deliverableId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权更新交付物" }, { status: 403 });
  }

  const { projectId, deliverableId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.deliverable.findFirst({
    where: { id: deliverableId, projectId },
  });
  if (!existing) {
    return NextResponse.json({ error: "交付物不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateDeliverableSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (
      (parsed.data.status === "APPROVED" || parsed.data.status === "REJECTED") &&
      !auth.permissions.canCreateProject
    ) {
      return NextResponse.json({ error: "仅项目经理及以上角色可批准或驳回交付物" }, { status: 403 });
    }

    if (parsed.data.taskId) {
      const task = await prisma.wbsTask.findFirst({
        where: { id: parsed.data.taskId, projectId },
        select: { id: true },
      });
      if (!task) {
        return NextResponse.json({ error: "关联 WBS 任务不存在" }, { status: 400 });
      }
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const updated = await prisma.deliverable.update({
      where: { id: deliverableId },
      data: {
        ...(parsed.data.taskId !== undefined ? { taskId: parsed.data.taskId } : {}),
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.version !== undefined ? { version: parsed.data.version } : {}),
        ...(parsed.data.status !== undefined
          ? {
              status: parsed.data.status,
              ...(parsed.data.status === "SUBMITTED" ? { submittedAt: new Date() } : {}),
            }
          : {}),
        ...(parsed.data.ownerId !== undefined ? { ownerId: parsed.data.ownerId } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(parsed.data.artifactUrl !== undefined
          ? { artifactUrl: parsed.data.artifactUrl ? parsed.data.artifactUrl : null }
          : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
      },
      include: {
        task: { select: { id: true, wbsCode: true, title: true } },
        owner: { select: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json({ deliverable: serializeDeliverable(updated) });
  } catch (error) {
    console.error("Update deliverable error:", error);
    return NextResponse.json({ error: "更新交付物失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; deliverableId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权删除交付物" }, { status: 403 });
  }

  const { projectId, deliverableId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.deliverable.findFirst({
    where: { id: deliverableId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "交付物不存在" }, { status: 404 });
  }

  await prisma.deliverable.delete({ where: { id: deliverableId } });
  return NextResponse.json({ ok: true });
}
