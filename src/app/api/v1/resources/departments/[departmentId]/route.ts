import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeDepartment } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateDepartmentSchema = z.object({
  name: z.string().trim().min(1, "部门名称不能为空").max(60).optional(),
  code: z.string().trim().max(24).nullable().optional(),
  description: z.string().trim().max(300).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ departmentId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可修改部门" }, { status: 403 });
  }

  const { departmentId } = await context.params;
  const existing = await prisma.department.findFirst({
    where: { id: departmentId, workspaceId: auth.activeWorkspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "部门不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateDepartmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const updated = await prisma.department.update({
      where: { id: departmentId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.code !== undefined ? { code: parsed.data.code || null } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
      },
      include: { _count: { select: { resourceProfiles: true } } },
    });

    return NextResponse.json({ department: serializeDepartment(updated) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "部门名称已存在" }, { status: 409 });
    }
    console.error("Update department error:", error);
    return NextResponse.json({ error: "更新部门失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ departmentId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可删除部门" }, { status: 403 });
  }

  const { departmentId } = await context.params;
  const existing = await prisma.department.findFirst({
    where: { id: departmentId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "部门不存在" }, { status: 404 });
  }

  await prisma.department.delete({ where: { id: departmentId } });
  return NextResponse.json({ ok: true });
}
