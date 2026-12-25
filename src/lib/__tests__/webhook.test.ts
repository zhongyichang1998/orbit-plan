import { describe, expect, it } from "vitest";
import {
  generateWebhookSecret,
  maskWebhookSecret,
  matchesWebhookEvent,
  signWebhookPayload,
  validateWebhookUrl,
  verifyWebhookSignature,
} from "@/lib/webhook";

describe("webhook utilities", () => {
  it("generates and masks webhook signing secrets", () => {
    const secret = generateWebhookSecret();
    expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/);
    const masked = maskWebhookSecret(secret);
    expect(masked).toBe(`whsec_••••••••${secret.slice(-4)}`);
    expect(masked).not.toContain(secret);
  });

  it("signs payloads with HMAC-SHA256 and detects tampering", () => {
    const secret = "whsec_test_secret_123456";
    const ts = "2026-12-25T06:00:00.000Z";
    const payload = JSON.stringify({ event: "project.created", id: "p1" });

    const sig = signWebhookPayload(payload, secret, ts);
    expect(sig).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(verifyWebhookSignature(payload, secret, ts, sig)).toBe(true);
    expect(verifyWebhookSignature(payload + " ", secret, ts, sig)).toBe(false);
    expect(verifyWebhookSignature(payload, "wrong", ts, sig)).toBe(false);
    expect(verifyWebhookSignature(payload, secret, "2026-12-25T06:00:01.000Z", sig)).toBe(false);
  });

  it("blocks SSRF targets while allowing valid HTTPS endpoints", () => {
    expect(validateWebhookUrl("https://hooks.example.org/orbit").ok).toBe(true);
    expect(validateWebhookUrl("http://hooks.example.org/orbit").ok).toBe(false);
    expect(validateWebhookUrl("http://localhost:8080/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://localhost/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://127.0.0.1/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://10.0.0.8/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://172.16.0.5/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://192.168.1.10/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateWebhookUrl("https://[::1]/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://user:pass@hooks.example.org/hook").ok).toBe(false);
    expect(validateWebhookUrl("http://127.0.0.1:9000/local", { allowLocal: true }).ok).toBe(true);
  });

  it("matches exact, prefix wildcard, and global wildcard event subscriptions", () => {
    expect(matchesWebhookEvent(["*"], "raid.critical")).toBe(true);
    expect(matchesWebhookEvent(["project.*"], "project.created")).toBe(true);
    expect(matchesWebhookEvent(["project.*"], "raid.critical")).toBe(false);
    expect(matchesWebhookEvent(["timesheet.reviewed"], "timesheet.reviewed")).toBe(true);
    expect(matchesWebhookEvent([], "project.created")).toBe(false);
  });
});
