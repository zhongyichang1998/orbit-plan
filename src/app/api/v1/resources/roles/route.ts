import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeJobRole } from "@/lib/serializers";
import { redactJobRoleRates, shouldRedactResourceRates } from "@/lib/resource-redaction";

export const dynamic = "force-dynamic";

const createJobRoleSchema = z.object({
  name: z.string().trim().min(1, "请输入岗位名称").max(60),
  hourlyRate: z.coerce.number().min(0, "费率不能为负数").max(100000),
  currency: z.string().trim().min(3).max(6).optional().default("CNY"),
  description: z.string().trim().max(300).nullable().optional(),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const redactRates = shouldRedactResourceRates(auth);
  const roles = await prisma.jobRole.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    include: { _count: { select: { resourceProfiles: true } } },
    orderBy: redactRates ? [{ name: "asc" }] : [{ hourlyRate: "desc" }, { name: "asc" }],
  });

  const serialized = roles
    .map(serializeJobRole)
    .map((role) => redactJobRoleRates(role, redactRates));
  return NextResponse.json({
    roles: serialized,
    ...(redactRates ? { ratesRedacted: true } : {}),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可创建岗位费率" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createJobRoleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const created = await prisma.jobRole.create({
      data: {
        workspaceId: auth.activeWorkspace.id,
        name: parsed.data.name,
        hourlyRate: parsed.data.hourlyRate,
        currency: parsed.data.currency,
        description: parsed.data.description || null,
      },
      include: { _count: { select: { resourceProfiles: true } } },
    });

    return NextResponse.json({ role: serializeJobRole(created) }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "岗位名称已存在" }, { status: 409 });
    }
    console.error("Create job role error:", error);
    return NextResponse.json({ error: "创建岗位费率失败" }, { status: 500 });
  }
}
