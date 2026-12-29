import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";
import { resetRateLimiter } from "@/lib/rate-limit";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const clearSessionCookieMock = vi.fn();
const emitGovernanceEventMock = vi.fn();

const userFindUniqueMock = vi.fn();
const userUpdateMock = vi.fn();
const sessionFindManyMock = vi.fn();
const sessionFindFirstMock = vi.fn();
const sessionDeleteMock = vi.fn();
const sessionDeleteManyMock = vi.fn();

const txMock = {
  user: {
    update: (...args: unknown[]) => userUpdateMock(...args),
  },
  session: {
    deleteMany: (...args: unknown[]) => sessionDeleteManyMock(...args),
  },
};

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
  clearSessionCookie: (...args: unknown[]) => clearSessionCookieMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
}));

vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return {
    ...actual,
    checkRateLimitShared: async (
      key: string,
      options: { limit: number; windowMs: number }
    ) => actual.checkRateLimit(key, options),
  };
});

vi.mock("@/lib/db", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => userFindUniqueMock(...args),
      update: (...args: unknown[]) => userUpdateMock(...args),
    },
    session: {
      findMany: (...args: unknown[]) => sessionFindManyMock(...args),
      findFirst: (...args: unknown[]) => sessionFindFirstMock(...args),
      delete: (...args: unknown[]) => sessionDeleteMock(...args),
      deleteMany: (...args: unknown[]) => sessionDeleteManyMock(...args),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import { PATCH as patchMe } from "@/app/api/v1/auth/me/route";
import { POST as changePassword } from "@/app/api/v1/auth/password/route";
import { GET as listSessions } from "@/app/api/v1/auth/sessions/route";
import { DELETE as deleteSession } from "@/app/api/v1/auth/sessions/[sessionId]/route";

function makeAuth(userId = "u-1", sessionId = "sess-cur"): AuthContextDTO {
  return {
    user: {
      id: userId,
      email: "user@orbitplan.local",
      name: "原昵称",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: true,
    },
    sessionId,
    activeWorkspace: {
      id: "ws-ent",
      name: "星轨科技",
      slug: "orbit-ent",
      type: "ENTERPRISE",
      description: null,
      enforceDemandIntake: true,
      financialClosedThrough: null,
      role: "MEMBER",
      memberCount: 5,
      projectCount: 3,
    },
    role: "MEMBER",
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio: false,
      canCreateProject: false,
      canEditTask: true,
      canApproveTimesheet: false,
    },
    workspaces: [],
  };
}

