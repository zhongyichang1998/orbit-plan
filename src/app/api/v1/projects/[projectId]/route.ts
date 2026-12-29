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
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import {
  computeBudgetCapWarnings,
  loadProjectFinanceBundle,
  validateProgramPortfolioHierarchy,
} from "@/lib/project-finance";
import { canManageProject, ensureProjectMember } from "@/lib/project-access";
import {
  collectProjectClosureSnapshot,
  countProjectDeletionReferences,
  hasProjectDeletionReferences,
  type ProjectClosureSnapshot,
} from "@/lib/project-lifecycle";
import {
  evaluateBudgetCapGate,
  resolveBudgetCapCheckTargets,
  validateProjectStatusTransition,
} from "@/lib/project-governance";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { addUtcDays, diffUtcDays, toUtcDay } from "@/lib/work-calendar";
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

    const nextStatus = (parsed.data.status ?? existing.status) as ProjectStatus;

    let enforceDemandIntake = false;
    if (auth.activeWorkspace.type === "ENTERPRISE" && nextStatus !== existing.status) {
      const ws = await prisma.workspace.findUnique({
        where: { id: auth.activeWorkspace.id },
        select: { enforceDemandIntake: true },
      });
      enforceDemandIntake = Boolean(ws?.enforceDemandIntake);
    }

    const isEnterpriseCompletion =
      auth.activeWorkspace.type === "ENTERPRISE" &&
      nextStatus === "COMPLETED" &&
      existing.status !== "COMPLETED";
    let closureSnapshot: ProjectClosureSnapshot | null = null;
    if (isEnterpriseCompletion) {
      closureSnapshot = await collectProjectClosureSnapshot(projectId);
    }

    const transitionCheck = validateProjectStatusTransition({
      workspaceType: auth.activeWorkspace.type,
      enforceDemandIntake,
      canManagePortfolio: auth.permissions.canManagePortfolio,
      currentStatus: existing.status as ProjectStatus,
      nextStatus,
      hasSourceDemand: Boolean(existing.sourceDemand),
      closureSummary: parsed.data.closureSummary,
      closureExceptionReason: parsed.data.closureExceptionReason,
      closureBlockers: closureSnapshot?.blockers ?? [],
      reopenReason: parsed.data.reopenReason,
    });
    if (!transitionCheck.ok) {
      return NextResponse.json(
        {
          error: transitionCheck.error,
          ...(transitionCheck.blockers ? { blockers: transitionCheck.blockers } : {}),
        },
        { status: transitionCheck.status }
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
    let releasedBudgetUpdate: number | undefined;
    let pausedAtUpdate: Date | null | undefined;
    let cancelledAtUpdate: Date | null | undefined;
    let cancelReasonUpdate: string | null | undefined =
      parsed.data.cancelReason !== undefined ? parsed.data.cancelReason || null : undefined;
    let ragStatusUpdate = parsed.data.ragStatus;

    if (parsed.data.status === "ON_HOLD" && existing.status !== "ON_HOLD") {
      pausedAtUpdate = now;
    } else if (parsed.data.status === "ACTIVE" && existing.status === "ON_HOLD") {
      pausedAtUpdate = null;
    }

    const isReactivatingFromCancelled =
      existing.status === "CANCELLED" &&
      (nextStatus === "ACTIVE" || nextStatus === "PLANNING");

    if (parsed.data.status === "CANCELLED" && existing.status !== "CANCELLED") {
      const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
      const bac = bundle?.evm.bac ?? 0;
      const ac = bundle?.evm.ac ?? 0;
      releasedBudgetUpdate = Math.max(0, Math.round((bac - ac) * 100) / 100);
      cancelledAtUpdate = now;
      ragStatusUpdate = "RED";
    } else if (isReactivatingFromCancelled) {
      cancelledAtUpdate = null;
      cancelReasonUpdate = null;
      releasedBudgetUpdate = 0;
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: projectId },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description }
            : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(ragStatusUpdate !== undefined ? { ragStatus: ragStatusUpdate } : {}),
          ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
          ...(parsed.data.ownerId !== undefined ? { ownerId: parsed.data.ownerId } : {}),
          ...(parsed.data.portfolioId !== undefined || parsed.data.programId !== undefined
            ? { portfolioId: resolvedPortfolioId, programId: resolvedProgramId }
            : {}),
          ...(startDate !== undefined ? { startDate } : {}),
          ...(endDate !== undefined ? { endDate } : {}),
          ...(parsed.data.autoScheduleDates !== undefined
            ? { autoScheduleDates: parsed.data.autoScheduleDates }
            : {}),
          ...(parsed.data.autoLaborCosting !== undefined
            ? { autoLaborCosting: parsed.data.autoLaborCosting }
            : {}),
          ...(cancelReasonUpdate !== undefined ? { cancelReason: cancelReasonUpdate } : {}),
          ...(pausedAtUpdate !== undefined ? { pausedAt: pausedAtUpdate } : {}),
          ...(cancelledAtUpdate !== undefined ? { cancelledAt: cancelledAtUpdate } : {}),
          ...(releasedBudgetUpdate !== undefined
            ? { releasedBudget: releasedBudgetUpdate }
            : {}),
        },
      });

      if (parsed.data.ownerId) {
        await ensureProjectMember(tx, projectId, parsed.data.ownerId, "PM");
      }

      // Stop-loss closure: preserve sunk costs/timesheets, release future resource allocations
      if (parsed.data.status === "CANCELLED" && existing.status !== "CANCELLED") {
        await tx.resourceAllocation.deleteMany({
          where: { projectId, startDate: { gte: now } },
        });
        await tx.resourceAllocation.updateMany({
          where: { projectId, startDate: { lt: now }, endDate: { gt: now } },
          data: { endDate: now },
        });
      }

      let shiftedTaskCount = 0;
      let shiftDays = 0;
      let shiftedTasksList: Array<Awaited<ReturnType<typeof tx.wbsTask.findMany<{ include: { assignee: { select: { id: true; name: true; email: true } } } }>>>[number]> | null = null;
      const isResuming = existing.status === "ON_HOLD" && parsed.data.status === "ACTIVE";
      if (isResuming && parsed.data.shiftIncompleteTasks) {
        const pausedDay = existing.pausedAt ? toUtcDay(existing.pausedAt) : null;
        const todayUtc = toUtcDay(now)!;
        shiftDays =
          parsed.data.resumeShiftDays !== undefined
            ? parsed.data.resumeShiftDays
            : pausedDay
              ? Math.max(0, diffUtcDays(todayUtc, pausedDay))
              : 0;
        if (shiftDays > 0) {
          const allTasks = await tx.wbsTask.findMany({
            where: { projectId },
            select: { id: true, parentId: true, type: true, status: true, startDate: true, endDate: true },
          });
          const parentIds = new Set(allTasks.map((t) => t.parentId).filter((id): id is string => Boolean(id)));
          for (const t of allTasks) {
            if (t.status === "DONE") continue;
            if (t.type === "PHASE" && parentIds.has(t.id)) continue;
            if (!t.startDate && !t.endDate) continue;
            const ns = t.startDate ? addUtcDays(toUtcDay(t.startDate)!, shiftDays) : null;
            const ne = t.endDate ? addUtcDays(toUtcDay(t.endDate)!, shiftDays) : ns;
            await tx.wbsTask.update({
              where: { id: t.id },
              data: {
                ...(ns ? { startDate: ns } : {}),
                ...(ne ? { endDate: ne } : {}),
              },
            });
            shiftedTaskCount += 1;
          }
          await recalculateProjectRollups(tx, projectId);
        }
        shiftedTasksList = await tx.wbsTask.findMany({
          where: { projectId },
          include: { assignee: { select: { id: true, name: true, email: true } } },
        });
      }

      if (parsed.data.autoScheduleDates === true && !existing.autoScheduleDates) {
        await recalculateProjectRollups(tx, projectId);
      }

      const projectRow = await tx.project.findUniqueOrThrow({
        where: { id: projectId },
        include: {
          owner: { select: { id: true, name: true, email: true } },
          portfolio: { select: { id: true, code: true, name: true } },
          program: { select: { id: true, code: true, name: true } },
          sourceDemand: { select: { id: true } },
          tasks: { select: { type: true, status: true } },
        },
      });
      return { projectRow, shiftedTaskCount, shiftDays, shiftedTasksList, isResuming };
    });

    const isCancelled = parsed.data.status === "CANCELLED" && existing.status !== "CANCELLED";
    const { projectRow: hydrated, shiftedTaskCount, shiftDays, shiftedTasksList, isResuming } = updated;
    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: isCancelled
          ? "PROJECT_CANCELLED"
          : isResuming && shiftedTaskCount > 0
            ? "PROJECT_RESUMED"
            : "PROJECT_UPDATED",
        entityType: "PROJECT",
        entityId: hydrated.id,
        entityLabel: hydrated.code,
        summary: `${
          isCancelled
            ? `止损终止项目「${hydrated.name}」，释放剩余预算 ¥${(releasedBudgetUpdate ?? 0).toLocaleString("zh-CN")} 并回收未来资源分配`
            : isReactivatingFromCancelled
              ? `重启已终止项目「${hydrated.name}」（状态：${hydrated.status}，已清空止损状态字段并保留原止损记录于审计日志）`
              : isResuming && shiftedTaskCount > 0
                ? `恢复项目「${hydrated.name}」，批量顺延 ${shiftedTaskCount} 项未完成任务排期 +${shiftDays} 天`
                : `更新项目「${hydrated.name}」（状态：${hydrated.status}，健康度：${hydrated.ragStatus}）`
        }${rebindCapOverrideReason ? `（超帽特批：${rebindCapOverrideReason}）` : ""}`,
        metadata: {
          code: hydrated.code,
          status: hydrated.status,
          ragStatus: hydrated.ragStatus,
          priority: hydrated.priority,
          ...(isCancelled
            ? {
                releasedBudget: releasedBudgetUpdate ?? 0,
                cancelReason: hydrated.cancelReason,
              }
            : {}),
          ...(isReactivatingFromCancelled
            ? {
                previousCancelledAt: existing.cancelledAt?.toISOString() ?? null,
                previousCancelReason: existing.cancelReason ?? null,
                previousReleasedBudget: existing.releasedBudget ?? 0,
              }
            : {}),
          ...(isResuming && shiftedTaskCount > 0
            ? { shiftDays, shiftedTaskCount }
            : {}),
          ...(rebindCapWarnings.length > 0
            ? {
                budgetCapWarnings: rebindCapWarnings,
                budgetCapOverrideReason: rebindCapOverrideReason,
              }
            : {}),
          ...(isEnterpriseCompletion && closureSnapshot
            ? {
                closureSummary: parsed.data.closureSummary?.trim() ?? null,
                closureExceptionReason:
                  parsed.data.closureExceptionReason?.trim() || null,
                closureSnapshot: {
                  incompleteLeafTaskCount: closureSnapshot.incompleteLeafTaskCount,
                  unapprovedMilestoneDeliverableCount:
                    closureSnapshot.unapprovedMilestoneDeliverableCount,
                  openCriticalRaidCount: closureSnapshot.openCriticalRaidCount,
                  incompleteLeafTaskSamples: closureSnapshot.incompleteLeafTaskSamples,
                  unapprovedMilestoneDeliverableSamples:
                    closureSnapshot.unapprovedMilestoneDeliverableSamples,
                  openCriticalRaidSamples: closureSnapshot.openCriticalRaidSamples,
                },
              }
            : {}),
          ...(parsed.data.status === "ACTIVE" &&
          existing.status === "COMPLETED" &&
          parsed.data.reopenReason
            ? { reopenReason: parsed.data.reopenReason.trim() }
            : {}),
        },
        ...getRequestAuditMeta(req),
      },
      webhook: {
        event: "project.updated",
        data: {
          projectId: hydrated.id,
          code: hydrated.code,
          name: hydrated.name,
          status: hydrated.status,
          ragStatus: hydrated.ragStatus,
        },
      },
    });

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

  const canDelete =
    auth.activeWorkspace.type === "ENTERPRISE"
      ? auth.permissions.canManagePortfolio || auth.permissions.canManageWorkspace
      : auth.permissions.canManageWorkspace ||
        (auth.permissions.canCreateProject && existing.ownerId === auth.user.id);

  if (!canDelete) {
    return NextResponse.json(
      {
        error:
          auth.activeWorkspace.type === "ENTERPRISE"
            ? "仅 PMO 及以上角色或空间管理员可删除项目"
            : "仅空间管理员或项目负责人可删除项目",
      },
      { status: 403 }
    );
  }

  const referenceCounts = await countProjectDeletionReferences(projectId);
  if (hasProjectDeletionReferences(referenceCounts)) {
    return NextResponse.json(
      {
        error:
          "该项目仍关联业务数据（工时/费用/预算/基线/RAID/交付物/周报），禁止物理删除，请改用「终止并归档」保留历史与审计记录",
        counts: referenceCounts,
      },
      { status: 409 }
    );
  }

  await prisma.project.delete({ where: { id: projectId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "PROJECT_DELETED",
      entityType: "PROJECT",
      entityId: existing.id,
      entityLabel: existing.code,
      summary: `删除空壳项目「${existing.name}」（${existing.code}）`,
      metadata: {
        code: existing.code,
        name: existing.name,
        referenceCounts,
      },
      ...getRequestAuditMeta(req),
    },
    webhook: {
      event: "project.deleted",
      data: {
        projectId: existing.id,
        code: existing.code,
        name: existing.name,
      },
    },
  });

  return NextResponse.json({ ok: true });
}
