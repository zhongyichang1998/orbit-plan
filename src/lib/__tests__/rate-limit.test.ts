import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, extractClientIp, resetRateLimiter } from "@/lib/rate-limit";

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
