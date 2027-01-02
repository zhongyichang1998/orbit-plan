import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { canManageProject } from "@/lib/project-access";
import { detectAllocationConflicts } from "@/lib/resource-capacity";
import { parseOptionalDate, serializeAllocation } from "@/lib/serializers";
import { redactAllocationRates, shouldRedactResourceRates } from "@/lib/resource-redaction";
import type { AllocationConflictDTO, AllocationStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const allocationInclude = {
  project: { select: { id: true, code: true, name: true, status: true } },
  user: { select: { id: true, name: true, email: true } },
  jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
} as const;

const createAllocationSchema = z.object({
  projectId: z.string().min(1, "请选择项目"),
  userId: z.string().min(1).nullable().optional(),
  jobRoleId: z.string().min(1).nullable().optional(),
  status: z.enum(["PROPOSED", "CONFIRMED"]).optional(),
  startDate: z.string().min(1, "请选择开始日期"),
  endDate: z.string().min(1, "请选择结束日期"),
  allocatedHoursPerWeek: z.coerce
    .number()
    .gt(0, "每周投入工时必须大于 0")
    .max(100, "每周投入工时不能超过 100 小时"),
  roleLabel: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { searchParams } = req.nextUrl;
  const projectId = searchParams.get("projectId");
  const userId = searchParams.get("userId");
  const jobRoleId = searchParams.get("jobRoleId");
  const statusParam = searchParams.get("status");

  const where: Prisma.ResourceAllocationWhereInput = {
    workspaceId: auth.activeWorkspace.id,
  };
  if (projectId) where.projectId = projectId;
  if (userId) where.userId = userId;
  if (jobRoleId) where.jobRoleId = jobRoleId;
  if (statusParam === "PROPOSED" || statusParam === "CONFIRMED") {
    where.status = statusParam as AllocationStatus;
  }

  const allocations = await prisma.resourceAllocation.findMany({
    where,
    include: allocationInclude,
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
  });

  const redactRates = shouldRedactResourceRates(auth);
  return NextResponse.json({
    allocations: allocations
      .map(serializeAllocation)
      .map((allocation) => redactAllocationRates(allocation, redactRates)),
    ...(redactRates ? { ratesRedacted: true } : {}),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;

  try {
    const body = await req.json();
    const parsed = createAllocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const access = await canManageProject(auth, parsed.data.projectId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const userId = parsed.data.userId || null;
    let jobRoleId = parsed.data.jobRoleId || null;
    if (!userId && !jobRoleId) {
      return NextResponse.json(
        { error: "请至少选择具体成员或通用岗位占位之一" },
        { status: 400 }
      );
    }

    const startDate = parseOptionalDate(parsed.data.startDate);
    const endDate = parseOptionalDate(parsed.data.endDate);
    if (!startDate || !endDate) {
      return NextResponse.json({ error: "日期格式不正确" }, { status: 400 });
    }
    if (endDate.getTime() < startDate.getTime()) {
      return NextResponse.json({ error: "结束日期不能早于开始日期" }, { status: 400 });
    }

    const [project, member, jobRole, profile] = await Promise.all([
      prisma.project.findFirst({
        where: { id: parsed.data.projectId, workspaceId },
        select: { id: true, code: true, name: true, status: true },
      }),
      userId
        ? prisma.workspaceMember.findFirst({
            where: { workspaceId, userId },
            select: { id: true, user: { select: { name: true } } },
          })
        : Promise.resolve(null),
      jobRoleId
        ? prisma.jobRole.findFirst({
            where: { workspaceId, id: jobRoleId },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
      userId
        ? prisma.resourceProfile.findFirst({
            where: { workspaceId, userId },
            select: { weeklyCapacityHours: true, jobRoleId: true },
          })
        : Promise.resolve(null),
    ]);

    if (!project) {
      return NextResponse.json({ error: "项目不存在或不属于当前空间" }, { status: 404 });
    }
    if (userId && !member) {
      return NextResponse.json({ error: "成员不存在或不属于当前空间" }, { status: 404 });
    }
    if (jobRoleId && !jobRole) {
      return NextResponse.json({ error: "岗位不存在或不属于当前空间" }, { status: 404 });
    }
    if (!jobRoleId && profile?.jobRoleId) {
      jobRoleId = profile.jobRoleId;
    }

    const effectiveStatus: AllocationStatus = auth.permissions.canManagePortfolio
      ? parsed.data.status ?? (userId ? "CONFIRMED" : "PROPOSED")
      : "PROPOSED";

    const hoursPerWeek = Math.round(parsed.data.allocatedHoursPerWeek * 10) / 10;

    let conflicts: AllocationConflictDTO | null = null;
    if (userId) {
      const [existingAllocs, holidays, timeOffs] = await Promise.all([
        prisma.resourceAllocation.findMany({
          where: {
            workspaceId,
            userId,
            project: { status: { in: ["PLANNING", "ACTIVE"] } },
          },
          include: allocationInclude,
        }),
        prisma.workspaceHoliday.findMany({
          where: { workspaceId },
          select: { date: true, name: true, isWorkday: true },
        }),
        prisma.userTimeOff.findMany({
          where: { workspaceId, userId },
          select: { userId: true, startDate: true, endDate: true, reason: true },
        }),
      ]);
      conflicts = detectAllocationConflicts(
        { userId, weeklyCapacityHours: profile?.weeklyCapacityHours ?? 40 },
        existingAllocs.map(serializeAllocation),
        {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          startDate,
          endDate,
          allocatedHoursPerWeek: hoursPerWeek,
        },
        { holidays, timeOffs }
      );
    }

    const created = await prisma.resourceAllocation.create({
      data: {
        workspaceId,
        projectId: project.id,
        userId,
        jobRoleId,
        status: effectiveStatus,
        startDate,
        endDate,
        allocatedHoursPerWeek: hoursPerWeek,
        roleLabel: parsed.data.roleLabel || null,
        notes: parsed.data.notes || null,
      },
      include: allocationInclude,
    });

    let recipientIds: string[] = [];
    if (conflicts?.hasConflict && userId) {
      const managers = await prisma.workspaceMember.findMany({
        where: { workspaceId, role: { in: ["OWNER", "ADMIN", "PMO"] } },
        select: { userId: true },
      });
      recipientIds = Array.from(new Set([...managers.map((m) => m.userId), userId]));
    }

    const targetLabel = userId
      ? member?.user.name ?? "成员"
      : `${jobRole?.name ?? "岗位"}（占位）`;
    const conflictSummary = conflicts?.hasConflict
      ? `（触发 ${conflicts.weeks.length} 周超载冲突，峰值 ${Math.max(...conflicts.weeks.map((w) => w.utilizationPct))}%）`
      : "";

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "RESOURCE_ALLOCATION_CREATED",
        entityType: "RESOURCE",
        entityId: created.id,
        entityLabel: `${project.code} / ${targetLabel}`,
        summary: `新增资源${effectiveStatus === "PROPOSED" ? "申请" : "锁定"}：${project.code} ← ${targetLabel}（${hoursPerWeek}h/周）${conflictSummary}`,
        metadata: {
          projectId: project.id,
          userId,
          jobRoleId,
          status: effectiveStatus,
          allocatedHoursPerWeek: hoursPerWeek,
          hasConflict: Boolean(conflicts?.hasConflict),
          conflictWeeks: conflicts?.weeks.length ?? 0,
        },
        ...getRequestAuditMeta(req),
      },
      notification:
        conflicts?.hasConflict && recipientIds.length > 0
          ? {
              recipientIds,
              type: "SYSTEM",
              title: `资源超载预警：${targetLabel} 在 ${project.code} 负载 >100%`,
              body: `共 ${conflicts.weeks.length} 周超出标准产能，首周 ${conflicts.weeks[0].weekStart} 预计 ${conflicts.weeks[0].projectedHours}h / ${conflicts.weeks[0].capacityHours}h（${conflicts.weeks[0].utilizationPct}%）。`,
              linkUrl: "/resources",
              entityType: "RESOURCE",
              entityId: created.id,
              includeActor: false,
            }
          : undefined,
    });

    const redactRates = shouldRedactResourceRates(auth);
    return NextResponse.json(
      {
        allocation: redactAllocationRates(serializeAllocation(created), redactRates),
        conflicts,
        ...(redactRates ? { ratesRedacted: true } : {}),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create resource allocation error:", error);
    return NextResponse.json({ error: "创建资源分配失败" }, { status: 500 });
  }
}
