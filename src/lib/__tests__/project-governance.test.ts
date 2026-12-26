import { describe, expect, it } from "vitest";
import {
  evaluateBudgetCapGate,
  evaluateProjectManageAccess,
  resolveInitialAutoScheduleDates,
  selectTrueLeafTasks,
  validateProjectCreateStatus,
  validateProjectStatusTransition,
} from "@/lib/project-governance";

describe("project-governance helpers", () => {
  it("blocks non-PMO enterprise creation outside PLANNING when demand intake is enforced", () => {
    for (const status of ["ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED", "CANCELLED"] as const) {
      expect(
        validateProjectCreateStatus({
          workspaceType: "ENTERPRISE",
          enforceDemandIntake: true,
          canManagePortfolio: false,
          status,
        })
      ).toMatchObject({ ok: false, status: 403 });
    }

    expect(
      validateProjectCreateStatus({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: true,
        canManagePortfolio: false,
        status: "PLANNING",
      })
    ).toEqual({ ok: true });

    expect(
      validateProjectCreateStatus({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: true,
        canManagePortfolio: true,
        status: "ACTIVE",
      })
    ).toEqual({ ok: true });

    expect(
      validateProjectCreateStatus({
        workspaceType: "PERSONAL",
        enforceDemandIntake: true,
        canManagePortfolio: false,
        status: "ACTIVE",
      })
    ).toEqual({ ok: true });
  });

  it("blocks PLANNING -> ON_HOLD -> ACTIVE bypass and ACTIVE/ON_HOLD -> PLANNING budget-lock rollback", () => {
    // ON_HOLD -> ACTIVE without approved demand blocked
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: true,
        canManagePortfolio: false,
        currentStatus: "ON_HOLD",
        nextStatus: "ACTIVE",
        hasSourceDemand: false,
      })
    ).toMatchObject({ ok: false, status: 403 });

    // PLANNING -> ACTIVE without approved demand blocked
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: true,
        canManagePortfolio: false,
        currentStatus: "PLANNING",
        nextStatus: "ACTIVE",
        hasSourceDemand: false,
      })
    ).toMatchObject({ ok: false, status: 403 });

    // With approved sourceDemand, ON_HOLD -> ACTIVE is allowed
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: true,
        canManagePortfolio: false,
        currentStatus: "ON_HOLD",
        nextStatus: "ACTIVE",
        hasSourceDemand: true,
      })
    ).toEqual({ ok: true });

    // ACTIVE -> PLANNING and ON_HOLD -> PLANNING blocked to preserve budget lock
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: false,
        canManagePortfolio: false,
        currentStatus: "ACTIVE",
        nextStatus: "PLANNING",
        hasSourceDemand: true,
      })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: false,
        canManagePortfolio: false,
        currentStatus: "ON_HOLD",
        nextStatus: "PLANNING",
        hasSourceDemand: true,
      })
    ).toMatchObject({ ok: false, status: 403 });

    // PMO+ can perform all transitions
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: true,
        canManagePortfolio: true,
        currentStatus: "ACTIVE",
        nextStatus: "PLANNING",
        hasSourceDemand: false,
      })
    ).toEqual({ ok: true });

    // Stop-loss CANCELLED requires PMO+
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: false,
        canManagePortfolio: false,
        currentStatus: "ACTIVE",
        nextStatus: "CANCELLED",
        hasSourceDemand: true,
      })
    ).toMatchObject({ ok: false, status: 403 });
  });

  it("enforces project-level manage authorization for owners, project PMs, and PMO+", () => {
    const base = {
      workspaceType: "ENTERPRISE" as const,
      canManagePortfolio: false,
      canEditTask: true,
      userId: "u-pm2",
      projectOwnerId: "u-pm1",
    };

    expect(evaluateProjectManageAccess({ ...base, workspaceType: "PERSONAL" })).toEqual({ ok: true });
    expect(evaluateProjectManageAccess({ ...base, canManagePortfolio: true })).toEqual({ ok: true });
    expect(evaluateProjectManageAccess({ ...base, userId: "u-pm1" })).toEqual({ ok: true });
    expect(evaluateProjectManageAccess({ ...base, projectMemberRole: "PM" })).toEqual({ ok: true });

    expect(evaluateProjectManageAccess({ ...base, projectMemberRole: "MEMBER" })).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(evaluateProjectManageAccess({ ...base, projectMemberRole: null })).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(
      evaluateProjectManageAccess({ ...base, userId: "u-pm1", canEditTask: false })
    ).toMatchObject({ ok: false, status: 403 });
  });

  it("defaults autoScheduleDates to false when endDate is explicitly provided", () => {
    expect(resolveInitialAutoScheduleDates(true)).toBe(false);
    expect(resolveInitialAutoScheduleDates(false)).toBe(true);
    expect(resolveInitialAutoScheduleDates(true, true)).toBe(true);
    expect(resolveInitialAutoScheduleDates(false, false)).toBe(false);
  });

  it("selects only true leaf tasks and excludes PHASE and parent TASK nodes", () => {
    const tasks = [
      { id: "phase-1", parentId: null, type: "PHASE" },
      { id: "parent-task", parentId: "phase-1", type: "TASK" },
      { id: "child-task-1", parentId: "parent-task", type: "TASK" },
      { id: "child-task-2", parentId: "parent-task", type: "TASK" },
      { id: "standalone-task", parentId: "phase-1", type: "TASK" },
      { id: "milestone", parentId: "phase-1", type: "MILESTONE" },
    ];
    expect(selectTrueLeafTasks(tasks).map((t) => t.id)).toEqual([
      "child-task-1",
      "child-task-2",
      "standalone-task",
      "milestone",
    ]);
  });

  it("returns 409 BUDGET_CAP_EXCEEDED without override reason and passes once reason is supplied", () => {
    expect(evaluateBudgetCapGate([])).toEqual({ ok: true, overrideReason: null });
    expect(evaluateBudgetCapGate(["超帽 120%"], "   ")).toMatchObject({
      ok: false,
      status: 409,
      code: "BUDGET_CAP_EXCEEDED",
      budgetCapWarnings: ["超帽 120%"],
    });
    expect(evaluateBudgetCapGate(["超帽 120%"], "经投资委员会 2026-Q4 特批追加")).toEqual({
      ok: true,
      overrideReason: "经投资委员会 2026-Q4 特批追加",
    });
  });
});
