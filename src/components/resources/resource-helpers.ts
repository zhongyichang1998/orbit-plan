import { formatUtcDateKey } from "@/lib/timesheet";
import type { UtilizationLevel } from "@/types/domain";

export type ResourceTab = "heatmap" | "profiles" | "org" | "calendar";
export type HeatmapLayer = "combined" | "allocation" | "task" | "actual";

export interface ResourceProjectOption {
  id: string;
  code: string;
  name: string;
  status: string;
}

const MS_PER_DAY = 86400000;

export const UTIL_CELL_STYLES: Record<UtilizationLevel, string> = {
  EMPTY: "bg-[var(--muted)] text-[var(--subtle-foreground)] border-[var(--border)] hover:bg-[var(--muted-hover)]",
  UNDER: "bg-[color-mix(in_srgb,var(--status-info)_10%,transparent)] text-[var(--status-info)] border-[var(--status-info-border)] hover:bg-[color-mix(in_srgb,var(--status-info)_18%,transparent)]",
  OPTIMAL: "bg-[color-mix(in_srgb,var(--status-success)_14%,transparent)] text-[var(--status-success)] border-[var(--status-success-border)] hover:bg-[color-mix(in_srgb,var(--status-success)_22%,transparent)]",
  OVERLOADED: "bg-[color-mix(in_srgb,var(--status-danger)_22%,transparent)] text-[var(--status-danger)] border-[var(--status-danger-border)] font-semibold hover:bg-[color-mix(in_srgb,var(--status-danger)_30%,transparent)]",
};

export function addDaysKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map((v) => Number.parseInt(v, 10));
  const next = new Date(Date.UTC(y, m - 1, d) + days * MS_PER_DAY);
  return formatUtcDateKey(next);
}

export function formatConflictNotice(
  conflicts:
    | { hasConflict?: boolean; weeks?: Array<{ weekStart: string; utilizationPct: number }> }
    | null
    | undefined
): string {
  if (!conflicts?.hasConflict || !conflicts.weeks?.length) return "";
  const peak = Math.max(...conflicts.weeks.map((w) => w.utilizationPct));
  return `（⚠ 触发 ${conflicts.weeks.length} 周超载冲突，峰值 ${peak}%，已通知 PMO/成员）`;
}
