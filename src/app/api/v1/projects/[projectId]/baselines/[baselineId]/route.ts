import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageProject } from "@/lib/project-access";
import { serializeBaseline } from "@/lib/serializers";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import {
  assertChangeApprovedForGovernance,
  validateRebaselinePermission,
} from "@/lib/change-control";

export const dynamic = "force-dynamic";

const updateBaselineSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; baselineId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, baselineId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const existing = await prisma.projectBaseline.findFirst({
    where: { id: baselineId, projectId },
    select: {
      id: true,
      name: true,
      isActive: true,
      changeRaidItemId: true,
      rebaselineReason: true,
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "基线不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateBaselineSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const activating = parsed.data.isActive === true && existing.isActive !== true;
    const deactivating = existing.isActive === true && parsed.data.isActive === false;
    const changeRaidItemId = parsed.data.changeRaidItemId?.trim() || null;
    const rebaselineReason = parsed.data.rebaselineReason?.trim() || null;

    if (
      deactivating &&
      auth.activeWorkspace.type === "ENTERPRISE" &&
      !auth.permissions.canManagePortfolio
    ) {
      return NextResponse.json(
        { error: "仅 PMO 及以上角色可停用生效基线" },
        { status: 403 }
      );
    }

    const otherActive = activating
      ? await prisma.projectBaseline.findFirst({
          where: { projectId, isActive: true, id: { not: baselineId } },
          select: { id: true },
        })
      : null;
    const hasOtherActive = Boolean(otherActive);

    const effectiveChangeRaidItemId =
      parsed.data.changeRaidItemId !== undefined
        ? parsed.data.changeRaidItemId?.trim() || null
        : existing.changeRaidItemId;
    const effectiveRebaselineReason =
      parsed.data.rebaselineReason !== undefined
        ? parsed.data.rebaselineReason?.trim() || null
        : existing.rebaselineReason;

    if (activating) {
      const permission = validateRebaselinePermission({
        workspaceType: auth.activeWorkspace.type,
        hasActiveBaseline: hasOtherActive,
        setActive: true,
        canManagePortfolio: auth.permissions.canManagePortfolio,
        changeRaidItemId: effectiveChangeRaidItemId,
        rebaselineReason: effectiveRebaselineReason,
      });
      if (!permission.ok) {
        return NextResponse.json({ error: permission.error }, { status: permission.status });
      }
    }

    if (effectiveChangeRaidItemId) {
      const raid = await prisma.raidItem.findFirst({
        where: { id: effectiveChangeRaidItemId, projectId, type: "CHANGE" },
        select: { id: true, type: true, changeApprovalStatus: true },
      });
      if (!raid) {
        return NextResponse.json(
          { error: "关联的变更单（CHANGE 类型 RAID）不存在" },
          { status: 400 }
        );
      }
      const changeCheck = assertChangeApprovedForGovernance({
        workspaceType: auth.activeWorkspace.type,
        raid,
      });
      if (!changeCheck.ok) {
        return NextResponse.json({ error: changeCheck.error }, { status: changeCheck.status });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (activating) {
        await tx.projectBaseline.updateMany({
          where: { projectId },
          data: { isActive: false },
        });
      }
      return tx.projectBaseline.update({
        where: { id: baselineId },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
          ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
          ...(parsed.data.changeRaidItemId !== undefined ? { changeRaidItemId } : {}),
          ...(parsed.data.rebaselineReason !== undefined ? { rebaselineReason } : {}),
          ...(activating && hasOtherActive ? { approvedById: auth.user.id } : {}),
        },
        include: BASELINE_INCLUDE,
      });
    });

    if (activating || deactivating) {
      await emitGovernanceEvent({
        audit: {
          workspaceId: auth.activeWorkspace.id,
          actorId: auth.user.id,
          action: activating
            ? hasOtherActive
              ? "BASELINE_REBASELINED"
              : "BASELINE_ACTIVATED"
            : "BASELINE_DEACTIVATED",
          entityType: "BASELINE",
          entityId: updated.id,
          entityLabel: updated.name,
          summary: activating
            ? hasOtherActive
              ? `重设项目生效基线「${updated.name}」`
              : `激活项目基线「${updated.name}」`
            : `停用项目基线「${updated.name}」`,
          metadata: {
            projectId,
            baselineId: updated.id,
            name: updated.name,
            changeRaidItemId: updated.changeRaidItemId ?? null,
            rebaselineReason: updated.rebaselineReason ?? null,
            approvedById: updated.approvedById ?? null,
          },
          ...getRequestAuditMeta(req),
        },
      });
    }

    return NextResponse.json({ baseline: serializeBaseline(updated) });
  } catch (error) {
    console.error("Update baseline error:", error);
    return NextResponse.json({ error: "更新基线失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; baselineId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, baselineId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const existing = await prisma.projectBaseline.findFirst({
    where: { id: baselineId, projectId },
    select: { id: true, isActive: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "基线不存在" }, { status: 404 });
  }

  if (
    auth.activeWorkspace.type === "ENTERPRISE" &&
    existing.isActive &&
    !auth.permissions.canManagePortfolio
  ) {
    return NextResponse.json(
      { error: "仅 PMO 及以上角色可删除生效基线" },
      { status: 403 }
    );
  }

  await prisma.projectBaseline.delete({ where: { id: baselineId } });
  return NextResponse.json({ ok: true });
}
