import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
import { serializeTimesheet } from "@/lib/serializers";
import {
  deriveOverallTimesheetStatus,
  formatUtcDateKey,
  normalizeWeekStart,
} from "@/lib/timesheet";
import type { BudgetType, TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const MS_PER_DAY = 86400000;
const LOCKED_PROJECT_STATUSES = new Set(["ON_HOLD", "COMPLETED", "ARCHIVED", "CANCELLED"]);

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
  projectApprovals: {
    include: {
      project: { select: { id: true, code: true, name: true, ownerId: true } },
      reviewedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ project: { code: "asc" as const } }],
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
  costType: z.enum(["CAPEX", "OPEX"]).optional().default("OPEX"),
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

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const { searchParams } = req.nextUrl;
  const scope = searchParams.get("scope") ?? "mine";
  const isPmoPlus = auth.permissions.canManagePortfolio;

  if (scope === "approvals") {
    if (!auth.permissions.canApproveTimesheet) {
      return NextResponse.json({ error: "仅项目负责人或 PMO 及以上角色可查看工时审批列表" }, { status: 403 });
    }

    const statusParam = searchParams.get("status");
    const where: Prisma.TimesheetProjectApprovalWhereInput = {
      timesheet: { workspaceId },
      ...(!isPmoPlus
        ? {
            project: { ownerId: auth.user.id },
            timesheet: { workspaceId, userId: { not: auth.user.id } },
          }
        : {}),
    };
    if (
      statusParam &&
      ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"].includes(statusParam)
    ) {
      where.status = statusParam as TimesheetStatus;
    } else if (statusParam === "ALL") {
      where.status = { in: ["SUBMITTED", "APPROVED", "REJECTED"] };
    }

    const pendingWhere: Prisma.TimesheetProjectApprovalWhereInput = {
      status: "SUBMITTED",
      timesheet: { workspaceId, userId: { not: auth.user.id } },
      ...(!isPmoPlus ? { project: { ownerId: auth.user.id } } : {}),
    };

    const [approvals, pendingCount, profiles] = await Promise.all([
      prisma.timesheetProjectApproval.findMany({
        where,
        include: {
          project: { select: { id: true, code: true, name: true, ownerId: true } },
          reviewedBy: { select: { id: true, name: true, email: true } },
          timesheet: {
            include: {
              user: { select: { id: true, name: true, email: true } },
              entries: {
                include: {
                  project: { select: { id: true, code: true, name: true } },
                  task: { select: { id: true, wbsCode: true, title: true } },
                },
                orderBy: [{ workDate: "asc" }, { createdAt: "asc" }],
              },
            },
          },
        },
        orderBy: [{ timesheet: { weekStart: "desc" } }, { submittedAt: "desc" }, { updatedAt: "desc" }],
      }),
      prisma.timesheetProjectApproval.count({ where: pendingWhere }),
      prisma.resourceProfile.findMany({
        where: { workspaceId },
        include: {
          department: { select: { name: true } },
          jobRole: { select: { name: true, hourlyRate: true } },
        },
      }),
    ]);

    const profileMap = new Map(profiles.map((p) => [p.userId, p]));
    const items = approvals.map((pa) => {
      const profile = profileMap.get(pa.timesheet.userId);
      const fallbackRate = getEffectiveHourlyRate({
        hourlyRateOverride: profile?.hourlyRateOverride ?? null,
        jobRole: profile?.jobRole ?? null,
      });
      const sliceEntries = pa.timesheet.entries.filter((e) => e.projectId === pa.projectId);
      const estimatedCost = round2(
        sliceEntries.reduce((sum, e) => {
          const rate =
            pa.status === "APPROVED" &&
            typeof e.unitRateSnapshot === "number" &&
            Number.isFinite(e.unitRateSnapshot)
              ? e.unitRateSnapshot
              : fallbackRate;
          return sum + e.hours * rate;
        }, 0)
      );
      const effectiveHourlyRate =
        pa.status === "APPROVED" && sliceEntries[0]?.unitRateSnapshot != null
          ? sliceEntries[0].unitRateSnapshot
          : fallbackRate;
      const isSelf = pa.timesheet.userId === auth.user.id;

      return {
        id: pa.id,
        timesheetId: pa.timesheetId,
        projectId: pa.projectId,
        project: pa.project,
        userId: pa.timesheet.userId,
        user: pa.timesheet.user,
        weekStart: pa.timesheet.weekStart.toISOString(),
        status: pa.status as TimesheetStatus,
        totalHours: pa.totalHours,
        submittedAt: pa.submittedAt ? pa.submittedAt.toISOString() : null,
        reviewedById: pa.reviewedById,
        reviewedBy: pa.reviewedBy ?? null,
        reviewedAt: pa.reviewedAt ? pa.reviewedAt.toISOString() : null,
        reviewComment: pa.reviewComment,
        departmentName: profile?.department?.name ?? null,
        jobRoleName: profile?.jobRole?.name ?? null,
        weeklyCapacityHours: profile?.weeklyCapacityHours ?? 40,
        weeklyTotalHours: pa.timesheet.totalHours,
        effectiveHourlyRate,
        estimatedCost,
        canReview: !isSelf && (isPmoPlus || pa.project.ownerId === auth.user.id),
        canReopen: isPmoPlus && pa.status === "APPROVED",
        isSelf,
        entries: sliceEntries.map((e) => ({
          id: e.id,
          timesheetId: e.timesheetId,
          projectId: e.projectId,
          taskId: e.taskId,
          workDate: e.workDate.toISOString(),
          hours: e.hours,
          billable: e.billable,
          costType: (e.costType as BudgetType) ?? "OPEX",
          unitRateSnapshot: e.unitRateSnapshot ?? null,
          notes: e.notes,
          project: e.project,
          task: e.task ?? null,
        })),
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
      ? prisma.timesheetProjectApproval.count({
          where: {
            status: "SUBMITTED",
            timesheet: { workspaceId, userId: { not: auth.user.id } },
            ...(!isPmoPlus ? { project: { ownerId: auth.user.id } } : {}),
          },
        })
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

    const [workspaceRow, existing] = await Promise.all([
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { financialClosedThrough: true },
      }),
      prisma.timesheet.findUnique({
        where: {
          workspaceId_userId_weekStart: {
            workspaceId,
            userId: auth.user.id,
            weekStart,
          },
        },
        include: {
          entries: true,
          projectApprovals: true,
        },
      }),
    ]);

    if (
      workspaceRow?.financialClosedThrough &&
      weekStartMs <= workspaceRow.financialClosedThrough.getTime()
    ) {
      return NextResponse.json(
        {
          error: `该周涉及已财务关账期间（关账截止 ${workspaceRow.financialClosedThrough.toISOString().slice(0, 10)}），不可修改工时`,
        },
        { status: 403 }
      );
    }

    const lockedProjectIds = new Set<string>(
      (existing?.projectApprovals ?? [])
        .filter((pa) => pa.status === "SUBMITTED" || pa.status === "APPROVED")
        .map((pa) => pa.projectId)
    );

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
            select: { id: true, name: true, status: true },
          })
        : Promise.resolve([]),
      taskIds.length > 0
        ? prisma.wbsTask.findMany({
            where: { id: { in: taskIds }, project: { workspaceId } },
            select: { id: true, projectId: true },
          })
        : Promise.resolve([]),
    ]);

    const projectMap = new Map(validProjects.map((p) => [p.id, p]));
    const taskProjectMap = new Map(validTasks.map((t) => [t.id, t.projectId]));

    // Preserve locked project entries from the database so editing unlocked projects doesn't erase them
    const preservedEntries = (existing?.entries ?? []).filter((e) =>
      lockedProjectIds.has(e.projectId)
    );

    const dailyTotals = new Map<string, number>();
    for (const pe of preservedEntries) {
      const dayKey = formatUtcDateKey(pe.workDate);
      dailyTotals.set(dayKey, round1((dailyTotals.get(dayKey) ?? 0) + pe.hours));
    }

    const mutableEntries: Array<{
      projectId: string;
      taskId: string | null;
      workDate: Date;
      hours: number;
      billable: boolean;
      costType: BudgetType;
      notes: string | null;
    }> = [];

    for (const entry of parsed.data.entries) {
      // Ignore client payload lines for already locked slices (preserved verbatim)
      if (lockedProjectIds.has(entry.projectId)) continue;

      const proj = projectMap.get(entry.projectId);
      if (!proj) {
        return NextResponse.json({ error: "包含无权访问或不存在的项目" }, { status: 400 });
      }
      if (LOCKED_PROJECT_STATUSES.has(proj.status)) {
        return NextResponse.json(
          { error: `项目「${proj.name}」当前状态（${proj.status}）不允许继续填报工时` },
          { status: 400 }
        );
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
      if (
        workspaceRow?.financialClosedThrough &&
        workDate.getTime() <= workspaceRow.financialClosedThrough.getTime()
      ) {
        return NextResponse.json(
          { error: `${formatUtcDateKey(workDate)} 处于已财务关账期间，不可修改` },
          { status: 403 }
        );
      }

      const hours = round1(entry.hours);
      const dayKey = formatUtcDateKey(workDate);
      const nextDayTotal = round1((dailyTotals.get(dayKey) ?? 0) + hours);
      if (nextDayTotal > 24) {
        return NextResponse.json(
          { error: `${dayKey} 当天工时总计（${nextDayTotal}h）不能超过 24 小时` },
          { status: 400 }
        );
      }
      dailyTotals.set(dayKey, nextDayTotal);

      mutableEntries.push({
        projectId: entry.projectId,
        taskId: entry.taskId || null,
        workDate,
        hours,
        billable: entry.billable ?? true,
        costType: entry.costType ?? "OPEX",
        notes: entry.notes || null,
      });
    }

    const totalHours = round1(
      preservedEntries.reduce((s, e) => s + e.hours, 0) +
        mutableEntries.reduce((s, e) => s + e.hours, 0)
    );

    const hoursByMutableProject = new Map<string, number>();
    for (const e of mutableEntries) {
      hoursByMutableProject.set(
        e.projectId,
        round1((hoursByMutableProject.get(e.projectId) ?? 0) + e.hours)
      );
    }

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
          totalHours,
        },
        select: { id: true },
      });

      // Only wipe/replace unlocked project entries
      await tx.timesheetEntry.deleteMany({
        where: {
          timesheetId: ts.id,
          ...(lockedProjectIds.size > 0
            ? { projectId: { notIn: Array.from(lockedProjectIds) } }
            : {}),
        },
      });
      if (mutableEntries.length > 0) {
        await tx.timesheetEntry.createMany({
          data: mutableEntries.map((e) => ({
            timesheetId: ts.id,
            ...e,
          })),
        });
      }

      // Sync project-level approval rows for unlocked projects
      const activeMutableProjectIds = Array.from(hoursByMutableProject.keys());
      await tx.timesheetProjectApproval.deleteMany({
        where: {
          timesheetId: ts.id,
          status: { in: ["DRAFT", "REJECTED"] },
          ...(activeMutableProjectIds.length > 0
            ? { projectId: { notIn: activeMutableProjectIds } }
            : {}),
        },
      });

      for (const [projectId, pHours] of hoursByMutableProject.entries()) {
        await tx.timesheetProjectApproval.upsert({
          where: { timesheetId_projectId: { timesheetId: ts.id, projectId } },
          create: {
            timesheetId: ts.id,
            projectId,
            status: "DRAFT",
            totalHours: pHours,
          },
          update: {
            status: "DRAFT",
            totalHours: pHours,
          },
        });
      }

      const allApprovals = await tx.timesheetProjectApproval.findMany({
        where: { timesheetId: ts.id },
        select: { status: true },
      });
      const overallStatus = deriveOverallTimesheetStatus(
        allApprovals.map((a) => a.status as TimesheetStatus)
      );
      await tx.timesheet.update({
        where: { id: ts.id },
        data: { status: overallStatus, totalHours },
      });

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
