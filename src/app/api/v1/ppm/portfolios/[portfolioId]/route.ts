import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializePortfolio } from "@/lib/serializers";
import { assertWorkspaceMember } from "@/lib/workspace-member";

export const dynamic = "force-dynamic";

const updatePortfolioSchema = z.object({
  name: z.string().trim().min(1, "组合名称不能为空").max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  strategicTheme: z.string().trim().max(120).nullable().optional(),
  status: z.enum(["ACTIVE", "ON_HOLD", "ARCHIVED"]).optional(),
  ragStatus: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  ragOverrideReason: z.string().trim().max(300).nullable().optional(),
  ownerId: z.string().nullable().optional(),
  fiscalYear: z.coerce.number().int().min(2020).max(2100).optional(),
  budgetCap: z.coerce.number().min(0, "预算上限不能为负数").optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ portfolioId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可修改项目组合" }, { status: 403 });
  }

  const { portfolioId } = await context.params;
  const existing = await prisma.portfolio.findFirst({
    where: { id: portfolioId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "项目组合不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updatePortfolioSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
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

    const updated = await prisma.portfolio.update({
      where: { id: portfolioId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
        ...(parsed.data.strategicTheme !== undefined
          ? { strategicTheme: parsed.data.strategicTheme || null }
          : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.ragStatus !== undefined ? { ragStatus: parsed.data.ragStatus } : {}),
        ...(parsed.data.ragOverrideReason !== undefined ? { ragOverrideReason: parsed.data.ragOverrideReason || null } : {}),
        ...(nextOwnerId !== undefined ? { ownerId: nextOwnerId } : {}),
        ...(parsed.data.fiscalYear !== undefined ? { fiscalYear: parsed.data.fiscalYear } : {}),
        ...(parsed.data.budgetCap !== undefined ? { budgetCap: parsed.data.budgetCap } : {}),
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { programs: true, projects: true } },
      },
    });

    return NextResponse.json({ portfolio: serializePortfolio(updated) });
  } catch (error) {
    console.error("Update portfolio error:", error);
    return NextResponse.json({ error: "更新项目组合失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ portfolioId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可删除项目组合" }, { status: 403 });
  }

  const { portfolioId } = await context.params;
  const existing = await prisma.portfolio.findFirst({
    where: { id: portfolioId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "项目组合不存在" }, { status: 404 });
  }

  await prisma.portfolio.delete({ where: { id: portfolioId } });
  return NextResponse.json({ ok: true });
}
