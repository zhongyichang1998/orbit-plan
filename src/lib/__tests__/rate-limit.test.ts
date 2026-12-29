import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const queryRawMock = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => queryRawMock(...args),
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
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T00:00:00.000Z"));
  });

  afterEach(() => {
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
    expect(sqlText).toContain('RETURNING "count", "resetAt"');
    expect(call[1]).toBe("login:203.0.113.10:demo@orbitplan.local");
    expect(call[2]).toEqual(new Date("2026-12-29T00:05:00.000Z"));
    expect(call[3]).toEqual(new Date("2026-12-29T00:00:00.000Z"));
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

  it("throws if the atomic upsert unexpectedly returns no row", async () => {
    queryRawMock.mockResolvedValueOnce([]);
    await expect(
      checkRateLimitShared("register:203.0.113.10", { limit: 15, windowMs: 600_000 })
    ).rejects.toThrow("Rate limit bucket update returned no row");
  });
});
