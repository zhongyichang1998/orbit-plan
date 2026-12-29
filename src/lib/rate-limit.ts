import { prisma } from "@/lib/db";

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

interface SharedBucketRow {
  count: number;
  resetAt: Date | string;
}

const MAX_BUCKETS = 5000;
const CLEANUP_INTERVAL = 50;
const store = new Map<string, Bucket>();
let sharedCallCount = 0;

function pruneExpired(now: number) {
  for (const [key, bucket] of store.entries()) {
    if (bucket.resetAt <= now) {
      store.delete(key);
    }
  }
  if (store.size >= MAX_BUCKETS) {
    // Evict oldest inserted keys to bound memory
    const overflow = store.size - MAX_BUCKETS + 1;
    let removed = 0;
    for (const key of store.keys()) {
      store.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export function checkRateLimit(
  key: string,
  options: RateLimitOptions
): RateLimitResult {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    if (store.size >= MAX_BUCKETS) {
      pruneExpired(now);
    }
    store.set(key, {
      count: 1,
      resetAt: now + options.windowMs,
    });
    return {
      allowed: true,
      remaining: Math.max(0, options.limit - 1),
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= options.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, options.limit - existing.count),
    retryAfterSeconds: 0,
  };
}

function cleanupExpiredBuckets(now: Date) {
  try {
    const cleanup = prisma.rateLimitBucket?.deleteMany({
      where: { resetAt: { lte: now } },
    });
    if (cleanup) {
      void Promise.resolve(cleanup).catch(() => {});
    }
  } catch {
    // Opportunistic cleanup must never affect the rate limit decision.
  }
}

/**
 * 多实例共享的固定窗口限流器（PostgreSQL 原子 UPSERT）。
 * 单条 INSERT ... ON CONFLICT DO UPDATE RETURNING 在同一行锁内完成
 * 过期重置 / 计数递增，并将计数封顶在 limit+1，避免持续爆破无限累加。
 * 数据库不可用或显式配置内存模式时降级回退到进程内限流。
 */
export async function checkRateLimitShared(
  key: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  if (
    process.env.RATE_LIMIT_STORE === "memory" ||
    typeof prisma.$queryRaw !== "function"
  ) {
    return checkRateLimit(key, options);
  }

  const now = new Date();
  const resetAt = new Date(now.getTime() + options.windowMs);
  const cappedNextCount = options.limit + 1;

  try {
    const rows = await prisma.$queryRaw<SharedBucketRow[]>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${key}, 1, ${resetAt})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "RateLimitBucket"."resetAt" <= ${now} THEN 1
          ELSE LEAST("RateLimitBucket"."count" + 1, (${cappedNextCount})::int)
        END,
        "resetAt" = CASE
          WHEN "RateLimitBucket"."resetAt" <= ${now} THEN EXCLUDED."resetAt"
          ELSE "RateLimitBucket"."resetAt"
        END
      RETURNING "count", "resetAt"
    `;

    const row = rows[0];
    if (!row) {
      console.error("Shared rate limit update returned no row; falling back to memory");
      return checkRateLimit(key, options);
    }

    sharedCallCount += 1;
    if (sharedCallCount % CLEANUP_INTERVAL === 0) {
      cleanupExpiredBuckets(now);
    }

    const count = Number(row.count);
    const resetAtMs = new Date(row.resetAt).getTime();
    const allowed = count <= options.limit;

    return {
      allowed,
      remaining: allowed ? Math.max(0, options.limit - count) : 0,
      retryAfterSeconds: allowed
        ? 0
        : Math.max(1, Math.ceil((resetAtMs - now.getTime()) / 1000)),
    };
  } catch (error) {
    console.error("Shared rate limit failed; falling back to memory", error);
    return checkRateLimit(key, options);
  }
}

export function resetRateLimiter(): void {
  store.clear();
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}