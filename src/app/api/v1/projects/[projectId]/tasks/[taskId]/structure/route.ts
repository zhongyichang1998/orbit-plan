import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeWbsTask } from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { canMutateProjectTasks } from "@/lib/project-access";
import { planWbsStructureMove } from "@/lib/wbs-structure";
import type { TaskType } from "@/types/domain";

export const dynamic = "force-dynamic";

const structureSchema = z.object({
  operation: z.enum(["move_up", "move_down", "indent", "outdent"]),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; taskId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, taskId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  try {
    const body = await req.json();
    const parsed = structureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const allTasks = await prisma.wbsTask.findMany({
      where: { projectId },
      select: {
        id: true,
        parentId: true,
        sortOrder: true,
        type: true,
        createdAt: true,
      },
    });
    const plan = planWbsStructureMove(
      allTasks.map((t) => ({ ...t, type: t.type as TaskType })),
      taskId,
      parsed.data.operation
    );
    if (!plan.ok) {
      return NextResponse.json({ error: plan.error }, { status: plan.status });
    }

    const result = await prisma.$transaction(async (tx) => {
      for (const update of plan.updates) {
        await tx.wbsTask.update({
          where: { id: update.id },
          data: {
            ...(update.parentId !== undefined ? { parentId: update.parentId } : {}),
            sortOrder: update.sortOrder,
          },
        });
      }
      const projectProgress = await recalculateProjectRollups(tx, projectId);
      const tasks = await tx.wbsTask.findMany({
        where: { projectId },
        include: { assignee: { select: { id: true, name: true, email: true } } },
      });
      return { projectProgress, tasks };
    });

    const sortedTasks = [...result.tasks]
      .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
      .map(serializeWbsTask);
    const updatedTask = sortedTasks.find((t) => t.id === taskId) ?? null;

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "TASK_UPDATED",
        entityType: "TASK",
        entityId: taskId,
        entityLabel: updatedTask?.wbsCode ?? taskId,
        summary: `调整 WBS 节点「${updatedTask?.title ?? taskId}」结构：${parsed.data.operation}`,
        metadata: {
          projectId,
          operation: parsed.data.operation,
          ...(updatedTask?.parentId ? { parentId: updatedTask.parentId } : {}),
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json({
      task: updatedTask,
      tasks: sortedTasks,
      projectProgress: result.projectProgress,
    });
  } catch (error) {
    console.error("WBS structure update error:", error);
    return NextResponse.json({ error: "调整任务结构失败" }, { status: 500 });
  }
}