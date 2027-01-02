import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeProgram } from "@/lib/serializers";
import { assertWorkspaceMember } from "@/lib/workspace-member";

export const dynamic = "force-dynamic";

const createProgramSchema = z.object({
  code: z.string().trim().min(2, "项目群编号至少 2 个字符").max(32),
  name: z.string().trim().min(1, "请输入项目群名称").max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  portfolioId: z.string().nullable().optional(),
  status: z.enum(["ACTIVE", "ON_HOLD", "ARCHIVED"]).optional().default("ACTIVE"),
  ragStatus: z.enum(["GREEN", "AMBER", "RED"]).optional().default("GREEN"),
  managerId: z.string().nullable().optional(),
  budgetCap: z.coerce.number().min(0, "预算上限不能为负数").optional().default(0),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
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

  const programs = await prisma.program.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: {
      portfolio: { select: { id: true, code: true, name: true } },
      manager: { select: { id: true, name: true, email: true } },
      _count: { select: { projects: true } },
    },
    orderBy: [{ createdAt: "asc" }],
  });

  return NextResponse.json({ programs: programs.map(serializeProgram) });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可创建项目群" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createProgramSchema.safeParse(body);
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

    let managerId: string | null = auth.user.id;
    if (parsed.data.managerId !== undefined) {
      const managerCheck = await assertWorkspaceMember(
        auth.activeWorkspace.id,
        parsed.data.managerId,
        "负责人"
      );
      if (!managerCheck.ok) {
        return NextResponse.json({ error: managerCheck.error }, { status: managerCheck.status });
      }
      managerId = managerCheck.userId;
    }

    const startDate = parseOptionalDate(parsed.data.startDate);
    const endDate = parseOptionalDate(parsed.data.endDate);
    const created = await prisma.program.create({
      data: {
        workspaceId: auth.activeWorkspace.id,
        portfolioId: parsed.data.portfolioId || null,
        code: parsed.data.code.toUpperCase(),
        name: parsed.data.name,
        description: parsed.data.description || null,
        status: parsed.data.status,
        ragStatus: parsed.data.ragStatus,
        managerId,
        budgetCap: parsed.data.budgetCap,
        startDate: startDate === undefined ? null : startDate,
        endDate: endDate === undefined ? null : endDate,
      },
      include: {
        portfolio: { select: { id: true, code: true, name: true } },
        manager: { select: { id: true, name: true, email: true } },
        _count: { select: { projects: true } },
      },
    });

    return NextResponse.json({ program: serializeProgram(created) }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "项目群编号已存在" }, { status: 409 });
    }
    console.error("Create program error:", error);
    return NextResponse.json({ error: "创建项目群失败" }, { status: 500 });
  }
}
