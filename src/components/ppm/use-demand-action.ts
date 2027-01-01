"use client";

import * as React from "react";
import {
  DEMAND_STATUS_LABELS,
  type DemandAction,
  type DemandRequestDTO,
  type DemandStatus,
} from "@/types/domain";
import { formatCapWarnings } from "@/components/ppm/ppm-formatters";

interface DemandActionOptions {
  onBusyChange: (demandId: string | null) => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
  onRefreshDemands: () => Promise<void>;
  onBudgetCapExceeded: (target: { demand: DemandRequestDTO; warnings: string[] }) => void;
}

export function useDemandAction({
  onBusyChange,
  onFeedback,
  onRefreshDemands,
  onBudgetCapExceeded,
}: DemandActionOptions) {
  return React.useCallback(
    async (
      demand: DemandRequestDTO,
      action: DemandAction,
      reviewNotes?: string,
      budgetCapOverrideReason?: string
    ): Promise<boolean> => {
      onBusyChange(demand.id);
      onFeedback(null);
      try {
        const res = await fetch(`/api/v1/ppm/demands/${demand.id}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            reviewNotes: reviewNotes ?? null,
            ...(budgetCapOverrideReason ? { budgetCapOverrideReason } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (action === "APPROVE" && res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
            onBudgetCapExceeded({
              demand,
              warnings: Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : [],
            });
            return false;
          }
          onFeedback({ type: "err", text: data.error ?? "操作失败" });
          return false;
        }
        await onRefreshDemands();
        const warnText = formatCapWarnings(data.budgetCapWarnings);
        onFeedback({
          type: "ok",
          text: `需求 ${demand.code} 已更新为「${DEMAND_STATUS_LABELS[data.demand.status as DemandStatus]}」${warnText ? `（预警：${warnText}）` : ""}`,
        });
        return true;
      } finally {
        onBusyChange(null);
      }
    },
    [onBusyChange, onFeedback, onRefreshDemands, onBudgetCapExceeded]
  );
}
