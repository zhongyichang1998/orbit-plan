import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializePersonalTodo } from "@/lib/serializers";
import { PERSONAL_TODO_INCLUDE } from "@/lib/personal-todo";

export const dynamic = "force-dynamic";

const updateTodoSchema = z.object({
  title: z.string().trim().min(1, "待办内容不能为空").max(200).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  completed: z.boolean().optional(),
  isMyDay: z.boolean().optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional(),
  dueDate: z.string().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
  projectId: z.string().nullable().optional(),
  linkedTaskId: z.string().nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ todoId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { todoId } = await context.params;
  const existing = await prisma.personalTodo.findFirst({
    where: {
      id: todoId,
      workspaceId: auth.activeWorkspace.id,
      userId: auth.user.id,
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "未找到该待办" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateTodoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (parsed.data.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: parsed.data.projectId, workspaceId: auth.activeWorkspace.id },
        select: { id: true },
      });
      if (!project) {
        return NextResponse.json({ error: "关联项目不存在" }, { status: 400 });
      }
    }

    let linkedTaskId = parsed.data.linkedTaskId;
    let projectId = parsed.data.projectId;
    if (parsed.data.linkedTaskId) {
      const linkedTask = await prisma.wbsTask.findFirst({
        where: {
          id: parsed.data.linkedTaskId,
          project: { workspaceId: auth.activeWorkspace.id },
        },
        select: { id: true, projectId: true },
      });
      if (!linkedTask) {
        return NextResponse.json({ error: "关联任务不存在或无权访问" }, { status: 400 });
      }
      if (projectId && projectId !== linkedTask.projectId) {
        return NextResponse.json({ error: "关联任务不属于所选项目" }, { status: 400 });
      }
      projectId = linkedTask.projectId;
    } else if (
      parsed.data.linkedTaskId === undefined &&
      parsed.data.projectId !== undefined &&
      parsed.data.projectId !== existing.projectId
    ) {
      linkedTaskId = null;
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const updated = await prisma.personalTodo.update({
      where: { id: todoId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
        ...(parsed.data.completed !== undefined
          ? {
              completed: parsed.data.completed,
              completedAt: parsed.data.completed ? new Date() : null,
            }
          : {}),
        ...(parsed.data.isMyDay !== undefined ? { isMyDay: parsed.data.isMyDay } : {}),
        ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(parsed.data.tags !== undefined ? { tags: parsed.data.tags } : {}),
        ...(projectId !== undefined ? { projectId } : {}),
        ...(linkedTaskId !== undefined
          ? { linkedTaskId }
          : {}),
      },
      include: PERSONAL_TODO_INCLUDE,
    });

    return NextResponse.json({ todo: serializePersonalTodo(updated) });
  } catch (error) {
    console.error("Update personal todo error:", error);
    return NextResponse.json({ error: "更新待办失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ todoId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { todoId } = await context.params;
  const existing = await prisma.personalTodo.findFirst({
    where: {
      id: todoId,
      workspaceId: auth.activeWorkspace.id,
      userId: auth.user.id,
    },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "未找到该待办" }, { status: 404 });
  }

  await prisma.personalTodo.delete({ where: { id: todoId } });
  return NextResponse.json({ ok: true });
}
