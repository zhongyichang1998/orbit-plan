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

const createBudgetSchema = z.object({
  name: z.string().trim().min(1, "请输入预算科目名称").max(120),
  type: z.enum(["CAPEX", "OPEX"]).default("OPEX"),
  category: z.enum(["LABOR", "HARDWARE", "SOFTWARE", "VENDOR", "TRAVEL", "OTHER"]).default("LABOR"),
  plannedAmount: z.coerce.number().min(0, "预算金额不能为负数").max(1000000000),
  changeRaidItemId: z.string().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  budgetCapOverrideReason: z.string().trim().max(1000).nullable().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
  if (!bundle) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  return NextResponse.json(bundle);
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
    "BUDGET_CREATE"
  );
  if (!financialWriteCheck.ok) {
    return NextResponse.json(
      { error: financialWriteCheck.error },
      { status: financialWriteCheck.status }
    );
  }

  try {
    const body = await req.json();
    const parsed = createBudgetSchema.safeParse(body);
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

    const plannedAmount = Math.round(parsed.data.plannedAmount * 100) / 100;
    const budgetCapWarnings = await computeBudgetCapWarnings(auth.activeWorkspace.id, {
      portfolioId: project.portfolioId,
      programId: project.programId,
      additionalBac: plannedAmount,
    });
    const capGate = evaluateBudgetCapGate(
      budgetCapWarnings,
      parsed.data.budgetCapOverrideReason
    );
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

    const created = await prisma.budgetLine.create({
      data: {
        projectId,
        name: parsed.data.name,
        type: parsed.data.type,
        category: parsed.data.category,
        plannedAmount,
        changeRaidItemId: parsed.data.changeRaidItemId || null,
        notes: parsed.data.notes || null,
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
        action: "BUDGET_CREATED",
        entityType: "FINANCE",
        entityId: created.id,
        entityLabel: project.code,
        summary: `为项目「${project.name}」新增预算科目「${created.name}」¥${plannedAmount.toLocaleString("zh-CN")}（${created.type}）${capGate.overrideReason ? `（超帽特批：${capGate.overrideReason}）` : ""}`,
        metadata: {
          projectId,
          type: created.type,
          category: created.category,
          plannedAmount,
          changeRaidItemId: created.changeRaidItemId,
          budgetCapWarnings,
          budgetCapOverrideReason: capGate.overrideReason,
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json(
      { budgetLine: serializeBudgetLine(created), evm: bundle?.evm, budgetCapWarnings },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create budget line error:", error);
    return NextResponse.json({ error: "新增预算科目失败" }, { status: 500 });
  }
}
