import { describe, expect, it } from "vitest";
import {
  computeTaskEffortSummary,
  formatUtcDateKey,
  getWeekDates,
  normalizeWeekStart,
  validateTimesheetTransition,
} from "@/lib/timesheet";

describe("timesheet helpers", () => {
  it("normalizes dates across weekdays and Sundays to UTC Monday", () => {
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-21"))).toBe("2026-12-21"); // Mon
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-25"))).toBe("2026-12-21"); // Fri
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-27"))).toBe("2026-12-21"); // Sun
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-28"))).toBe("2026-12-28"); // Next Mon

    const dates = getWeekDates("2026-12-25");
    expect(dates).toEqual([
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
    ]);
  });

  it("enforces owner/RBAC and state guards for timesheet transitions", () => {
    // Submit rules
    expect(
      validateTimesheetTransition("DRAFT", "SUBMIT", {
        isOwner: false,
        canApprove: true,
        totalHours: 40,
      })
    ).toMatchObject({ ok: false, httpStatus: 403 });

    expect(
      validateTimesheetTransition("DRAFT", "SUBMIT", {
        isOwner: true,
        canApprove: false,
        totalHours: 0,
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });

    expect(
      validateTimesheetTransition("DRAFT", "SUBMIT", {
        isOwner: true,
        canApprove: false,
        totalHours: 16,
      })
    ).toEqual({ ok: true, nextStatus: "SUBMITTED" });

    expect(
      validateTimesheetTransition("REJECTED", "SUBMIT", {
        isOwner: true,
        canApprove: false,
        totalHours: 20,
      })
    ).toEqual({ ok: true, nextStatus: "SUBMITTED" });

    expect(
      validateTimesheetTransition("APPROVED", "SUBMIT", {
        isOwner: true,
        canApprove: false,
        totalHours: 20,
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });

    // Recall rules
    expect(
      validateTimesheetTransition("SUBMITTED", "RECALL", {
        isOwner: true,
        canApprove: false,
        totalHours: 16,
      })
    ).toEqual({ ok: true, nextStatus: "DRAFT" });

    expect(
      validateTimesheetTransition("APPROVED", "RECALL", {
        isOwner: true,
        canApprove: false,
        totalHours: 16,
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });

    // Approve rules
    expect(
      validateTimesheetTransition("SUBMITTED", "APPROVE", {
        isOwner: true,
        canApprove: false,
        totalHours: 16,
      })
    ).toMatchObject({ ok: false, httpStatus: 403 });

    expect(
      validateTimesheetTransition("SUBMITTED", "APPROVE", {
        isOwner: false,
        canApprove: true,
        totalHours: 16,
      })
    ).toEqual({ ok: true, nextStatus: "APPROVED" });

    // Reject rules
    expect(
      validateTimesheetTransition("SUBMITTED", "REJECT", {
        isOwner: false,
        canApprove: true,
        totalHours: 16,
        comment: "   ",
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });

    expect(
      validateTimesheetTransition("SUBMITTED", "REJECT", {
        isOwner: false,
        canApprove: true,
        totalHours: 16,
        comment: "请补全任务关联",
      })
    ).toEqual({ ok: true, nextStatus: "REJECTED" });
  });

  it("computes planned vs actual effort while excluding phases and rejected timesheets", () => {
    const summary = computeTaskEffortSummary(
      [
        { id: "phase-1", type: "PHASE", estimatedHours: 100 },
        { id: "t-1", type: "TASK", estimatedHours: 20 },
        { id: "t-2", type: "TASK", estimatedHours: 10 },
      ],
      [
        { taskId: "t-1", hours: 12, status: "APPROVED" },
        { taskId: "t-1", hours: 10, status: "SUBMITTED" },
        { taskId: "t-1", hours: 8, status: "REJECTED" }, // excluded
        { taskId: "t-2", hours: 4, status: "DRAFT" },
        { taskId: null, hours: 3, status: "APPROVED" },
      ]
    );

    expect(summary.totalEstimatedHours).toBe(30); // excludes PHASE
    expect(summary.approvedHours).toBe(15); // 12 + 3
    expect(summary.pendingHours).toBe(14); // 10 + 4
    expect(summary.totalLoggedHours).toBe(29);

    expect(summary.byTaskId["t-1"]).toEqual({
      taskId: "t-1",
      estimatedHours: 20,
      approvedHours: 12,
      pendingHours: 10,
      totalLoggedHours: 22,
      varianceHours: 2,
      burnRatePct: 110,
    });
    expect(summary.byTaskId["t-2"].totalLoggedHours).toBe(4);
    expect(summary.byTaskId["t-2"].burnRatePct).toBe(40);
  });

  it("rolls up logged effort across multi-level PHASE ancestors without double counting project totals", () => {
    const summary = computeTaskEffortSummary(
      [
        { id: "p-1", type: "PHASE", estimatedHours: 80, parentId: null },
        { id: "p-1-1", type: "PHASE", estimatedHours: 40, parentId: "p-1" },
        { id: "t-a", type: "TASK", estimatedHours: 20, parentId: "p-1-1" },
        { id: "t-b", type: "TASK", estimatedHours: 20, parentId: "p-1-1" },
        { id: "t-c", type: "TASK", estimatedHours: 40, parentId: "p-1" },
      ],
      [
        { taskId: "t-a", hours: 10, status: "APPROVED" },
        { taskId: "t-b", hours: 6, status: "SUBMITTED" },
        { taskId: "t-b", hours: 9, status: "REJECTED" }, // excluded
        { taskId: "t-c", hours: 12, status: "APPROVED" },
      ]
    );

    // Project totals counted once per entry (no double counting across ancestors)
    expect(summary.totalEstimatedHours).toBe(80);
    expect(summary.approvedHours).toBe(22); // 10 + 12
    expect(summary.pendingHours).toBe(6);
    expect(summary.totalLoggedHours).toBe(28);

    // Sub-phase p-1-1 aggregates t-a + t-b
    expect(summary.byTaskId["p-1-1"]).toMatchObject({
      approvedHours: 10,
      pendingHours: 6,
      totalLoggedHours: 16,
      burnRatePct: 40,
    });

    // Root phase p-1 aggregates t-a + t-b + t-c
    expect(summary.byTaskId["p-1"]).toMatchObject({
      approvedHours: 22,
      pendingHours: 6,
      totalLoggedHours: 28,
      burnRatePct: 35,
    });
  });
});
