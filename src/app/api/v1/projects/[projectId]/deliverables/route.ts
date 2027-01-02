import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageProject, canMutateProjectTasks } from "@/lib/project-access";
import { parseOptionalDate, serializeDeliverable } from "@/lib/serializers";
import { assertWorkspaceMember } from "@/lib/workspace-member";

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
  artifactUrl: z
    .string()
    .trim()
    .url("请输入有效的 URL 地址")
    .refine((value) => {
      try {
        const protocol = new URL(value).protocol;
        return protocol === "http:" || protocol === "https:";
      } catch {
        return false;
      }
    }, "交付物链接仅支持 http:// 或 https:// 协议")
    .nullable()
    .optional()
    .or(z.literal("")),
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

  const { projectId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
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

    // taskId 空串/纯空白归一为 null（未关联语义），避免跳过存在性校验触发外键 500
    const taskId =
      parsed.data.taskId != null && parsed.data.taskId.trim() === ""
        ? null
        : (parsed.data.taskId ?? null);

    if (taskId) {
      const task = await prisma.wbsTask.findFirst({
        where: { id: taskId, projectId },
        select: { id: true },
      });
      if (!task) {
        return NextResponse.json({ error: "关联 WBS 任务不存在" }, { status: 400 });
      }
    }

    if (parsed.data.status === "APPROVED" || parsed.data.status === "REJECTED") {
      const mgr = await canManageProject(auth, projectId);
      if (!mgr.ok) {
        return NextResponse.json(
          { error: "仅该项目负责人、项目 PM 或 PMO 及以上角色可审批交付物" },
          { status: 403 }
        );
      }
    }

    let ownerId: string | null = auth.user.id;
    if (parsed.data.ownerId !== undefined) {
      const ownerCheck = await assertWorkspaceMember(
        auth.activeWorkspace.id,
        parsed.data.ownerId,
        "负责人"
      );
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: ownerCheck.status });
      }
      ownerId = ownerCheck.userId;
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const created = await prisma.deliverable.create({
      data: {
        projectId,
        taskId,
        name: parsed.data.name,
        category: parsed.data.category,
        version: parsed.data.version,
        status: parsed.data.status,
        ownerId,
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
