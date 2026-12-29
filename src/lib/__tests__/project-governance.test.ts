import { describe, expect, it } from "vitest";
import {
  assertProjectFinancialWritable,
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

    // PMO+ is also bound by the explicit matrix: ACTIVE -> PLANNING is forbidden
    expect(
      validateProjectStatusTransition({
        workspaceType: "ENTERPRISE",
        enforceDemandIntake: true,
        canManagePortfolio: true,
        currentStatus: "ACTIVE",
        nextStatus: "PLANNING",
        hasSourceDemand: false,
      })
    ).toMatchObject({ ok: false, status: 403 });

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

describe("v1.2-1 explicit transition matrix & closure gate", () => {
  const base = {
    workspaceType: "ENTERPRISE" as const,
    enforceDemandIntake: false,
    canManagePortfolio: true,
    hasSourceDemand: true,
  };

  it("forbids PLANNING/ACTIVE/ON_HOLD -> ARCHIVED and PLANNING -> COMPLETED", () => {
    expect(
      validateProjectStatusTransition({ ...base, currentStatus: "PLANNING", nextStatus: "ARCHIVED" })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({ ...base, currentStatus: "ACTIVE", nextStatus: "ARCHIVED" })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({ ...base, currentStatus: "ON_HOLD", nextStatus: "ARCHIVED" })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({ ...base, currentStatus: "PLANNING", nextStatus: "COMPLETED", closureSummary: "done" })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({ ...base, currentStatus: "PLANNING", nextStatus: "ON_HOLD" })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({ ...base, currentStatus: "ON_HOLD", nextStatus: "COMPLETED", closureSummary: "done" })
    ).toMatchObject({ ok: false, status: 403 });
  });

  it("allows ACTIVE -> COMPLETED with clean blockers + closureSummary", () => {
    expect(
      validateProjectStatusTransition({
        ...base,
        currentStatus: "ACTIVE",
        nextStatus: "COMPLETED",
        closureSummary: "全部交付物已验收",
        closureExceptionReason: null,
        closureBlockers: [],
      })
    ).toEqual({ ok: true });
  });

  it("returns 400 with blockers when closure has unclosed items", () => {
    const result = validateProjectStatusTransition({
      ...base,
      currentStatus: "ACTIVE",
      nextStatus: "COMPLETED",
      closureSummary: "申请带病结项",
      closureExceptionReason: "客户要求提前结项",
      closureBlockers: ["未完成真叶子任务 1 项：1.1 开发", "未关闭的 CRITICAL 级 RAID 1 项：R-1 风险"],
    });
    expect(result).toMatchObject({ ok: false, status: 400 });
    if (!result.ok) {
      expect(result.blockers).toHaveLength(2);
    }
  });

  it("requires non-empty closureSummary for COMPLETED even with no blockers", () => {
    expect(
      validateProjectStatusTransition({
        ...base,
        currentStatus: "ACTIVE",
        nextStatus: "COMPLETED",
        closureSummary: "   ",
        closureBlockers: [],
      })
    ).toMatchObject({ ok: false, status: 400 });
    expect(
      validateProjectStatusTransition({
        ...base,
        currentStatus: "ACTIVE",
        nextStatus: "COMPLETED",
        closureSummary: null,
        closureBlockers: [],
      })
    ).toMatchObject({ ok: false, status: 400 });
  });

  it("restricts COMPLETED -> ACTIVE to PMO+ with reopen reason, allows COMPLETED -> ARCHIVED", () => {
    expect(
      validateProjectStatusTransition({
        ...base,
        canManagePortfolio: false,
        currentStatus: "COMPLETED",
        nextStatus: "ARCHIVED",
      })
    ).toEqual({ ok: true });
    expect(
      validateProjectStatusTransition({
        ...base,
        canManagePortfolio: false,
        currentStatus: "COMPLETED",
        nextStatus: "ACTIVE",
        reopenReason: "重新启动",
      })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({
        ...base,
        currentStatus: "COMPLETED",
        nextStatus: "ACTIVE",
        reopenReason: "",
      })
    ).toMatchObject({ ok: false, status: 400 });
    expect(
      validateProjectStatusTransition({
        ...base,
        currentStatus: "COMPLETED",
        nextStatus: "ACTIVE",
        reopenReason: "客户追加二期范围",
      })
    ).toEqual({ ok: true });
  });

  it("allows ARCHIVED/CANCELLED -> ACTIVE|PLANNING and CANCELLED -> ARCHIVED only for PMO+", () => {
    for (const currentStatus of ["ARCHIVED", "CANCELLED"] as const) {
      for (const nextStatus of ["ACTIVE", "PLANNING"] as const) {
        expect(
          validateProjectStatusTransition({
            ...base,
            canManagePortfolio: false,
            currentStatus,
            nextStatus,
          })
        ).toMatchObject({ ok: false, status: 403 });
        expect(
          validateProjectStatusTransition({
            ...base,
            canManagePortfolio: true,
            currentStatus,
            nextStatus,
          })
        ).toEqual({ ok: true });
      }
    }
    expect(
      validateProjectStatusTransition({
        ...base,
        canManagePortfolio: false,
        currentStatus: "CANCELLED",
        nextStatus: "ARCHIVED",
      })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      validateProjectStatusTransition({
        ...base,
        canManagePortfolio: true,
        currentStatus: "CANCELLED",
        nextStatus: "ARCHIVED",
      })
    ).toEqual({ ok: true });
  });

  it("keeps PERSONAL workspaces fully exempt from matrix and closure gates", () => {
    expect(
      validateProjectStatusTransition({
        ...base,
        workspaceType: "PERSONAL",
        canManagePortfolio: false,
        currentStatus: "PLANNING",
        nextStatus: "ARCHIVED",
      })
    ).toEqual({ ok: true });
    expect(
      validateProjectStatusTransition({
        ...base,
        workspaceType: "PERSONAL",
        canManagePortfolio: false,
        currentStatus: "PLANNING",
        nextStatus: "COMPLETED",
        closureSummary: null,
        closureBlockers: ["x"],
      })
    ).toEqual({ ok: true });
  });
});

describe("v1.2-1 assertProjectFinancialWritable", () => {
  it("ENTERPRISE cost writes only allowed in ACTIVE", () => {
    expect(
      assertProjectFinancialWritable(
        { workspaceType: "ENTERPRISE", status: "ACTIVE" },
        "COST_CREATE"
      )
    ).toEqual({ ok: true });
    for (const status of ["PLANNING", "ON_HOLD", "COMPLETED", "ARCHIVED", "CANCELLED"] as const) {
      for (const action of ["COST_CREATE", "COST_UPDATE", "COST_DELETE"] as const) {
        expect(
          assertProjectFinancialWritable({ workspaceType: "ENTERPRISE", status }, action)
        ).toMatchObject({ ok: false, status: 403 });
      }
    }
  });

  it("PERSONAL cost writes are exempt from the ENTERPRISE ACTIVE-only lock", () => {
    expect(
      assertProjectFinancialWritable(
        { workspaceType: "PERSONAL", status: "PLANNING" },
        "COST_CREATE"
      )
    ).toEqual({ ok: true });
  });

  it("budget terminal statuses are always rejected (403), even for PMO+", () => {
    for (const status of ["COMPLETED", "ARCHIVED", "CANCELLED"] as const) {
      for (const action of ["BUDGET_CREATE", "BUDGET_UPDATE", "BUDGET_DELETE"] as const) {
        expect(
          assertProjectFinancialWritable(
            { workspaceType: "ENTERPRISE", status, canManagePortfolio: true },
            action
          )
        ).toMatchObject({ ok: false, status: 403 });
      }
    }
  });

  it("keeps existing budget lock for non-PMO in non-PLANNING statuses", () => {
    expect(
      assertProjectFinancialWritable(
        { workspaceType: "ENTERPRISE", status: "PLANNING", canManagePortfolio: false },
        "BUDGET_CREATE"
      )
    ).toEqual({ ok: true });
    expect(
      assertProjectFinancialWritable(
        { workspaceType: "ENTERPRISE", status: "ACTIVE", canManagePortfolio: false },
        "BUDGET_CREATE"
      )
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      assertProjectFinancialWritable(
        { workspaceType: "ENTERPRISE", status: "ON_HOLD", canManagePortfolio: false },
        "BUDGET_UPDATE"
      )
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      assertProjectFinancialWritable(
        { workspaceType: "ENTERPRISE", status: "ON_HOLD", canManagePortfolio: true },
        "BUDGET_UPDATE"
      )
    ).toEqual({ ok: true });
    expect(
      assertProjectFinancialWritable(
        { workspaceType: "PERSONAL", status: "ACTIVE", canManagePortfolio: false },
        "BUDGET_UPDATE"
      )
    ).toEqual({ ok: true });
  });
});

describe("v1.2-4 report RAG override pending-labor health", () => {
  it("blocks GREEN reports when healthWithPending is CRITICAL without override reason", () => {
    expect(
      evaluateReportRagOverride({
        evmHealth: "HEALTHY",
        cpi: 1.0,
        spi: 1.0,
        healthWithPending: "CRITICAL",
        cpiWithPending: 0.62,
        overallRag: "GREEN",
        ragOverrideReason: "  ",
      })
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      evaluateReportRagOverride({
        evmHealth: "HEALTHY",
        cpi: 1.0,
        spi: 1.0,
        healthWithPending: "CRITICAL",
        cpiWithPending: 0.62,
        overallRag: "GREEN",
        ragOverrideReason: "待批工时下周完成审批，已确认无额外预算缺口",
      })
    ).toEqual({ ok: true });

    expect(
      evaluateReportRagOverride({
        evmHealth: "HEALTHY",
        healthWithPending: "CRITICAL",
        overallRag: "AMBER",
      })
    ).toEqual({ ok: true });
  });
});
