import { prisma } from "@/lib/db";
import { acquireAdvisoryLock, buildTimesheetLockKey } from "@/lib/db-lock";
import { hasMinimumRole, type WorkspaceRole } from "@/lib/permissions";
import { serializeTimesheet } from "@/lib/serializers";
import {
  deriveOverallTimesheetStatus,
  formatUtcDateKey,
  normalizeWeekStart,
} from "@/lib/timesheet";
import {
  closedEntriesArePreserved,
  collectPreservedClosedEntries,
  isEntryWithinClosedPeriod,
} from "@/lib/timesheets/close-lock";
import type { BudgetType, TimesheetDTO, TimesheetStatus } from "@/types/domain";
import {
  isProjectTimesheetLocked,
  MS_PER_DAY,
  round1,
  timesheetInclude,
  toUtcMidnight,
  type PutTimesheetEntryInput,
  type PutTimesheetInput,
} from "@/lib/timesheets/schemas";

export interface MutableTimesheetEntry {
  projectId: string;
  taskId: string | null;
  workDate: Date;
  hours: number;
  billable: boolean;
  costType: BudgetType;
  notes: string | null;
}

export type EntryValidationResult =
  | {
      ok: true;
      mutableEntries: MutableTimesheetEntry[];
      totalHours: number;
      hoursByProject: Map<string, number>;
    }
  | { ok: false; status: number; error: string };

export function validateAndPrepareTimesheetEntries(params: {
  entries: PutTimesheetEntryInput[];
  lockedProjectIds: Set<string>;
  preservedEntries: Array<{ workDate: Date; hours: number }>;
  /** 未锁项目但 workDate <= financialClosedThrough 的冻结保留行（数据库现状） */
  preservedClosedEntries?: MutableTimesheetEntry[];
  projectMap: Map<string, { id: string; name: string; status: string }>;
  taskProjectMap: Map<string, string>;
  weekStartMs: number;
  weekEndMs: number;
  financialClosedThrough: Date | null;
  workspaceType?: "PERSONAL" | "ENTERPRISE";
}): EntryValidationResult {
  const {
    entries,
    lockedProjectIds,
    preservedEntries,
    preservedClosedEntries = [],
    projectMap,
    taskProjectMap,
    weekStartMs,
    weekEndMs,
    financialClosedThrough,
    workspaceType = "ENTERPRISE",
  } = params;

  const dailyTotals = new Map<string, number>();
  for (const pe of [...preservedEntries, ...preservedClosedEntries]) {
    const dayKey = formatUtcDateKey(pe.workDate);
    dailyTotals.set(dayKey, round1((dailyTotals.get(dayKey) ?? 0) + pe.hours));
  }

  const mutableEntries: MutableTimesheetEntry[] = [];
  const submittedClosedEntries: MutableTimesheetEntry[] = [];

  for (const entry of entries) {
    // Ignore client payload lines for already locked slices (preserved verbatim)
    if (lockedProjectIds.has(entry.projectId)) continue;

    const workDate = toUtcMidnight(entry.workDate);
    if (!workDate) {
      return { ok: false, status: 400, error: "存在无效的工时日期" };
    }
    if (workDate.getTime() < weekStartMs || workDate.getTime() > weekEndMs) {
      return { ok: false, status: 400, error: "工时日期必须位于当前填报周内" };
    }

    const normalized: MutableTimesheetEntry = {
      projectId: entry.projectId,
      taskId: entry.taskId || null,
      workDate,
      hours: round1(entry.hours),
      billable: entry.billable ?? true,
      costType: entry.costType ?? "OPEX",
      notes: entry.notes || null,
    };

    // 关账期间明细行 = 冻结保留行候选：跳过项目状态锁/任务归属等可编辑行校验链，
    // 由末尾 closedEntriesArePreserved 与数据库冻结保留行 1:1 多重集比对兜底
    // （比对键含 projectId/taskId/workDate/hours/billable/costType 全部口径字段，且冻结行不写库，零注入面），
    // 避免项目结项/成员变动把必须原样回传的冻结行变成整周保存的硬阻塞。
    if (
      financialClosedThrough &&
      workDate.getTime() <= financialClosedThrough.getTime()
    ) {
      submittedClosedEntries.push(normalized);
      continue;
    }

    const proj = projectMap.get(entry.projectId);
    if (!proj) {
      return { ok: false, status: 400, error: "包含无权访问或不存在的项目" };
    }
    if (isProjectTimesheetLocked(proj.status, workspaceType)) {
      return {
        ok: false,
        status: 400,
        error: `项目「${proj.name}」当前状态（${proj.status}）不允许继续填报工时`,
      };
    }

    if (entry.taskId) {
      const taskProjectId = taskProjectMap.get(entry.taskId);
      if (!taskProjectId || taskProjectId !== entry.projectId) {
        return { ok: false, status: 400, error: "所选 WBS 任务与项目不匹配" };
      }
    }

    const dayKey = formatUtcDateKey(workDate);
    const nextDayTotal = round1((dailyTotals.get(dayKey) ?? 0) + normalized.hours);
    if (nextDayTotal > 24) {
      return {
        ok: false,
        status: 400,
        error: `${dayKey} 当天工时总计（${nextDayTotal}h）不能超过 24 小时`,
      };
    }
    dailyTotals.set(dayKey, nextDayTotal);

    mutableEntries.push(normalized);
  }

  // 财务关账锁：已关账明细必须与数据库冻结保留行逐条一致，任何新增/修改/删除均拒绝
  if (!closedEntriesArePreserved(submittedClosedEntries, preservedClosedEntries)) {
    return {
      ok: false,
      status: 403,
      error: `${
        financialClosedThrough ? formatUtcDateKey(financialClosedThrough) : ""
      } 及之前的明细处于已财务关账期间，不可新增、修改或删除`,
    };
  }

  const totalHours = round1(
    preservedEntries.reduce((s, e) => s + e.hours, 0) +
      preservedClosedEntries.reduce((s, e) => s + e.hours, 0) +
      mutableEntries.reduce((s, e) => s + e.hours, 0)
  );

  // 未锁项目汇总 = 冻结保留关账明细 + 可编辑明细，保证 TimesheetProjectApproval.totalHours 与明细完全一致
  const hoursByProject = new Map<string, number>();
  for (const e of [...preservedClosedEntries, ...mutableEntries]) {
    hoursByProject.set(e.projectId, round1((hoursByProject.get(e.projectId) ?? 0) + e.hours));
  }

  return { ok: true, mutableEntries, totalHours, hoursByProject };
}

