import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializePortfolio } from "@/lib/serializers";
import { assertWorkspaceMember } from "@/lib/workspace-member";

export const dynamic = "force-dynamic";

const createPortfolioSchema = z.object({
  code: z.string().trim().min(2, "组合编号至少 2 个字符").max(32),
  name: z.string().trim().min(1, "请输入组合名称").max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  strategicTheme: z.string().trim().max(120).nullable().optional(),
  status: z.enum(["ACTIVE", "ON_HOLD", "ARCHIVED"]).optional().default("ACTIVE"),
  ragStatus: z.enum(["GREEN", "AMBER", "RED"]).optional().default("GREEN"),
  ownerId: z.string().nullable().optional(),
  fiscalYear: z.coerce.number().int().min(2020).max(2100).optional().default(2026),
  budgetCap: z.coerce.number().min(0, "预算上限不能为负数").optional().default(0),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (auth.activeWorkspace.type === "ENTERPRISE" && !auth.permissions.canManagePortfolio) {
    return NextResponse.json(
      { error: "仅 PMO 及以上角色可查看组合与项目群财务总览" },
      { status: 403 }
    );
  }

  const portfolios = await prisma.portfolio.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      _count: { select: { programs: true, projects: true } },
    },
    orderBy: [{ createdAt: "asc" }],
  });

  return NextResponse.json({ portfolios: portfolios.map(serializePortfolio) });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可创建项目组合" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createPortfolioSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    let ownerId: string | null = auth.user.id;
    if (parsed.data.ownerId !== undefined) {
      const ownerCheck = await assertWorkspaceMember(
        auth.activeWorkspace.id,
        parsed.data.ownerId,
        "负责人"
      );
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: ownerCheck.status });
      }
      ownerId = ownerCheck.userId;
    }

    const code = parsed.data.code.toUpperCase();
    const created = await prisma.portfolio.create({
      data: {
        workspaceId: auth.activeWorkspace.id,
        code,
        name: parsed.data.name,
        description: parsed.data.description || null,
        strategicTheme: parsed.data.strategicTheme || null,
        status: parsed.data.status,
        ragStatus: parsed.data.ragStatus,
        ownerId,
        fiscalYear: parsed.data.fiscalYear,
        budgetCap: parsed.data.budgetCap,
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { programs: true, projects: true } },
      },
    });

    return NextResponse.json({ portfolio: serializePortfolio(created) }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "组合编号已存在" }, { status: 409 });
    }
    console.error("Create portfolio error:", error);
    return NextResponse.json({ error: "创建项目组合失败" }, { status: 500 });
  }
}
