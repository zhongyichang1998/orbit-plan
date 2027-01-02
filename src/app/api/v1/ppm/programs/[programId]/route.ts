import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeProgram } from "@/lib/serializers";
import { assertWorkspaceMember } from "@/lib/workspace-member";

export const dynamic = "force-dynamic";

const updateProgramSchema = z.object({
  name: z.string().trim().min(1, "项目群名称不能为空").max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  portfolioId: z.string().nullable().optional(),
  status: z.enum(["ACTIVE", "ON_HOLD", "ARCHIVED"]).optional(),
  ragStatus: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  ragOverrideReason: z.string().trim().max(300).nullable().optional(),
  managerId: z.string().nullable().optional(),
  budgetCap: z.coerce.number().min(0, "预算上限不能为负数").optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ programId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可修改项目群" }, { status: 403 });
  }

  const { programId } = await context.params;
  const existing = await prisma.program.findFirst({
    where: { id: programId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "项目群不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateProgramSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (parsed.data.portfolioId) {
      const portfolio = await prisma.portfolio.findFirst({
        where: { id: parsed.data.portfolioId, workspaceId: auth.activeWorkspace.id },
        select: { id: true },
      });
      if (!portfolio) {
        return NextResponse.json({ error: "所选项目组合不存在" }, { status: 400 });
      }
    }

    let nextManagerId: string | null | undefined;
    if (parsed.data.managerId !== undefined) {
      const managerCheck = await assertWorkspaceMember(
        auth.activeWorkspace.id,
        parsed.data.managerId,
        "负责人"
      );
      if (!managerCheck.ok) {
        return NextResponse.json({ error: managerCheck.error }, { status: managerCheck.status });
      }
      nextManagerId = managerCheck.userId;
    }

    const startDate = parseOptionalDate(parsed.data.startDate);
    const endDate = parseOptionalDate(parsed.data.endDate);
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.program.update({
        where: { id: programId },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description || null }
            : {}),
          ...(parsed.data.portfolioId !== undefined
            ? { portfolioId: parsed.data.portfolioId || null }
            : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(parsed.data.ragStatus !== undefined ? { ragStatus: parsed.data.ragStatus } : {}),
          ...(parsed.data.ragOverrideReason !== undefined
            ? { ragOverrideReason: parsed.data.ragOverrideReason || null }
            : {}),
          ...(nextManagerId !== undefined ? { managerId: nextManagerId } : {}),
          ...(parsed.data.budgetCap !== undefined ? { budgetCap: parsed.data.budgetCap } : {}),
          ...(startDate !== undefined ? { startDate } : {}),
          ...(endDate !== undefined ? { endDate } : {}),
        },
        include: {
          portfolio: { select: { id: true, code: true, name: true } },
          manager: { select: { id: true, name: true, email: true } },
          _count: { select: { projects: true } },
        },
      });

      // Keep child project.portfolioId consistent when a program moves portfolios
      if (parsed.data.portfolioId !== undefined) {
        await tx.project.updateMany({
          where: { programId },
          data: { portfolioId: parsed.data.portfolioId || null },
        });
        await tx.demandRequest.updateMany({
          where: { programId, status: { not: "CONVERTED" } },
          data: { portfolioId: parsed.data.portfolioId || null },
        });
      }

      return saved;
    });

    return NextResponse.json({ program: serializeProgram(updated) });
  } catch (error) {
    console.error("Update program error:", error);
    return NextResponse.json({ error: "更新项目群失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ programId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可删除项目群" }, { status: 403 });
  }

  const { programId } = await context.params;
  const existing = await prisma.program.findFirst({
    where: { id: programId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "项目群不存在" }, { status: 404 });
  }

  await prisma.program.delete({ where: { id: programId } });
  return NextResponse.json({ ok: true });
}
