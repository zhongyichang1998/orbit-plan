import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { computeDemandWeightedScore } from "@/lib/ppm";
import { serializeDemandRequest } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const demandInclude = {
  requester: { select: { id: true, name: true, email: true } },
  reviewer: { select: { id: true, name: true, email: true } },
  portfolio: { select: { id: true, code: true, name: true } },
  program: { select: { id: true, code: true, name: true } },
  convertedProject: { select: { id: true, code: true, name: true } },
};

const updateDemandSchema = z.object({
  title: z.string().trim().min(1, "标题不能为空").max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  businessCase: z.string().trim().max(2000).nullable().optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional(),
  portfolioId: z.string().nullable().optional(),
  programId: z.string().nullable().optional(),
  estimatedBudget: z.coerce.number().min(0).optional(),
  expectedBenefit: z.coerce.number().min(0).optional(),
  strategicScore: z.coerce.number().int().min(1).max(5).optional(),
  valueScore: z.coerce.number().int().min(1).max(5).optional(),
  urgencyScore: z.coerce.number().int().min(1).max(5).optional(),
  riskScore: z.coerce.number().int().min(1).max(5).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ demandId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { demandId } = await context.params;
  const workspaceId = auth.activeWorkspace.id;
  const existing = await prisma.demandRequest.findFirst({
    where: { id: demandId, workspaceId },
  });
  if (!existing) {
    return NextResponse.json({ error: "需求不存在" }, { status: 404 });
  }

  const isRequester = existing.requesterId === auth.user.id;
  const canEdit =
    auth.permissions.canManagePortfolio ||
    (isRequester && (existing.status === "DRAFT" || existing.status === "REJECTED"));
  if (!canEdit) {
    return NextResponse.json({ error: "无权修改当前状态下的需求" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = updateDemandSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    let portfolioUpdate = parsed.data.portfolioId;
    if (parsed.data.programId) {
      const program = await prisma.program.findFirst({
        where: { id: parsed.data.programId, workspaceId },
        select: { id: true, portfolioId: true },
      });
      if (!program) {
        return NextResponse.json({ error: "所选项目群不存在" }, { status: 400 });
      }
      if (portfolioUpdate === undefined && program.portfolioId) {
        portfolioUpdate = program.portfolioId;
      }
    }

    if (portfolioUpdate) {
      const portfolio = await prisma.portfolio.findFirst({
        where: { id: portfolioUpdate, workspaceId },
        select: { id: true },
      });
      if (!portfolio) {
        return NextResponse.json({ error: "所选项目组合不存在" }, { status: 400 });
      }
    }

    const strategicScore = parsed.data.strategicScore ?? existing.strategicScore;
    const valueScore = parsed.data.valueScore ?? existing.valueScore;
    const urgencyScore = parsed.data.urgencyScore ?? existing.urgencyScore;
    const riskScore = parsed.data.riskScore ?? existing.riskScore;
    const weightedScore = computeDemandWeightedScore({
      strategicScore,
      valueScore,
      urgencyScore,
      riskScore,
    });

    const updated = await prisma.demandRequest.update({
      where: { id: demandId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
        ...(parsed.data.businessCase !== undefined
          ? { businessCase: parsed.data.businessCase || null }
          : {}),
        ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
        ...(portfolioUpdate !== undefined ? { portfolioId: portfolioUpdate || null } : {}),
        ...(parsed.data.programId !== undefined
          ? { programId: parsed.data.programId || null }
          : {}),
        ...(parsed.data.estimatedBudget !== undefined
          ? { estimatedBudget: parsed.data.estimatedBudget }
          : {}),
        ...(parsed.data.expectedBenefit !== undefined
          ? { expectedBenefit: parsed.data.expectedBenefit }
          : {}),
        strategicScore,
        valueScore,
        urgencyScore,
        riskScore,
        weightedScore,
      },
      include: demandInclude,
    });

    return NextResponse.json({ demand: serializeDemandRequest(updated) });
  } catch (error) {
    console.error("Update demand error:", error);
    return NextResponse.json({ error: "更新需求失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ demandId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { demandId } = await context.params;
  const existing = await prisma.demandRequest.findFirst({
    where: { id: demandId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, requesterId: true, status: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "需求不存在" }, { status: 404 });
  }

  const canDelete =
    auth.permissions.canManagePortfolio ||
    (existing.requesterId === auth.user.id && existing.status === "DRAFT");
  if (!canDelete) {
    return NextResponse.json({ error: "仅 PMO 或草稿发起人可删除该需求" }, { status: 403 });
  }

  await prisma.demandRequest.delete({ where: { id: demandId } });
  return NextResponse.json({ ok: true });
}
