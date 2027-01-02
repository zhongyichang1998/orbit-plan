import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeTimesheet } from "@/lib/serializers";
import {
  deriveOverallTimesheetStatus,
  formatUtcDateKey,
  normalizeWeekStart,
} from "@/lib/timesheet";
import { isProjectTimesheetLocked } from "@/lib/timesheets/schemas";
import { acquireAdvisoryLock, buildTimesheetLockKey } from "@/lib/db-lock";
import type { BudgetType, TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const quickLogSchema = z.object({
  projectId: z.string().min(1, "请选择项目"),
  taskId: z.string().nullable().optional(),
  hours: z.coerce
    .number()
    .min(0.5, "单次快捷报工至少 0.5 小时")
    .max(24, "单次快捷报工不能超过 24 小时"),
  workDate: z.string().optional(),
  billable: z.boolean().optional().default(true),
  costType: z.enum(["CAPEX", "OPEX"]).optional().default("OPEX"),
  notes: z.string().trim().max(300).nullable().optional(),
});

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

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function toUtcMidnight(input?: string): Date | null {
  if (!input || !input.trim()) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map((v) => Number.parseInt(v, 10));
    const dt = new Date(Date.UTC(y, m - 1, d));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前角色无权填报工时" }, { status: 403 });
  }

  const workspaceId = auth.activeWorkspace.id;

  try {
    const body = await req.json();
    const parsed = quickLogSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const workDate = toUtcMidnight(parsed.data.workDate);
    if (!workDate) {
      return NextResponse.json({ error: "日期格式不正确" }, { status: 400 });
    }
    const workDateKey = formatUtcDateKey(workDate);
    const weekStart = normalizeWeekStart(workDate);
    const weekStartKey = formatUtcDateKey(weekStart);
    const hoursToAdd = round1(parsed.data.hours);
    const billable = parsed.data.billable ?? true;
    const costType: BudgetType = parsed.data.costType ?? "OPEX";
    const taskId = parsed.data.taskId || null;

    const [workspaceRow, project, task] = await Promise.all([
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { financialClosedThrough: true },
      }),
      prisma.project.findFirst({
        where: { id: parsed.data.projectId, workspaceId },
        select: { id: true, code: true, name: true, status: true, ownerId: true },
      }),
      taskId
        ? prisma.wbsTask.findFirst({
            where: { id: taskId, projectId: parsed.data.projectId, project: { workspaceId } },
            select: { id: true, title: true },
          })
        : Promise.resolve(null),
    ]);

    if (!project) {
      return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
    }

    // ENTERPRISE reporting member boundary: must be ProjectMember, owner, or PMO+.
    if (
      auth.activeWorkspace.type === "ENTERPRISE" &&
      !auth.permissions.canManagePortfolio &&
      project.ownerId !== auth.user.id
    ) {
      const membership = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId: project.id, userId: auth.user.id } },
        select: { id: true },
      });
      if (!membership) {
        return NextResponse.json(
          { error: `您不是项目「${project.name}」的成员，无权在该项目填报工时` },
          { status: 403 }
        );
      }
    }

    if (isProjectTimesheetLocked(project.status, auth.activeWorkspace.type)) {
      return NextResponse.json(
        { error: `项目「${project.name}」当前状态（${project.status}）不允许继续填报工时` },
        { status: 400 }
      );
    }
    if (taskId && !task) {
      return NextResponse.json({ error: "所选任务不存在或不属于该项目" }, { status: 400 });
    }
    if (
      workspaceRow?.financialClosedThrough &&
      workDate.getTime() <= workspaceRow.financialClosedThrough.getTime()
    ) {
      return NextResponse.json(
        {
          error: `${workDateKey} 处于已财务关账期间（截止 ${formatUtcDateKey(workspaceRow.financialClosedThrough)}），不可记工时`,
        },
        { status: 403 }
      );
    }

    const result = await prisma.$transaction(
      async (tx) => {
        await acquireAdvisoryLock(
          tx,
          buildTimesheetLockKey(workspaceId, auth.user.id, weekStart)
        );

        // 事务内重读工时单与分片状态，封堵与 SUBMIT/APPROVE 并发的 TOCTOU 覆盖
        const existingTs = await tx.timesheet.findUnique({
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
        });

        const projectSlice = existingTs?.projectApprovals.find(
          (pa) => pa.projectId === project.id
        );
        if (projectSlice?.status === "SUBMITTED" || projectSlice?.status === "APPROVED") {
          return {
            ok: false as const,
            status: 409,
            error: `本周项目「${project.code}」工时分片已${projectSlice.status === "APPROVED" ? "批准入账" : "提交审批"}，请先撤回或前往工时表处理`,
          };
        }

        const existingDayHours = (existingTs?.entries ?? [])
          .filter((e) => formatUtcDateKey(e.workDate) === workDateKey)
          .reduce((sum, e) => sum + e.hours, 0);
        if (round1(existingDayHours + hoursToAdd) > 24) {
          return {
            ok: false as const,
            status: 400,
            error: `${workDateKey} 累计工时将达 ${round1(existingDayHours + hoursToAdd)}h，超过单日 24h 上限`,
          };
        }

        const ts = await tx.timesheet.upsert({
          where: {
            workspaceId_userId_weekStart: {
              workspaceId,
              userId: auth.user.id,
              weekStart,
            },
          },
          update: {},
          create: {
            workspaceId,
            userId: auth.user.id,
            weekStart,
            status: "DRAFT",
            totalHours: 0,
          },
        });

        const matchingEntry = await tx.timesheetEntry.findFirst({
          where: {
            timesheetId: ts.id,
            projectId: project.id,
            taskId,
            workDate,
            billable,
            costType,
          },
        });

        if (matchingEntry) {
          await tx.timesheetEntry.update({
            where: { id: matchingEntry.id },
            data: {
              hours: round1(matchingEntry.hours + hoursToAdd),
              notes: parsed.data.notes ?? matchingEntry.notes,
            },
          });
        } else {
          await tx.timesheetEntry.create({
            data: {
              timesheetId: ts.id,
              projectId: project.id,
              taskId,
              workDate,
              hours: hoursToAdd,
              billable,
              costType,
              notes: parsed.data.notes ?? null,
            },
          });
        }

        const allEntries = await tx.timesheetEntry.findMany({
          where: { timesheetId: ts.id },
          select: { projectId: true, hours: true },
        });

        const projectTotal = round1(
          allEntries
            .filter((e) => e.projectId === project.id)
            .reduce((sum, e) => sum + e.hours, 0)
        );
        const totalHours = round1(allEntries.reduce((sum, e) => sum + e.hours, 0));

        await tx.timesheetProjectApproval.upsert({
          where: {
            timesheetId_projectId: {
              timesheetId: ts.id,
              projectId: project.id,
            },
          },
          update: {
            totalHours: projectTotal,
            status: "DRAFT",
            reviewComment: projectSlice?.status === "REJECTED" ? null : undefined,
          },
          create: {
            timesheetId: ts.id,
            projectId: project.id,
            status: "DRAFT",
            totalHours: projectTotal,
          },
        });

        const allSlices = await tx.timesheetProjectApproval.findMany({
          where: { timesheetId: ts.id },
          select: { status: true },
        });
        const overallStatus = deriveOverallTimesheetStatus(
          allSlices.map((s) => s.status as TimesheetStatus)
        );

        const updated = await tx.timesheet.update({
          where: { id: ts.id },
          data: {
            totalHours,
            status: overallStatus,
          },
          include: timesheetInclude,
        });
        return { ok: true as const, updated };
      },
      { timeout: 15000, maxWait: 5000 }
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const updated = result.updated;

    return NextResponse.json({
      timesheet: serializeTimesheet(updated),
      loggedHours: hoursToAdd,
      weekStart: weekStartKey,
      workDate: workDateKey,
    });
  } catch (error) {
    console.error("Quick log timesheet error:", error);
    return NextResponse.json({ error: "快捷记工时失败" }, { status: 500 });
  }
}
