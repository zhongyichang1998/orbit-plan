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
    startDate: "2026-12-21T00:00:00.000Z", // Monday
    endDate: "2027-01-01T00:00:00.000Z", // Friday of week 2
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
    // 2026-12-23 is Wednesday -> normalizes to Monday 2026-12-21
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

  it("pro-rates overlapping workdays and flags overloaded weeks", () => {
    const resources = [makeProfile()];
    const buckets = buildWeekBuckets("2026-12-21", 3);
    const allocations = [
      // Full week 1 & 2: 30h/wk
      makeAllocation({
        id: "a1",
        allocatedHoursPerWeek: 30,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2027-01-01T00:00:00.000Z",
      }),
      // Week 1 only full 5 workdays: 18h/wk -> 48h total = 120% OVERLOADED
      makeAllocation({
        id: "a2",
        projectId: "prj-2",
        allocatedHoursPerWeek: 18,
        startDate: "2026-12-21T00:00:00.000Z",
        endDate: "2026-12-25T00:00:00.000Z",
      }),
      // Week 3 partial (Mon-Wed = 3/5 workdays): 20 * 3/5 = 12h = 30% UNDER
      makeAllocation({
        id: "a3",
        projectId: "prj-3",
        allocatedHoursPerWeek: 20,
        startDate: "2027-01-04T00:00:00.000Z",
        endDate: "2027-01-06T00:00:00.000Z",
      }),
    ];

    const result = computeCapacityHeatmap(resources, allocations, buckets);
    expect(result.rows).toHaveLength(1);
    const [w1, w2, w3] = result.rows[0].cells;

    expect(w1.allocatedHours).toBe(48);
    expect(w1.utilizationPct).toBe(120);
    expect(w1.level).toBe("OVERLOADED");
    expect(w1.items).toHaveLength(2);

    expect(w2.allocatedHours).toBe(30);
    expect(w2.utilizationPct).toBe(75);
    expect(w2.level).toBe("OPTIMAL");

    expect(w3.allocatedHours).toBe(12);
    expect(w3.utilizationPct).toBe(30);
    expect(w3.level).toBe("UNDER");

    expect(result.summary.totalResources).toBe(1);
    expect(result.summary.totalCapacityHours).toBe(120);
    expect(result.summary.totalAllocatedHours).toBe(90);
    expect(result.summary.avgUtilizationPct).toBe(75);
    expect(result.summary.overloadedCellCount).toBe(1);
    expect(result.summary.overloadedResourceCount).toBe(1);
  });
});
