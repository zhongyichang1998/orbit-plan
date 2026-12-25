import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeAllocation } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateAllocationSchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  allocatedHoursPerWeek: z.coerce
    .number()
    .gt(0, "每周投入工时必须大于 0")
    .max(100, "每周投入工时不能超过 100 小时")
    .optional(),
  roleLabel: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ allocationId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可调整资源分配" }, { status: 403 });
  }

  const { allocationId } = await context.params;
  const existing = await prisma.resourceAllocation.findFirst({
    where: { id: allocationId, workspaceId: auth.activeWorkspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "资源分配记录不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateAllocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const nextStart =
      parsed.data.startDate !== undefined ? parseOptionalDate(parsed.data.startDate) : existing.startDate;
    const nextEnd =
      parsed.data.endDate !== undefined ? parseOptionalDate(parsed.data.endDate) : existing.endDate;

    if (!nextStart || !nextEnd) {
      return NextResponse.json({ error: "日期格式不正确" }, { status: 400 });
    }
    if (nextEnd.getTime() < nextStart.getTime()) {
      return NextResponse.json({ error: "结束日期不能早于开始日期" }, { status: 400 });
    }

    const updated = await prisma.resourceAllocation.update({
      where: { id: allocationId },
      data: {
        startDate: nextStart,
        endDate: nextEnd,
        ...(parsed.data.allocatedHoursPerWeek !== undefined
          ? { allocatedHoursPerWeek: Math.round(parsed.data.allocatedHoursPerWeek * 10) / 10 }
          : {}),
        ...(parsed.data.roleLabel !== undefined ? { roleLabel: parsed.data.roleLabel || null } : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {}),
      },
      include: {
        project: { select: { id: true, code: true, name: true, status: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json({ allocation: serializeAllocation(updated) });
  } catch (error) {
    console.error("Update resource allocation error:", error);
    return NextResponse.json({ error: "更新资源分配失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ allocationId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可删除资源分配" }, { status: 403 });
  }

  const { allocationId } = await context.params;
  const existing = await prisma.resourceAllocation.findFirst({
    where: { id: allocationId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "资源分配记录不存在" }, { status: 404 });
  }

  await prisma.resourceAllocation.delete({ where: { id: allocationId } });
  return NextResponse.json({ ok: true });
}
