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

const createCostSchema = z.object({
  budgetLineId: z.string().nullable().optional(),
  title: z.string().trim().min(1, "请输入费用摘要").max(160),
  type: z.enum(["CAPEX", "OPEX"]).default("OPEX"),
  category: z.enum(["LABOR", "HARDWARE", "SOFTWARE", "VENDOR", "TRAVEL", "OTHER"]).default("OTHER"),
  amount: z.coerce.number().gt(0, "费用金额必须大于 0").max(1000000000),
  incurredDate: z.string().min(1, "请选择发生日期"),
  vendor: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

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
    "COST_CREATE"
  );
  if (!financialWriteCheck.ok) {
    return NextResponse.json(
      { error: financialWriteCheck.error },
      { status: financialWriteCheck.status }
    );
  }

  try {
    const body = await req.json();
    const parsed = createCostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const incurredDate = parseOptionalDate(parsed.data.incurredDate);
    if (!incurredDate) {
      return NextResponse.json({ error: "发生日期格式不正确" }, { status: 400 });
    }

    // Financial closed period lock runs before anti-double-counting check (consistent with PATCH)
    const workspaceRow = await prisma.workspace.findUnique({
      where: { id: auth.activeWorkspace.id },
      select: { financialClosedThrough: true },
    });
    const closedCheck = checkFinancialClosedPeriod(
      incurredDate,
      workspaceRow?.financialClosedThrough
    );
    if (!closedCheck.ok) {
      return NextResponse.json({ error: closedCheck.error }, { status: closedCheck.status });
    }

    // Anti-double-counting guard
    if (project.autoLaborCosting && parsed.data.category === "LABOR") {
      return NextResponse.json(
        {
          error:
            "该项目已开启工时自动核算人力成本，禁止重复手工录入「人力成本」费用（外包请选择「外包/供应商」，或在项目设置中关闭工时自动核算）",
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

    const amount = Math.round(parsed.data.amount * 100) / 100;
    const created = await prisma.costEntry.create({
      data: {
        projectId,
        budgetLineId: parsed.data.budgetLineId || null,
        title: parsed.data.title,
        type: parsed.data.type,
        category: parsed.data.category,
        amount,
        incurredDate,
        vendor: parsed.data.vendor || null,
        notes: parsed.data.notes || null,
        recordedById: auth.user.id,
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
        action: "COST_RECORDED",
        entityType: "FINANCE",
        entityId: created.id,
        entityLabel: project.code,
        summary: `登记费用支出「${created.title}」¥${amount.toLocaleString("zh-CN")}（${created.type} / ${created.category}）`,
        metadata: { projectId, amount, type: created.type, category: created.category, vendor: created.vendor },
        ...getRequestAuditMeta(req),
      },
    });

    const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
    return NextResponse.json(
      { costEntry: serializeCostEntry(created), evm: bundle?.evm },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create cost entry error:", error);
    return NextResponse.json({ error: "录入费用失败" }, { status: 500 });
  }
}
