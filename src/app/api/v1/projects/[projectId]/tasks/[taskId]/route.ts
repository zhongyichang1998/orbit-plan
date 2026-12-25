import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeWbsTask } from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { recalculateProjectRollups, wouldCreateCycle } from "@/lib/wbs-rollup";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { canMutateProjectTasks, ensureProjectMember } from "@/lib/project-access";
import { computeCascadeDateUpdates } from "@/lib/cpm";

export const dynamic = "force-dynamic";

const updateTaskSchema = z.object({
  parentId: z.string().nullable().optional(),
  title: z.string().trim().min(1, "任务名称不能为空").max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  type: z.enum(["PHASE", "TASK", "MILESTONE"]).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional(),
  assigneeId: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  estimatedHours: z.number().min(0).max(5000).nullable().optional(),
  progress: z.number().int().min(0).max(100).optional(),
  sortOrder: z.number().int().min(1).optional(),
  cascadeDependents: z.boolean().optional().default(false),
  respectCalendar: z.boolean().optional().default(false),
});

export async function PATCH(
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

  const existing = await prisma.wbsTask.findFirst({
    where: { id: taskId, projectId },
  });
  if (!existing) {
    return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (parsed.data.parentId !== undefined && parsed.data.parentId !== null) {
      const allTasks = await prisma.wbsTask.findMany({
        where: { projectId },
        select: { id: true, parentId: true },
      });
      if (!allTasks.some((t) => t.id === parsed.data.parentId)) {
        return NextResponse.json({ error: "目标父级节点不存在" }, { status: 400 });
      }
      if (wouldCreateCycle(allTasks, taskId, parsed.data.parentId)) {
        return NextResponse.json({ error: "不能将任务移动至自身或子任务下" }, { status: 400 });
      }
    }

    if (parsed.data.assigneeId) {
      const member = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: auth.activeWorkspace.id,
            userId: parsed.data.assigneeId,
          },
        },
        select: { userId: true },
      });
      if (!member) {
        return NextResponse.json({ error: "所选负责人不是当前空间成员" }, { status: 400 });
      }
    }

    const startDate = parseOptionalDate(parsed.data.startDate);
    const endDate = parseOptionalDate(parsed.data.endDate);
    const nextType = parsed.data.type ?? existing.type;

    const childCount = await prisma.wbsTask.count({ where: { parentId: taskId } });
    let nextStatus = parsed.data.status ?? existing.status;
    let nextProgress = parsed.data.progress;

    if (childCount === 0) {
      if (parsed.data.status !== undefined && parsed.data.progress === undefined) {
        if (parsed.data.status === "DONE") nextProgress = 100;
        else if (parsed.data.status === "TODO") nextProgress = 0;
        else if (parsed.data.status === "IN_PROGRESS" && (existing.progress === 0 || existing.progress === 100)) {
          nextProgress = 50;
        } else if (parsed.data.status === "IN_REVIEW" && (existing.progress < 80 || existing.progress === 100)) {
          nextProgress = 85;
        }
      } else if (parsed.data.progress !== undefined && parsed.data.status === undefined) {
        if (parsed.data.progress === 100) nextStatus = "DONE";
        else if (parsed.data.progress === 0) nextStatus = "TODO";
        else if (existing.status === "TODO" || existing.status === "DONE") {
          nextStatus = "IN_PROGRESS";
        }
      } else if (parsed.data.status !== undefined && parsed.data.progress !== undefined) {
        if (parsed.data.progress === 100) nextStatus = "DONE";
        else if (parsed.data.progress === 0) nextStatus = "TODO";
        else if (parsed.data.status === "DONE") nextProgress = 100;
        else if (parsed.data.status === "TODO") nextProgress = 0;
      }
    }

    // Deliverable gates Milestone completion
    if (
      nextType === "MILESTONE" &&
      (nextStatus === "DONE" || nextProgress === 100)
    ) {
      const unapprovedDeliverables = await prisma.deliverable.findMany({
        where: { projectId, taskId, status: { not: "APPROVED" } },
        select: { name: true, status: true },
      });
      if (unapprovedDeliverables.length > 0) {
        const names = unapprovedDeliverables.map((d) => `「${d.name}」`).join("、");
        return NextResponse.json(
          {
            error: `里程碑存在未批准的关联交付物（${names}），须全部审批通过（APPROVED）后才可标记为已完成`,
          },
          { status: 400 }
        );
      }
    }

    const resolvedStart = startDate !== undefined ? startDate : existing.startDate;
    let resolvedEnd = endDate !== undefined ? endDate : existing.endDate;
    if (nextType === "MILESTONE" && resolvedStart) {
      resolvedEnd = resolvedStart;
    } else if (resolvedStart && resolvedEnd && resolvedEnd.getTime() < resolvedStart.getTime()) {
      resolvedEnd = resolvedStart;
    }

    const shouldPersistStatus =
      parsed.data.status !== undefined || nextStatus !== existing.status;

    const result = await prisma.$transaction(async (tx) => {
      await tx.wbsTask.update({
        where: { id: taskId },
        data: {
          ...(parsed.data.parentId !== undefined ? { parentId: parsed.data.parentId } : {}),
          ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
          ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
          ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
          ...(shouldPersistStatus ? { status: nextStatus } : {}),
          ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
          ...(parsed.data.assigneeId !== undefined ? { assigneeId: parsed.data.assigneeId } : {}),
          ...(startDate !== undefined ? { startDate: resolvedStart } : {}),
          ...(startDate !== undefined || endDate !== undefined || nextType === "MILESTONE"
            ? { endDate: resolvedEnd }
            : {}),
          ...(parsed.data.estimatedHours !== undefined
            ? { estimatedHours: parsed.data.estimatedHours }
            : {}),
          ...(nextProgress !== undefined ? { progress: nextProgress } : {}),
          ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
        },
      });

      if (parsed.data.assigneeId) {
        await ensureProjectMember(tx, projectId, parsed.data.assigneeId, "MEMBER");
      }

      const cascadedTaskIds: string[] = [];
      if (
        parsed.data.cascadeDependents &&
        (startDate !== undefined || endDate !== undefined) &&
        resolvedStart &&
        resolvedEnd
      ) {
        const [allProjectTasks, intraDeps, holidays, timeOffs] = await Promise.all([
          tx.wbsTask.findMany({
            where: { projectId },
            select: {
              id: true,
              parentId: true,
              type: true,
              assigneeId: true,
              startDate: true,
              endDate: true,
            },
          }),
          tx.taskDependency.findMany({
            where: {
              projectId,
              isCrossProject: false,
              predecessor: { projectId },
              successor: { projectId },
            },
            select: {
              id: true,
              predecessorId: true,
              successorId: true,
              type: true,
              lagDays: true,
            },
          }),
          parsed.data.respectCalendar
            ? tx.workspaceHoliday.findMany({
                where: { workspaceId: auth.activeWorkspace.id },
                select: { date: true, name: true, isWorkday: true },
              })
            : Promise.resolve([]),
          parsed.data.respectCalendar
            ? tx.userTimeOff.findMany({
                where: { workspaceId: auth.activeWorkspace.id },
                select: { userId: true, startDate: true, endDate: true, reason: true },
              })
            : Promise.resolve([]),
        ]);

        const cascadeUpdates = computeCascadeDateUpdates(
          allProjectTasks,
          intraDeps,
          taskId,
          resolvedStart,
          resolvedEnd,
          parsed.data.respectCalendar
            ? { holidays, timeOffs, respectWeekends: true }
            : undefined
        );
        for (const cu of cascadeUpdates) {
          await tx.wbsTask.update({
            where: { id: cu.taskId },
            data: { startDate: cu.startDate, endDate: cu.endDate },
          });
          cascadedTaskIds.push(cu.taskId);
        }
      }

      const projectProgress = await recalculateProjectRollups(tx, projectId);
      const tasks = await tx.wbsTask.findMany({
        where: { projectId },
        include: { assignee: { select: { id: true, name: true, email: true } } },
      });

      return { projectProgress, tasks, cascadedTaskIds };
    });

    const sortedTasks = [...result.tasks]
      .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
      .map(serializeWbsTask);

    const updatedTask = sortedTasks.find((t) => t.id === taskId) ?? null;
    if (updatedTask) {
      const assigneeChanged =
        parsed.data.assigneeId !== undefined &&
        updatedTask.assigneeId &&
        updatedTask.assigneeId !== existing.assigneeId;
      const justCompleted = existing.status !== "DONE" && updatedTask.status === "DONE";

      if (assigneeChanged || justCompleted) {
        await emitGovernanceEvent({
          audit: {
            workspaceId: auth.activeWorkspace.id,
            actorId: auth.user.id,
            action: justCompleted ? "TASK_COMPLETED" : "TASK_UPDATED",
            entityType: "TASK",
            entityId: updatedTask.id,
            entityLabel: updatedTask.wbsCode,
            summary: justCompleted
              ? `完成任务「${updatedTask.wbsCode} ${updatedTask.title}」`
              : `更新任务「${updatedTask.wbsCode} ${updatedTask.title}」指派人`,
            metadata: {
              projectId,
              status: updatedTask.status,
              assigneeId: updatedTask.assigneeId,
            },
            ...getRequestAuditMeta(req),
          },
          ...(assigneeChanged && updatedTask.assigneeId
            ? {
                notification: {
                  recipientIds: [updatedTask.assigneeId],
                  type: "TASK_ASSIGNED" as const,
                  title: `${auth.user.name} 将任务「${updatedTask.title}」指派给了你`,
                  body: `WBS 编号 ${updatedTask.wbsCode}，当前进度 ${updatedTask.progress}%。`,
                  linkUrl: `/projects/${projectId}`,
                  entityType: "TASK",
                  entityId: updatedTask.id,
                },
              }
            : {}),
          ...(justCompleted
            ? {
                webhook: {
                  event: "task.completed",
                  data: {
                    projectId,
                    taskId: updatedTask.id,
                    wbsCode: updatedTask.wbsCode,
                    title: updatedTask.title,
                    projectProgress: result.projectProgress,
                  },
                },
              }
            : {}),
        });
      }
    }

    return NextResponse.json({
      task: updatedTask,
      tasks: sortedTasks,
      projectProgress: result.projectProgress,
      cascadedTaskIds: result.cascadedTaskIds,
    });
  } catch (error) {
    console.error("Update WBS task error:", error);
    return NextResponse.json({ error: "更新任务失败" }, { status: 500 });
  }
}

