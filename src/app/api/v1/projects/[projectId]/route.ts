import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import {
  parseOptionalDate,
  serializeProject,
  serializeWbsTask,
} from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import {
  computeBudgetCapWarnings,
  validateProgramPortfolioHierarchy,
} from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import {
  applyProjectUpdateTransaction,
  buildProjectDeletedGovernanceEvent,
  buildProjectUpdatedGovernanceEvent,
  evaluateProjectDeletionGate,
  evaluateProjectRagOverrideGate,
  evaluateProjectStatusTransitionGate,
  prepareProjectUpdateLifecycleFields,
} from "@/lib/project-lifecycle";
import {
  evaluateBudgetCapGate,
  resolveBudgetCapCheckTargets,
} from "@/lib/project-governance";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import type { ProjectStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const updateProjectSchema = z.object({
  name: z.string().trim().min(1, "项目名称不能为空").max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z
    .enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED", "CANCELLED"])
    .optional(),
  ragStatus: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional(),
  ownerId: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  portfolioId: z.string().nullable().optional(),
  programId: z.string().nullable().optional(),
  autoScheduleDates: z.boolean().optional(),
  autoLaborCosting: z.boolean().optional(),
  cancelReason: z.string().trim().max(500).nullable().optional(),
  shiftIncompleteTasks: z.boolean().optional().default(false),
  resumeShiftDays: z.coerce.number().int().min(0).max(3650).optional(),
  budgetCapOverrideReason: z.string().trim().max(1000).nullable().optional(),
  ragOverrideReason: z.string().trim().max(1000).nullable().optional(),
  closureSummary: z.string().trim().max(2000).nullable().optional(),
  closureExceptionReason: z.string().trim().max(1000).nullable().optional(),
  reopenReason: z.string().trim().max(500).nullable().optional(),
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
    include: {
      owner: { select: { id: true, name: true, email: true } },
      portfolio: { select: { id: true, code: true, name: true } },
      program: { select: { id: true, code: true, name: true } },
      sourceDemand: { select: { id: true } },
      tasks: {
        include: {
          assignee: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: { joinedAt: "asc" },
  });

  const sortedTasks = [...project.tasks]
    .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
    .map(serializeWbsTask);

  return NextResponse.json({
    project: serializeProject(project),
    tasks: sortedTasks,
    members: members.map((m) => ({
      id: m.id,
      workspaceId: m.workspaceId,
      userId: m.userId,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
      user: m.user,
    })),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const existing = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    include: { sourceDemand: { select: { id: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    // AUDIT-P1-02 反西瓜：直改 ragStatus 为 GREEN 须通过双口径 EVM 偏差校验
    const ragGate = await evaluateProjectRagOverrideGate({
      workspaceId: auth.activeWorkspace.id,
      projectId,
      workspaceType: auth.activeWorkspace.type,
      requestedRagStatus: parsed.data.ragStatus,
      previousRagStatus: existing.ragStatus,
      ragOverrideReason: parsed.data.ragOverrideReason,
    });
    if (!ragGate.ok)
      return NextResponse.json({ code: ragGate.code, error: ragGate.error }, { status: ragGate.status });

    const nextStatus = (parsed.data.status ?? existing.status) as ProjectStatus;
    const transitionGate = await evaluateProjectStatusTransitionGate({
      projectId,
      workspaceId: auth.activeWorkspace.id,
      workspaceType: auth.activeWorkspace.type,
      canManagePortfolio: auth.permissions.canManagePortfolio,
      currentStatus: existing.status as ProjectStatus,
      nextStatus,
      hasSourceDemand: Boolean(existing.sourceDemand),
      closureSummary: parsed.data.closureSummary,
      closureExceptionReason: parsed.data.closureExceptionReason,
      reopenReason: parsed.data.reopenReason,
    });
    if (!transitionGate.ok) {
      return NextResponse.json(
        {
          error: transitionGate.error,
          ...(transitionGate.blockers ? { blockers: transitionGate.blockers } : {}),
        },
        { status: transitionGate.status }
      );
    }

    if (parsed.data.ownerId) {
      const member = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: auth.activeWorkspace.id,
            userId: parsed.data.ownerId,
          },
        },
        select: { userId: true },
      });
      if (!member) {
        return NextResponse.json({ error: "所选负责人不是当前空间成员" }, { status: 400 });
      }
    }

    // Validate combined effective portfolioId & programId hierarchy
    const effectivePortfolioInput =
      parsed.data.portfolioId !== undefined ? parsed.data.portfolioId : existing.portfolioId;
    const effectiveProgramInput =
      parsed.data.programId !== undefined ? parsed.data.programId : existing.programId;

    let resolvedPortfolioId = existing.portfolioId;
    let resolvedProgramId = existing.programId;
    if (parsed.data.portfolioId !== undefined || parsed.data.programId !== undefined) {
      const hierarchy = await validateProgramPortfolioHierarchy(
        auth.activeWorkspace.id,
        effectivePortfolioInput,
        effectiveProgramInput
      );
      if (!hierarchy.ok) {
        return NextResponse.json({ error: hierarchy.error }, { status: 400 });
      }
      resolvedPortfolioId = hierarchy.portfolioId;
      resolvedProgramId = hierarchy.programId;
    }

    const capTargets = resolveBudgetCapCheckTargets({
      previousStatus: existing.status as ProjectStatus,
      nextStatus,
      previousPortfolioId: existing.portfolioId,
      previousProgramId: existing.programId,
      resolvedPortfolioId,
      resolvedProgramId,
    });
    let rebindCapWarnings: string[] = [];
    let rebindCapOverrideReason: string | null = null;
    if (capTargets) {
      const bacAgg = await prisma.budgetLine.aggregate({
        _sum: { plannedAmount: true },
        where: { projectId },
      });
      const projectBac = bacAgg._sum.plannedAmount ?? 0;
      if (projectBac > 0) {
        rebindCapWarnings = await computeBudgetCapWarnings(auth.activeWorkspace.id, {
          portfolioId: capTargets.portfolioId,
          programId: capTargets.programId,
          additionalBac: projectBac,
          excludeProjectId: projectId,
        });
        const capGate = evaluateBudgetCapGate(
          rebindCapWarnings,
          parsed.data.budgetCapOverrideReason
        );
        if (!capGate.ok) {
          return NextResponse.json(
            {
              code: capGate.code,
              error: capGate.error,
              budgetCapWarnings: capGate.budgetCapWarnings,
            },
            { status: 409 }
          );
        }
        rebindCapOverrideReason = capGate.overrideReason;
      }
    }

    const startDate = parseOptionalDate(parsed.data.startDate);
    const endDate = parseOptionalDate(parsed.data.endDate);
    const effectiveStart = startDate !== undefined ? startDate : existing.startDate;
    const effectiveEnd = endDate !== undefined ? endDate : existing.endDate;
    if (effectiveStart && effectiveEnd && effectiveEnd.getTime() < effectiveStart.getTime()) {
      return NextResponse.json({ error: "计划结束日期不能早于开始日期" }, { status: 400 });
    }

    const now = new Date();
    const lifecycle = await prepareProjectUpdateLifecycleFields({
      workspaceId: auth.activeWorkspace.id,
      projectId,
      existing: {
        status: existing.status as ProjectStatus,
        pausedAt: existing.pausedAt,
        cancelledAt: existing.cancelledAt,
        cancelReason: existing.cancelReason,
        releasedBudget: existing.releasedBudget,
      },
      requestedStatus: parsed.data.status as ProjectStatus | undefined,
      requestedCancelReason: parsed.data.cancelReason,
      requestedRagStatus: parsed.data.ragStatus,
      nextStatus,
      now,
    });
    const updated = await prisma.$transaction((tx) =>
      applyProjectUpdateTransaction(tx, {
        projectId,
        parsedData: parsed.data,
        existing: {
          status: existing.status,
          pausedAt: existing.pausedAt,
          autoScheduleDates: existing.autoScheduleDates,
          createdAt: existing.createdAt,
        },
        resolvedPortfolioId,
        resolvedProgramId,
        startDate,
        endDate,
        lifecycle,
        now,
      })
    );
    const { projectRow: hydrated, shiftedTaskCount, shiftDays, shiftedTasksList } = updated;
    await emitGovernanceEvent(
      buildProjectUpdatedGovernanceEvent({
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        hydrated,
        existing: {
          cancelledAt: existing.cancelledAt,
          cancelReason: existing.cancelReason,
          releasedBudget: existing.releasedBudget,
        },
        lifecycle,
        shiftedTaskCount,
        shiftDays,
        rebindCapWarnings,
        rebindCapOverrideReason,
        isEnterpriseCompletion: transitionGate.isEnterpriseCompletion,
        closureSnapshot: transitionGate.closureSnapshot,
        closureSummary: parsed.data.closureSummary,
        closureExceptionReason: parsed.data.closureExceptionReason,
        reopenReason:
          parsed.data.status === "ACTIVE" && existing.status === "COMPLETED"
            ? parsed.data.reopenReason
            : null,
        ragOverride: ragGate.ragOverride,
        auditMeta: getRequestAuditMeta(req),
      })
    );

    return NextResponse.json({
      project: serializeProject(hydrated),
      ...(shiftedTasksList
        ? {
            tasks: [...shiftedTasksList]
              .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
              .map(serializeWbsTask),
            shiftedTaskCount,
            shiftDays,
          }
        : {}),
    });
  } catch (error) {
    console.error("Update project error:", error);
    return NextResponse.json({ error: "更新项目失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const existing = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, ownerId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const deleteGate = await evaluateProjectDeletionGate({
    projectId,
    workspaceType: auth.activeWorkspace.type,
    canManagePortfolio: auth.permissions.canManagePortfolio,
    canManageWorkspace: auth.permissions.canManageWorkspace,
    canCreateProject: auth.permissions.canCreateProject,
    userId: auth.user.id,
    ownerId: existing.ownerId,
  });
  if (!deleteGate.ok) {
    return NextResponse.json(
      {
        error: deleteGate.error,
        ...(deleteGate.counts ? { counts: deleteGate.counts } : {}),
      },
      { status: deleteGate.status }
    );
  }

  await prisma.project.delete({ where: { id: projectId } });
  await emitGovernanceEvent(
    buildProjectDeletedGovernanceEvent({
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      existing,
      referenceCounts: deleteGate.referenceCounts,
      auditMeta: getRequestAuditMeta(req),
    })
  );

  return NextResponse.json({ ok: true });
}