import { describe, expect, it } from "vitest";
import {
  buildWeekBuckets,
  classifyUtilization,
  computeCapacityHeatmap,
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
});
