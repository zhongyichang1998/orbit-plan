import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";

describe("password utilities", () => {
  it("hashes password with random salt and verifies accurately", () => {
    const hash1 = hashPassword("Orbit1234!");
    const hash2 = hashPassword("Orbit1234!");

    expect(hash1).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
    expect(hash1).not.toBe(hash2);
    expect(verifyPassword("Orbit1234!", hash1)).toBe(true);
    expect(verifyPassword("Orbit1234!", hash2)).toBe(true);
    expect(verifyPassword("WrongPass!", hash1)).toBe(false);
  });

  it("rejects empty or malformed stored hashes safely", () => {
    expect(verifyPassword("Orbit1234!", null)).toBe(false);
    expect(verifyPassword("Orbit1234!", "")).toBe(false);
    expect(verifyPassword("Orbit1234!", "plain$text")).toBe(false);
    expect(verifyPassword("", hashPassword("Orbit1234!"))).toBe(false);
  });
});
