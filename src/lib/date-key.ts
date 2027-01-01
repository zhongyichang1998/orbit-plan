/**
 * 纯 UTC 日期键格式化工具（AUDIT-P1-09：根治负时区日期回退与 React #418 水合报错）。
 * 服务端日期字段（startDate / endDate / dueDate / reportDate / baselineStart / baselineEnd /
 * joinedAt 等）一律为 UTC 零点 ISO 字符串，展示时严禁经 new Date(iso) 做本地时区换算，
 * 必须直接取 UTC 年月日分量（或直接截取 ISO 前 10 位）。
 */

const EN_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

interface UtcDateParts {
  year: number;
  month: number;
  day: number;
}

function toUtcParts(iso: string): UtcDateParts {
  const raw = String(iso);
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
    };
  }
  const date = new Date(raw);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** 输出 "YYYY-MM-DD"，优先直接截取 ISO 前 10 位，恒按 UTC 分量，不经本地时区。 */
export function formatUtcDateKey(iso: string): string {
  const p = toUtcParts(iso);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** 输出 "MM/dd"（sep 可定制分隔符），恒按 UTC 分量。 */
export function formatUtcMonthDay(iso: string, sep = "/"): string {
  const p = toUtcParts(iso);
  return `${pad2(p.month)}${sep}${pad2(p.day)}`;
}

/**
 * 纯 UTC 逾期天数：仅当目标日期键早于 todayUtcKey 时返回正整数，否则返回 0。
 * 不依赖本地时区或当前时刻，便于 SSR 透传 todayUtcKey 避免水合差异。
 */
export function computeUtcOverdueDays(
  targetIso: string | null | undefined,
  todayUtcKey: string
): number {
  if (!targetIso) return 0;
  const target = toUtcParts(targetIso);
  const today = toUtcParts(todayUtcKey);
  const targetMs = Date.UTC(target.year, target.month - 1, target.day);
  const todayMs = Date.UTC(today.year, today.month - 1, today.day);
  if (!Number.isFinite(targetMs) || !Number.isFinite(todayMs)) return 0;
  if (targetMs >= todayMs) return 0;
  return Math.round((todayMs - targetMs) / 86400000);
}

/**
 * 本地化月日（恒按 UTC 分量）：
 * 中文 long "M月d日" / short "M/d"，英文 long/short 均为 "MMM d"。
 */
export function formatUtcMonthDayLocalized(
  iso: string,
  locale: string,
  style: "long" | "short" = "long"
): string {
  const p = toUtcParts(iso);
  if (locale.startsWith("zh")) {
    return style === "short" ? `${p.month}/${p.day}` : `${p.month}月${p.day}日`;
  }
  return `${EN_MONTHS[p.month - 1]} ${p.day}`;
}
