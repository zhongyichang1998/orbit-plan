import { describe, expect, it } from "vitest";
import {
  AUDIT_ACTION_LABELS,
  CHANGE_APPROVAL_STATUS_LABELS,
  CHANGE_APPROVAL_STATUS_STYLES,
  type ChangeApprovalStatus,
} from "@/types/domain";
import { buildBudgetSubmitPayload } from "@/lib/finance-ui-helpers";

describe("v1.2-5a 领域中文标签与变更审批语义样式", () => {
  it("补齐 8 个审计动作中文标签", () => {
    expect(AUDIT_ACTION_LABELS.BASELINE_REBASELINED).toBe("重设生效基线");
    expect(AUDIT_ACTION_LABELS.BASELINE_ACTIVATED).toBe("激活计划基线");
    expect(AUDIT_ACTION_LABELS.BASELINE_DEACTIVATED).toBe("停用计划基线");
    expect(AUDIT_ACTION_LABELS.CHANGE_SUBMITTED).toBe("提交变更单审批");
    expect(AUDIT_ACTION_LABELS.CHANGE_APPROVED).toBe("批准变更单");
    expect(AUDIT_ACTION_LABELS.CHANGE_REJECTED).toBe("驳回变更单");
    expect(AUDIT_ACTION_LABELS.CHANGE_IMPLEMENTED).toBe("标记变更单已实施");
    expect(AUDIT_ACTION_LABELS.CHANGE_IMPACT_UPDATED).toBe("更新已批变更影响评估");
  });

  it("覆盖全部变更审批状态中文标签与语义 CSS 变量样式", () => {
    const statuses: ChangeApprovalStatus[] = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "IMPLEMENTED"];
    expect(Object.keys(CHANGE_APPROVAL_STATUS_LABELS).sort()).toEqual([...statuses].sort());
    expect(Object.keys(CHANGE_APPROVAL_STATUS_STYLES).sort()).toEqual([...statuses].sort());
    expect(CHANGE_APPROVAL_STATUS_LABELS).toEqual({
      DRAFT: "草稿",
      SUBMITTED: "待审批",
      APPROVED: "已批准",
      REJECTED: "已驳回",
      IMPLEMENTED: "已实施",
    });
    for (const status of statuses) {
      const style = CHANGE_APPROVAL_STATUS_STYLES[status];
      expect(style).toMatch(/var\(--(status-|muted|border)/);
      expect(style).not.toMatch(/bg-white|bg-slate-|text-gray-|bg-gray-/);
    }
  });
});

describe("v1.2-5a 预算科目提交载荷构造", () => {
  const baseInput = {
    name: "云服务器采购",
    type: "OPEX" as const,
    category: "VENDOR" as const,
    plannedAmount: 100000,
    changeRaidId: "",
    notes: "",
    budgetCapOverrideReason: "   ",
    editingBudget: null,
  };

  it("新增（POST）时始终携带 changeRaidItemId，空值转为 null", () => {
    const payload = buildBudgetSubmitPayload({ ...baseInput, changeRaidId: "chg_new" });
    expect(payload).toMatchObject({
      name: "云服务器采购",
      type: "OPEX",
      category: "VENDOR",
      plannedAmount: 100000,
      changeRaidItemId: "chg_new",
      notes: null,
      budgetCapOverrideReason: null,
    });
    expect(buildBudgetSubmitPayload(baseInput).changeRaidItemId).toBeNull();
  });

  it("编辑（PATCH）未改动关联变更单时省略 changeRaidItemId 字段", () => {
    const payload = buildBudgetSubmitPayload({
      ...baseInput,
      changeRaidId: "chg_existing",
      editingBudget: { changeRaidItemId: "chg_existing" },
    });
    expect(payload).not.toHaveProperty("changeRaidItemId");
    const legacyNullPayload = buildBudgetSubmitPayload({
      ...baseInput,
      changeRaidId: "",
      editingBudget: { changeRaidItemId: null },
    });
    expect(legacyNullPayload).not.toHaveProperty("changeRaidItemId");
  });

  it("编辑（PATCH）切换或清空关联变更单时携带 changeRaidItemId", () => {
    const switched = buildBudgetSubmitPayload({
      ...baseInput,
      changeRaidId: "chg_other",
      editingBudget: { changeRaidItemId: "chg_existing" },
    });
    expect(switched.changeRaidItemId).toBe("chg_other");
    const cleared = buildBudgetSubmitPayload({
      ...baseInput,
      changeRaidId: "",
      editingBudget: { changeRaidItemId: "chg_existing" },
    });
    expect(cleared).toHaveProperty("changeRaidItemId", null);
    const newlyLinked = buildBudgetSubmitPayload({
      ...baseInput,
      changeRaidId: "chg_other",
      editingBudget: { changeRaidItemId: null },
    });
    expect(newlyLinked.changeRaidItemId).toBe("chg_other");
  });
});
