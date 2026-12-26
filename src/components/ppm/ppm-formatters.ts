export function fmtMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

export function fmtWan(amount: number): string {
  if (Math.abs(amount) >= 10000) {
    return `¥${(amount / 10000).toFixed(1)}万`;
  }
  return fmtMoney(amount);
}

export function addDaysIso(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split("-").map((v) => Number.parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d) + days * 86400000);
  return dt.toISOString().slice(0, 10);
}

export function ratioTone(val: number): string {
  if (val < 0.85) return "text-[var(--status-danger)]";
  if (val < 0.95) return "text-[var(--status-warning)]";
  return "text-[var(--status-success)]";
}

export function formatCapWarnings(warnings?: unknown): string {
  if (!Array.isArray(warnings) || warnings.length === 0) return "";
  return warnings
    .map((w) => (typeof w === "string" ? w : (w as { message?: string })?.message ?? ""))
    .filter(Boolean)
    .join("；");
}
