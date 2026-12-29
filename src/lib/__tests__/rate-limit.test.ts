import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const queryRawMock = vi.fn();
const deleteManyMock = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => queryRawMock(...args),
    rateLimitBucket: {
      deleteMany: (...args: unknown[]) => deleteManyMock(...args),
    },
  },
}));

import {
  checkRateLimit,
  checkRateLimitShared,
  extractClientIp,
  resetRateLimiter,
} from "@/lib/rate-limit";

describe("rate limiter", () => {
  afterEach(() => {
    resetRateLimiter();
    vi.useRealTimers();
  });

  it("allows requests within limit and blocks once exceeded", () => {
    const key = "login:1.2.3.4:demo@orbitplan.local";
    expect(checkRateLimit(key, { limit: 2, windowMs: 60_000 })).toMatchObject({
      allowed: true,
      remaining: 1,
    });
    expect(checkRateLimit(key, { limit: 2, windowMs: 60_000 })).toMatchObject({
      allowed: true,
      remaining: 0,
    });

    const blocked = checkRateLimit(key, { limit: 2, windowMs: 60_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("resets counter after window expires", () => {
    vi.useFakeTimers();
    const key = "register:5.6.7.8";
    expect(checkRateLimit(key, { limit: 1, windowMs: 10_000 }).allowed).toBe(true);
    expect(checkRateLimit(key, { limit: 1, windowMs: 10_000 }).allowed).toBe(false);

    vi.advanceTimersByTime(10_001);
    expect(checkRateLimit(key, { limit: 1, windowMs: 10_000 }).allowed).toBe(true);
  });

  it("extracts first IP from x-forwarded-for or falls back to x-real-ip", () => {
    const req1 = new Request("http://localhost/test", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
    });
    expect(extractClientIp(req1)).toBe("203.0.113.10");

    const req2 = new Request("http://localhost/test", {
      headers: { "x-real-ip": "198.51.100.2" },
    });
    expect(extractClientIp(req2)).toBe("198.51.100.2");

    const req3 = new Request("http://localhost/test");
    expect(extractClientIp(req3)).toBe("unknown");
  });
});

describe("shared database rate limiter (GAP-09)", () => {
  beforeEach(() => {
    queryRawMock.mockReset();
    deleteManyMock.mockReset();
    deleteManyMock.mockResolvedValue({ count: 0 });
    delete process.env.RATE_LIMIT_STORE;
    resetRateLimiter();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T00:00:00.000Z"));
  });

  afterEach(() => {
    delete process.env.RATE_LIMIT_STORE;
    vi.useRealTimers();
  });

  it("uses a single atomic Postgres upsert and reports remaining quota", async () => {
    queryRawMock.mockResolvedValueOnce([
      { count: 1, resetAt: new Date("2026-12-29T00:05:00.000Z") },
    ]);

    const result = await checkRateLimitShared("login:203.0.113.10:demo@orbitplan.local", {
      limit: 30,
      windowMs: 5 * 60 * 1000,
    });

    expect(result).toEqual({
      allowed: true,
      remaining: 29,
      retryAfterSeconds: 0,
    });

    const call = queryRawMock.mock.calls[0];
    const sqlText = (call[0] as TemplateStringsArray).join("?");
    expect(sqlText).toContain('INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")');
    expect(sqlText).toContain('ON CONFLICT ("key") DO UPDATE SET');
    expect(sqlText).toContain('LEAST("RateLimitBucket"."count" + 1, (?)::int)');
    expect(sqlText).toContain('RETURNING "count", "resetAt"');
    expect(call[1]).toBe("login:203.0.113.10:demo@orbitplan.local");
    expect(call[2]).toEqual(new Date("2026-12-29T00:05:00.000Z"));
    expect(call[3]).toEqual(new Date("2026-12-29T00:00:00.000Z"));
    expect(call[4]).toBe(31);
    expect(call[5]).toEqual(new Date("2026-12-29T00:00:00.000Z"));
  });

  it("blocks when the shared bucket count exceeds the limit and returns retryAfter", async () => {
    queryRawMock.mockResolvedValueOnce([
      { count: 31, resetAt: new Date("2026-12-29T00:05:00.000Z") },
    ]);

    const result = await checkRateLimitShared("login:203.0.113.10:demo@orbitplan.local", {
      limit: 30,
      windowMs: 5 * 60 * 1000,
    });

    expect(result).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 300,
    });
  });

  it("falls back to memory with console.error when the atomic upsert returns no row", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    queryRawMock.mockResolvedValueOnce([]);

    const result = await checkRateLimitShared("register:203.0.113.10", {
      limit: 15,
      windowMs: 600_000,
    });

    expect(result).toEqual({
      allowed: true,
      remaining: 14,
      retryAfterSeconds: 0,
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("returned no row")
    );
    errorSpy.mockRestore();
  });

  it("uses the in-memory limiter when RATE_LIMIT_STORE=memory", async () => {
    process.env.RATE_LIMIT_STORE = "memory";

    const first = await checkRateLimitShared("login:memory-mode", {
      limit: 1,
      windowMs: 5_000,
    });
    const second = await checkRateLimitShared("login:memory-mode", {
      limit: 1,
      windowMs: 5_000,
    });

    expect(first).toMatchObject({ allowed: true, remaining: 0 });
    expect(second).toMatchObject({ allowed: false, remaining: 0 });
    expect(queryRawMock).not.toHaveBeenCalled();
    expect(deleteManyMock).not.toHaveBeenCalled();
  });

  it("falls back to memory with console.error when $queryRaw throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    queryRawMock.mockRejectedValueOnce(new Error("database unavailable"));

    const result = await checkRateLimitShared("login:db-down", {
      limit: 2,
      windowMs: 60_000,
    });

    expect(result).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 0,
    });
    expect(queryRawMock).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("falling back to memory"),
      expect.any(Error)
    );
    errorSpy.mockRestore();
  });

  it("opportunistically cleans up expired buckets every 50 shared calls", async () => {
    queryRawMock.mockResolvedValue([
      { count: 1, resetAt: new Date("2026-12-29T00:05:00.000Z") },
    ]);

    for (let i = 0; i < 50; i += 1) {
      await checkRateLimitShared(`cleanup:${i}`, { limit: 30, windowMs: 300_000 });
    }

    expect(deleteManyMock).toHaveBeenCalledTimes(1);
    expect(deleteManyMock).toHaveBeenCalledWith({
      where: { resetAt: { lte: new Date("2026-12-29T00:00:00.000Z") } },
    });
  });
});
