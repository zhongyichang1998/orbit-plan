import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { computeBudgetCapWarnings, loadProjectFinanceBundle } from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import { assertProjectFinancialWritable, evaluateBudgetCapGate } from "@/lib/project-governance";
import { serializeBudgetLine } from "@/lib/serializers";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { assertChangeApprovedForGovernance } from "@/lib/change-control";
import type { ProjectStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const updateBudgetSchema = z.object({
  name: z.string().trim().min(1, "科目名称不能为空").max(120).optional(),
  type: z.enum(["CAPEX", "OPEX"]).optional(),
  category: z.enum(["LABOR", "HARDWARE", "SOFTWARE", "VENDOR", "TRAVEL", "OTHER"]).optional(),
  plannedAmount: z.coerce.number().min(0).max(1000000000).optional(),
  changeRaidItemId: z.string().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  budgetCapOverrideReason: z.string().trim().max(1000).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; budgetId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, budgetId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, status: true, portfolioId: true, programId: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const financialWriteCheck = assertProjectFinancialWritable(
    {
      workspaceType: auth.activeWorkspace.type,
      status: project.status as ProjectStatus,
      canManagePortfolio: auth.permissions.canManagePortfolio,
    },
    "BUDGET_UPDATE"
  );
  if (!financialWriteCheck.ok) {
    return NextResponse.json(
      { error: financialWriteCheck.error },
      { status: financialWriteCheck.status }
    );
  }

  const existing = await prisma.budgetLine.findFirst({
    where: { id: budgetId, projectId },
    select: { id: true, name: true, plannedAmount: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "预算科目不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateBudgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (parsed.data.changeRaidItemId) {
      const raid = await prisma.raidItem.findFirst({
        where: { id: parsed.data.changeRaidItemId, projectId, type: "CHANGE" },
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

    const nextAmount =
      parsed.data.plannedAmount !== undefined
        ? Math.round(parsed.data.plannedAmount * 100) / 100
        : existing.plannedAmount;
    const delta = Math.max(0, nextAmount - existing.plannedAmount);
    const budgetCapWarnings =
      delta > 0
        ? await computeBudgetCapWarnings(auth.activeWorkspace.id, {
            portfolioId: project.portfolioId,
            programId: project.programId,
            additionalBac: delta,
          })
        : [];
    const capGate =
      delta > 0
        ? evaluateBudgetCapGate(budgetCapWarnings, parsed.data.budgetCapOverrideReason)
        : { ok: true as const, overrideReason: null };
    if (!capGate.ok) {
      return NextResponse.json(
        {
          code: capGate.code,
          error: capGate.error,
          budgetCapWarnings: capGate.budgetCapWarnings,
        },
        { status: capGate.status }
      );
    }

    const updated = await prisma.budgetLine.update({
      where: { id: budgetId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.plannedAmount !== undefined ? { plannedAmount: nextAmount } : {}),
        ...(parsed.data.changeRaidItemId !== undefined
          ? { changeRaidItemId: parsed.data.changeRaidItemId || null }
          : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {}),
      },
      include: {
        changeRaidItem: { select: { id: true, code: true, title: true } },
      },
    });

    const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "BUDGET_UPDATED",
        entityType: "FINANCE",
        entityId: updated.id,
        entityLabel: project.code,
        summary: `变更项目「${project.name}」预算科目「${updated.name}」（¥${existing.plannedAmount.toLocaleString("zh-CN")} → ¥${updated.plannedAmount.toLocaleString("zh-CN")}）${capGate.overrideReason ? `（超帽特批：${capGate.overrideReason}）` : ""}`,
        metadata: {
          projectId,
          beforeAmount: existing.plannedAmount,
          afterAmount: updated.plannedAmount,
          changeRaidItemId: updated.changeRaidItemId,
          budgetCapWarnings,
          budgetCapOverrideReason: capGate.overrideReason,
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json({
      budgetLine: serializeBudgetLine(updated),
      evm: bundle?.evm,
      budgetCapWarnings,
    });
  } catch (error) {
    console.error("Update budget line error:", error);
    return NextResponse.json({ error: "更新预算科目失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; budgetId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, budgetId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, status: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const financialWriteCheck = assertProjectFinancialWritable(
    {
      workspaceType: auth.activeWorkspace.type,
      status: project.status as ProjectStatus,
      canManagePortfolio: auth.permissions.canManagePortfolio,
    },
    "BUDGET_DELETE"
  );
  if (!financialWriteCheck.ok) {
    return NextResponse.json(
      { error: financialWriteCheck.error },
      { status: financialWriteCheck.status }
    );
  }

  const existing = await prisma.budgetLine.findFirst({
    where: { id: budgetId, projectId },
    select: { id: true, name: true, plannedAmount: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "预算科目不存在" }, { status: 404 });
  }

  await prisma.budgetLine.delete({ where: { id: budgetId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "BUDGET_DELETED",
      entityType: "FINANCE",
      entityId: existing.id,
      entityLabel: project.code,
      summary: `删除项目「${project.name}」预算科目「${existing.name}」（原计划 ¥${existing.plannedAmount.toLocaleString("zh-CN")}）`,
      metadata: { projectId, plannedAmount: existing.plannedAmount },
      ...getRequestAuditMeta(req),
    },
  });

  const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
  return NextResponse.json({ ok: true, evm: bundle?.evm });
}
