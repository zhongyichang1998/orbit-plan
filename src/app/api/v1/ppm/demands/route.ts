import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { computeDemandWeightedScore } from "@/lib/ppm";
import { serializeDemandRequest } from "@/lib/serializers";
import type { DemandStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const demandInclude = {
  requester: { select: { id: true, name: true, email: true } },
  reviewer: { select: { id: true, name: true, email: true } },
  portfolio: { select: { id: true, code: true, name: true } },
  program: { select: { id: true, code: true, name: true } },
  convertedProject: { select: { id: true, code: true, name: true } },
};

const createDemandSchema = z.object({
  code: z.string().trim().min(2).max(32).optional(),
  title: z.string().trim().min(1, "请输入需求标题").max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  businessCase: z.string().trim().max(2000).nullable().optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional().default("MEDIUM"),
  portfolioId: z.string().nullable().optional(),
  programId: z.string().nullable().optional(),
  estimatedBudget: z.coerce.number().min(0, "预估预算不能为负数").optional().default(0),
  expectedBenefit: z.coerce.number().min(0, "预期收益不能为负数").optional().default(0),
  strategicScore: z.coerce.number().int().min(1).max(5).optional().default(3),
  valueScore: z.coerce.number().int().min(1).max(5).optional().default(3),
  urgencyScore: z.coerce.number().int().min(1).max(5).optional().default(3),
  riskScore: z.coerce.number().int().min(1).max(5).optional().default(3),
});

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const statusParam = req.nextUrl.searchParams.get("status");
  const where: Prisma.DemandRequestWhereInput = {
    workspaceId: auth.activeWorkspace.id,
  };
  if (
    statusParam &&
    ["DRAFT", "SUBMITTED", "REVIEWING", "APPROVED", "REJECTED", "CONVERTED"].includes(statusParam)
  ) {
    where.status = statusParam as DemandStatus;
  }

  const demands = await prisma.demandRequest.findMany({
    where,
    include: demandInclude,
    orderBy: [{ weightedScore: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ demands: demands.map(serializeDemandRequest) });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权发起需求" }, { status: 403 });
  }

  const workspaceId = auth.activeWorkspace.id;

  try {
    const body = await req.json();
    const parsed = createDemandSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    let portfolioId = parsed.data.portfolioId || null;
    const programId = parsed.data.programId || null;

    if (programId) {
      const program = await prisma.program.findFirst({
        where: { id: programId, workspaceId },
        select: { id: true, portfolioId: true },
      });
      if (!program) {
        return NextResponse.json({ error: "所选项目群不存在" }, { status: 400 });
      }
      if (!portfolioId && program.portfolioId) portfolioId = program.portfolioId;
    }

    if (portfolioId) {
      const portfolio = await prisma.portfolio.findFirst({
        where: { id: portfolioId, workspaceId },
        select: { id: true },
      });
      if (!portfolio) {
        return NextResponse.json({ error: "所选项目组合不存在" }, { status: 400 });
      }
    }

    let code = parsed.data.code?.toUpperCase();
    if (!code) {
      const existingCodes = await prisma.demandRequest.findMany({
        where: { workspaceId },
        select: { code: true },
      });
      let maxNum = 0;
      for (const row of existingCodes) {
        const m = row.code.match(/^DMD-(\d+)$/i);
        if (m) {
          const n = Number.parseInt(m[1], 10);
          if (n > maxNum) maxNum = n;
        }
      }
      code = `DMD-${String(maxNum + 1).padStart(3, "0")}`;
    }

    const weightedScore = computeDemandWeightedScore({
      strategicScore: parsed.data.strategicScore,
      valueScore: parsed.data.valueScore,
      urgencyScore: parsed.data.urgencyScore,
      riskScore: parsed.data.riskScore,
    });

    const created = await prisma.demandRequest.create({
      data: {
        workspaceId,
        code,
        title: parsed.data.title,
        description: parsed.data.description || null,
        businessCase: parsed.data.businessCase || null,
        status: "DRAFT",
        priority: parsed.data.priority,
        requesterId: auth.user.id,
        portfolioId,
        programId,
        estimatedBudget: parsed.data.estimatedBudget,
        expectedBenefit: parsed.data.expectedBenefit,
        strategicScore: parsed.data.strategicScore,
        valueScore: parsed.data.valueScore,
        urgencyScore: parsed.data.urgencyScore,
        riskScore: parsed.data.riskScore,
        weightedScore,
      },
      include: demandInclude,
    });

    return NextResponse.json({ demand: serializeDemandRequest(created) }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "需求编号已存在" }, { status: 409 });
    }
    console.error("Create demand error:", error);
    return NextResponse.json({ error: "创建需求失败" }, { status: 500 });
  }
}
