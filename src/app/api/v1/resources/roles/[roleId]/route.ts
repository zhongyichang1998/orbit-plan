import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeJobRole } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateJobRoleSchema = z.object({
  name: z.string().trim().min(1, "岗位名称不能为空").max(60).optional(),
  hourlyRate: z.coerce.number().min(0, "费率不能为负数").max(100000).optional(),
  currency: z.string().trim().min(3).max(6).optional(),
  description: z.string().trim().max(300).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ roleId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可修改岗位费率" }, { status: 403 });
  }

  const { roleId } = await context.params;
  const existing = await prisma.jobRole.findFirst({
    where: { id: roleId, workspaceId: auth.activeWorkspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "岗位不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateJobRoleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const updated = await prisma.jobRole.update({
      where: { id: roleId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.hourlyRate !== undefined ? { hourlyRate: parsed.data.hourlyRate } : {}),
        ...(parsed.data.currency !== undefined ? { currency: parsed.data.currency } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
      },
      include: { _count: { select: { resourceProfiles: true } } },
    });

    return NextResponse.json({ role: serializeJobRole(updated) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "岗位名称已存在" }, { status: 409 });
    }
    console.error("Update job role error:", error);
    return NextResponse.json({ error: "更新岗位费率失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ roleId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可删除岗位费率" }, { status: 403 });
  }

  const { roleId } = await context.params;
  const existing = await prisma.jobRole.findFirst({
    where: { id: roleId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "岗位不存在" }, { status: 404 });
  }

  await prisma.jobRole.delete({ where: { id: roleId } });
  return NextResponse.json({ ok: true });
}
