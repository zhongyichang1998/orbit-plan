import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeDependency } from "@/lib/serializers";
import { wouldDependencyCreateCycle } from "@/lib/cpm";

export const dynamic = "force-dynamic";

const createDependencySchema = z.object({
  predecessorId: z.string().min(1, "请选择前置任务"),
  successorId: z.string().min(1, "请选择后置任务"),
  type: z.enum(["FS", "SS", "FF", "SF"]).default("FS"),
  lagDays: z.number().int().min(-365).max(365).default(0),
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

  const dependencies = await prisma.taskDependency.findMany({
    where: { projectId },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ dependencies: dependencies.map(serializeDependency) });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权配置任务依赖" }, { status: 403 });
  }

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = createDependencySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const { predecessorId, successorId, type, lagDays } = parsed.data;
    if (predecessorId === successorId) {
      return NextResponse.json({ error: "不能将任务与自身建立依赖关系" }, { status: 400 });
    }

    const tasks = await prisma.wbsTask.findMany({
      where: { projectId, id: { in: [predecessorId, successorId] } },
      select: { id: true },
    });
    if (tasks.length !== 2) {
      return NextResponse.json({ error: "前置或后置任务不属于当前项目" }, { status: 400 });
    }

    const existing = await prisma.taskDependency.findMany({
      where: { projectId },
      select: { id: true, predecessorId: true, successorId: true },
    });

    if (existing.some((d) => d.predecessorId === predecessorId && d.successorId === successorId)) {
      return NextResponse.json({ error: "该依赖关系已存在" }, { status: 409 });
    }

    if (wouldDependencyCreateCycle(existing, predecessorId, successorId)) {
      return NextResponse.json({ error: "添加该依赖关系会形成循环依赖环路" }, { status: 400 });
    }

    const created = await prisma.taskDependency.create({
      data: { projectId, predecessorId, successorId, type, lagDays },
    });

    const dependencies = await prisma.taskDependency.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(
      {
        dependency: serializeDependency(created),
        dependencies: dependencies.map(serializeDependency),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create dependency error:", error);
    return NextResponse.json({ error: "创建依赖关系失败" }, { status: 500 });
  }
}
