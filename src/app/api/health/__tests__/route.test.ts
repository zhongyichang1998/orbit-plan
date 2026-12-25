import { describe, expect, it, vi } from "vitest";

const queryRawMock = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => queryRawMock(...args),
  },
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns 200 ok when PostgreSQL responds", async () => {
    queryRawMock.mockResolvedValueOnce([{ "?column?": 1 }]);

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      status: "ok",
      app: "orbit-plan",
      version: "0.1.0",
      database: "connected",
    });
    expect(typeof payload.timestamp).toBe("string");
  });

  it("returns 503 degraded when PostgreSQL query fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    queryRawMock.mockRejectedValueOnce(new Error("connection refused"));

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload).toMatchObject({
      status: "degraded",
      app: "orbit-plan",
      version: "0.1.0",
      database: "disconnected",
    });
    errorSpy.mockRestore();
  });
});
