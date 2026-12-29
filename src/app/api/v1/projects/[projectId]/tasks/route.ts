import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeWbsTask } from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { canMutateProjectTasks, ensureProjectMember } from "@/lib/project-access";

export const dynamic = "force-dynamic";

const createTaskSchema = z.object({
  parentId: z.string().nullable().optional(),
  title: z.string().trim().min(1, "请输入任务名称").max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  type: z.enum(["PHASE", "TASK", "MILESTONE"]).optional().default("TASK"),
  status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional().default("TODO"),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional().default("MEDIUM"),
  assigneeId: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  estimatedHours: z.number().min(0).max(5000).nullable().optional(),
  progress: z.number().int().min(0).max(100).optional(),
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
    select: { id: true, progress: true },
  });

  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const tasks = await prisma.wbsTask.findMany({
    where: { projectId },
    include: { assignee: { select: { id: true, name: true, email: true } } },
  });

  return NextResponse.json({
    projectProgress: project.progress,
    tasks: [...tasks]
      .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
      .map(serializeWbsTask),
  });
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

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, startDate: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = createTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const parentId = parsed.data.parentId ?? null;
    if (parentId) {
      const parent = await prisma.wbsTask.findFirst({
        where: { id: parentId, projectId },
        select: { id: true, type: true },
      });
      if (!parent) {
        return NextResponse.json({ error: "父级 WBS 节点不存在" }, { status: 400 });
      }
      if (parent.type === "MILESTONE") {
        return NextResponse.json({ error: "里程碑节点不能包含子节点" }, { status: 400 });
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

    const defaultStart = project.startDate ?? new Date();
    const parsedStart = parseOptionalDate(parsed.data.startDate);
    const parsedEnd = parseOptionalDate(parsed.data.endDate);
    const startDate = parsedStart === undefined ? defaultStart : parsedStart;
    const endDate =
      parsedEnd === undefined
        ? parsed.data.type === "MILESTONE"
          ? startDate
          : startDate
            ? new Date(startDate.getTime() + 1000 * 60 * 60 * 24 * 3)
            : null
        : parsedEnd;

    const status = parsed.data.status;
    const progress =
      parsed.data.progress !== undefined
        ? parsed.data.progress
        : status === "DONE"
          ? 100
          : 0;

    const result = await prisma.$transaction(async (tx) => {
      const siblingCount = await tx.wbsTask.count({
        where: { projectId, parentId },
      });

      const created = await tx.wbsTask.create({
        data: {
          projectId,
          parentId,
          wbsCode: String(siblingCount + 1),
          sortOrder: siblingCount + 1,
          title: parsed.data.title,
          description: parsed.data.description ?? null,
          type: parsed.data.type,
          status,
          priority: parsed.data.priority,
          assigneeId: parsed.data.assigneeId === undefined ? null : parsed.data.assigneeId,
          startDate,
          endDate: parsed.data.type === "MILESTONE" ? startDate : endDate,
          estimatedHours:
            parsed.data.estimatedHours !== undefined
              ? parsed.data.estimatedHours
              : parsed.data.type === "MILESTONE"
                ? 4
                : 8,
          progress,
        },
      });

      if (created.assigneeId) {
        await ensureProjectMember(tx, projectId, created.assigneeId, "MEMBER");
      }
      const projectProgress = await recalculateProjectRollups(tx, projectId);
      const tasks = await tx.wbsTask.findMany({
        where: { projectId },
        include: { assignee: { select: { id: true, name: true, email: true } } },
      });

      return { createdId: created.id, projectProgress, tasks };
    });

    const sortedTasks = [...result.tasks]
      .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
      .map(serializeWbsTask);

    const createdTask = sortedTasks.find((t) => t.id === result.createdId) ?? null;
    if (createdTask) {
      await emitGovernanceEvent({
        audit: {
          workspaceId: auth.activeWorkspace.id,
          actorId: auth.user.id,
          action: "TASK_CREATED",
          entityType: "TASK",
          entityId: createdTask.id,
          entityLabel: createdTask.wbsCode,
          summary: `新增 WBS 节点「${createdTask.wbsCode} ${createdTask.title}」`,
          metadata: { projectId, type: createdTask.type, assigneeId: createdTask.assigneeId },
          ...getRequestAuditMeta(req),
        },
        ...(createdTask.assigneeId && createdTask.assigneeId !== auth.user.id
          ? {
              notification: {
                recipientIds: [createdTask.assigneeId],
                type: "TASK_ASSIGNED" as const,
                title: `${auth.user.name} 向你指派了任务「${createdTask.title}」`,
                body: `WBS 编号 ${createdTask.wbsCode}，请及时确认排期与交付目标。`,
                linkUrl: `/projects/${projectId}`,
                entityType: "TASK",
                entityId: createdTask.id,
              },
            }
          : {}),
      });
    }

    return NextResponse.json(
      {
        task: createdTask,
        tasks: sortedTasks,
        projectProgress: result.projectProgress,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create WBS task error:", error);
    return NextResponse.json({ error: "创建任务失败" }, { status: 500 });
  }
}
