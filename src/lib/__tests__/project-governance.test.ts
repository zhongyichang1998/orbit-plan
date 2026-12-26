import { describe, expect, it } from "vitest";
import {
  checkFinancialClosedPeriod,
  evaluateBudgetCapGate,
  evaluateProjectManageAccess,
  evaluateReportRagOverride,
  resolveBudgetCapCheckTargets,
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

  it("enforces anti-watermelon override reason when EVM is CRITICAL and report overallRag is GREEN", () => {
    expect(
      evaluateReportRagOverride({
        evmHealth: "CRITICAL",
        cpi: 0.72,
        spi: 0.68,
        overallRag: "GREEN",
        ragOverrideReason: "   ",
      })
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      evaluateReportRagOverride({
        evmHealth: "CRITICAL",
        cpi: 0.72,
        spi: 0.68,
        overallRag: "GREEN",
        ragOverrideReason: "下周二期预算增补批复后恢复",
      })
    ).toEqual({ ok: true });

    expect(
      evaluateReportRagOverride({
        evmHealth: "CRITICAL",
        cpi: 0.72,
        spi: 0.68,
        overallRag: "RED",
        ragOverrideReason: null,
      })
    ).toEqual({ ok: true });

    expect(
      evaluateReportRagOverride({
        evmHealth: "WATCH",
        cpi: 0.9,
        spi: 0.92,
        overallRag: "GREEN",
        ragOverrideReason: null,
      })
    ).toEqual({ ok: true });
  });

  it("blocks CostEntry mutations on or before financialClosedThrough by UTC day", () => {
    const closed = new Date("2026-11-30T00:00:00.000Z");

    expect(checkFinancialClosedPeriod(new Date("2026-11-29T12:00:00.000Z"), closed)).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(checkFinancialClosedPeriod(new Date("2026-11-30T23:59:59.000Z"), closed)).toMatchObject({
      ok: false,
      status: 403,
      error: "该费用日期处于已财务关账期间（截止 2026-11-30），禁止新增、修改或删除",
    });
    expect(checkFinancialClosedPeriod(new Date("2026-12-01T00:00:00.000Z"), closed)).toEqual({
      ok: true,
    });
    expect(checkFinancialClosedPeriod(new Date("2026-11-01T00:00:00.000Z"), null)).toEqual({
      ok: true,
    });
  });

  it("selects budgetCap check targets on both rebind and reactivation from ARCHIVED/CANCELLED", () => {
    // Reactivation with same portfolio & program must re-check both
    expect(
      resolveBudgetCapCheckTargets({
        previousStatus: "ARCHIVED",
        nextStatus: "ACTIVE",
        previousPortfolioId: "pf-1",
        previousProgramId: "pg-1",
        resolvedPortfolioId: "pf-1",
        resolvedProgramId: "pg-1",
      })
    ).toEqual({ portfolioId: "pf-1", programId: "pg-1" });

    expect(
      resolveBudgetCapCheckTargets({
        previousStatus: "CANCELLED",
        nextStatus: "PLANNING",
        previousPortfolioId: "pf-1",
        previousProgramId: null,
        resolvedPortfolioId: "pf-1",
        resolvedProgramId: null,
      })
    ).toEqual({ portfolioId: "pf-1", programId: null });

    // Normal rebind checks only changed target
    expect(
      resolveBudgetCapCheckTargets({
        previousStatus: "ACTIVE",
        nextStatus: "ACTIVE",
        previousPortfolioId: "pf-1",
        previousProgramId: "pg-1",
        resolvedPortfolioId: "pf-1",
        resolvedProgramId: "pg-2",
      })
    ).toEqual({ portfolioId: null, programId: "pg-2" });

    // Transitioning into ARCHIVED/CANCELLED skips check
    expect(
      resolveBudgetCapCheckTargets({
        previousStatus: "ACTIVE",
        nextStatus: "CANCELLED",
        previousPortfolioId: "pf-1",
        previousProgramId: "pg-1",
        resolvedPortfolioId: "pf-1",
        resolvedProgramId: "pg-1",
      })
    ).toBeNull();

    // No hierarchy change on active project skips check
    expect(
      resolveBudgetCapCheckTargets({
        previousStatus: "ACTIVE",
        nextStatus: "ON_HOLD",
        previousPortfolioId: "pf-1",
        previousProgramId: "pg-1",
        resolvedPortfolioId: "pf-1",
        resolvedProgramId: "pg-1",
      })
    ).toBeNull();
  });
});
