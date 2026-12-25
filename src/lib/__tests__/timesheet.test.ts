import { describe, expect, it } from "vitest";
import {
  computeTaskEffortSummary,
  deriveOverallTimesheetStatus,
  formatUtcDateKey,
  getWeekDates,
  normalizeWeekStart,
  validateTimesheetTransition,
} from "@/lib/timesheet";

describe("timesheet helpers", () => {
  it("normalizes dates across weekdays and Sundays to UTC Monday", () => {
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-21"))).toBe("2026-12-21");
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-25"))).toBe("2026-12-21");
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-27"))).toBe("2026-12-21");
    expect(formatUtcDateKey(normalizeWeekStart("2026-12-28"))).toBe("2026-12-28");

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

  it("derives overall weekly timesheet status from project approval slices", () => {
    expect(deriveOverallTimesheetStatus([])).toBe("DRAFT");
    expect(deriveOverallTimesheetStatus(["APPROVED", "APPROVED"])).toBe("APPROVED");
    expect(deriveOverallTimesheetStatus(["APPROVED", "SUBMITTED"])).toBe("SUBMITTED");
    expect(deriveOverallTimesheetStatus(["APPROVED", "REJECTED"])).toBe("REJECTED");
    expect(deriveOverallTimesheetStatus(["APPROVED", "DRAFT"])).toBe("DRAFT");
    expect(deriveOverallTimesheetStatus(["REJECTED", "SUBMITTED"])).toBe("SUBMITTED");
  });

  it("enforces owner/RBAC, anti-self-approval, and REOPEN guards", () => {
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

    // Anti-self-approval on APPROVE and REJECT
    expect(
      validateTimesheetTransition("SUBMITTED", "APPROVE", {
        isOwner: true,
        canApprove: true,
        totalHours: 16,
      })
    ).toMatchObject({ ok: false, httpStatus: 403 });
    expect(
      validateTimesheetTransition("SUBMITTED", "REJECT", {
        isOwner: true,
        canApprove: true,
        totalHours: 16,
        comment: "self reject",
      })
    ).toMatchObject({ ok: false, httpStatus: 403 });

    // Normal approve/reject
    expect(
      validateTimesheetTransition("SUBMITTED", "APPROVE", {
        isOwner: false,
        canApprove: true,
        totalHours: 16,
      })
    ).toEqual({ ok: true, nextStatus: "APPROVED" });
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

    // REOPEN guards (PMO+ only, APPROVED only, non-empty reason)
    expect(
      validateTimesheetTransition("APPROVED", "REOPEN", {
        isOwner: false,
        canApprove: true,
        canReopen: false,
        totalHours: 16,
        comment: "调整归属",
      })
    ).toMatchObject({ ok: false, httpStatus: 403 });
    expect(
      validateTimesheetTransition("APPROVED", "REOPEN", {
        isOwner: false,
        canApprove: true,
        canReopen: true,
        totalHours: 16,
        comment: "  ",
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });
    expect(
      validateTimesheetTransition("SUBMITTED", "REOPEN", {
        isOwner: false,
        canApprove: true,
        canReopen: true,
        totalHours: 16,
        comment: "调整归属",
      })
    ).toMatchObject({ ok: false, httpStatus: 400 });
    expect(
      validateTimesheetTransition("APPROVED", "REOPEN", {
        isOwner: false,
        canApprove: true,
        canReopen: true,
        totalHours: 16,
        comment: "CAPEX/OPEX 归属冲红重算",
      })
    ).toEqual({ ok: true, nextStatus: "DRAFT" });
  });

  it("treats childless PHASE estimatedHours as 0 and excludes rejected timesheets", () => {
    const summary = computeTaskEffortSummary(
      [
        { id: "phase-1", type: "PHASE", estimatedHours: 100 },
        { id: "t-1", type: "TASK", estimatedHours: 20 },
        { id: "t-2", type: "TASK", estimatedHours: 10 },
      ],
      [
        { taskId: "t-1", hours: 12, status: "APPROVED" },
        { taskId: "t-1", hours: 10, status: "SUBMITTED" },
        { taskId: "t-1", hours: 8, status: "REJECTED" },
        { taskId: "t-2", hours: 4, status: "DRAFT" },
        { taskId: null, hours: 3, status: "APPROVED" },
      ]
    );

    expect(summary.totalEstimatedHours).toBe(30);
    expect(summary.byTaskId["phase-1"].estimatedHours).toBe(0);
    expect(summary.approvedHours).toBe(15);
    expect(summary.pendingHours).toBe(14);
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
  });

  it("recursively sums PHASE planned hours from leaves and avoids double counting totals", () => {
    const summary = computeTaskEffortSummary(
      [
        { id: "p-1", type: "PHASE", estimatedHours: 8, parentId: null }, // stale static value
        { id: "p-1-1", type: "PHASE", estimatedHours: 1, parentId: "p-1" }, // stale static value
        { id: "t-a", type: "TASK", estimatedHours: 20, parentId: "p-1-1" },
        { id: "t-b", type: "TASK", estimatedHours: 20, parentId: "p-1-1" },
        { id: "t-c", type: "TASK", estimatedHours: 40, parentId: "p-1" },
      ],
      [
        { taskId: "t-a", hours: 10, status: "APPROVED" },
        { taskId: "t-b", hours: 6, status: "SUBMITTED" },
        { taskId: "t-b", hours: 9, status: "REJECTED" },
        { taskId: "t-c", hours: 12, status: "APPROVED" },
      ]
    );

    expect(summary.totalEstimatedHours).toBe(80);
    expect(summary.approvedHours).toBe(22);
    expect(summary.pendingHours).toBe(6);
    expect(summary.totalLoggedHours).toBe(28);

    expect(summary.byTaskId["p-1-1"]).toMatchObject({
      estimatedHours: 40,
      approvedHours: 10,
      pendingHours: 6,
      totalLoggedHours: 16,
      burnRatePct: 40,
    });
    expect(summary.byTaskId["p-1"]).toMatchObject({
      estimatedHours: 80,
      approvedHours: 22,
      pendingHours: 6,
      totalLoggedHours: 28,
      burnRatePct: 35,
    });
  });
});
