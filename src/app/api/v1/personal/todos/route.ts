import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { endOfDay, startOfDay } from "date-fns";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializePersonalTodo } from "@/lib/serializers";
import { PERSONAL_TODO_INCLUDE } from "@/lib/personal-todo";

export const dynamic = "force-dynamic";

const createTodoSchema = z.object({
  title: z.string().trim().min(1, "请输入待办内容").max(200),
  notes: z.string().trim().max(2000).nullable().optional(),
  isMyDay: z.boolean().optional().default(false),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional().default("MEDIUM"),
  dueDate: z.string().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(8).optional().default([]),
  projectId: z.string().nullable().optional(),
  linkedTaskId: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { searchParams } = req.nextUrl;
  const view = searchParams.get("view") ?? "all";
  const completedParam = searchParams.get("completed");
  const priority = searchParams.get("priority");
  const tag = searchParams.get("tag");
  const search = searchParams.get("search")?.trim();
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const where: Prisma.PersonalTodoWhereInput = {
    workspaceId: auth.activeWorkspace.id,
    userId: auth.user.id,
  };

  if (view === "my-day") {
    const todayEnd = endOfDay(new Date());
    where.OR = [
      { isMyDay: true },
      { dueDate: { lte: todayEnd } },
    ];
  } else if (view === "inbox") {
    // All personal todos for triage
  } else if (view === "schedule") {
    where.dueDate = {
      ...(from ? { gte: startOfDay(new Date(from)) } : {}),
      ...(to ? { lte: endOfDay(new Date(to)) } : {}),
    };
  }

  if (completedParam === "true") where.completed = true;
  if (completedParam === "false") where.completed = false;
  if (priority && ["URGENT", "HIGH", "MEDIUM", "LOW"].includes(priority)) {
    where.priority = priority as "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  }
  if (tag) {
    where.tags = { has: tag };
  }
  if (search) {
    where.AND = [
      {
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { notes: { contains: search, mode: "insensitive" } },
        ],
      },
    ];
  }

  const todos = await prisma.personalTodo.findMany({
    where,
    include: PERSONAL_TODO_INCLUDE,
    orderBy: [{ completed: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({
    todos: todos.map(serializePersonalTodo),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  try {
    const body = await req.json();
    const parsed = createTodoSchema.safeParse(body);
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
        return NextResponse.json({ error: "关联项目不存在或无权访问" }, { status: 400 });
      }
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    let projectId = parsed.data.projectId ?? null;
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
    }

    const created = await prisma.personalTodo.create({
      data: {
        workspaceId: auth.activeWorkspace.id,
        userId: auth.user.id,
        title: parsed.data.title,
        notes: parsed.data.notes ?? null,
        isMyDay: parsed.data.isMyDay,
        priority: parsed.data.priority,
        dueDate: dueDate === undefined ? null : dueDate,
        tags: parsed.data.tags,
        projectId,
        linkedTaskId: parsed.data.linkedTaskId ?? null,
      },
      include: PERSONAL_TODO_INCLUDE,
    });

    return NextResponse.json({ todo: serializePersonalTodo(created) }, { status: 201 });
  } catch (error) {
    console.error("Create personal todo error:", error);
    return NextResponse.json({ error: "创建待办失败" }, { status: 500 });
  }
}
