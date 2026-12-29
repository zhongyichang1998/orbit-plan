import { prisma } from "@/lib/db";
import { hasMinimumRole, type WorkspaceRole } from "@/lib/permissions";
import { serializeTimesheet } from "@/lib/serializers";
import {
  deriveOverallTimesheetStatus,
  formatUtcDateKey,
  normalizeWeekStart,
} from "@/lib/timesheet";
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
      hoursByMutableProject: Map<string, number>;
    }
  | { ok: false; status: number; error: string };

export function validateAndPrepareTimesheetEntries(params: {
  entries: PutTimesheetEntryInput[];
  lockedProjectIds: Set<string>;
  preservedEntries: Array<{ workDate: Date; hours: number }>;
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
    projectMap,
    taskProjectMap,
    weekStartMs,
    weekEndMs,
    financialClosedThrough,
    workspaceType = "ENTERPRISE",
  } = params;

  const dailyTotals = new Map<string, number>();
  for (const pe of preservedEntries) {
    const dayKey = formatUtcDateKey(pe.workDate);
    dailyTotals.set(dayKey, round1((dailyTotals.get(dayKey) ?? 0) + pe.hours));
  }

  const mutableEntries: MutableTimesheetEntry[] = [];

  for (const entry of entries) {
    // Ignore client payload lines for already locked slices (preserved verbatim)
    if (lockedProjectIds.has(entry.projectId)) continue;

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

    const workDate = toUtcMidnight(entry.workDate);
    if (!workDate) {
      return { ok: false, status: 400, error: "存在无效的工时日期" };
    }
    if (workDate.getTime() < weekStartMs || workDate.getTime() > weekEndMs) {
      return { ok: false, status: 400, error: "工时日期必须位于当前填报周内" };
    }
    if (financialClosedThrough && workDate.getTime() <= financialClosedThrough.getTime()) {
      return {
        ok: false,
        status: 403,
        error: `${formatUtcDateKey(workDate)} 处于已财务关账期间，不可修改`,
      };
    }

    const hours = round1(entry.hours);
    const dayKey = formatUtcDateKey(workDate);
    const nextDayTotal = round1((dailyTotals.get(dayKey) ?? 0) + hours);
    if (nextDayTotal > 24) {
      return {
        ok: false,
        status: 400,
        error: `${dayKey} 当天工时总计（${nextDayTotal}h）不能超过 24 小时`,
      };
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

  return { ok: true, mutableEntries, totalHours, hoursByMutableProject };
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

  const [workspaceRow, existing] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { financialClosedThrough: true, type: true },
    }),
    prisma.timesheet.findUnique({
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

  if (
    workspaceRow?.financialClosedThrough &&
    weekStartMs <= workspaceRow.financialClosedThrough.getTime()
  ) {
    return {
      ok: false,
      status: 403,
      error: `该周涉及已财务关账期间（关账截止 ${workspaceRow.financialClosedThrough.toISOString().slice(0, 10)}），不可修改工时`,
    };
  }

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
      ? prisma.project.findMany({
          where: { workspaceId, id: { in: projectIds } },
          select: { id: true, name: true, status: true, ownerId: true },
        })
      : Promise.resolve([]),
    taskIds.length > 0
      ? prisma.wbsTask.findMany({
          where: { id: { in: taskIds }, project: { workspaceId } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    workspaceType === "ENTERPRISE"
      ? prisma.workspaceMember.findUnique({
          where: { workspaceId_userId: { workspaceId, userId } },
          select: { role: true },
        })
      : Promise.resolve(null),
  ]);

  const actorRole = workspaceMemberRow?.role as WorkspaceRole | undefined;
  const isPmoPlus = actorRole ? hasMinimumRole(actorRole, "PMO") : false;
  const projectMap = new Map(validProjects.map((p) => [p.id, p]));

  // ENTERPRISE reporting member boundary: must be ProjectMember, owner, or PMO+.
  if (workspaceType === "ENTERPRISE" && !isPmoPlus) {
    const candidateEntries = input.entries.filter(
      (entry) => !lockedProjectIds.has(entry.projectId) && projectMap.has(entry.projectId)
    );
    const nonOwnerProjectIds = candidateEntries
      .map((entry) => entry.projectId)
      .filter((projectId) => projectMap.get(projectId)?.ownerId !== userId);
    if (nonOwnerProjectIds.length > 0) {
      const memberRows = await prisma.projectMember.findMany({
        where: { userId, projectId: { in: Array.from(new Set(nonOwnerProjectIds)) } },
        select: { projectId: true },
      });
      const memberProjectIds = new Set(memberRows.map((row) => row.projectId));
      for (const projectId of nonOwnerProjectIds) {
        if (!memberProjectIds.has(projectId)) {
          const proj = projectMap.get(projectId);
          return {
            ok: false,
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

  const validated = validateAndPrepareTimesheetEntries({
    entries: input.entries,
    lockedProjectIds,
    preservedEntries,
    projectMap: new Map(validProjects.map((p) => [p.id, p])),
    taskProjectMap: new Map(validTasks.map((t) => [t.id, t.projectId])),
    weekStartMs,
    weekEndMs,
    financialClosedThrough: workspaceRow?.financialClosedThrough ?? null,
    workspaceType,
  });

  if (!validated.ok) {
    return validated;
  }

  const { mutableEntries, totalHours, hoursByMutableProject } = validated;

  const saved = await prisma.$transaction(async (tx) => {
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

  return { ok: true, timesheet: serializeTimesheet(saved) };
}
