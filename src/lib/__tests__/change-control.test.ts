import { describe, expect, it } from "vitest";
import {
  assertChangeApprovedForGovernance,
  validateChangeApprovalTransition,
  validateRebaselinePermission,
} from "@/lib/change-control";

describe("change-control governance helpers", () => {
  it("enforces change approval transition matrix and PMO permissions", () => {
    expect(
      validateChangeApprovalTransition({
        workspaceType: "ENTERPRISE",
        currentStatus: "DRAFT",
        nextStatus: "SUBMITTED",
        canManagePortfolio: false,
      })
    ).toEqual({ ok: true });

    expect(
      validateChangeApprovalTransition({
        workspaceType: "ENTERPRISE",
        currentStatus: "DRAFT",
        nextStatus: "APPROVED",
        canManagePortfolio: true,
      })
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      validateChangeApprovalTransition({
        workspaceType: "ENTERPRISE",
        currentStatus: "SUBMITTED",
        nextStatus: "APPROVED",
        canManagePortfolio: false,
      })
    ).toMatchObject({ ok: false, status: 403 });

    expect(
      validateChangeApprovalTransition({
        workspaceType: "ENTERPRISE",
        currentStatus: "SUBMITTED",
        nextStatus: "REJECTED",
        canManagePortfolio: true,
        reviewNotes: " ",
      })
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      validateChangeApprovalTransition({
        workspaceType: "ENTERPRISE",
        currentStatus: "SUBMITTED",
        nextStatus: "REJECTED",
        canManagePortfolio: true,
        reviewNotes: "范围未确认",
      })
    ).toEqual({ ok: true });

    expect(
      validateChangeApprovalTransition({
        workspaceType: "ENTERPRISE",
        currentStatus: "APPROVED",
        nextStatus: "APPROVED",
        canManagePortfolio: false,
      })
    ).toEqual({ ok: true });

    expect(
      validateChangeApprovalTransition({
        workspaceType: "PERSONAL",
        currentStatus: "SUBMITTED",
        nextStatus: "APPROVED",
        canManagePortfolio: false,
      })
    ).toEqual({ ok: true });
  });

  it("requires approved CHANGE raid for enterprise budget/baseline linkage", () => {
    expect(
      assertChangeApprovedForGovernance({
        workspaceType: "ENTERPRISE",
        raid: { type: "CHANGE", changeApprovalStatus: "DRAFT" },
      })
    ).toMatchObject({
      ok: false,
      status: 400,
      error: "关联变更单尚未获 PMO 批准，请先完成变更审批",
    });

    expect(
      assertChangeApprovedForGovernance({
        workspaceType: "ENTERPRISE",
        raid: { type: "RISK", changeApprovalStatus: "APPROVED" },
      }).ok
    ).toBe(false);

    expect(
      assertChangeApprovedForGovernance({
        workspaceType: "ENTERPRISE",
        raid: { type: "CHANGE", changeApprovalStatus: "APPROVED" },
      })
    ).toEqual({ ok: true });

    expect(
      assertChangeApprovedForGovernance({
        workspaceType: "PERSONAL",
        raid: { type: "CHANGE", changeApprovalStatus: "DRAFT" },
      })
    ).toEqual({ ok: true });
  });

  it("guards re-baselining an active baseline in enterprise workspaces", () => {
    expect(
      validateRebaselinePermission({
        workspaceType: "ENTERPRISE",
        hasActiveBaseline: true,
        setActive: true,
        canManagePortfolio: false,
        rebaselineReason: "需求范围重大调整",
      })
    ).toMatchObject({ ok: false, status: 403 });

    expect(
      validateRebaselinePermission({
        workspaceType: "ENTERPRISE",
        hasActiveBaseline: true,
        setActive: true,
        canManagePortfolio: true,
        rebaselineReason: "短",
      })
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      validateRebaselinePermission({
        workspaceType: "ENTERPRISE",
        hasActiveBaseline: true,
        setActive: true,
        canManagePortfolio: true,
        changeRaidItemId: "chg-1",
      })
    ).toEqual({ ok: true });

    expect(
      validateRebaselinePermission({
        workspaceType: "ENTERPRISE",
        hasActiveBaseline: false,
        setActive: true,
        canManagePortfolio: false,
      })
    ).toEqual({ ok: true });

    expect(
      validateRebaselinePermission({
        workspaceType: "PERSONAL",
        hasActiveBaseline: true,
        setActive: true,
        canManagePortfolio: false,
      })
    ).toEqual({ ok: true });
  });
});
