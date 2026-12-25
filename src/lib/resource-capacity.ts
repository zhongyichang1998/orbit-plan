import type {
  CapacityCellDTO,
  CapacityHeatmapResultDTO,
  CapacityWeekBucketDTO,
  ResourceAllocationDTO,
  ResourceHeatmapRowDTO,
  ResourceProfileDTO,
  UtilizationLevel,
} from "@/types/domain";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";

const MS_PER_DAY = 86400000;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function toUtcDay(value: Date | string): Date {
  const d = value instanceof Date ? value : new Date(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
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

export function classifyUtilization(utilizationPct: number): UtilizationLevel {
  if (utilizationPct <= 0) return "EMPTY";
  if (utilizationPct < 70) return "UNDER";
  if (utilizationPct <= 100) return "OPTIMAL";
  return "OVERLOADED";
}

/**
 * Compute weekly capacity utilization heatmap across resources and allocations.
 * Pro-rates each allocation by overlapping Mon–Fri workdays inside each week bucket.
 */
export function computeCapacityHeatmap(
  resources: ResourceProfileDTO[],
  allocations: ResourceAllocationDTO[],
  weeks: CapacityWeekBucketDTO[]
): CapacityHeatmapResultDTO {
  let totalCapacityHours = 0;
  let totalAllocatedHours = 0;
  let overloadedCellCount = 0;
  const overloadedUsers = new Set<string>();

  const allocsByUser = new Map<string, ResourceAllocationDTO[]>();
  for (const alloc of allocations) {
    const list = allocsByUser.get(alloc.userId) ?? [];
    list.push(alloc);
    allocsByUser.set(alloc.userId, list);
  }

  const rows: ResourceHeatmapRowDTO[] = resources.map((resource) => {
    const userAllocs = allocsByUser.get(resource.userId) ?? [];
    let userTotalAllocated = 0;
    let userTotalCapacity = 0;
    let overloadedWeeks = 0;

    const cells: CapacityCellDTO[] = weeks.map((week) => {
      const weekStartDate = toUtcDay(week.weekStart);
      const capacityHours = Math.max(0, resource.weeklyCapacityHours);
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
        });
      }

      const utilizationPct =
        capacityHours > 0 ? Math.round((allocatedHours / capacityHours) * 100) : 0;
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