export type SaveTimesheetResult =
  | { ok: true; timesheet: TimesheetDTO }
  | { ok: false; status: number; error: string };

export async function saveWeeklyTimesheet(params: {
  workspaceId: string;
  userId: string;
  input: PutTimesheetInput;
}): Promise<SaveTimesheetResult> {
  const { workspaceId, userId, input } = params;
  const weekStart = normalizeWeekStart(input.weekStart);
  const weekStartMs = weekStart.getTime();
  const weekEndMs = weekStartMs + 6 * MS_PER_DAY;

  // 读取现状、分片锁校验、成员校验与写库统一收进同一事务，并在事务最开头加建议锁，
  // 避免并发 PUT / 审批 / 快速报工之间读到过期状态造成覆盖（TOCTOU）。
  const result = await prisma.$transaction(
    async (tx) => {
      await acquireAdvisoryLock(tx, buildTimesheetLockKey(workspaceId, userId, weekStart));

      const [workspaceRow, existing] = await Promise.all([
        tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { financialClosedThrough: true, type: true },
        }),
        tx.timesheet.findUnique({
          where: {
            workspaceId_userId_weekStart: { workspaceId, userId, weekStart },
          },
          include: {
            entries: true,
            projectApprovals: true,
          },
        }),
      ]);

      const workspaceType: "PERSONAL" | "ENTERPRISE" =
        workspaceRow?.type === "PERSONAL" ? "PERSONAL" : "ENTERPRISE";
      const financialClosedThrough = workspaceRow?.financialClosedThrough ?? null;

      const lockedProjectIds = new Set<string>(
        (existing?.projectApprovals ?? [])
          .filter((pa) => pa.status === "SUBMITTED" || pa.status === "APPROVED")
          .map((pa) => pa.projectId)
      );

      const projectIds = Array.from(new Set(input.entries.map((e) => e.projectId)));
      const taskIds = Array.from(
        new Set(
          input.entries
            .map((e) => e.taskId)
            .filter((id): id is string => Boolean(id))
        )
      );

      const [validProjects, validTasks, workspaceMemberRow] = await Promise.all([
        projectIds.length > 0
          ? tx.project.findMany({
              where: { workspaceId, id: { in: projectIds } },
              select: { id: true, name: true, status: true, ownerId: true },
            })
          : Promise.resolve([]),
        taskIds.length > 0
          ? tx.wbsTask.findMany({
              where: { id: { in: taskIds }, project: { workspaceId } },
              select: { id: true, projectId: true },
            })
          : Promise.resolve([]),
        workspaceType === "ENTERPRISE"
          ? tx.workspaceMember.findUnique({
              where: { workspaceId_userId: { workspaceId, userId } },
              select: { role: true },
            })
          : Promise.resolve(null),
      ]);

      const actorRole = workspaceMemberRow?.role as WorkspaceRole | undefined;
      const isPmoPlus = actorRole ? hasMinimumRole(actorRole, "PMO") : false;
      const projectMap = new Map(validProjects.map((p) => [p.id, p]));

      // ENTERPRISE reporting member boundary: must be ProjectMember, owner, or PMO+.
      // 冻结保留行（已关账明细）不参与成员边界校验：历史项目成员变动不应阻断整周保存。
      if (workspaceType === "ENTERPRISE" && !isPmoPlus) {
        const candidateEntries = input.entries.filter(
          (entry) =>
            !lockedProjectIds.has(entry.projectId) &&
            projectMap.has(entry.projectId) &&
            !isEntryWithinClosedPeriod(entry.workDate, financialClosedThrough)
        );
        const nonOwnerProjectIds = candidateEntries
          .map((entry) => entry.projectId)
          .filter((projectId) => projectMap.get(projectId)?.ownerId !== userId);
        if (nonOwnerProjectIds.length > 0) {
          const memberRows = await tx.projectMember.findMany({
            where: { userId, projectId: { in: Array.from(new Set(nonOwnerProjectIds)) } },
            select: { projectId: true },
          });
          const memberProjectIds = new Set(memberRows.map((row) => row.projectId));
          for (const projectId of nonOwnerProjectIds) {
            if (!memberProjectIds.has(projectId)) {
              const proj = projectMap.get(projectId);
              return {
                ok: false as const,
                status: 403,
                error: `您不是项目「${proj?.name ?? projectId}」的成员，无权在该项目填报工时`,
              };
            }
          }
        }
      }

      // Preserve locked project entries from the database so editing unlocked projects doesn't erase them
      const preservedEntries = (existing?.entries ?? []).filter((e) =>
        lockedProjectIds.has(e.projectId)
      );
      // 未锁项目但已财务关账的明细行 = 冻结保留行，只能原样保留，绝不允许新增/修改/删除
      const preservedClosedEntries = collectPreservedClosedEntries(
        (existing?.entries ?? []).filter((e) => !lockedProjectIds.has(e.projectId)),
        financialClosedThrough
      );

      const validated = validateAndPrepareTimesheetEntries({
        entries: input.entries,
        lockedProjectIds,
        preservedEntries,
        preservedClosedEntries,
        projectMap: new Map(validProjects.map((p) => [p.id, p])),
        taskProjectMap: new Map(validTasks.map((t) => [t.id, t.projectId])),
        weekStartMs,
        weekEndMs,
        financialClosedThrough,
        workspaceType,
      });

      if (!validated.ok) {
        return validated;
      }

      const { mutableEntries, totalHours, hoursByProject } = validated;

      const ts = await tx.timesheet.upsert({
        where: {
          workspaceId_userId_weekStart: { workspaceId, userId, weekStart },
        },
        create: {
          workspaceId,
          userId,
          weekStart,
          status: "DRAFT",
          totalHours,
        },
        update: {
          totalHours,
        },
        select: { id: true },
      });

      // Only wipe/replace unlocked project entries in the open period;
      // financially closed rows (workDate <= closedThrough) are never deleted.
      await tx.timesheetEntry.deleteMany({
        where: {
          timesheetId: ts.id,
          ...(lockedProjectIds.size > 0
            ? { projectId: { notIn: Array.from(lockedProjectIds) } }
            : {}),
          ...(financialClosedThrough ? { workDate: { gt: financialClosedThrough } } : {}),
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
      // （含仅剩冻结关账明细的项目，保证 totalHours 与明细汇总完全一致）
      const activeProjectIds = Array.from(hoursByProject.keys());
      await tx.timesheetProjectApproval.deleteMany({
        where: {
          timesheetId: ts.id,
          status: { in: ["DRAFT", "REJECTED"] },
          ...(activeProjectIds.length > 0
            ? { projectId: { notIn: activeProjectIds } }
            : {}),
        },
      });

      for (const [projectId, pHours] of hoursByProject.entries()) {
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

      const saved = await tx.timesheet.findUniqueOrThrow({
        where: { id: ts.id },
        include: timesheetInclude,
      });
      return { ok: true as const, saved };
    },
    { timeout: 15000, maxWait: 5000 }
  );

  if (!result.ok) return result;
  return { ok: true, timesheet: serializeTimesheet(result.saved) };
}
