import type { ChangeApprovalStatus } from "@/types/domain";
import type { GovernanceCheckResult } from "@/lib/project-governance";

const CHANGE_APPROVAL_TRANSITIONS: Record<ChangeApprovalStatus, ChangeApprovalStatus[]> = {
  DRAFT: ["SUBMITTED"],
  SUBMITTED: ["APPROVED", "REJECTED"],
  REJECTED: ["DRAFT", "SUBMITTED"],
  APPROVED: ["IMPLEMENTED"],
  IMPLEMENTED: [],
};

/**
 * Guard ENTERPRISE change-request approval state transitions (PERSONAL exempts approver RBAC).
 */
export function validateChangeApprovalTransition(input: {
  workspaceType: "PERSONAL" | "ENTERPRISE";
  currentStatus?: ChangeApprovalStatus | null;
  nextStatus: ChangeApprovalStatus;
  canManagePortfolio?: boolean;
  reviewNotes?: string | null;
}): GovernanceCheckResult {
  const current = input.currentStatus ?? "DRAFT";
  const next = input.nextStatus;

  if (current === next) {
    return { ok: true };
  }

  const allowedNext = CHANGE_APPROVAL_TRANSITIONS[current] ?? [];
  if (!allowedNext.includes(next)) {
    return {
      ok: false,
      status: 400,
      error: `不支持的变更审批状态迁移：${current} → ${next}`,
    };
  }

  if (input.workspaceType === "ENTERPRISE") {
    if ((next === "APPROVED" || next === "REJECTED") && !input.canManagePortfolio) {
      return {
        ok: false,
        status: 403,
        error: "仅 PMO 及以上角色可批准或驳回变更单",
      };
    }
  }

  if (next === "REJECTED" && !input.reviewNotes?.trim()) {
    return {
      ok: false,
      status: 400,
      error: "驳回变更单必须填写审批意见（changeReviewNotes）",
    };
  }

  return { ok: true };
}

/**
 * Require an APPROVED/IMPLEMENTED CHANGE RAID item before linkage in ENTERPRISE workspaces.
 */
export function assertChangeApprovedForGovernance(input: {
  workspaceType: "PERSONAL" | "ENTERPRISE";
  raid: { type: string; changeApprovalStatus?: string | null };
}): GovernanceCheckResult {
  if (input.workspaceType === "PERSONAL") {
    return { ok: true };
  }
  if (
    input.raid.type !== "CHANGE" ||
    (input.raid.changeApprovalStatus !== "APPROVED" &&
      input.raid.changeApprovalStatus !== "IMPLEMENTED")
  ) {
    return {
      ok: false,
      status: 400,
      error: "关联变更单尚未获 PMO 批准，请先完成变更审批",
    };
  }
  return { ok: true };
}

/**
 * Guard re-baselining an already-active baseline in ENTERPRISE workspaces.
 */
export function validateRebaselinePermission(input: {
  workspaceType: "PERSONAL" | "ENTERPRISE";
  hasActiveBaseline: boolean;
  setActive: boolean;
  canManagePortfolio: boolean;
  changeRaidItemId?: string | null;
  rebaselineReason?: string | null;
}): GovernanceCheckResult {
  if (input.workspaceType === "PERSONAL") {
    return { ok: true };
  }
  if (!(input.setActive === true && input.hasActiveBaseline === true)) {
    return { ok: true };
  }
  if (!input.canManagePortfolio) {
    return {
      ok: false,
      status: 403,
      error: "仅 PMO 及以上角色可重设生效基线",
    };
  }
  const reasonLength = input.rebaselineReason?.trim().length ?? 0;
  if (!input.changeRaidItemId?.trim() && reasonLength < 5) {
    return {
      ok: false,
      status: 400,
      error:
        "重设生效基线必须关联已批准的变更单（changeRaidItemId）或填写不少于 5 个字符的重设原因（rebaselineReason）",
    };
  }
  return { ok: true };
}