/**
 * EVM 自动周快照纯函数工具（v1.3.1）：
 * - 纯 UTC ISO 周号，避免 date-fns 本地时区 getISOWeek/getISOWeekYear 在跨时区/跨年时漂移；
 * - 读层防御性折叠同周重复自动快照，不依赖数据库迁移或唯一索引。
 */

export function getUtcIsoWeekParts(date: Date): { isoYear: number; isoWeek: number } {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = target.getUTCDay() || 7; // 周一=1 ... 周日=7
  target.setUTCDate(target.getUTCDate() + 4 - dayNum); // 移至本周周四
  const isoYear = target.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { isoYear, isoWeek };
}

export function formatAutoWeeklySnapshotLabel(utcMonday: Date): string {
  const { isoYear, isoWeek } = getUtcIsoWeekParts(utcMonday);
  return `${isoYear}-W${String(isoWeek).padStart(2, "0")} 自动周快照`;
}

interface WeeklySnapshotLike {
  isAuto?: boolean | null;
  weekKey?: string | null;
  label: string;
  snapshotDate?: string | Date;
  createdAt?: string | Date;
}

function toEpoch(value: string | Date | undefined): number {
  if (value == null) return Number.NaN;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? Number.NaN : ms;
}

function isNewerSnapshot(cur: WeeklySnapshotLike, prev: WeeklySnapshotLike): boolean {
  const curSnap = toEpoch(cur.snapshotDate);
  const prevSnap = toEpoch(prev.snapshotDate);
  if (!Number.isNaN(curSnap) && !Number.isNaN(prevSnap) && curSnap !== prevSnap) {
    return curSnap > prevSnap;
  }
  const curCreated = toEpoch(cur.createdAt);
  const prevCreated = toEpoch(prev.createdAt);
  if (!Number.isNaN(curCreated) && !Number.isNaN(prevCreated) && curCreated !== prevCreated) {
    return curCreated > prevCreated;
  }
  return true; // 同时间戳时以后出现（索引更大）为准，保持稳定
}

/**
 * 手工/种子快照（!isAuto）全部原样保留；
 * 自动快照（isAuto === true）按 `weekKey ?? label` 同周去重，仅保留最新 1 条，整体维持原升序。
 */
export function dedupeWeeklyAutoSnapshots<T extends WeeklySnapshotLike>(snapshots: T[]): T[] {
  const latestIndexByKey = new Map<string, number>();
  for (let i = 0; i < snapshots.length; i += 1) {
    const s = snapshots[i];
    if (s.isAuto !== true) continue;
    const key = s.weekKey ?? s.label;
    const prevIndex = latestIndexByKey.get(key);
    if (prevIndex === undefined || isNewerSnapshot(s, snapshots[prevIndex])) {
      latestIndexByKey.set(key, i);
    }
  }
  const keep = new Set(latestIndexByKey.values());
  return snapshots.filter((s, i) => s.isAuto !== true || keep.has(i));
}
