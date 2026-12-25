import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
import { serializeTimesheet } from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import type { TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const MS_PER_DAY = 86400000;

const timesheetInclude = {
  user: { select: { id: true, name: true, email: true } },
  reviewedBy: { select: { id: true, name: true, email: true } },
  entries: {
    include: {
      project: { select: { id: true, code: true, name: true } },
      task: { select: { id: true, wbsCode: true, title: true } },
    },
    orderBy: [{ workDate: "asc" as const }, { createdAt: "asc" as const }],
  },
};

const entrySchema = z.object({
  projectId: z.string().min(1, "请选择项目"),
  taskId: z.string().nullable().optional(),
  workDate: z.string().min(1, "缺少日期"),
  hours: z.coerce
    .number()
    .gt(0, "单条工时必须大于 0")
    .max(24, "单条工时不能超过 24 小时"),
  billable: z.boolean().optional().default(true),
  notes: z.string().trim().max(300).nullable().optional(),
});

const putTimesheetSchema = z.object({
  weekStart: z.string().min(1, "缺少周起始日期"),
  entries: z.array(entrySchema).max(200),
});

function toUtcMidnight(input: string): Date | null {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map((v) => Number.parseInt(v, 10));
    const date = new Date(Date.UTC(y, m - 1, d));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const { searchParams } = req.nextUrl;
  const scope = searchParams.get("scope") ?? "mine";

  if (scope === "approvals") {
    if (!auth.permissions.canApproveTimesheet) {
      return NextResponse.json({ error: "仅项目经理及以上角色可查看工时审批列表" }, { status: 403 });
    }

    const statusParam = searchParams.get("status");
    const where: Prisma.TimesheetWhereInput = { workspaceId };
    if (
      statusParam &&
      ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"].includes(statusParam)
    ) {
      where.status = statusParam as TimesheetStatus;
    } else if (statusParam === "ALL") {
      where.status = { in: ["SUBMITTED", "APPROVED", "REJECTED"] };
    }

    const [timesheets, pendingCount, profiles] = await Promise.all([
      prisma.timesheet.findMany({
        where,
        include: timesheetInclude,
        orderBy: [{ weekStart: "desc" }, { submittedAt: "desc" }, { updatedAt: "desc" }],
      }),
      prisma.timesheet.count({
        where: { workspaceId, status: "SUBMITTED" },
      }),
      prisma.resourceProfile.findMany({
        where: { workspaceId },
        include: {
          department: { select: { name: true } },
          jobRole: { select: { name: true, hourlyRate: true } },
        },
      }),
    ]);

    const profileMap = new Map(profiles.map((p) => [p.userId, p]));
    const items = timesheets.map((ts) => {
      const profile = profileMap.get(ts.userId);
      const effectiveHourlyRate = getEffectiveHourlyRate({
        hourlyRateOverride: profile?.hourlyRateOverride ?? null,
        jobRole: profile?.jobRole ?? null,
      });
      return {
        ...serializeTimesheet(ts),
        departmentName: profile?.department?.name ?? null,
        jobRoleName: profile?.jobRole?.name ?? null,
        weeklyCapacityHours: profile?.weeklyCapacityHours ?? 40,
        effectiveHourlyRate,
        estimatedCost: Math.round(ts.totalHours * effectiveHourlyRate * 100) / 100,
      };
    });

    return NextResponse.json({ timesheets: items, pendingCount });
  }

  const weekStartParam = searchParams.get("weekStart");
  const normalizedWeekStart = normalizeWeekStart(weekStartParam ?? new Date());
  const weekStartKey = formatUtcDateKey(normalizedWeekStart);

  const [current, history, profile, pendingCount] = await Promise.all([
    prisma.timesheet.findUnique({
      where: {
        workspaceId_userId_weekStart: {
          workspaceId,
          userId: auth.user.id,
          weekStart: normalizedWeekStart,
        },
      },
      include: timesheetInclude,
    }),
    prisma.timesheet.findMany({
      where: { workspaceId, userId: auth.user.id },
      orderBy: { weekStart: "desc" },
      take: 8,
      select: {
        id: true,
        weekStart: true,
        status: true,
        totalHours: true,
        submittedAt: true,
        reviewComment: true,
      },
    }),
    prisma.resourceProfile.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: auth.user.id } },
      select: { weeklyCapacityHours: true },
    }),
    auth.permissions.canApproveTimesheet
      ? prisma.timesheet.count({ where: { workspaceId, status: "SUBMITTED" } })
      : Promise.resolve(0),
  ]);

  return NextResponse.json({
    weekStart: weekStartKey,
    capacityHours: profile?.weeklyCapacityHours ?? 40,
    pendingCount,
    timesheet: current ? serializeTimesheet(current) : null,
    history: history.map((h) => ({
      id: h.id,
      weekStart: h.weekStart.toISOString(),
      status: h.status as TimesheetStatus,
      totalHours: h.totalHours,
      submittedAt: h.submittedAt ? h.submittedAt.toISOString() : null,
      reviewComment: h.reviewComment,
    })),
  });
}

