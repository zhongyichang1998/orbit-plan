import { formatUtcDateKey } from "@/lib/timesheet";

interface AdvisoryLockTx {
  $executeRaw?: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
}

/**
 * 事务级 PostgreSQL 建议锁：同一锁键在事务提交/回滚前强串行。
 * 以成员方式调用 tx.$executeRaw 以保留 this 绑定；轻 mock 事务未提供 $executeRaw 时自动跳过。
 */
export async function acquireAdvisoryLock(tx: unknown, key: string): Promise<void> {
  const client = tx as AdvisoryLockTx | null | undefined;
  if (client && typeof client.$executeRaw === "function") {
    await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }
}

export function buildTimesheetLockKey(
  workspaceId: string,
  userId: string,
  weekStart: Date
): string {
  return `timesheet:${workspaceId}:${userId}:${formatUtcDateKey(weekStart.toISOString())}`;
}
