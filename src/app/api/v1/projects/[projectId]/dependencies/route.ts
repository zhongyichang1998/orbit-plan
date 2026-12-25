import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeDependency } from "@/lib/serializers";
import { wouldDependencyCreateCycle } from "@/lib/cpm";
import { canMutateProjectTasks } from "@/lib/project-access";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

const depTaskSelect = {
  id: true,
  projectId: true,
  wbsCode: true,
  title: true,
  type: true,
  status: true,
  startDate: true,
  endDate: true,
  project: {
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      ragStatus: true,
      programId: true,
    },
  },
} as const;

const createDependencySchema = z.object({
  predecessorId: z.string().min(1, "请选择前置任务"),
  successorId: z.string().min(1, "请选择后置任务"),
  type: z.enum(["FS", "SS", "FF", "SF"]).default("FS"),
  lagDays: z.number().int().min(-365).max(365).default(0),
});

async function loadProjectDependencies(projectId: string) {
  return prisma.taskDependency.findMany({
    where: {
      OR: [
        { projectId },
        { predecessor: { projectId } },
        { successor: { projectId } },
      ],
    },
    include: {
      predecessor: { select: depTaskSelect },
      successor: { select: depTaskSelect },
    },
    orderBy: { createdAt: "asc" },
  });
}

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

  const dependencies = await loadProjectDependencies(projectId);
  return NextResponse.json({ dependencies: dependencies.map(serializeDependency) });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const workspaceId = auth.activeWorkspace.id;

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
      where: {
        id: { in: [predecessorId, successorId] },
        project: { workspaceId },
      },
      select: depTaskSelect,
    });
    const pred = tasks.find((t) => t.id === predecessorId);
    const succ = tasks.find((t) => t.id === successorId);
    if (!pred || !succ) {
      return NextResponse.json({ error: "前置或后置任务不存在或不属于当前工作空间" }, { status: 400 });
    }

    if (pred.projectId !== projectId && succ.projectId !== projectId) {
      return NextResponse.json({ error: "依赖关系至少有一端须属于当前项目" }, { status: 400 });
    }

    const isCrossProject = pred.projectId !== succ.projectId;
    if (isCrossProject) {
      if (!pred.project.programId || pred.project.programId !== succ.project.programId) {
        return NextResponse.json(
          { error: "跨项目依赖仅支持同一项目群（Program）内的项目" },
          { status: 400 }
        );
      }
      if (pred.type !== "MILESTONE" && succ.type !== "MILESTONE") {
        return NextResponse.json(
          { error: "跨项目依赖至少有一端须为里程碑（MILESTONE）" },
          { status: 400 }
        );
      }
    }

    const duplicate = await prisma.taskDependency.findUnique({
      where: { predecessorId_successorId: { predecessorId, successorId } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: "该依赖关系已存在" }, { status: 409 });
    }

    // Cycle check: across entire Program for cross-project links, else within project
    const existingDeps = await prisma.taskDependency.findMany({
      where: isCrossProject && pred.project.programId
        ? {
            OR: [
              { project: { workspaceId, programId: pred.project.programId } },
              { predecessor: { project: { workspaceId, programId: pred.project.programId } } },
              { successor: { project: { workspaceId, programId: pred.project.programId } } },
            ],
          }
        : { projectId },
      select: { predecessorId: true, successorId: true },
    });

    if (wouldDependencyCreateCycle(existingDeps, predecessorId, successorId)) {
      return NextResponse.json({ error: "添加该依赖关系会形成循环依赖环路" }, { status: 400 });
    }

    const created = await prisma.taskDependency.create({
      data: {
        projectId: succ.projectId,
        predecessorId,
        successorId,
        type,
        lagDays,
        isCrossProject,
      },
      include: {
        predecessor: { select: depTaskSelect },
        successor: { select: depTaskSelect },
      },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "DEPENDENCY_CREATED",
        entityType: "TASK",
        entityId: succ.id,
        entityLabel: `${pred.project.code}:${pred.wbsCode} → ${succ.project.code}:${succ.wbsCode}`,
        summary: isCrossProject
          ? `配置跨项目依赖：${pred.project.code}「${pred.title}」→ ${succ.project.code}「${succ.title}」（${type}${lagDays ? `+${lagDays}d` : ""}）`
          : `配置任务依赖：${pred.wbsCode} → ${succ.wbsCode}（${type}${lagDays ? `+${lagDays}d` : ""}）`,
        metadata: {
          dependencyId: created.id,
          predecessorId,
          successorId,
          type,
          lagDays,
          isCrossProject,
        },
        ...getRequestAuditMeta(req),
      },
    });

    const dependencies = await loadProjectDependencies(projectId);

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
