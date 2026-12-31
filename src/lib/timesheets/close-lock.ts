import type { BudgetType } from "@/types/domain";

/**
 * 工时财务关账锁（明细行级）共用纯函数。
 *
 * 关账截止日 `financialClosedThrough` 之后的明细行可自由增删改；
 * 截止日（含）之前的明细行视为冻结保留行：
 * - 已存在于数据库的关账明细只能原样保留，不允许新增、修改或删除；
 * - 工时单状态流转（提交/审批/冲红重开）只校验本次实际涉及的明细行。
 */
export interface CloseLockEntryLike {
  projectId: string;
  taskId?: string | null;
  workDate: Date | string;
  hours: number;
  billable?: boolean | null;
  costType?: BudgetType | string | null;
}

/** 该明细行是否落在已财务关账期间（workDate <= financialClosedThrough） */
export function isEntryWithinClosedPeriod(
  workDate: Date | string,
  financialClosedThrough: Date | null | undefined
): boolean {
  if (!financialClosedThrough) return false;
  const ms = workDate instanceof Date ? workDate.getTime() : new Date(workDate).getTime();
  if (Number.isNaN(ms)) return false;
  return ms <= financialClosedThrough.getTime();
}

/** 从数据库明细中筛出「未锁项目但已关账」的冻结保留行 */
export function collectPreservedClosedEntries<T extends { workDate: Date | string }>(
  entries: T[],
  financialClosedThrough: Date | null | undefined
): T[] {
  if (!financialClosedThrough) return [];
  return entries.filter((entry) => isEntryWithinClosedPeriod(entry.workDate, financialClosedThrough));
}

/** 关账明细行的规范化比对键（财务口径字段 + 身份字段；notes 不参与比对，冻结行保留库内原值） */
export function canonicalClosedEntryKey(entry: CloseLockEntryLike): string {
  const workDateMs =
    entry.workDate instanceof Date
      ? entry.workDate.getTime()
      : new Date(entry.workDate).getTime();
  return [
    entry.projectId,
    entry.taskId ?? "",
    workDateMs,
    Math.round((entry.hours + Number.EPSILON) * 10) / 10,
    entry.billable === false ? "0" : "1",
    entry.costType ?? "OPEX",
  ].join("|");
}

/**
 * 逐条比对客户端提交的关账明细与数据库冻结保留行（多重集语义）：
 * 只有「原样保留」（允许重复行乱序）才视为一致；任何新增/修改/删除均不一致。
 */
export function closedEntriesArePreserved(
  submitted: CloseLockEntryLike[],
  preserved: CloseLockEntryLike[]
): boolean {
  if (submitted.length !== preserved.length) return false;
  const counts = new Map<string, number>();
  for (const entry of preserved) {
    const key = canonicalClosedEntryKey(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const entry of submitted) {
    const key = canonicalClosedEntryKey(entry);
    const remaining = counts.get(key) ?? 0;
    if (remaining <= 0) return false;
    counts.set(key, remaining - 1);
  }
  return true;
}

/** 返回本次操作涉及明细行中第一个处于关账期间的 workDate（用于 403 提示），无则返回 null */
export function findFirstClosedWorkDate<T extends { workDate: Date | string }>(
  entries: T[],
  financialClosedThrough: Date | null | undefined
): Date | null {
  if (!financialClosedThrough) return null;
  for (const entry of entries) {
    if (isEntryWithinClosedPeriod(entry.workDate, financialClosedThrough)) {
      const ms =
        entry.workDate instanceof Date ? entry.workDate.getTime() : new Date(entry.workDate).getTime();
      return Number.isNaN(ms) ? financialClosedThrough : new Date(ms);
    }
  }
  return null;
}