describe("GAP-03 (AC-05, AC-06): profile, password change & session management APIs", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    resetRateLimiter();
  });

  describe("PATCH /api/v1/auth/me", () => {
    it("returns 401 when unauthenticated", async () => {
      requireApiAuthMock.mockResolvedValueOnce({
        auth: null,
        response: NextResponse.json({ error: "请先登录" }, { status: 401 }),
      });
      const res = await patchMe(
        new NextRequest("http://localhost/api/v1/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "新昵称" }),
        })
      );
      expect(res.status).toBe(401);
    });

    it("rejects unsafe avatarUrl, invalid locale, and empty name (400)", async () => {
      const badUrl = await patchMe(
        new NextRequest("http://localhost/api/v1/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ avatarUrl: "javascript:alert(1)" }),
        })
      );
      expect(badUrl.status).toBe(400);

      const badLocale = await patchMe(
        new NextRequest("http://localhost/api/v1/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locale: "fr-FR" }),
        })
      );
      expect(badLocale.status).toBe(400);

      const emptyName = await patchMe(
        new NextRequest("http://localhost/api/v1/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "   " }),
        })
      );
      expect(emptyName.status).toBe(400);
    });

    it("returns current user without DB write when body is empty", async () => {
      const res = await patchMe(
        new NextRequest("http://localhost/api/v1/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      );
      const payload = await res.json();

      expect(res.status).toBe(200);
      expect(payload.user.id).toBe("u-1");
      expect(userUpdateMock).not.toHaveBeenCalled();
    });

    it("updates name, locale, and normalizes empty avatarUrl to null with audit log (200)", async () => {
      userUpdateMock.mockResolvedValueOnce({
        id: "u-1",
        email: "user@orbitplan.local",
        name: "苏然",
        avatarUrl: null,
        locale: "en-US",
        mustChangePassword: true,
      });

      const res = await patchMe(
        new NextRequest("http://localhost/api/v1/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "  苏然  ", locale: "en-US", avatarUrl: "" }),
        })
      );
      const payload = await res.json();

      expect(res.status).toBe(200);
      expect(payload.user).toMatchObject({ name: "苏然", locale: "en-US", avatarUrl: null });
      expect(userUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "u-1" },
          data: { name: "苏然", locale: "en-US", avatarUrl: null },
        })
      );
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({ action: "PROFILE_UPDATED", entityType: "USER" }),
        })
      );
    });
  });

  describe("POST /api/v1/auth/password", () => {
    it("returns 401 when current password does not match", async () => {
      requireApiAuthMock.mockResolvedValueOnce({ auth: makeAuth("u-pw-wrong"), response: null });
      userFindUniqueMock.mockResolvedValueOnce({
        id: "u-pw-wrong",
        email: "user@orbitplan.local",
        passwordHash: hashPassword("Orbit1234!"),
      });

      const res = await changePassword(
        new NextRequest("http://localhost/api/v1/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: "WrongPassword!",
            newPassword: "NewStrongPassword1!",
          }),
        })
      );
      expect(res.status).toBe(401);
      expect(userUpdateMock).not.toHaveBeenCalled();
    });

    it("rejects same password and short passwords (400)", async () => {
      requireApiAuthMock.mockResolvedValueOnce({ auth: makeAuth("u-pw-short"), response: null });
      const shortRes = await changePassword(
        new NextRequest("http://localhost/api/v1/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: "Orbit1234!",
            newPassword: "short",
          }),
        })
      );
      expect(shortRes.status).toBe(400);

      requireApiAuthMock.mockResolvedValueOnce({
        auth: makeAuth("u-pw-spaces"),
        response: null,
      });
      const spacesRes = await changePassword(
        new NextRequest("http://localhost/api/v1/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: "Orbit1234!",
            newPassword: "        ",
          }),
        })
      );
      expect(spacesRes.status).toBe(400);
      expect(userUpdateMock).not.toHaveBeenCalled();

      requireApiAuthMock.mockResolvedValueOnce({ auth: makeAuth("u-pw-same"), response: null });
      userFindUniqueMock.mockResolvedValueOnce({
        id: "u-pw-same",
        email: "user@orbitplan.local",
        passwordHash: hashPassword("Orbit1234!"),
      });
      const sameRes = await changePassword(
        new NextRequest("http://localhost/api/v1/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: "Orbit1234!",
            newPassword: "Orbit1234!",
          }),
        })
      );
      expect(sameRes.status).toBe(400);
    });

    it("updates hash, clears mustChangePassword, revokes other sessions, and emits PASSWORD_CHANGED (200)", async () => {
      requireApiAuthMock.mockResolvedValueOnce({
        auth: makeAuth("u-pw-ok", "sess-keep"),
        response: null,
      });
      userFindUniqueMock.mockResolvedValueOnce({
        id: "u-pw-ok",
        email: "user@orbitplan.local",
        passwordHash: hashPassword("Orbit1234!"),
      });
      let storedHash = "";
      userUpdateMock.mockImplementationOnce(
        async (args: { data: { passwordHash: string; mustChangePassword: boolean } }) => {
          storedHash = args.data.passwordHash;
          expect(args.data.mustChangePassword).toBe(false);
          return {};
        }
      );
      sessionDeleteManyMock.mockResolvedValueOnce({ count: 2 });

      const res = await changePassword(
        new NextRequest("http://localhost/api/v1/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: "Orbit1234!",
            newPassword: "NewStrongPassword2!",
            revokeOtherSessions: true,
          }),
        })
      );
      const payload = await res.json();

      expect(res.status).toBe(200);
      expect(payload).toEqual({ ok: true, revokedCount: 2 });
      expect(verifyPassword("NewStrongPassword2!", storedHash)).toBe(true);
      expect(sessionDeleteManyMock).toHaveBeenCalledWith({
        where: { userId: "u-pw-ok", id: { not: "sess-keep" } },
      });
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({
            action: "PASSWORD_CHANGED",
            metadata: expect.objectContaining({ revokedCount: 2, revokeOtherSessions: true }),
          }),
        })
      );
    });

    it("keeps other sessions when revokeOtherSessions is false", async () => {
      requireApiAuthMock.mockResolvedValueOnce({
        auth: makeAuth("u-pw-keep", "sess-keep"),
        response: null,
      });
      userFindUniqueMock.mockResolvedValueOnce({
        id: "u-pw-keep",
        email: "user@orbitplan.local",
        passwordHash: hashPassword("Orbit1234!"),
      });
      userUpdateMock.mockResolvedValueOnce({});

      const res = await changePassword(
        new NextRequest("http://localhost/api/v1/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: "Orbit1234!",
            newPassword: "AnotherStrongPassword3!",
            revokeOtherSessions: false,
          }),
        })
      );
      const payload = await res.json();

      expect(res.status).toBe(200);
      expect(payload).toEqual({ ok: true, revokedCount: 0 });
      expect(sessionDeleteManyMock).not.toHaveBeenCalled();
    });

    it("rate limits password change after 10 attempts per 10m window (429)", async () => {
      const rateUserId = "u-pw-ratelimit";
      for (let i = 0; i < 10; i += 1) {
        requireApiAuthMock.mockResolvedValueOnce({
          auth: makeAuth(rateUserId),
          response: null,
        });
        const r = await changePassword(
          new NextRequest("http://localhost/api/v1/auth/password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ currentPassword: "x", newPassword: "short" }),
          })
        );
        expect(r.status).toBe(400);
      }

      requireApiAuthMock.mockResolvedValueOnce({
        auth: makeAuth(rateUserId),
        response: null,
      });
      const limited = await changePassword(
        new NextRequest("http://localhost/api/v1/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword: "x", newPassword: "ValidPassword99!" }),
        })
      );
      expect(limited.status).toBe(429);
      expect(limited.headers.get("Retry-After")).toBeTruthy();
    });
  });

  describe("GET & DELETE /api/v1/auth/sessions", () => {
    it("lists only current user's active sessions and marks isCurrent accurately", async () => {
      const created = new Date("2026-12-25T00:00:00.000Z");
      const expires = new Date("2027-01-24T00:00:00.000Z");
      sessionFindManyMock.mockResolvedValueOnce([
        { id: "sess-cur", activeWorkspaceId: "ws-ent", createdAt: created, expiresAt: expires },
        { id: "sess-other", activeWorkspaceId: "ws-per", createdAt: created, expiresAt: expires },
      ]);

      const res = await listSessions();
      const payload = await res.json();

      expect(res.status).toBe(200);
      expect(sessionFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: "u-1" }),
        })
      );
      expect(payload.sessions).toEqual([
        {
          id: "sess-cur",
          activeWorkspaceId: "ws-ent",
          createdAt: created.toISOString(),
          expiresAt: expires.toISOString(),
          isCurrent: true,
        },
        {
          id: "sess-other",
          activeWorkspaceId: "ws-per",
          createdAt: created.toISOString(),
          expiresAt: expires.toISOString(),
          isCurrent: false,
        },
      ]);
    });

    it("returns 404 when attempting to revoke another user's or unknown session", async () => {
      sessionFindFirstMock.mockResolvedValueOnce(null);

      const res = await deleteSession(
        new NextRequest("http://localhost/api/v1/auth/sessions/sess-victim", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ sessionId: "sess-victim" }) }
      );
      expect(res.status).toBe(404);
      expect(sessionDeleteMock).not.toHaveBeenCalled();
    });

    it("revokes another device session without clearing current cookie", async () => {
      sessionFindFirstMock.mockResolvedValueOnce({ id: "sess-other" });
      sessionDeleteMock.mockResolvedValueOnce({ id: "sess-other" });

      const res = await deleteSession(
        new NextRequest("http://localhost/api/v1/auth/sessions/sess-other", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ sessionId: "sess-other" }) }
      );
      expect(res.status).toBe(200);
      expect(clearSessionCookieMock).not.toHaveBeenCalled();
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({
            action: "SESSION_REVOKED",
            metadata: { isCurrent: false },
          }),
        })
      );
    });

    it("revokes current session and clears cookie", async () => {
      sessionFindFirstMock.mockResolvedValueOnce({ id: "sess-cur" });
      sessionDeleteMock.mockResolvedValueOnce({ id: "sess-cur" });

      const res = await deleteSession(
        new NextRequest("http://localhost/api/v1/auth/sessions/sess-cur", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ sessionId: "sess-cur" }) }
      );
      expect(res.status).toBe(200);
      expect(clearSessionCookieMock).toHaveBeenCalledTimes(1);
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({
            action: "SESSION_REVOKED",
            metadata: { isCurrent: true },
          }),
        })
      );
    });
  });
});
