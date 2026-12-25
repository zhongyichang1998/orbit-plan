import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { serializeBudgetLine } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createBudgetSchema = z.object({
  name: z.string().trim().min(1, "请输入预算科目名称").max(120),
  type: z.enum(["CAPEX", "OPEX"]).default("OPEX"),
  category: z.enum(["LABOR", "HARDWARE", "SOFTWARE", "VENDOR", "TRAVEL", "OTHER"]).default("LABOR"),
  plannedAmount: z.coerce.number().min(0, "预算金额不能为负数").max(1000000000),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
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

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可维护预算科目" }, { status: 403 });
  }

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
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

    const created = await prisma.budgetLine.create({
      data: {
        projectId,
        name: parsed.data.name,
        type: parsed.data.type,
        category: parsed.data.category,
        plannedAmount: Math.round(parsed.data.plannedAmount * 100) / 100,
        notes: parsed.data.notes || null,
      },
    });

    const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
    return NextResponse.json(
      { budgetLine: serializeBudgetLine(created), evm: bundle?.evm },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create budget line error:", error);
    return NextResponse.json({ error: "新增预算科目失败" }, { status: 500 });
  }
}
