import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { serializeBudgetLine } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateBudgetSchema = z.object({
  name: z.string().trim().min(1, "科目名称不能为空").max(120).optional(),
  type: z.enum(["CAPEX", "OPEX"]).optional(),
  category: z.enum(["LABOR", "HARDWARE", "SOFTWARE", "VENDOR", "TRAVEL", "OTHER"]).optional(),
  plannedAmount: z.coerce.number().min(0).max(1000000000).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; budgetId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可修改预算科目" }, { status: 403 });
  }

  const { projectId, budgetId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.budgetLine.findFirst({
    where: { id: budgetId, projectId },
    select: { id: true },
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

    const updated = await prisma.budgetLine.update({
      where: { id: budgetId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.plannedAmount !== undefined
          ? { plannedAmount: Math.round(parsed.data.plannedAmount * 100) / 100 }
          : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {}),
      },
    });

    const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
    return NextResponse.json({ budgetLine: serializeBudgetLine(updated), evm: bundle?.evm });
  } catch (error) {
    console.error("Update budget line error:", error);
    return NextResponse.json({ error: "更新预算科目失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; budgetId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可删除预算科目" }, { status: 403 });
  }

  const { projectId, budgetId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.budgetLine.findFirst({
    where: { id: budgetId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "预算科目不存在" }, { status: 404 });
  }

  await prisma.budgetLine.delete({ where: { id: budgetId } });
  const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
  return NextResponse.json({ ok: true, evm: bundle?.evm });
}