export async function DELETE(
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

  const existing = await prisma.wbsTask.findFirst({
    where: { id: taskId, projectId },
    select: {
      id: true,
      wbsCode: true,
      title: true,
      type: true,
      _count: { select: { children: true } },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }

  if ((existing.type === "PHASE" || existing._count.children > 0) && !access.isProjectManager) {
    return NextResponse.json(
      { error: "普通成员禁止删除阶段节点或包含子任务的父节点，请联系项目经理或 PMO" },
      { status: 403 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.wbsTask.delete({ where: { id: taskId } });
    const projectProgress = await recalculateProjectRollups(tx, projectId);
    const tasks = await tx.wbsTask.findMany({
      where: { projectId },
      include: { assignee: { select: { id: true, name: true, email: true } } },
    });
    return { projectProgress, tasks };
  });

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "TASK_DELETED",
      entityType: "TASK",
      entityId: existing.id,
      entityLabel: existing.wbsCode,
      summary: `删除 WBS 节点「${existing.wbsCode} ${existing.title}」（含 ${existing._count.children} 个直接子节点）`,
      metadata: {
        projectId,
        type: existing.type,
        directChildCount: existing._count.children,
      },
      ...getRequestAuditMeta(req),
    },
  });

  const sortedTasks = [...result.tasks]
    .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
    .map(serializeWbsTask);

  return NextResponse.json({
    ok: true,
    tasks: sortedTasks,
    projectProgress: result.projectProgress,
  });
}
