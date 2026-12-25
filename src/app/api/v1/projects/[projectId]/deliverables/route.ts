import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeDeliverable } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createDeliverableSchema = z.object({
  taskId: z.string().nullable().optional(),
  name: z.string().trim().min(1, "请输入交付物名称").max(200),
  category: z.string().trim().min(1).max(40).optional().default("文档"),
  version: z.string().trim().min(1).max(24).optional().default("v1.0"),
  status: z
    .enum(["NOT_STARTED", "IN_PROGRESS", "SUBMITTED", "APPROVED", "REJECTED"])
    .optional()
    .default("NOT_STARTED"),
  ownerId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  artifactUrl: z.string().trim().url("请输入有效的 URL 地址").nullable().optional().or(z.literal("")),
  notes: z.string().trim().max(2000).nullable().optional(),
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

  const items = await prisma.deliverable.findMany({
    where: { projectId },
    include: {
      task: { select: { id: true, wbsCode: true, title: true } },
      owner: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ deliverables: items.map(serializeDeliverable) });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权创建交付物" }, { status: 403 });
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
    const parsed = createDeliverableSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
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

    if (
      (parsed.data.status === "APPROVED" || parsed.data.status === "REJECTED") &&
      !auth.permissions.canCreateProject
    ) {
      return NextResponse.json({ error: "仅项目经理及以上角色可审批交付物" }, { status: 403 });
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const created = await prisma.deliverable.create({
      data: {
        projectId,
        taskId: parsed.data.taskId ?? null,
        name: parsed.data.name,
        category: parsed.data.category,
        version: parsed.data.version,
        status: parsed.data.status,
        ownerId: parsed.data.ownerId ?? auth.user.id,
        dueDate: dueDate === undefined ? null : dueDate,
        submittedAt: parsed.data.status === "SUBMITTED" ? new Date() : null,
        artifactUrl: parsed.data.artifactUrl ? parsed.data.artifactUrl : null,
        notes: parsed.data.notes ?? null,
      },
      include: {
        task: { select: { id: true, wbsCode: true, title: true } },
        owner: { select: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json({ deliverable: serializeDeliverable(created) }, { status: 201 });
  } catch (error) {
    console.error("Create deliverable error:", error);
    return NextResponse.json({ error: "创建交付物失败" }, { status: 500 });
  }
}
