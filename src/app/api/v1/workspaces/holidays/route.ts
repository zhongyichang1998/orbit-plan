import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { serializeWorkspaceHoliday } from "@/lib/serializers";
import { toUtcDay } from "@/lib/work-calendar";

export const dynamic = "force-dynamic";

const upsertHolidaySchema = z.object({
  date: z.string().min(1, "请选择日期"),
  name: z.string().trim().min(1, "请输入节假日或调休名称").max(80),
  isWorkday: z.boolean().optional().default(false),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const holidays = await prisma.workspaceHoliday.findMany({
    where: { workspaceId: auth.activeWorkspace.id },
    orderBy: { date: "asc" },
  });

  return NextResponse.json({
    holidays: holidays.map(serializeWorkspaceHoliday),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio && !auth.permissions.canManageWorkspace) {
    return NextResponse.json(
      { error: "仅 PMO 或空间管理员可维护企业工作日历" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = upsertHolidaySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const utcDate = toUtcDay(parsed.data.date);
    if (!utcDate) {
      return NextResponse.json({ error: "日期格式不正确" }, { status: 400 });
    }

    const workspaceId = auth.activeWorkspace.id;
    const holiday = await prisma.workspaceHoliday.upsert({
      where: {
        workspaceId_date: { workspaceId, date: utcDate },
      },
      update: {
        name: parsed.data.name,
        isWorkday: parsed.data.isWorkday,
      },
      create: {
        workspaceId,
        date: utcDate,
        name: parsed.data.name,
        isWorkday: parsed.data.isWorkday,
      },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "CALENDAR_UPDATED",
        entityType: "WORKSPACE",
        entityId: holiday.id,
        entityLabel: holiday.date.toISOString().slice(0, 10),
        summary: `维护企业工作日历：${holiday.date.toISOString().slice(0, 10)} ${holiday.name}（${holiday.isWorkday ? "调休补班" : "节假日"}）`,
        metadata: {
          date: holiday.date.toISOString().slice(0, 10),
          name: holiday.name,
          isWorkday: holiday.isWorkday,
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json(
      { holiday: serializeWorkspaceHoliday(holiday) },
      { status: 201 }
    );
  } catch (error) {
    console.error("Upsert workspace holiday error:", error);
    return NextResponse.json({ error: "保存节假日配置失败" }, { status: 500 });
  }
}
