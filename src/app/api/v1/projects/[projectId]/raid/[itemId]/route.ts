import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canMutateProjectTasks } from "@/lib/project-access";
import { parseOptionalDate, serializeRaidItem } from "@/lib/serializers";
import { emitGovernanceEvent, getRequestAuditMeta, recordAuditLog } from "@/lib/governance";
import { validateChangeApprovalTransition } from "@/lib/change-control";
import { assertWorkspaceMember } from "@/lib/workspace-member";
import { acquireAdvisoryLock } from "@/lib/db-lock";
import type { ChangeApprovalStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const updateRaidSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["OPEN", "IN_PROGRESS", "MITIGATED", "RESOLVED", "CLOSED"]).optional(),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  probability: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).nullable().optional(),
  mitigationPlan: z.string().trim().max(2000).nullable().optional(),
  ownerId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  changeApprovalStatus: z
    .enum(["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "IMPLEMENTED"])
    .optional(),
  impactScheduleDays: z.number().int().nullable().optional(),
  impactBudget: z.number().nullable().optional(),
  changeReviewNotes: z.string().trim().max(2000).nullable().optional(),
  reviewNotes: z.string().trim().max(2000).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; itemId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, itemId } = await context.params;
  // 终态项目仍允许 RAID 更新（结项后复盘/关闭 RAID 的正常流程）
  const access = await canMutateProjectTasks(auth, projectId, { allowTerminalStatus: true });
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const existing = await prisma.raidItem.findFirst({
    where: { id: itemId, projectId },
  });
  if (!existing) {
    return NextResponse.json({ error: "RAID 记录不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateRaidSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const isChange = existing.type === "CHANGE";
    const isEnterprise = auth.activeWorkspace.type === "ENTERPRISE";
    const canManagePortfolio = auth.permissions.canManagePortfolio;
    const reviewNotes = parsed.data.changeReviewNotes ?? parsed.data.reviewNotes ?? null;
    const notesProvided =
      parsed.data.changeReviewNotes !== undefined || parsed.data.reviewNotes !== undefined;
    const previousStatus = (existing.changeApprovalStatus ?? "DRAFT") as ChangeApprovalStatus;
    const requestedStatus = parsed.data.changeApprovalStatus;
    const statusChanged =
      requestedStatus !== undefined && requestedStatus !== previousStatus;
    const enteringReviewOutcome =
      statusChanged && (requestedStatus === "APPROVED" || requestedStatus === "REJECTED");

    if (isEnterprise && notesProvided && !enteringReviewOutcome && !canManagePortfolio) {
      return NextResponse.json(
        { error: "仅 PMO 及以上角色可填写或修改变更审批意见" },
        { status: 403 }
      );
    }

    const impactScheduleChanged =
      parsed.data.impactScheduleDays !== undefined &&
      parsed.data.impactScheduleDays !== (existing.impactScheduleDays ?? null);
    const impactBudgetChanged =
      parsed.data.impactBudget !== undefined &&
      parsed.data.impactBudget !== (existing.impactBudget ?? null);
    if (
      isChange &&
      isEnterprise &&
      (previousStatus === "APPROVED" || previousStatus === "IMPLEMENTED") &&
      (impactScheduleChanged || impactBudgetChanged) &&
      !canManagePortfolio
    ) {
      return NextResponse.json(
        { error: "已批准或已实施的变更单影响评估仅 PMO 及以上角色可修改" },
        { status: 403 }
      );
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

    let nextChangeStatus: ChangeApprovalStatus | undefined;
    const data: Record<string, unknown> = {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
      ...(parsed.data.severity !== undefined ? { severity: parsed.data.severity } : {}),
      ...(parsed.data.probability !== undefined ? { probability: parsed.data.probability } : {}),
      ...(parsed.data.mitigationPlan !== undefined
        ? { mitigationPlan: parsed.data.mitigationPlan }
        : {}),
      ...(nextOwnerId !== undefined ? { ownerId: nextOwnerId } : {}),
      ...(dueDate !== undefined ? { dueDate } : {}),
    };

    if (isChange) {
      if (parsed.data.impactScheduleDays !== undefined) {
        data.impactScheduleDays = parsed.data.impactScheduleDays;
      }
      if (parsed.data.impactBudget !== undefined) {
        data.impactBudget = parsed.data.impactBudget;
      }
      if (statusChanged) {
        const next = requestedStatus;
        const check = validateChangeApprovalTransition({
          workspaceType: auth.activeWorkspace.type,
          currentStatus: previousStatus,
          nextStatus: next,
          canManagePortfolio,
          reviewNotes,
        });
        if (!check.ok) {
          return NextResponse.json({ error: check.error }, { status: check.status });
        }
        nextChangeStatus = next;
        data.changeApprovalStatus = next;
        if (next === "APPROVED" || next === "REJECTED") {
          data.changeReviewedById = auth.user.id;
          data.changeReviewedAt = new Date();
          data.changeReviewNotes = reviewNotes?.trim() || null;
        }
      } else if (requestedStatus === undefined && notesProvided) {
        data.changeReviewNotes = reviewNotes?.trim() || null;
      }
    }

    const updated = await prisma.raidItem.update({
      where: { id: itemId },
      data,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        changeReviewedBy: { select: { id: true, name: true, email: true } },
      },
    });

    const changeActionMap: Partial<Record<ChangeApprovalStatus, string>> = {
      SUBMITTED: "CHANGE_SUBMITTED",
      APPROVED: "CHANGE_APPROVED",
      REJECTED: "CHANGE_REJECTED",
      IMPLEMENTED: "CHANGE_IMPLEMENTED",
    };
    const changeAction = nextChangeStatus ? changeActionMap[nextChangeStatus] : undefined;
    if (isChange && changeAction) {
      await emitGovernanceEvent({
        audit: {
          workspaceId: auth.activeWorkspace.id,
          actorId: auth.user.id,
          action: changeAction,
          entityType: "RAID",
          entityId: updated.id,
          entityLabel: updated.code,
          summary: `变更单「${updated.code} ${updated.title}」状态更新为 ${nextChangeStatus}`,
          metadata: {
            projectId,
            fromStatus: previousStatus,
            toStatus: nextChangeStatus,
            impactScheduleDays: updated.impactScheduleDays ?? null,
            impactBudget: updated.impactBudget ?? null,
            changeReviewNotes: updated.changeReviewNotes ?? null,
          },
          ...getRequestAuditMeta(req),
        },
      });
    }

    if (
      isChange &&
      isEnterprise &&
      (previousStatus === "APPROVED" || previousStatus === "IMPLEMENTED") &&
      (impactScheduleChanged || impactBudgetChanged)
    ) {
      await emitGovernanceEvent({
        audit: {
          workspaceId: auth.activeWorkspace.id,
          actorId: auth.user.id,
          action: "CHANGE_IMPACT_UPDATED",
          entityType: "RAID",
          entityId: updated.id,
          entityLabel: updated.code,
          summary: `变更单「${updated.code} ${updated.title}」影响评估已更新`,
          metadata: {
            projectId,
            fromStatus: previousStatus,
            impactScheduleDaysBefore: existing.impactScheduleDays ?? null,
            impactScheduleDaysAfter: updated.impactScheduleDays ?? null,
            impactBudgetBefore: existing.impactBudget ?? null,
            impactBudgetAfter: updated.impactBudget ?? null,
          },
          ...getRequestAuditMeta(req),
        },
      });
    }

    return NextResponse.json({ item: serializeRaidItem(updated) });
  } catch (error) {
    console.error("Update RAID item error:", error);
    return NextResponse.json({ error: "更新 RAID 记录失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; itemId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, itemId } = await context.params;
  // 终态项目仍允许 RAID 删除（结项后清理普通 RAID 的正常流程）
  const access = await canMutateProjectTasks(auth, projectId, { allowTerminalStatus: true });
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const existing = await prisma.raidItem.findFirst({
    where: { id: itemId, projectId },
    select: {
      id: true,
      code: true,
      type: true,
      title: true,
      changeApprovalStatus: true,
      ownerId: true,
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "RAID 记录不存在" }, { status: 404 });
  }

  if (!access.isProjectManager && existing.ownerId !== auth.user.id) {
    return NextResponse.json({ error: "仅项目负责人/PM/PMO 或记录负责人可删除" }, { status: 403 });
  }

  // AUDIT-P1-04：已提交/已批准/已实施的 CHANGE 变更单，或被预算行/基线引用的 RAID 禁止物理删除；
  // 引用计数复检与删除收进同一事务，防止并发写入引用后被外键 SetNull 静默断链（TOCTOU）
  const gate = await prisma.$transaction(async (tx) => {
    await acquireAdvisoryLock(tx, `project_raid:${projectId}`);
    const freshRow =
      typeof tx.raidItem?.findFirst === "function"
        ? await tx.raidItem.findFirst({
            where: { id: itemId, projectId },
            select: { type: true, changeApprovalStatus: true },
          })
        : existing;
    const freshType = freshRow?.type ?? existing.type;
    const freshStatus = (freshRow?.changeApprovalStatus ?? "DRAFT") as ChangeApprovalStatus;
    const freshLocked =
      freshType === "CHANGE" &&
      (freshStatus === "SUBMITTED" ||
        freshStatus === "APPROVED" ||
        freshStatus === "IMPLEMENTED");
    const [budgetLineRefCount, baselineRefCount] = await Promise.all([
      tx.budgetLine.count({ where: { changeRaidItemId: itemId } }),
      tx.projectBaseline.count({ where: { changeRaidItemId: itemId } }),
    ]);
    if (freshLocked || budgetLineRefCount > 0 || baselineRefCount > 0) {
      const reasons: string[] = [];
      if (freshLocked) {
        reasons.push(`变更单审批状态为 ${freshStatus}，已进入审批/实施环节`);
      }
      if (budgetLineRefCount > 0) reasons.push(`已被 ${budgetLineRefCount} 条预算行引用`);
      if (baselineRefCount > 0) reasons.push(`已被 ${baselineRefCount} 个计划基线引用`);
      return { ok: false as const, reasons };
    }
    await tx.raidItem.delete({ where: { id: itemId } });
    return { ok: true as const };
  });
  if (!gate.ok) {
    return NextResponse.json(
      {
        error: `禁止物理删除 RAID 记录「${existing.code} ${existing.title}」：${gate.reasons.join("；")}。请通过状态流转或冲销处理，保留变更依据与审计链`,
      },
      { status: 409 }
    );
  }
  await recordAuditLog({
    workspaceId: auth.activeWorkspace.id,
    actorId: auth.user.id,
    action: "RAID_DELETED",
    entityType: "RAID",
    entityId: itemId,
    entityLabel: existing.code,
    summary: `删除 RAID 记录「${existing.code} ${existing.title}」（类型：${existing.type}）`,
    metadata: {
      projectId,
      type: existing.type,
      changeApprovalStatus: existing.changeApprovalStatus ?? null,
    },
    ...getRequestAuditMeta(req),
  });
  return NextResponse.json({ ok: true });
}
