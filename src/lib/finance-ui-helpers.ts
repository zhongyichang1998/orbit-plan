import type { BudgetCategory, BudgetLineDTO, BudgetType } from "@/types/domain";

export interface BuildBudgetSubmitPayloadInput {
  name: string;
  type: BudgetType;
  category: BudgetCategory;
  plannedAmount: number;
  changeRaidId: string;
  notes: string;
  budgetCapOverrideReason: string;
  editingBudget: Pick<BudgetLineDTO, "changeRaidItemId"> | null;
}

export interface BudgetSubmitPayload {
  name: string;
  type: BudgetType;
  category: BudgetCategory;
  plannedAmount: number;
  notes: string | null;
  budgetCapOverrideReason: string | null;
  changeRaidItemId?: string | null;
}

export function buildBudgetSubmitPayload(input: BuildBudgetSubmitPayloadInput): BudgetSubmitPayload {
  const payload: BudgetSubmitPayload = {
    name: input.name,
    type: input.type,
    category: input.category,
    plannedAmount: input.plannedAmount,
    notes: input.notes || null,
    budgetCapOverrideReason: input.budgetCapOverrideReason.trim() || null,
  };

  if (!input.editingBudget) {
    return { ...payload, changeRaidItemId: input.changeRaidId || null };
  }

  const existingChangeRaidId = input.editingBudget.changeRaidItemId ?? "";
  if (input.changeRaidId !== existingChangeRaidId) {
    return { ...payload, changeRaidItemId: input.changeRaidId || null };
  }

  return payload;
}