import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { canManageProject } from "@/lib/project-access";
import { detectAllocationConflicts } from "@/lib/resource-capacity";
import { parseOptionalDate, serializeAllocation } from "@/lib/serializers";
import type { AllocationConflictDTO, AllocationStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const allocationInclude = {
  project: { select: { id: true, code: true, name: true, status: true } },
  user: { select: { id: true, name: true, email: true } },
  jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
} as const;

const updateAllocationSchema = z.object({
  userId: z.string().min(1).nullable().optional(),
  jobRoleId: z.string().min(1).nullable().optional(),
  status: z.enum(["PROPOSED", "CONFIRMED"]).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  allocatedHoursPerWeek: z.coerce
    .number()
    .gt(0, "每周投入工时必须大于 0")
    .max(100, "每周投入工时不能超过 100 小时")
    .optional(),
  roleLabel: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ allocationId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const { allocationId } = await context.params;
  const existing = await prisma.resourceAllocation.findFirst({
    where: { id: allocationId, workspaceId },
    include: allocationInclude,
  });
  if (!existing) {
    return NextResponse.json({ error: "资源分配记录不存在" }, { status: 404 });
  }

  const access = await canManageProject(auth, existing.projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  try {
    const body = await req.json();
    const parsed = updateAllocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (
      parsed.data.status === "CONFIRMED" &&
      existing.status !== "CONFIRMED" &&
      !auth.permissions.canManagePortfolio
    ) {
      return NextResponse.json(
        { error: "仅 PMO 及以上角色可确认锁定资源分配" },
        { status: 403 }
      );
    }

    const nextUserId =
      parsed.data.userId !== undefined ? parsed.data.userId || null : existing.userId;
    let nextJobRoleId =
      parsed.data.jobRoleId !== undefined ? parsed.data.jobRoleId || null : existing.jobRoleId;
    if (!nextUserId && !nextJobRoleId) {
      return NextResponse.json(
        { error: "请至少保留具体成员或通用岗位占位之一" },
        { status: 400 }
      );
    }

    const nextStart =
      parsed.data.startDate !== undefined ? parseOptionalDate(parsed.data.startDate) : existing.startDate;
    const nextEnd =
      parsed.data.endDate !== undefined ? parseOptionalDate(parsed.data.endDate) : existing.endDate;

    if (!nextStart || !nextEnd) {
      return NextResponse.json({ error: "日期格式不正确" }, { status: 400 });
    }
    if (nextEnd.getTime() < nextStart.getTime()) {
      return NextResponse.json({ error: "结束日期不能早于开始日期" }, { status: 400 });
    }

    const [member, jobRole, profile] = await Promise.all([
      nextUserId
        ? prisma.workspaceMember.findFirst({
            where: { workspaceId, userId: nextUserId },
            select: { id: true, user: { select: { name: true } } },
          })
        : Promise.resolve(null),
      nextJobRoleId
        ? prisma.jobRole.findFirst({
            where: { workspaceId, id: nextJobRoleId },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
      nextUserId
        ? prisma.resourceProfile.findFirst({
            where: { workspaceId, userId: nextUserId },
            select: { weeklyCapacityHours: true, jobRoleId: true },
          })
        : Promise.resolve(null),
    ]);

    if (nextUserId && !member) {
      return NextResponse.json({ error: "成员不存在或不属于当前空间" }, { status: 404 });
    }
    if (nextJobRoleId && !jobRole) {
      return NextResponse.json({ error: "岗位不存在或不属于当前空间" }, { status: 404 });
    }
    if (!nextJobRoleId && profile?.jobRoleId) {
      nextJobRoleId = profile.jobRoleId;
    }

    const nextHours =
      parsed.data.allocatedHoursPerWeek !== undefined
        ? Math.round(parsed.data.allocatedHoursPerWeek * 10) / 10
        : existing.allocatedHoursPerWeek;
    const nextStatus = (parsed.data.status ?? existing.status) as AllocationStatus;

    let conflicts: AllocationConflictDTO | null = null;
    if (nextUserId) {
      const [existingAllocs, holidays, timeOffs] = await Promise.all([
        prisma.resourceAllocation.findMany({
          where: {
            workspaceId,
            userId: nextUserId,
            id: { not: allocationId },
            project: { status: { in: ["PLANNING", "ACTIVE"] } },
          },
          include: allocationInclude,
        }),
        prisma.workspaceHoliday.findMany({
          where: { workspaceId },
          select: { date: true, name: true, isWorkday: true },
        }),
        prisma.userTimeOff.findMany({
          where: { workspaceId, userId: nextUserId },
          select: { userId: true, startDate: true, endDate: true, reason: true },
        }),
      ]);
      conflicts = detectAllocationConflicts(
        { userId: nextUserId, weeklyCapacityHours: profile?.weeklyCapacityHours ?? 40 },
        existingAllocs.map(serializeAllocation),
        {
          projectId: existing.project.id,
          projectCode: existing.project.code,
          projectName: existing.project.name,
          startDate: nextStart,
          endDate: nextEnd,
          allocatedHoursPerWeek: nextHours,
          excludeAllocationId: allocationId,
        },
        { holidays, timeOffs }
      );
    }

    const updated = await prisma.resourceAllocation.update({
      where: { id: allocationId },
      data: {
        userId: nextUserId,
        jobRoleId: nextJobRoleId,
        status: nextStatus,
        startDate: nextStart,
        endDate: nextEnd,
        allocatedHoursPerWeek: nextHours,
        ...(parsed.data.roleLabel !== undefined ? { roleLabel: parsed.data.roleLabel || null } : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {}),
      },
      include: allocationInclude,
    });

    const confirmedNow = existing.status !== "CONFIRMED" && nextStatus === "CONFIRMED";
    const targetLabel = nextUserId
      ? member?.user.name ?? "成员"
      : `${jobRole?.name ?? "岗位"}（占位）`;

    let recipientIds: string[] = [];
    if (conflicts?.hasConflict && nextUserId) {
      const managers = await prisma.workspaceMember.findMany({
        where: { workspaceId, role: { in: ["OWNER", "ADMIN", "PMO"] } },
        select: { userId: true },
      });
      recipientIds = Array.from(new Set([...managers.map((m) => m.userId), nextUserId]));
    }

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: confirmedNow ? "RESOURCE_ALLOCATION_CONFIRMED" : "RESOURCE_ALLOCATION_UPDATED",
        entityType: "RESOURCE",
        entityId: updated.id,
        entityLabel: `${existing.project.code} / ${targetLabel}`,
        summary: confirmedNow
          ? `确认锁定资源分配：${existing.project.code} ← ${targetLabel}（${nextHours}h/周）`
          : `调整资源分配：${existing.project.code} ← ${targetLabel}（${nextHours}h/周）`,
        metadata: {
          projectId: existing.project.id,
          userId: nextUserId,
          jobRoleId: nextJobRoleId,
          prevStatus: existing.status,
          status: nextStatus,
          allocatedHoursPerWeek: nextHours,
          hasConflict: Boolean(conflicts?.hasConflict),
        },
        ...getRequestAuditMeta(req),
      },
      notification:
        conflicts?.hasConflict && recipientIds.length > 0
          ? {
              recipientIds,
              type: "SYSTEM",
              title: `资源超载预警：${targetLabel} 在 ${existing.project.code} 负载 >100%`,
              body: `共 ${conflicts.weeks.length} 周超出标准产能，首周 ${conflicts.weeks[0].weekStart} 预计 ${conflicts.weeks[0].projectedHours}h / ${conflicts.weeks[0].capacityHours}h（${conflicts.weeks[0].utilizationPct}%）。`,
              linkUrl: "/resources",
              entityType: "RESOURCE",
              entityId: updated.id,
              includeActor: false,
            }
          : undefined,
    });

    return NextResponse.json({ allocation: serializeAllocation(updated), conflicts });
  } catch (error) {
    console.error("Update resource allocation error:", error);
    return NextResponse.json({ error: "更新资源分配失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ allocationId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const { allocationId } = await context.params;
  const existing = await prisma.resourceAllocation.findFirst({
    where: { id: allocationId, workspaceId },
    include: allocationInclude,
  });
  if (!existing) {
    return NextResponse.json({ error: "资源分配记录不存在" }, { status: 404 });
  }

  const access = await canManageProject(auth, existing.projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  await prisma.resourceAllocation.delete({ where: { id: allocationId } });

  const targetLabel = existing.user
    ? existing.user.name
    : `${existing.jobRole?.name ?? "岗位"}（占位）`;

  await emitGovernanceEvent({
    audit: {
      workspaceId,
      actorId: auth.user.id,
      action: "RESOURCE_ALLOCATION_DELETED",
      entityType: "RESOURCE",
      entityId: existing.id,
      entityLabel: `${existing.project.code} / ${targetLabel}`,
      summary: `移除资源分配：${existing.project.code} ← ${targetLabel}（${existing.allocatedHoursPerWeek}h/周）`,
      metadata: {
        projectId: existing.project.id,
        userId: existing.userId,
        jobRoleId: existing.jobRoleId,
        status: existing.status,
      },
      ...getRequestAuditMeta(req),
    },
  });

  return NextResponse.json({ ok: true });
}
