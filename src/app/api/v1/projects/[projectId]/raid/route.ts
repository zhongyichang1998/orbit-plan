import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeRaidItem } from "@/lib/serializers";
import type { RaidType } from "@/types/domain";

export const dynamic = "force-dynamic";

const RAID_PREFIX: Record<RaidType, string> = {
  RISK: "RSK",
  ASSUMPTION: "ASM",
  ISSUE: "ISS",
  DECISION: "DEC",
  CHANGE: "CHG",
};

const createRaidSchema = z.object({
  type: z.enum(["RISK", "ASSUMPTION", "ISSUE", "DECISION", "CHANGE"]),
  title: z.string().trim().min(1, "请输入标题").max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z
    .enum(["OPEN", "IN_PROGRESS", "MITIGATED", "RESOLVED", "CLOSED"])
    .optional()
    .default("OPEN"),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional().default("MEDIUM"),
  probability: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).nullable().optional(),
  mitigationPlan: z.string().trim().max(2000).nullable().optional(),
  ownerId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const { searchParams } = req.nextUrl;
  const type = searchParams.get("type");
  const status = searchParams.get("status");

  const where: Prisma.RaidItemWhereInput = { projectId };
  if (type && ["RISK", "ASSUMPTION", "ISSUE", "DECISION", "CHANGE"].includes(type)) {
    where.type = type as RaidType;
  }
  if (status && ["OPEN", "IN_PROGRESS", "MITIGATED", "RESOLVED", "CLOSED"].includes(status)) {
    where.status = status as "OPEN" | "IN_PROGRESS" | "MITIGATED" | "RESOLVED" | "CLOSED";
  }

  const items = await prisma.raidItem.findMany({
    where,
    include: { owner: { select: { id: true, name: true, email: true } } },
    orderBy: [{ createdAt: "desc" }],
  });

  return NextResponse.json({ items: items.map(serializeRaidItem) });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权新增 RAID 记录" }, { status: 403 });
  }

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = createRaidSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const prefix = RAID_PREFIX[parsed.data.type];
    const existingCodes = await prisma.raidItem.findMany({
      where: { projectId, type: parsed.data.type },
      select: { code: true },
    });

    let maxNum = 0;
    for (const row of existingCodes) {
      const m = row.code.match(/-(\d+)$/);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    const code = `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const created = await prisma.raidItem.create({
      data: {
        projectId,
        code,
        type: parsed.data.type,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        status: parsed.data.status,
        severity: parsed.data.severity,
        probability: parsed.data.probability ?? null,
        mitigationPlan: parsed.data.mitigationPlan ?? null,
        ownerId: parsed.data.ownerId ?? auth.user.id,
        dueDate: dueDate === undefined ? null : dueDate,
      },
      include: { owner: { select: { id: true, name: true, email: true } } },
    });

    return NextResponse.json({ item: serializeRaidItem(created) }, { status: 201 });
  } catch (error) {
    console.error("Create RAID item error:", error);
    return NextResponse.json({ error: "新增 RAID 记录失败" }, { status: 500 });
  }
}
