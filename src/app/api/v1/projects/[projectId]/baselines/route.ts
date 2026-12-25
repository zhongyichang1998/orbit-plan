import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeBaseline } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createBaselineSchema = z.object({
  name: z.string().trim().min(1, "请输入基线名称").max(100),
  description: z.string().trim().max(500).nullable().optional(),
  setActive: z.boolean().optional().default(true),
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

  const baselines = await prisma.projectBaseline.findMany({
    where: { projectId },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      snapshots: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ baselines: baselines.map(serializeBaseline) });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可保存计划基线" }, { status: 403 });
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
    const parsed = createBaselineSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const { name, description, setActive } = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      if (setActive) {
        await tx.projectBaseline.updateMany({
          where: { projectId },
          data: { isActive: false },
        });
      }

      const tasks = await tx.wbsTask.findMany({
        where: { projectId },
        select: {
          id: true,
          wbsCode: true,
          title: true,
          startDate: true,
          endDate: true,
          progress: true,
          estimatedHours: true,
        },
      });

      const created = await tx.projectBaseline.create({
        data: {
          projectId,
          name,
          description: description ?? null,
          isActive: setActive,
          createdById: auth.user.id,
          snapshots: {
            create: tasks.map((t) => ({
              taskId: t.id,
              wbsCode: t.wbsCode,
              title: t.title,
              startDate: t.startDate,
              endDate: t.endDate,
              progress: t.progress,
              estimatedHours: t.estimatedHours,
            })),
          },
        },
        include: {
          createdBy: { select: { id: true, name: true, email: true } },
          snapshots: true,
        },
      });

      const baselines = await tx.projectBaseline.findMany({
        where: { projectId },
        include: {
          createdBy: { select: { id: true, name: true, email: true } },
          snapshots: true,
        },
        orderBy: { createdAt: "desc" },
      });

      return { created, baselines };
    });

    return NextResponse.json(
      {
        baseline: serializeBaseline(result.created),
        baselines: result.baselines.map(serializeBaseline),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create baseline error:", error);
    return NextResponse.json({ error: "保存计划基线失败" }, { status: 500 });
  }
}
