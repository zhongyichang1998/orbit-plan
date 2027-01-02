import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageProject } from "@/lib/project-access";
import { serializeBaseline } from "@/lib/serializers";
import { redactBaselineBudgetForNonManager } from "@/lib/ppm-redaction";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import {
  assertChangeApprovedForGovernance,
  validateRebaselinePermission,
} from "@/lib/change-control";
import { selectTrueLeafTasks } from "@/lib/project-governance";
import { acquireAdvisoryLock } from "@/lib/db-lock";

export const dynamic = "force-dynamic";

const createBaselineSchema = z.object({
  name: z.string().trim().min(1, "请输入基线名称").max(100),
  description: z.string().trim().max(500).nullable().optional(),
  setActive: z.boolean().optional().default(true),
  changeRaidItemId: z.string().nullable().optional(),
  rebaselineReason: z.string().trim().max(1000).nullable().optional(),
});

const BASELINE_INCLUDE = {
  createdBy: { select: { id: true, name: true, email: true } },
  approvedBy: { select: { id: true, name: true, email: true } },
  changeRaidItem: { select: { id: true, code: true, title: true } },
  snapshots: true,
  budgetSnapshots: true,
} satisfies Prisma.ProjectBaselineInclude;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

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

  const baselines = await prisma.projectBaseline.findMany({
    where: { projectId },
    include: BASELINE_INCLUDE,
    orderBy: { createdAt: "desc" },
  });

  // 所有同空间成员可读取任务排期基线；非项目管理者脱敏隐藏冻结预算
  const manage = await canManageProject(auth, projectId);
  const redactBudget = !manage.ok;
  const serialized = baselines.map(serializeBaseline).map((b) =>
    redactBudget ? redactBaselineBudgetForNonManager(b) : b
  );

  return NextResponse.json({ baselines: serialized });
}

export async function POST(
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

  try {
    const body = await req.json();
    const parsed = createBaselineSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const { name, description, setActive } = parsed.data;
    const changeRaidItemId = parsed.data.changeRaidItemId?.trim() || null;
    const rebaselineReason = parsed.data.rebaselineReason?.trim() || null;

    const result = await prisma.$transaction(
      async (tx) => {
        await acquireAdvisoryLock(tx, `project_baseline:${projectId}`);
        const activeBaseline = await tx.projectBaseline.findFirst({
          where: { projectId, isActive: true },
          select: { id: true },
        });
        const permission = validateRebaselinePermission({
          workspaceType: auth.activeWorkspace.type,
          hasActiveBaseline: Boolean(activeBaseline),
          setActive,
          canManagePortfolio: auth.permissions.canManagePortfolio,
          changeRaidItemId,
          rebaselineReason,
        });
        if (!permission.ok) {
          return { ok: false as const, status: permission.status, error: permission.error };
        }

        if (changeRaidItemId) {
          const raid = await tx.raidItem.findFirst({
            where: { id: changeRaidItemId, projectId, type: "CHANGE" },
            select: { id: true, type: true, changeApprovalStatus: true },
          });
          if (!raid) {
            return {
              ok: false as const,
              status: 400,
              error: "关联的变更单（CHANGE 类型 RAID）不存在",
            };
          }
          const changeCheck = assertChangeApprovedForGovernance({
            workspaceType: auth.activeWorkspace.type,
            raid,
          });
          if (!changeCheck.ok) {
            return {
              ok: false as const,
              status: changeCheck.status,
              error: changeCheck.error,
            };
          }
        }

        const isRebaseline = setActive && Boolean(activeBaseline);
        if (setActive) {
          await tx.projectBaseline.updateMany({
            where: { projectId },
            data: { isActive: false },
          });
        }

        const tasks = await tx.wbsTask.findMany({
          where: { projectId },
          select: {
            id: true,
            parentId: true,
            type: true,
            wbsCode: true,
            title: true,
            startDate: true,
            endDate: true,
            progress: true,
            estimatedHours: true,
          },
        });
        const leafIds = new Set(selectTrueLeafTasks(tasks).map((t) => t.id));
        const budgetLines = tx.budgetLine
          ? await tx.budgetLine.findMany({
              where: { projectId },
              select: { id: true, name: true, type: true, category: true, plannedAmount: true },
            })
          : [];
        const bacSnapshot = round2(
          budgetLines.reduce((sum, line) => sum + Math.max(0, line.plannedAmount), 0)
        );

        const created = await tx.projectBaseline.create({
          data: {
            projectId,
            name,
            description: description ?? null,
            isActive: setActive,
            bacSnapshot,
            changeRaidItemId,
            rebaselineReason,
            approvedById: isRebaseline ? auth.user.id : null,
            createdById: auth.user.id,
            snapshots: {
              create: tasks.map((t) => ({
                taskId: t.id,
                wbsCode: t.wbsCode,
                title: t.title,
                startDate: t.startDate,
                endDate: t.endDate,
                progress: t.progress,
                estimatedHours: t.estimatedHours,
                isLeaf: leafIds.has(t.id),
              })),
            },
            budgetSnapshots: {
              create: budgetLines.map((line) => ({
                budgetLineId: line.id,
                name: line.name,
                type: line.type,
                category: line.category,
                plannedAmount: line.plannedAmount,
              })),
            },
          },
          include: BASELINE_INCLUDE,
        });

        const baselines = await tx.projectBaseline.findMany({
          where: { projectId },
          include: BASELINE_INCLUDE,
          orderBy: { createdAt: "desc" },
        });

        return {
          ok: true as const,
          created,
          baselines,
          budgetSnapshotCount: budgetLines.length,
          isRebaseline,
        };
      },
      { timeout: 15000, maxWait: 5000 }
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const { created, baselines, budgetSnapshotCount, isRebaseline } = result;

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: isRebaseline ? "BASELINE_REBASELINED" : "BASELINE_CREATED",
        entityType: "BASELINE",
        entityId: created.id,
        entityLabel: created.name,
        summary: isRebaseline
          ? `重设项目生效基线「${created.name}」`
          : `创建项目基线「${created.name}」`,
        metadata: {
          projectId,
          baselineId: created.id,
          name: created.name,
          bacSnapshot: created.bacSnapshot,
          budgetSnapshotCount,
          changeRaidItemId,
          rebaselineReason,
          approvedById: created.approvedById,
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json(
      {
        baseline: serializeBaseline(created),
        baselines: baselines.map(serializeBaseline),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create baseline error:", error);
    return NextResponse.json({ error: "保存计划基线失败" }, { status: 500 });
  }
}
