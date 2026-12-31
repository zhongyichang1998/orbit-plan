import { describe, expect, it } from "vitest";
import {
  buildWeekBuckets,
  classifyUtilization,
  computeCapacityHeatmap,
  computeRoleCapacityForecast,
  computeUtilizationPct,
  detectAllocationConflicts,
  getEffectiveHourlyRate,
} from "@/lib/resource-capacity";
import type { ResourceAllocationDTO, ResourceProfileDTO } from "@/types/domain";

function makeProfile(overrides: Partial<ResourceProfileDTO> = {}): ResourceProfileDTO {
  return {
    id: "prof-1",
    workspaceId: "ws-1",
    userId: "u-1",
    departmentId: "dept-1",
    department: { id: "dept-1", name: "研发部", code: "ENG" },
    jobRoleId: "role-1",
    jobRole: { id: "role-1", name: "高级研发", hourlyRate: 400, currency: "CNY" },
    title: null,
    weeklyCapacityHours: 40,
    hourlyRateOverride: null,
    effectiveHourlyRate: 400,
    skills: ["TypeScript"],
    active: true,
    user: { id: "u-1", name: "苏然", email: "dev@test.local", avatarUrl: null },
    ...overrides,
  };
}

function makeAllocation(overrides: Partial<ResourceAllocationDTO> = {}): ResourceAllocationDTO {
  return {
    id: "alloc-1",
    workspaceId: "ws-1",
    projectId: "prj-1",
    userId: "u-1",
    startDate: "2026-12-21T00:00:00.000Z",
    endDate: "2027-01-01T00:00:00.000Z",
    allocatedHoursPerWeek: 20,
    roleLabel: "后端研发",
    notes: null,
    project: { id: "prj-1", code: "PRJ-1", name: "核心平台", status: "ACTIVE" },
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("resource-capacity", () => {
  it("prefers hourlyRateOverride over jobRole hourlyRate", () => {
    expect(getEffectiveHourlyRate({ hourlyRateOverride: 550, jobRole: { hourlyRate: 400 } })).toBe(550);
    expect(getEffectiveHourlyRate({ hourlyRateOverride: null, jobRole: { hourlyRate: 400 } })).toBe(400);
    expect(getEffectiveHourlyRate({ hourlyRateOverride: null, jobRole: null })).toBe(0);
    expect(getEffectiveHourlyRate({ hourlyRateOverride: 0, jobRole: { hourlyRate: 400 } })).toBe(0);
  });

  it("builds 6 UTC Monday-aligned week buckets", () => {
    const buckets = buildWeekBuckets("2026-12-23", 6);
    expect(buckets).toHaveLength(6);
    expect(buckets[0].weekStart).toBe("2026-12-21");
    expect(buckets[0].weekEnd).toBe("2026-12-27");
    expect(buckets[1].weekStart).toBe("2026-12-28");
    expect(buckets[5].weekStart).toBe("2027-01-25");
  });

  it("classifies utilization bands accurately", () => {
    expect(classifyUtilization(0)).toBe("EMPTY");
    expect(classifyUtilization(45)).toBe("UNDER");
    expect(classifyUtilization(70)).toBe("OPTIMAL");
    expect(classifyUtilization(100)).toBe("OPTIMAL");
    expect(classifyUtilization(101)).toBe("OVERLOADED");
  });

  it("pro-rates overlapping workdays, ignores inactive projects, and overlays WBS and actual hours", () => {
    const resources = [makeProfile()];
    const buckets = buildWeekBuckets("2026-12-21", 3);
    const allocations = [
      makeAllocation({
        id: "a1",
        allocatedHoursPerWeek: 30,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-01T00:00:00.000Z",
      }),
      makeAllocation({
        id: "a2",
        projectId: "prj-2",
        allocatedHoursPerWeek: 18,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2026-12-25T00:00:00.000Z",
      }),
      makeAllocation({
        id: "a3",
        projectId: "prj-3",
        allocatedHoursPerWeek: 20,
        startDate: "2027-01-04T00:00:00.000Z",
        endDate: "2027-01-06T00:00:00.000Z",
      }),
      // Inactive project statuses must be ignored
      makeAllocation({
        id: "a-hold",
        projectId: "prj-hold",
        allocatedHoursPerWeek: 40,
        project: { id: "prj-hold", code: "HOLD", name: "暂停项目", status: "ON_HOLD" },
      }),
      makeAllocation({
        id: "a-done",
        projectId: "prj-done",
        allocatedHoursPerWeek: 40,
        project: { id: "prj-done", code: "DONE", name: "完成项目", status: "COMPLETED" },
      }),
      makeAllocation({
        id: "a-arch",
        projectId: "prj-arch",
        allocatedHoursPerWeek: 40,
        project: { id: "prj-arch", code: "ARCH", name: "归档项目", status: "ARCHIVED" },
      }),
      makeAllocation({
        id: "a-canc",
        projectId: "prj-canc",
        allocatedHoursPerWeek: 40,
        project: { id: "prj-canc", code: "CANC", name: "终止项目", status: "CANCELLED" },
      }),
    ];

    const result = computeCapacityHeatmap(resources, allocations, buckets, {
      wbsTasks: [
        // 40h over 10 workdays across weeks 1 and 2 -> 20h per week
        {
          id: "t-active",
          projectId: "prj-1",
          projectCode: "PRJ-1",
          projectName: "核心平台",
          projectStatus: "ACTIVE",
          wbsCode: "1.1",
          title: "核心接口开发",
          assigneeId: "u-1",
          status: "IN_PROGRESS",
          type: "TASK",
          startDate: "2026-12-21T00:00:00.000Z",
          endDate: "2027-01-01T00:00:00.000Z",
          estimatedHours: 40,
        },
        // Must be ignored (PHASE, DONE, ON_HOLD)
        {
          id: "t-phase",
          projectId: "prj-1",
          projectCode: "PRJ-1",
          projectName: "核心平台",
          wbsCode: "1",
          title: "阶段",
          assigneeId: "u-1",
          status: "IN_PROGRESS",
          type: "PHASE",
          startDate: "2026-12-21T00:00:00.000Z",
          endDate: "2026-12-25T00:00:00.000Z",
          estimatedHours: 40,
        },
        {
          id: "t-done",
          projectId: "prj-1",
          projectCode: "PRJ-1",
          projectName: "核心平台",
          wbsCode: "1.2",
          title: "已完成任务",
          assigneeId: "u-1",
          status: "DONE",
          type: "TASK",
          startDate: "2026-12-21T00:00:00.000Z",
          endDate: "2026-12-25T00:00:00.000Z",
          estimatedHours: 16,
        },
        {
          id: "t-hold",
          projectId: "prj-hold",
          projectCode: "HOLD",
          projectName: "暂停项目",
          projectStatus: "ON_HOLD",
          wbsCode: "1.1",
          title: "暂停任务",
          assigneeId: "u-1",
          status: "IN_PROGRESS",
          type: "TASK",
          startDate: "2026-12-21T00:00:00.000Z",
          endDate: "2026-12-25T00:00:00.000Z",
          estimatedHours: 24,
        },
      ],
      timesheetEntries: [
        {
          userId: "u-1",
          projectId: "prj-1",
          projectCode: "PRJ-1",
          projectName: "核心平台",
          workDate: "2026-12-22T00:00:00.000Z",
          hours: 16,
          status: "APPROVED",
        },
        {
          userId: "u-1",
          projectId: "prj-2",
          projectCode: "PRJ-2",
          projectName: "二期",
          workDate: "2026-12-23T00:00:00.000Z",
          hours: 8,
          status: "SUBMITTED",
        },
        {
          userId: "u-1",
          projectId: "prj-1",
          projectCode: "PRJ-1",
          projectName: "核心平台",
          workDate: "2026-12-24T00:00:00.000Z",
          hours: 12,
          status: "REJECTED", // excluded
        },
      ],
    });

    expect(result.rows).toHaveLength(1);
    const [w1, w2, w3] = result.rows[0].cells;

    expect(w1.allocatedHours).toBe(48);
    expect(w1.utilizationPct).toBe(120);
    expect(w1.level).toBe("OVERLOADED");
    expect(w1.items).toHaveLength(2);
    expect(w1.taskDemandHours).toBe(20);
    expect(w1.taskItems).toHaveLength(1);
    expect(w1.actualHours).toBe(24);
    expect(w1.actualItems).toHaveLength(2);

    expect(w2.allocatedHours).toBe(30);
    expect(w2.utilizationPct).toBe(75);
    expect(w2.level).toBe("OPTIMAL");
    expect(w2.taskDemandHours).toBe(20);
    expect(w2.actualHours).toBe(0);

    expect(w3.allocatedHours).toBe(12);
    expect(w3.utilizationPct).toBe(30);
    expect(w3.level).toBe("UNDER");
    expect(w3.taskDemandHours).toBe(0);

    expect(result.summary.totalResources).toBe(1);
    expect(result.summary.totalCapacityHours).toBe(120);
    expect(result.summary.totalAllocatedHours).toBe(90);
    expect(result.summary.avgUtilizationPct).toBe(75);
    expect(result.summary.overloadedCellCount).toBe(1);
    expect(result.summary.overloadedResourceCount).toBe(1);
  });

  it("excludes generic role placeholders from user heatmap rows while counting them in role capacity forecast", () => {
    const resources = [
      makeProfile({ userId: "u-1", jobRoleId: "role-dev", weeklyCapacityHours: 40 }),
      makeProfile({
        userId: "u-2",
        jobRoleId: "role-dev",
        weeklyCapacityHours: 40,
        user: { id: "u-2", name: "林策", email: "dev2@test.local", avatarUrl: null },
      }),
    ];
    const buckets = buildWeekBuckets("2026-12-21", 2);
    const allocations: ResourceAllocationDTO[] = [
      makeAllocation({
        id: "a-confirmed",
        userId: "u-1",
        jobRoleId: "role-dev",
        status: "CONFIRMED",
        allocatedHoursPerWeek: 20,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-17T00:00:00.000Z", // 4 weeks -> 80h
      }),
      makeAllocation({
        id: "a-proposed",
        userId: "u-2",
        jobRoleId: "role-dev",
        status: "PROPOSED",
        allocatedHoursPerWeek: 10,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-17T00:00:00.000Z", // 4 weeks -> 40h
      }),
      makeAllocation({
        id: "a-placeholder",
        userId: null,
        jobRoleId: "role-dev",
        status: "PROPOSED",
        allocatedHoursPerWeek: 40,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-17T00:00:00.000Z", // 4 weeks -> 160h
      }),
      // Inactive project ignored
      makeAllocation({
        id: "a-cancelled",
        userId: null,
        jobRoleId: "role-dev",
        status: "PROPOSED",
        allocatedHoursPerWeek: 40,
        project: { id: "prj-c", code: "CANC", name: "已终止", status: "CANCELLED" },
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-17T00:00:00.000Z",
      }),
    ];

    // Heatmap excludes placeholder (only u-1 confirmed 20h + u-2 proposed 10h)
    const heatmap = computeCapacityHeatmap(resources, allocations, buckets);
    expect(heatmap.rows.find((r) => r.userId === "u-1")?.cells[0].allocatedHours).toBe(20);
    expect(heatmap.rows.find((r) => r.userId === "u-1")?.cells[0].items[0].status).toBe("CONFIRMED");
    expect(heatmap.rows.find((r) => r.userId === "u-2")?.cells[0].allocatedHours).toBe(10);
    expect(heatmap.rows.find((r) => r.userId === "u-2")?.cells[0].items[0].status).toBe("PROPOSED");

    // 12-week forecast: 2 * 40 * 12 = 960h supply; 960 - 80 - 40 - 160 = 680h surplus -> 4.3 PM
    const forecast = computeRoleCapacityForecast(
      resources,
      allocations,
      [{ id: "role-dev", name: "研发工程师" }],
      "2026-12-21",
      12
    );
    expect(forecast).toHaveLength(1);
    expect(forecast[0].headcount).toBe(2);
    expect(forecast[0].totalSupplyHours).toBe(960);
    expect(forecast[0].confirmedHours).toBe(80);
    expect(forecast[0].proposedHours).toBe(40);
    expect(forecast[0].placeholderHours).toBe(160);
    expect(forecast[0].surplusHours).toBe(680);
    expect(forecast[0].surplusPersonMonths).toBe(4.3);
  });

  it("detects >100% overload conflicts with contributing projects and honors excludeAllocationId", () => {
    const profile = makeProfile({ userId: "u-1", weeklyCapacityHours: 40 });
    const existing: ResourceAllocationDTO[] = [
      makeAllocation({
        id: "a-1",
        projectId: "prj-1",
        userId: "u-1",
        allocatedHoursPerWeek: 24,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-01T00:00:00.000Z",
        project: { id: "prj-1", code: "PRJ-1", name: "核心平台", status: "ACTIVE" },
      }),
      makeAllocation({
        id: "a-hold",
        projectId: "prj-hold",
        userId: "u-1",
        allocatedHoursPerWeek: 40,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-01T00:00:00.000Z",
        project: { id: "prj-hold", code: "HOLD", name: "暂停项目", status: "ON_HOLD" },
      }),
    ];

    const conflict = detectAllocationConflicts(profile, existing, {
      projectId: "prj-2",
      projectCode: "PRJ-2",
      projectName: "智能风控",
      startDate: "2026-12-21T00:00:00.000Z",
      endDate: "2026-12-25T00:00:00.000Z",
      allocatedHoursPerWeek: 20,
    });
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.weeks).toHaveLength(1);
    expect(conflict.weeks[0].existingHours).toBe(24);
    expect(conflict.weeks[0].projectedHours).toBe(44);
    expect(conflict.weeks[0].utilizationPct).toBe(110);
    expect(conflict.weeks[0].conflictingProjects.map((p) => p.projectCode)).toEqual(["PRJ-1", "PRJ-2"]);

    // Excluding a-1 avoids conflict
    const noConflict = detectAllocationConflicts(profile, existing, {
      projectId: "prj-1",
      projectCode: "PRJ-1",
      projectName: "核心平台",
      startDate: "2026-12-21T00:00:00.000Z",
      endDate: "2026-12-25T00:00:00.000Z",
      allocatedHoursPerWeek: 36,
      excludeAllocationId: "a-1",
    });
    expect(noConflict.hasConflict).toBe(false);
    expect(noConflict.weeks).toHaveLength(0);
  });

  it("deducts WorkspaceHoliday and UserTimeOff and adds makeup workdays across heatmap, forecast, and conflicts", () => {
    const resources = [
      makeProfile({ userId: "u-1", jobRoleId: "role-dev", weeklyCapacityHours: 40 }),
      makeProfile({
        userId: "u-2",
        jobRoleId: "role-dev",
        weeklyCapacityHours: 40,
        user: { id: "u-2", name: "林策", email: "dev2@test.local", avatarUrl: null },
      }),
    ];
    const buckets = buildWeekBuckets("2026-12-21", 2);
    const holidays = [
      { date: "2026-12-25", name: "冬季假期", isWorkday: false },
      { date: "2027-01-01", name: "元旦", isWorkday: false },
      { date: "2027-01-02", name: "调休补班", isWorkday: true },
    ];
    const timeOffs = [
      { userId: "u-1", startDate: "2026-12-22", endDate: "2026-12-23", reason: "年假" },
    ];

    const heatmap = computeCapacityHeatmap(resources, [], buckets, { holidays, timeOffs });
    const u1 = heatmap.rows.find((r) => r.userId === "u-1")!;
    const u2 = heatmap.rows.find((r) => r.userId === "u-2")!;

    // Week 1 (Dec 21..27): u-1 loses Fri holiday (-8h) + Tue/Wed PTO (-16h) => 16h
    expect(u1.cells[0].capacityHours).toBe(16);
    expect(u1.cells[0].deductedHours).toBe(24);
    expect(u1.cells[0].calendarNotes?.join(" ")).toContain("冬季假期 (-8h)");
    expect(u1.cells[0].calendarNotes?.join(" ")).toContain("年假 (-16h)");

    // u-2 only loses workspace holiday => 32h
    expect(u2.cells[0].capacityHours).toBe(32);
    expect(u2.cells[0].deductedHours).toBe(8);

    // Week 2 (Dec 28..Jan 3): Fri holiday (-8h) offset by Sat makeup workday (+8h) => 40h
    expect(u2.cells[1].capacityHours).toBe(40);
    expect(u2.cells[1].deductedHours).toBe(0);
    expect(u2.cells[1].calendarNotes?.join(" ")).toContain("元旦 (-8h)");
    expect(u2.cells[1].calendarNotes?.join(" ")).toContain("调休补班 (+8h)");

    // 2-week forecast supply = (16 + 40) + (32 + 40) = 128h (instead of 160h)
    const forecast = computeRoleCapacityForecast(
      resources,
      [],
      [{ id: "role-dev", name: "研发工程师" }],
      "2026-12-21",
      2,
      { holidays, timeOffs }
    );
    expect(forecast[0].totalSupplyHours).toBe(128);
    expect(forecast[0].surplusHours).toBe(128);

    // Conflict check against reduced 16h week triggers overload for a 20h allocation
    const conflict = detectAllocationConflicts(
      resources[0],
      [],
      {
        projectId: "prj-2",
        projectCode: "PRJ-2",
        projectName: "智能风控",
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2026-12-25T00:00:00.000Z",
        allocatedHoursPerWeek: 20,
      },
      { holidays, timeOffs }
    );
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.weeks[0].capacityHours).toBe(16);
    expect(conflict.weeks[0].utilizationPct).toBe(125);
  });

  it("excludes nested parent TASK nodes from WBS demand overlay and triggers holiday-based allocation conflict", () => {
    const u1 = makeProfile({ userId: "u-1", weeklyCapacityHours: 40 });
    const u2 = makeProfile({
      userId: "u-2",
      weeklyCapacityHours: 40,
      user: { id: "u-2", name: "林策", email: "dev2@test.local", avatarUrl: null },
    });
    const buckets = buildWeekBuckets("2026-12-21", 1);
    const heatmap = computeCapacityHeatmap([u1], [], buckets, {
      wbsTasks: [
        {
          id: "task-parent",
          parentId: null,
          projectId: "prj-1",
          projectCode: "PRJ-1",
          projectName: "核心平台",
          projectStatus: "ACTIVE",
          wbsCode: "1",
          title: "父级汇总任务",
          assigneeId: "u-1",
          status: "IN_PROGRESS",
          type: "TASK",
          startDate: "2026-12-21",
          endDate: "2026-12-25",
          estimatedHours: 40,
        },
        {
          id: "task-child",
          parentId: "task-parent",
          projectId: "prj-1",
          projectCode: "PRJ-1",
          projectName: "核心平台",
          projectStatus: "ACTIVE",
          wbsCode: "1.1",
          title: "叶子任务",
          assigneeId: "u-1",
          status: "IN_PROGRESS",
          type: "TASK",
          startDate: "2026-12-21",
          endDate: "2026-12-25",
          estimatedHours: 24,
        },
      ],
    });
    expect(heatmap.rows[0].cells[0].taskDemandHours).toBe(24);
    expect(heatmap.rows[0].cells[0].taskItems?.map((i) => i.taskId)).toEqual(["task-child"]);

    // Holiday reduces week cap to 32h -> 36h allocation overflows for u-2
    const holidayConflict = detectAllocationConflicts(
      u2,
      [],
      {
        projectId: "prj-1",
        projectCode: "PRJ-1",
        projectName: "核心平台",
        startDate: "2026-12-21",
        endDate: "2026-12-25",
        allocatedHoursPerWeek: 36,
      },
      {
        holidays: [{ date: "2026-12-25", name: "假期", isWorkday: false }],
        timeOffs: [{ userId: "u-1", startDate: "2026-12-22", endDate: "2026-12-22", reason: "年假" }],
      }
    );
    expect(holidayConflict.hasConflict).toBe(true);
    expect(holidayConflict.weeks[0].capacityHours).toBe(32);
    expect(holidayConflict.weeks[0].utilizationPct).toBe(113);
  });

  it("unifies zero-capacity utilization through computeUtilizationPct (AUDIT-P1-07)", () => {
    expect(computeUtilizationPct(20, 40)).toBe(50);
    expect(computeUtilizationPct(0, 0)).toBe(0);
    expect(computeUtilizationPct(20, 0)).toBe(999);
    expect(computeUtilizationPct(12, 8)).toBe(150);
  });

  it("flags 999% / OVERLOADED for a full-week time off still holding allocations (AUDIT-P1-07)", () => {
    const resources = [makeProfile()];
    const buckets = buildWeekBuckets("2026-12-21", 1);
    const allocations = [makeAllocation({ allocatedHoursPerWeek: 20 })];
    // 整周休假（12-21..12-27）=> 该周 capacityHours = 0 但仍被分配 20h
    const overlays = {
      holidays: [],
      timeOffs: [
        { userId: "u-1", startDate: "2026-12-21", endDate: "2026-12-27", reason: "年假" },
      ],
    };

    const heatmap = computeCapacityHeatmap(resources, allocations, buckets, overlays);
    const cell = heatmap.rows[0].cells[0];
    expect(cell.capacityHours).toBe(0);
    expect(cell.allocatedHours).toBe(20);
    expect(cell.utilizationPct).toBe(999);
    expect(classifyUtilization(cell.utilizationPct)).toBe("OVERLOADED");

    // 冲突检测同一口径：零产能周仍被分配工时 => 999%
    const conflict = detectAllocationConflicts(
      resources[0],
      [],
      {
        projectId: "prj-1",
        projectCode: "PRJ-1",
        projectName: "核心平台",
        startDate: "2026-12-21",
        endDate: "2026-12-27",
        allocatedHoursPerWeek: 20,
      },
      overlays
    );
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.weeks[0].capacityHours).toBe(0);
    expect(conflict.weeks[0].utilizationPct).toBe(999);
  });
});
