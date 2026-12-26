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
  EMPTY: "bg-slate-50/70 text-slate-400 border-slate-200/60 hover:bg-slate-100/80",
  UNDER: "bg-sky-50/80 text-sky-800 border-sky-200/80 hover:bg-sky-100/70",
  OPTIMAL: "bg-emerald-50/90 text-emerald-800 border-emerald-200/80 hover:bg-emerald-100/80",
  OVERLOADED: "bg-rose-50 text-rose-800 border-rose-300 font-semibold hover:bg-rose-100/80",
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
