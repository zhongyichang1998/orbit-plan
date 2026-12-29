import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import {
  assertProjectFinancialWritable,
  checkFinancialClosedPeriod,
} from "@/lib/project-governance";
import { parseOptionalDate, serializeCostEntry } from "@/lib/serializers";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import type { ProjectStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const updateCostSchema = z.object({
  budgetLineId: z.string().nullable().optional(),
  title: z.string().trim().min(1, "请输入费用摘要").max(160).optional(),
  type: z.enum(["CAPEX", "OPEX"]).optional(),
  category: z.enum(["LABOR", "HARDWARE", "SOFTWARE", "VENDOR", "TRAVEL", "OTHER"]).optional(),
  amount: z.coerce.number().gt(0, "费用金额必须大于 0").max(1000000000).optional(),
  incurredDate: z.string().min(1, "请选择发生日期").optional(),
  vendor: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; costId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, costId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, autoLaborCosting: true, status: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const financialWriteCheck = assertProjectFinancialWritable(
    {
      workspaceType: auth.activeWorkspace.type,
      status: project.status as ProjectStatus,
    },
    "COST_UPDATE"
  );
  if (!financialWriteCheck.ok) {
    return NextResponse.json(
      { error: financialWriteCheck.error },
      { status: financialWriteCheck.status }
    );
  }

  const existing = await prisma.costEntry.findFirst({
    where: { id: costId, projectId },
    select: {
      id: true,
      title: true,
      type: true,
      category: true,
      amount: true,
      incurredDate: true,
      budgetLineId: true,
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "费用记录不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateCostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const workspaceRow = await prisma.workspace.findUnique({
      where: { id: auth.activeWorkspace.id },
      select: { financialClosedThrough: true },
    });

    // Lock check on original incurredDate
    const existingClosedCheck = checkFinancialClosedPeriod(
      existing.incurredDate,
      workspaceRow?.financialClosedThrough
    );
    if (!existingClosedCheck.ok) {
      return NextResponse.json(
        { error: existingClosedCheck.error },
        { status: existingClosedCheck.status }
      );
    }

    // Lock check on updated incurredDate if provided
    let nextIncurredDate: Date | undefined;
    if (parsed.data.incurredDate !== undefined) {
      const parsedDate = parseOptionalDate(parsed.data.incurredDate);
      if (!parsedDate) {
        return NextResponse.json({ error: "发生日期格式不正确" }, { status: 400 });
      }
      const nextClosedCheck = checkFinancialClosedPeriod(
        parsedDate,
        workspaceRow?.financialClosedThrough
      );
      if (!nextClosedCheck.ok) {
        return NextResponse.json(
          { error: nextClosedCheck.error },
          { status: nextClosedCheck.status }
        );
      }
      nextIncurredDate = parsedDate;
    }

    // Anti-double-counting guard
    const effectiveCategory = parsed.data.category ?? existing.category;
    if (project.autoLaborCosting && effectiveCategory === "LABOR") {
      return NextResponse.json(
        {
          error:
            "该项目已开启工时自动核算人力成本，禁止将手工费用设为「人力成本」（外包请选择「外包/供应商」，或在项目设置中关闭工时自动核算）",
        },
        { status: 409 }
      );
    }

    if (parsed.data.budgetLineId) {
      const budgetLine = await prisma.budgetLine.findFirst({
        where: { id: parsed.data.budgetLineId, projectId },
        select: { id: true },
      });
      if (!budgetLine) {
        return NextResponse.json({ error: "所选预算科目不存在" }, { status: 400 });
      }
    }

    const nextAmount =
      parsed.data.amount !== undefined
        ? Math.round(parsed.data.amount * 100) / 100
        : undefined;

    const updated = await prisma.costEntry.update({
      where: { id: costId },
      data: {
        ...(parsed.data.budgetLineId !== undefined
          ? { budgetLineId: parsed.data.budgetLineId || null }
          : {}),
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(nextAmount !== undefined ? { amount: nextAmount } : {}),
        ...(nextIncurredDate !== undefined ? { incurredDate: nextIncurredDate } : {}),
        ...(parsed.data.vendor !== undefined ? { vendor: parsed.data.vendor || null } : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {}),
      },
      include: {
        budgetLine: { select: { id: true, name: true } },
        recordedBy: { select: { id: true, name: true, email: true } },
      },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "COST_UPDATED",
        entityType: "FINANCE",
        entityId: updated.id,
        entityLabel: project.code,
        summary: `更新费用记录「${updated.title}」¥${updated.amount.toLocaleString("zh-CN")}（${updated.type} / ${updated.category}）`,
        metadata: {
          projectId,
          previousAmount: existing.amount,
          amount: updated.amount,
          previousCategory: existing.category,
          category: updated.category,
          type: updated.type,
          vendor: updated.vendor,
        },
        ...getRequestAuditMeta(req),
      },
    });

    const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
    const serialized = serializeCostEntry(updated);
    return NextResponse.json({ cost: serialized, evm: bundle?.evm });
  } catch (error) {
    console.error("Update cost entry error:", error);
    return NextResponse.json({ error: "更新费用失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; costId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, costId } = await context.params;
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
    },
    "COST_DELETE"
  );
  if (!financialWriteCheck.ok) {
    return NextResponse.json(
      { error: financialWriteCheck.error },
      { status: financialWriteCheck.status }
    );
  }

  const existing = await prisma.costEntry.findFirst({
    where: { id: costId, projectId },
    select: { id: true, title: true, amount: true, incurredDate: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "费用记录不存在" }, { status: 404 });
  }

  const workspaceRow = await prisma.workspace.findUnique({
    where: { id: auth.activeWorkspace.id },
    select: { financialClosedThrough: true },
  });
  const closedCheck = checkFinancialClosedPeriod(
    existing.incurredDate,
    workspaceRow?.financialClosedThrough
  );
  if (!closedCheck.ok) {
    return NextResponse.json({ error: closedCheck.error }, { status: closedCheck.status });
  }

  await prisma.costEntry.delete({ where: { id: costId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "COST_DELETED",
      entityType: "FINANCE",
      entityId: existing.id,
      entityLabel: project.code,
      summary: `删除费用记录「${existing.title}」（¥${existing.amount.toLocaleString("zh-CN")}）`,
      metadata: { projectId, amount: existing.amount },
      ...getRequestAuditMeta(req),
    },
  });

  const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
  return NextResponse.json({ ok: true, evm: bundle?.evm });
}
