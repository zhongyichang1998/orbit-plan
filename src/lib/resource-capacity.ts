import type {
  AllocationConflictDTO,
  CapacityActualBreakdownDTO,
  CapacityCellDTO,
  CapacityHeatmapResultDTO,
  CapacityTaskBreakdownDTO,
  CapacityWeekBucketDTO,
  JobRoleDTO,
  ProjectStatus,
  ResourceAllocationDTO,
  ResourceHeatmapRowDTO,
  ResourceProfileDTO,
  RoleCapacityForecastDTO,
  TimesheetStatus,
  UtilizationLevel,
} from "@/types/domain";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import {
  addUtcDays,
  buildCalendarIndex,
  formatUtcDayKey,
  isUserOnTimeOff,
  isWorkspaceWorkingDay,
  type CalendarHolidayInput,
  type CalendarIndex,
  type CalendarTimeOffInput,
} from "@/lib/work-calendar";

export const HOURS_PER_PERSON_MONTH = 160;
const MS_PER_DAY = 86400000;
const INACTIVE_PROJECT_STATUSES = new Set<ProjectStatus>([
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
]);

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function toUtcDay(value: Date | string): Date {
  const d = value instanceof Date ? value : new Date(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function computeWeekCalendarCapacity(
  baseWeeklyHours: number,
  weekStart: Date,
  userId: string | null,
  calIndex: CalendarIndex
): { capacityHours: number; deductedHours: number; calendarNotes: string[] } {
  const base = Math.max(0, baseWeeklyHours);
  const dailyCap = base / 5;
  let availableWorkingDays = 0;
  let holidayDeductDays = 0;
  let makeupAddDays = 0;
  const holidayNotes: string[] = [];
  const ptoDaysByReason = new Map<string, number>();

  for (let offset = 0; offset < 7; offset += 1) {
    const day = addUtcDays(weekStart, offset);
    const key = formatUtcDayKey(day);
    const dow = day.getUTCDay();
    const isStdWorkday = dow !== 0 && dow !== 6;
    const isWork = isWorkspaceWorkingDay(day, calIndex, true);

    if (isStdWorkday && !isWork) {
      holidayDeductDays += 1;
      const name = calIndex.holidayNameByKey.get(key) ?? "节假日";
      holidayNotes.push(`${name} (-${round1(dailyCap)}h)`);
      continue;
    }
    if (!isStdWorkday && isWork) {
      makeupAddDays += 1;
      const name = calIndex.holidayNameByKey.get(key) ?? "调休补班";
      holidayNotes.push(`${name} (+${round1(dailyCap)}h)`);
    }
    if (isWork) {
      const ptoReason = userId ? isUserOnTimeOff(day, userId, calIndex) : null;
      if (ptoReason !== null) {
        ptoDaysByReason.set(ptoReason, (ptoDaysByReason.get(ptoReason) ?? 0) + 1);
      } else {
        availableWorkingDays += 1;
      }
    }
  }

  const capacityHours = round1(availableWorkingDays * dailyCap);
  const deductedHours = Math.max(0, round1(base - capacityHours));
  const calendarNotes: string[] = [...holidayNotes];
  for (const [reason, days] of ptoDaysByReason.entries()) {
    calendarNotes.push(`${reason} (-${round1(days * dailyCap)}h)`);
  }

  // Silence unused lint counters when calendar is neutral
  void holidayDeductDays;
  void makeupAddDays;

  return { capacityHours, deductedHours, calendarNotes };
}

export function getEffectiveHourlyRate(profile: {
  hourlyRateOverride?: number | null;
  jobRole?: { hourlyRate: number } | null;
}): number {
  if (typeof profile.hourlyRateOverride === "number" && Number.isFinite(profile.hourlyRateOverride)) {
    return profile.hourlyRateOverride;
  }
  if (typeof profile.jobRole?.hourlyRate === "number" && Number.isFinite(profile.jobRole.hourlyRate)) {
    return profile.jobRole.hourlyRate;
  }
  return 0;
}

export function buildWeekBuckets(
  anchorDate: Date | string = new Date(),
  numWeeks = 6
): CapacityWeekBucketDTO[] {
  const firstMonday = normalizeWeekStart(anchorDate);
  const currentMondayKey = formatUtcDateKey(normalizeWeekStart(new Date()));
  const buckets: CapacityWeekBucketDTO[] = [];

  for (let i = 0; i < numWeeks; i += 1) {
    const start = new Date(firstMonday.getTime() + i * 7 * MS_PER_DAY);
    const end = new Date(start.getTime() + 6 * MS_PER_DAY);
    const startKey = formatUtcDateKey(start);
    const label = `${start.getUTCMonth() + 1}/${start.getUTCDate()}`;
    buckets.push({
      weekStart: startKey,
      weekEnd: formatUtcDateKey(end),
      label,
      isCurrentWeek: startKey === currentMondayKey,
    });
  }

  return buckets;
}

function countOverlappingWorkdays(
  allocStart: Date,
  allocEnd: Date,
  weekStart: Date
): number {
  let count = 0;
  for (let dayOffset = 0; dayOffset < 5; dayOffset += 1) {
    const workday = weekStart.getTime() + dayOffset * MS_PER_DAY;
    if (workday >= allocStart.getTime() && workday <= allocEnd.getTime()) {
      count += 1;
    }
  }
  return count;
}

function countTotalWorkdays(start: Date, end: Date): number {
  if (end.getTime() < start.getTime()) return 0;
  let count = 0;
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

export function classifyUtilization(utilizationPct: number): UtilizationLevel {
  if (utilizationPct <= 0) return "EMPTY";
  if (utilizationPct < 70) return "UNDER";
  if (utilizationPct <= 100) return "OPTIMAL";
  return "OVERLOADED";
}

/**
 * Unified utilization percentage (integer) across heatmap cells and conflict detection.
 * A zero-capacity week (e.g. full-week time off) with any demand reports 999% so the
 * person is consistently flagged OVERLOADED instead of silently showing 0%.
 */
export function computeUtilizationPct(demandHours: number, capacityHours: number): number {
  if (capacityHours > 0) return Math.round((demandHours / capacityHours) * 100);
  return demandHours > 0 ? 999 : 0;
}

export interface CapacityOverlayTaskInput {
  id: string;
  parentId?: string | null;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectStatus?: ProjectStatus;
  wbsCode: string;
  title: string;
  assigneeId: string | null;
  status: string;
  type: string;
  startDate: string | Date | null;
  endDate: string | Date | null;
  estimatedHours: number | null;
}

export interface CapacityOverlayTimesheetInput {
  userId: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  workDate: string | Date;
  hours: number;
  status: TimesheetStatus;
}

export interface CapacityOverlays {
  wbsTasks?: CapacityOverlayTaskInput[];
  timesheetEntries?: CapacityOverlayTimesheetInput[];
  holidays?: CalendarHolidayInput[];
  timeOffs?: CalendarTimeOffInput[];
}

/**
 * Compute weekly capacity utilization heatmap across resources and active allocations.
 * Automatically ignores generic role placeholders (userId = null) and allocations
 * belonging to ON_HOLD / COMPLETED / ARCHIVED / CANCELLED projects.
 * Optionally overlays WBS leaf task demand, non-rejected actual timesheet hours,
 * and deducts WorkspaceHoliday / UserTimeOff from weekly capacity.
 */
export function computeCapacityHeatmap(
  resources: ResourceProfileDTO[],
  allocations: ResourceAllocationDTO[],
  weeks: CapacityWeekBucketDTO[],
  overlays?: CapacityOverlays
): CapacityHeatmapResultDTO {
  let totalCapacityHours = 0;
  let totalAllocatedHours = 0;
  let overloadedCellCount = 0;
  const overloadedUsers = new Set<string>();
  const calIndex = buildCalendarIndex(overlays?.holidays, overlays?.timeOffs);

  const allocsByUser = new Map<string, ResourceAllocationDTO[]>();
  for (const alloc of allocations) {
    if (!alloc.userId) continue;
    if (alloc.project?.status && INACTIVE_PROJECT_STATUSES.has(alloc.project.status)) {
      continue;
    }
    const list = allocsByUser.get(alloc.userId) ?? [];
    list.push(alloc);
    allocsByUser.set(alloc.userId, list);
  }

  const parentTaskIds = new Set(
    (overlays?.wbsTasks ?? [])
      .map((t) => t.parentId)
      .filter((id): id is string => Boolean(id))
  );
  const tasksByUser = new Map<string, Array<CapacityOverlayTaskInput & { start: Date; end: Date; totalWorkdays: number }>>();
  for (const task of overlays?.wbsTasks ?? []) {
    if (!task.assigneeId || task.type === "PHASE" || parentTaskIds.has(task.id) || task.status === "DONE") continue;
    if (task.projectStatus && INACTIVE_PROJECT_STATUSES.has(task.projectStatus)) continue;
    if (!task.startDate || !task.endDate) continue;
    const est = task.estimatedHours ?? 0;
    if (est <= 0) continue;
    const start = toUtcDay(task.startDate);
    const end = toUtcDay(task.endDate);
    const totalWorkdays = Math.max(1, countTotalWorkdays(start, end));
    const list = tasksByUser.get(task.assigneeId) ?? [];
    list.push({ ...task, start, end, totalWorkdays });
    tasksByUser.set(task.assigneeId, list);
  }

  const actualByUserWeek = new Map<string, Map<string, { total: number; byProject: Map<string, CapacityActualBreakdownDTO> }>>();
  for (const entry of overlays?.timesheetEntries ?? []) {
    if (entry.status === "REJECTED" || entry.hours <= 0) continue;
    const weekKey = formatUtcDateKey(normalizeWeekStart(entry.workDate));
    let weekMap = actualByUserWeek.get(entry.userId);
    if (!weekMap) {
      weekMap = new Map();
      actualByUserWeek.set(entry.userId, weekMap);
    }
    let bucket = weekMap.get(weekKey);
    if (!bucket) {
      bucket = { total: 0, byProject: new Map() };
      weekMap.set(weekKey, bucket);
    }
    bucket.total = round1(bucket.total + entry.hours);
    const prev = bucket.byProject.get(entry.projectId);
    if (prev) {
      prev.hours = round1(prev.hours + entry.hours);
    } else {
      bucket.byProject.set(entry.projectId, {
        projectId: entry.projectId,
        projectCode: entry.projectCode,
        projectName: entry.projectName,
        hours: round1(entry.hours),
      });
    }
  }

  const rows: ResourceHeatmapRowDTO[] = resources.map((resource) => {
    const userAllocs = allocsByUser.get(resource.userId) ?? [];
    const userTasks = tasksByUser.get(resource.userId) ?? [];
    const userActualWeeks = actualByUserWeek.get(resource.userId);
    let userTotalAllocated = 0;
    let userTotalCapacity = 0;
    let overloadedWeeks = 0;

    const cells: CapacityCellDTO[] = weeks.map((week) => {
      const weekStartDate = toUtcDay(week.weekStart);
      const { capacityHours, deductedHours, calendarNotes } = computeWeekCalendarCapacity(
        resource.weeklyCapacityHours,
        weekStartDate,
        resource.userId,
        calIndex
      );
      let allocatedHours = 0;
      const items: CapacityCellDTO["items"] = [];

      for (const alloc of userAllocs) {
        const aStart = toUtcDay(alloc.startDate);
        const aEnd = toUtcDay(alloc.endDate);
        const overlapDays = countOverlappingWorkdays(aStart, aEnd, weekStartDate);
        if (overlapDays <= 0) continue;

        const ratio = overlapDays / 5;
        const hours = round1(alloc.allocatedHoursPerWeek * ratio);
        if (hours <= 0) continue;

        allocatedHours = round1(allocatedHours + hours);
        items.push({
          allocationId: alloc.id,
          projectId: alloc.projectId,
          projectCode: alloc.project?.code ?? "PRJ",
          projectName: alloc.project?.name ?? "项目",
          hours,
          roleLabel: alloc.roleLabel,
          status: alloc.status ?? "CONFIRMED",
        });
      }

      let taskDemandHours = 0;
      const taskItems: CapacityTaskBreakdownDTO[] = [];
      for (const task of userTasks) {
        const overlapDays = countOverlappingWorkdays(task.start, task.end, weekStartDate);
        if (overlapDays <= 0) continue;
        const hours = round1((task.estimatedHours ?? 0) * (overlapDays / task.totalWorkdays));
        if (hours <= 0) continue;
        taskDemandHours = round1(taskDemandHours + hours);
        taskItems.push({
          taskId: task.id,
          projectId: task.projectId,
          projectCode: task.projectCode,
          projectName: task.projectName,
          wbsCode: task.wbsCode,
          title: task.title,
          hours,
        });
      }

      const actualBucket = userActualWeeks?.get(week.weekStart);
      const actualHours = actualBucket?.total ?? 0;
      const actualItems = actualBucket ? Array.from(actualBucket.byProject.values()) : [];

      const utilizationPct = computeUtilizationPct(allocatedHours, capacityHours);
      const taskUtilizationPct = computeUtilizationPct(taskDemandHours, capacityHours);
      const actualUtilizationPct = computeUtilizationPct(actualHours, capacityHours);
      const level = classifyUtilization(utilizationPct);

      if (level === "OVERLOADED") {
        overloadedWeeks += 1;
        overloadedCellCount += 1;
        overloadedUsers.add(resource.userId);
      }

      userTotalCapacity += capacityHours;
      userTotalAllocated += allocatedHours;

      return {
        weekStart: week.weekStart,
        allocatedHours,
        capacityHours,
        utilizationPct,
        level,
        items,
        taskDemandHours,
        actualHours,
        taskUtilizationPct,
        actualUtilizationPct,
        taskItems,
        actualItems,
        deductedHours,
        calendarNotes,
      };
    });

    totalCapacityHours += userTotalCapacity;
    totalAllocatedHours += userTotalAllocated;

    return {
      userId: resource.userId,
      userName: resource.user.name,
      email: resource.user.email,
      departmentId: resource.departmentId,
      departmentName: resource.department?.name ?? null,
      jobRoleName: resource.jobRole?.name ?? null,
      weeklyCapacityHours: resource.weeklyCapacityHours,
      effectiveHourlyRate: resource.effectiveHourlyRate,
      avgUtilizationPct:
        userTotalCapacity > 0
          ? Math.round((userTotalAllocated / userTotalCapacity) * 100)
          : 0,
      overloadedWeeks,
      cells,
    };
  });

  return {
    weeks,
    rows,
    summary: {
      totalResources: resources.length,
      totalCapacityHours: round1(totalCapacityHours),
      totalAllocatedHours: round1(totalAllocatedHours),
      avgUtilizationPct:
        totalCapacityHours > 0
          ? Math.round((totalAllocatedHours / totalCapacityHours) * 100)
          : 0,
      overloadedCellCount,
      overloadedResourceCount: overloadedUsers.size,
    },
  };
}

/**
 * Forecast per-role supply, confirmed/proposed/placeholder demand, and net surplus
 * (in hours and person-months, 160h = 1 PM) across a forward window (default 12 weeks).
 * Optionally deducts WorkspaceHoliday and UserTimeOff from supply hours.
 */
export function computeRoleCapacityForecast(
  resources: ResourceProfileDTO[],
  allocations: ResourceAllocationDTO[],
  jobRoles: Pick<JobRoleDTO, "id" | "name">[],
  anchorDate: Date | string = new Date(),
  numWeeks = 12,
  calendar?: { holidays?: CalendarHolidayInput[]; timeOffs?: CalendarTimeOffInput[] }
): RoleCapacityForecastDTO[] {
  const weeks = buildWeekBuckets(anchorDate, numWeeks);
  const weekStarts = weeks.map((w) => toUtcDay(w.weekStart));
  const calIndex = buildCalendarIndex(calendar?.holidays, calendar?.timeOffs);
  const hasCal = Boolean(
    (calendar?.holidays && calendar.holidays.length > 0) ||
      (calendar?.timeOffs && calendar.timeOffs.length > 0)
  );
  const userRoleMap = new Map<string, string | null>();
  for (const r of resources) {
    userRoleMap.set(r.userId, r.jobRoleId);
  }

  return jobRoles.map((role) => {
    const matchingProfiles = resources.filter((r) => r.active && r.jobRoleId === role.id);
    const weeklySupplyHours = round1(
      matchingProfiles.reduce((sum, r) => sum + Math.max(0, r.weeklyCapacityHours), 0)
    );
    const totalSupplyHours = hasCal
      ? round1(
          matchingProfiles.reduce((roleSum, r) => {
            let memberTotal = 0;
            for (const ws of weekStarts) {
              memberTotal += computeWeekCalendarCapacity(
                r.weeklyCapacityHours,
                ws,
                r.userId,
                calIndex
              ).capacityHours;
            }
            return roleSum + memberTotal;
          }, 0)
        )
      : round1(weeklySupplyHours * numWeeks);

    let confirmedHours = 0;
    let proposedHours = 0;
    let placeholderHours = 0;

    for (const alloc of allocations) {
      if (alloc.project?.status && INACTIVE_PROJECT_STATUSES.has(alloc.project.status)) {
        continue;
      }
      const effectiveRoleId =
        alloc.jobRoleId ?? (alloc.userId ? userRoleMap.get(alloc.userId) ?? null : null);
      if (effectiveRoleId !== role.id) continue;

      const aStart = toUtcDay(alloc.startDate);
      const aEnd = toUtcDay(alloc.endDate);
      let allocWindowHours = 0;
      for (const weekStartDate of weekStarts) {
        const overlapDays = countOverlappingWorkdays(aStart, aEnd, weekStartDate);
        if (overlapDays <= 0) continue;
        allocWindowHours += alloc.allocatedHoursPerWeek * (overlapDays / 5);
      }
      if (allocWindowHours <= 0) continue;

      if (!alloc.userId) {
        placeholderHours += allocWindowHours;
      } else if (alloc.status === "PROPOSED") {
        proposedHours += allocWindowHours;
      } else {
        confirmedHours += allocWindowHours;
      }
    }

    const cHours = round1(confirmedHours);
    const pHours = round1(proposedHours);
    const phHours = round1(placeholderHours);
    const surplusHours = round1(totalSupplyHours - cHours - pHours - phHours);

    return {
      jobRoleId: role.id,
      jobRoleName: role.name,
      headcount: matchingProfiles.length,
      weeklySupplyHours,
      horizonWeeks: numWeeks,
      totalSupplyHours,
      confirmedHours: cHours,
      proposedHours: pHours,
      placeholderHours: phHours,
      surplusHours,
      surplusPersonMonths: round1(surplusHours / HOURS_PER_PERSON_MONTH),
    };
  });
}

export interface AllocationConflictCandidate {
  projectId: string;
  projectCode: string;
  projectName: string;
  startDate: Date | string;
  endDate: Date | string;
  allocatedHoursPerWeek: number;
  excludeAllocationId?: string;
}

/**
 * Detect weeks where adding/updating an allocation causes a member's active load
 * to exceed 100% of available weekly capacity (deducting holidays and user time off).
 */
export function detectAllocationConflicts(
  profile: Pick<ResourceProfileDTO, "userId" | "weeklyCapacityHours">,
  existingAllocations: ResourceAllocationDTO[],
  candidate: AllocationConflictCandidate,
  calendar?: { holidays?: CalendarHolidayInput[]; timeOffs?: CalendarTimeOffInput[] }
): AllocationConflictDTO {
  const cStart = toUtcDay(candidate.startDate);
  const cEnd = toUtcDay(candidate.endDate);
  const calIndex = buildCalendarIndex(calendar?.holidays, calendar?.timeOffs);

  if (cEnd.getTime() < cStart.getTime() || candidate.allocatedHoursPerWeek <= 0) {
    return { userId: profile.userId, hasConflict: false, weeks: [] };
  }

  const firstMonday = normalizeWeekStart(cStart);
  const lastMonday = normalizeWeekStart(cEnd);
  const relevantAllocs = existingAllocations.filter(
    (a) =>
      a.userId === profile.userId &&
      a.id !== candidate.excludeAllocationId &&
      !(a.project?.status && INACTIVE_PROJECT_STATUSES.has(a.project.status))
  );

  const conflictWeeks: AllocationConflictDTO["weeks"] = [];
  const cursor = new Date(firstMonday.getTime());

  while (cursor.getTime() <= lastMonday.getTime()) {
    const candidateOverlap = countOverlappingWorkdays(cStart, cEnd, cursor);
    if (candidateOverlap > 0) {
      const { capacityHours } = computeWeekCalendarCapacity(
        profile.weeklyCapacityHours,
        cursor,
        profile.userId,
        calIndex
      );
      const candidateHours = round1(candidate.allocatedHoursPerWeek * (candidateOverlap / 5));
      let existingHours = 0;
      const byProject = new Map<
        string,
        { projectId: string; projectCode: string; projectName: string; hours: number }
      >();

      for (const alloc of relevantAllocs) {
        const aStart = toUtcDay(alloc.startDate);
        const aEnd = toUtcDay(alloc.endDate);
        const overlap = countOverlappingWorkdays(aStart, aEnd, cursor);
        if (overlap <= 0) continue;
        const hrs = round1(alloc.allocatedHoursPerWeek * (overlap / 5));
        if (hrs <= 0) continue;
        existingHours = round1(existingHours + hrs);
        const prev = byProject.get(alloc.projectId);
        if (prev) {
          prev.hours = round1(prev.hours + hrs);
        } else {
          byProject.set(alloc.projectId, {
            projectId: alloc.projectId,
            projectCode: alloc.project?.code ?? "PRJ",
            projectName: alloc.project?.name ?? "项目",
            hours: hrs,
          });
        }
      }

      const projectedHours = round1(existingHours + candidateHours);
      const utilizationPct = computeUtilizationPct(projectedHours, capacityHours);

      if (projectedHours > capacityHours) {
        const candPrev = byProject.get(candidate.projectId);
        if (candPrev) {
          candPrev.hours = round1(candPrev.hours + candidateHours);
        } else {
          byProject.set(candidate.projectId, {
            projectId: candidate.projectId,
            projectCode: candidate.projectCode,
            projectName: candidate.projectName,
            hours: candidateHours,
          });
        }

        conflictWeeks.push({
          weekStart: formatUtcDateKey(cursor),
          capacityHours,
          existingHours,
          projectedHours,
          utilizationPct,
          conflictingProjects: Array.from(byProject.values()),
        });
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }

  return {
    userId: profile.userId,
    hasConflict: conflictWeeks.length > 0,
    weeks: conflictWeeks,
  };
}
