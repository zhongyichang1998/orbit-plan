import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageProject, canMutateProjectTasks } from "@/lib/project-access";
import { getRequestAuditMeta, recordAuditLog } from "@/lib/governance";
import { parseOptionalDate, serializeDeliverable } from "@/lib/serializers";
import { assertWorkspaceMember } from "@/lib/workspace-member";

export const dynamic = "force-dynamic";

const updateDeliverableSchema = z.object({
  taskId: z.string().nullable().optional(),
  name: z.string().trim().min(1).max(200).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  version: z.string().trim().min(1).max(24).optional(),
  status: z
    .enum(["NOT_STARTED", "IN_PROGRESS", "SUBMITTED", "APPROVED", "REJECTED"])
    .optional(),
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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; deliverableId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, deliverableId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const existing = await prisma.deliverable.findFirst({
    where: { id: deliverableId, projectId },
  });
  if (!existing) {
    return NextResponse.json({ error: "交付物不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateDeliverableSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    // taskId 空串/纯空白归一为 null（解绑语义），避免跳过存在性校验触发外键 500
    const nextTaskId =
      parsed.data.taskId === undefined
        ? undefined
        : parsed.data.taskId !== null && parsed.data.taskId.trim() === ""
          ? null
          : parsed.data.taskId;

    // AUDIT-P1-03：解绑/换绑任务关联，或修改已批准（APPROVED）交付物，须项目管理权限
    const taskIdChanged = nextTaskId !== undefined && nextTaskId !== existing.taskId;
    if (taskIdChanged || existing.status === "APPROVED") {
      const mgr = await canManageProject(auth, projectId);
      if (!mgr.ok) {
        return NextResponse.json(
          {
            error: taskIdChanged
              ? "交付物任务关联的解绑/换绑仅该项目负责人、项目 PM 或 PMO 及以上角色可操作"
              : "已批准（APPROVED）的交付物仅该项目负责人、项目 PM 或 PMO 及以上角色可修改",
          },
          { status: 403 }
        );
      }
    }

    if (parsed.data.status === "APPROVED" || parsed.data.status === "REJECTED") {
      const mgr = await canManageProject(auth, projectId);
      if (!mgr.ok) {
        return NextResponse.json(
          { error: "仅该项目负责人、项目 PM 或 PMO 及以上角色可批准或驳回交付物" },
          { status: 403 }
        );
      }
    }

    if (nextTaskId) {
      const task = await prisma.wbsTask.findFirst({
        where: { id: nextTaskId, projectId },
        select: { id: true },
      });
      if (!task) {
        return NextResponse.json({ error: "关联 WBS 任务不存在" }, { status: 400 });
      }
    }

    let nextOwnerId: string | null | undefined;
    if (parsed.data.ownerId !== undefined) {
      const ownerCheck = await assertWorkspaceMember(
        auth.activeWorkspace.id,
        parsed.data.ownerId,
        "负责人"
      );
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: ownerCheck.status });
      }
      nextOwnerId = ownerCheck.userId;
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const updated = await prisma.deliverable.update({
      where: { id: deliverableId },
      data: {
        ...(nextTaskId !== undefined ? { taskId: nextTaskId } : {}),
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.version !== undefined ? { version: parsed.data.version } : {}),
        ...(parsed.data.status !== undefined
          ? {
              status: parsed.data.status,
              ...(parsed.data.status === "SUBMITTED" ? { submittedAt: new Date() } : {}),
            }
          : {}),
        ...(nextOwnerId !== undefined ? { ownerId: nextOwnerId } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(parsed.data.artifactUrl !== undefined
          ? { artifactUrl: parsed.data.artifactUrl ? parsed.data.artifactUrl : null }
          : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
      },
      include: {
        task: { select: { id: true, wbsCode: true, title: true } },
        owner: { select: { id: true, name: true, email: true } },
      },
    });

    // 审计闭环：任务关联变更、APPROVED/REJECTED 审批流转、已批交付物内容修改均落审计
    const statusChanged =
      parsed.data.status !== undefined && parsed.data.status !== existing.status;
    const approvalChanged =
      statusChanged &&
      (parsed.data.status === "APPROVED" || parsed.data.status === "REJECTED");
    const editedApproved = existing.status === "APPROVED" && !approvalChanged;
    if (taskIdChanged || approvalChanged || editedApproved) {
      const changes: string[] = [];
      if (taskIdChanged) {
        changes.push(`任务关联变更：${existing.taskId ?? "（无）"} → ${updated.taskId ?? "（无）"}`);
      }
      if (approvalChanged) {
        changes.push(`审批状态流转：${existing.status} → ${updated.status}`);
      }
      if (editedApproved) {
        changes.push("已批准交付物内容修改");
      }
      await recordAuditLog({
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "DELIVERABLE_UPDATED",
        entityType: "DELIVERABLE",
        entityId: deliverableId,
        entityLabel: updated.name,
        summary: `交付物「${updated.name}」${changes.join("；")}`,
        metadata: {
          projectId,
          fromStatus: existing.status,
          toStatus: updated.status,
          fromTaskId: existing.taskId ?? null,
          toTaskId: updated.taskId ?? null,
        },
        ...getRequestAuditMeta(req),
      });
    }

    return NextResponse.json({ deliverable: serializeDeliverable(updated) });
  } catch (error) {
    console.error("Update deliverable error:", error);
    return NextResponse.json({ error: "更新交付物失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; deliverableId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, deliverableId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const existing = await prisma.deliverable.findFirst({
    where: { id: deliverableId, projectId },
    select: { id: true, taskId: true, status: true, name: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "交付物不存在" }, { status: 404 });
  }

  // AUDIT-P1-03：已关联任务或已提交/已批准的交付物禁止 MEMBER 直接删除绕过里程碑门禁
  const needsManage =
    existing.taskId !== null ||
    existing.status === "SUBMITTED" ||
    existing.status === "APPROVED";
  if (needsManage) {
    const mgr = await canManageProject(auth, projectId);
    if (!mgr.ok) {
      return NextResponse.json(
        {
          error:
            "已关联任务或已提交/已批准的交付物仅该项目负责人、项目 PM 或 PMO 及以上角色可删除，避免绕过里程碑完成门禁",
        },
        { status: 403 }
      );
    }
  }

  await prisma.deliverable.delete({ where: { id: deliverableId } });
  await recordAuditLog({
    workspaceId: auth.activeWorkspace.id,
    actorId: auth.user.id,
    action: "DELIVERABLE_DELETED",
    entityType: "DELIVERABLE",
    entityId: deliverableId,
    entityLabel: existing.name,
    summary: `删除交付物「${existing.name}」（状态：${existing.status}${existing.taskId ? "，已关联任务" : ""}）`,
    metadata: { projectId, taskId: existing.taskId ?? null, status: existing.status },
    ...getRequestAuditMeta(req),
  });
  return NextResponse.json({ ok: true });
}
