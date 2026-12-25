import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeAllocation } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createAllocationSchema = z.object({
  projectId: z.string().min(1, "请选择项目"),
  userId: z.string().min(1, "请选择成员"),
  startDate: z.string().min(1, "请选择开始日期"),
  endDate: z.string().min(1, "请选择结束日期"),
  allocatedHoursPerWeek: z.coerce
    .number()
    .gt(0, "每周投入工时必须大于 0")
    .max(100, "每周投入工时不能超过 100 小时"),
  roleLabel: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { searchParams } = req.nextUrl;
  const projectId = searchParams.get("projectId");
  const userId = searchParams.get("userId");

  const where: Prisma.ResourceAllocationWhereInput = {
    workspaceId: auth.activeWorkspace.id,
  };
  if (projectId) where.projectId = projectId;
  if (userId) where.userId = userId;

  const allocations = await prisma.resourceAllocation.findMany({
    where,
    include: {
      project: { select: { id: true, code: true, name: true, status: true } },
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({
    allocations: allocations.map(serializeAllocation),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可分配资源" }, { status: 403 });
  }

  const workspaceId = auth.activeWorkspace.id;

  try {
    const body = await req.json();
    const parsed = createAllocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const startDate = parseOptionalDate(parsed.data.startDate);
    const endDate = parseOptionalDate(parsed.data.endDate);
    if (!startDate || !endDate) {
      return NextResponse.json({ error: "日期格式不正确" }, { status: 400 });
    }
    if (endDate.getTime() < startDate.getTime()) {
      return NextResponse.json({ error: "结束日期不能早于开始日期" }, { status: 400 });
    }

    const [project, member] = await Promise.all([
      prisma.project.findFirst({
        where: { id: parsed.data.projectId, workspaceId },
        select: { id: true },
      }),
      prisma.workspaceMember.findFirst({
        where: { workspaceId, userId: parsed.data.userId },
        select: { id: true },
      }),
    ]);

    if (!project) {
      return NextResponse.json({ error: "项目不存在或不属于当前空间" }, { status: 404 });
    }
    if (!member) {
      return NextResponse.json({ error: "成员不存在或不属于当前空间" }, { status: 404 });
    }

    const created = await prisma.resourceAllocation.create({
      data: {
        workspaceId,
        projectId: parsed.data.projectId,
        userId: parsed.data.userId,
        startDate,
        endDate,
        allocatedHoursPerWeek: Math.round(parsed.data.allocatedHoursPerWeek * 10) / 10,
        roleLabel: parsed.data.roleLabel || null,
        notes: parsed.data.notes || null,
      },
      include: {
        project: { select: { id: true, code: true, name: true, status: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json({ allocation: serializeAllocation(created) }, { status: 201 });
  } catch (error) {
    console.error("Create resource allocation error:", error);
    return NextResponse.json({ error: "创建资源分配失败" }, { status: 500 });
  }
}
