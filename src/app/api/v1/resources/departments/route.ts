import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeDepartment } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createDepartmentSchema = z.object({
  name: z.string().trim().min(1, "请输入部门名称").max(60),
  code: z.string().trim().max(24).nullable().optional(),
  description: z.string().trim().max(300).nullable().optional(),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const departments = await prisma.department.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: { _count: { select: { resourceProfiles: true } } },
    orderBy: { name: "asc" },
  });

  return NextResponse.json({ departments: departments.map(serializeDepartment) });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可创建部门" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createDepartmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const created = await prisma.department.create({
      data: {
        workspaceId: auth.activeWorkspace.id,
        name: parsed.data.name,
        code: parsed.data.code || null,
        description: parsed.data.description || null,
      },
      include: { _count: { select: { resourceProfiles: true } } },
    });

    return NextResponse.json({ department: serializeDepartment(created) }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "部门名称已存在" }, { status: 409 });
    }
    console.error("Create department error:", error);
    return NextResponse.json({ error: "创建部门失败" }, { status: 500 });
  }
}