export async function PUT(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权填报工时" }, { status: 403 });
  }

  const workspaceId = auth.activeWorkspace.id;

  try {
    const body = await req.json();
    const parsed = putTimesheetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const weekStart = normalizeWeekStart(parsed.data.weekStart);
    const weekStartMs = weekStart.getTime();
    const weekEndMs = weekStartMs + 6 * MS_PER_DAY;

    const existing = await prisma.timesheet.findUnique({
      where: {
        workspaceId_userId_weekStart: {
          workspaceId,
          userId: auth.user.id,
          weekStart,
        },
      },
      select: { id: true, status: true },
    });

    if (existing && (existing.status === "SUBMITTED" || existing.status === "APPROVED")) {
      return NextResponse.json(
        { error: "待审批或已批准的工时单已锁定，如需修改请先撤回" },
        { status: 400 }
      );
    }

    const projectIds = Array.from(new Set(parsed.data.entries.map((e) => e.projectId)));
    const taskIds = Array.from(
      new Set(
        parsed.data.entries
          .map((e) => e.taskId)
          .filter((id): id is string => Boolean(id))
      )
    );

    const [validProjects, validTasks] = await Promise.all([
      projectIds.length > 0
        ? prisma.project.findMany({
            where: { workspaceId, id: { in: projectIds } },
            select: { id: true },
          })
        : Promise.resolve([]),
      taskIds.length > 0
        ? prisma.wbsTask.findMany({
            where: { id: { in: taskIds }, project: { workspaceId } },
            select: { id: true, projectId: true },
          })
        : Promise.resolve([]),
    ]);

    const projectIdSet = new Set(validProjects.map((p) => p.id));
    const taskProjectMap = new Map(validTasks.map((t) => [t.id, t.projectId]));

    const dailyTotals = new Map<string, number>();
    const normalizedEntries: Array<{
      projectId: string;
      taskId: string | null;
      workDate: Date;
      hours: number;
      billable: boolean;
      notes: string | null;
    }> = [];

    let totalHours = 0;
    for (const entry of parsed.data.entries) {
      if (!projectIdSet.has(entry.projectId)) {
        return NextResponse.json({ error: "包含无权访问或不存在的项目" }, { status: 400 });
      }
      if (entry.taskId) {
        const taskProjectId = taskProjectMap.get(entry.taskId);
        if (!taskProjectId || taskProjectId !== entry.projectId) {
          return NextResponse.json({ error: "所选 WBS 任务与项目不匹配" }, { status: 400 });
        }
      }

      const workDate = toUtcMidnight(entry.workDate);
      if (!workDate) {
        return NextResponse.json({ error: "存在无效的工时日期" }, { status: 400 });
      }
      if (workDate.getTime() < weekStartMs || workDate.getTime() > weekEndMs) {
        return NextResponse.json({ error: "工时日期必须位于当前填报周内" }, { status: 400 });
      }

      const hours = Math.round(entry.hours * 10) / 10;
      const dayKey = formatUtcDateKey(workDate);
      const nextDayTotal = Math.round(((dailyTotals.get(dayKey) ?? 0) + hours) * 10) / 10;
      if (nextDayTotal > 24) {
        return NextResponse.json(
          { error: `${dayKey} 当天工时总计（${nextDayTotal}h）不能超过 24 小时` },
          { status: 400 }
        );
      }
      dailyTotals.set(dayKey, nextDayTotal);
      totalHours += hours;

      normalizedEntries.push({
        projectId: entry.projectId,
        taskId: entry.taskId || null,
        workDate,
        hours,
        billable: entry.billable ?? true,
        notes: entry.notes || null,
      });
    }

    totalHours = Math.round(totalHours * 10) / 10;

    const saved = await prisma.$transaction(async (tx) => {
      const ts = await tx.timesheet.upsert({
        where: {
          workspaceId_userId_weekStart: {
            workspaceId,
            userId: auth.user.id,
            weekStart,
          },
        },
        create: {
          workspaceId,
          userId: auth.user.id,
          weekStart,
          status: "DRAFT",
          totalHours,
        },
        update: {
          status: "DRAFT",
          totalHours,
        },
        select: { id: true },
      });

      await tx.timesheetEntry.deleteMany({ where: { timesheetId: ts.id } });
      if (normalizedEntries.length > 0) {
        await tx.timesheetEntry.createMany({
          data: normalizedEntries.map((e) => ({
            timesheetId: ts.id,
            ...e,
          })),
        });
      }

      return tx.timesheet.findUniqueOrThrow({
        where: { id: ts.id },
        include: timesheetInclude,
      });
    });

    return NextResponse.json({ timesheet: serializeTimesheet(saved) });
  } catch (error) {
    console.error("Save timesheet error:", error);
    return NextResponse.json({ error: "保存工时单失败" }, { status: 500 });
  }
}
