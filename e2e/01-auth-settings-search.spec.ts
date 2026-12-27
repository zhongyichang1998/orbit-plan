import { test, expect } from "@playwright/test";
import {
  BASE_URL,
  USERS,
  attachRuntimeMonitor,
  loginViaApi,
  switchWorkspaceByType,
} from "./helpers";

test.describe("Auth, Account Settings, i18n, Sessions & Global Search (AC-02, AC-05, AC-06, AC-07, AC-49, AC-50)", () => {
  test("UI login, logout, and workspace switching between PERSONAL and ENTERPRISE (AC-02, AC-07)", async ({
    page,
  }) => {
    const monitor = attachRuntimeMonitor(page);

    await page.goto("/login");
    await page.fill("#login-email", USERS.owner.email);
    await page.fill("#login-password", USERS.owner.password);
    await page.getByRole("button", { name: "登录" }).first().click();

    await page.waitForURL(/\/(dashboard|my-day)/);
    const cookies = await page.context().cookies();
    const sessionCookie = cookies.find((c) => c.name === "orbit_session");
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie!.httpOnly).toBe(true);
    expect(sessionCookie!.sameSite).toBe("Lax");
    expect(sessionCookie!.path).toBe("/");

    // Switch workspace via API & verify /auth/me reflects active workspace permissions
    const personal = await switchWorkspaceByType(page.request, "PERSONAL");
    expect(personal.type).toBe("PERSONAL");
    const mePersonal = (await (await page.request.get(`${BASE_URL}/api/v1/auth/me`)).json()) as {
      activeWorkspace: { type: string };
    };
    expect(mePersonal.activeWorkspace.type).toBe("PERSONAL");

    await switchWorkspaceByType(page.request, "ENTERPRISE");
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);

    // Logout invalidates session
    const logoutRes = await page.request.post(`${BASE_URL}/api/v1/auth/logout`);
    expect(logoutRes.status()).toBe(200);
    const afterLogout = await page.request.get(`${BASE_URL}/api/v1/auth/me`);
    expect(afterLogout.status()).toBe(401);

    monitor.assertClean();
  });

  test("Account profile update, en-US/zh-CN locale persistence, whitespace password rejection, and session revocation (AC-05, AC-06, AC-50, PR #15)", async ({
    browser,
  }) => {
    const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await loginViaApi(ctx1.request, USERS.owner.email, USERS.owner.password);
      await switchWorkspaceByType(ctx1.request, "ENTERPRISE");
      await loginViaApi(ctx2.request, USERS.owner.email, USERS.owner.password);

      const page = await ctx1.newPage();
      const monitor = attachRuntimeMonitor(page);

      // PR #15 P2: reject pure whitespace 8-char password
      const wsPassRes = await ctx1.request.post(`${BASE_URL}/api/v1/auth/password`, {
        data: { currentPassword: USERS.owner.password, newPassword: "        " },
      });
      expect(wsPassRes.status()).toBe(400);

      await page.goto("/settings?tab=account");
      await expect(page.locator("#acc-name")).toBeVisible();

      // Switch locale to en-US and save
      await page.selectOption("#acc-locale", "en-US");
      const patchWait = page.waitForResponse(
        (r) => r.url().includes("/api/v1/auth/me") && r.request().method() === "PATCH"
      );
      await page.locator("form").first().getByRole("button", { name: /保存|Save/i }).click();
      const patchRes = await patchWait;
      expect(patchRes.status()).toBe(200);

      await page.reload();
      await expect(page.locator("#acc-locale")).toHaveValue("en-US");
      await expect(page.getByText(/Profile|Account Settings/i).first()).toBeVisible();

      // Sessions panel shows >= 2 active sessions and marks current device
      const sessionsRes = await ctx1.request.get(`${BASE_URL}/api/v1/auth/sessions`);
      expect(sessionsRes.status()).toBe(200);
      const sessionsData = (await sessionsRes.json()) as {
        sessions: Array<{ id: string; isCurrent: boolean }>;
      };
      expect(sessionsData.sessions.length).toBeGreaterThanOrEqual(2);
      expect(sessionsData.sessions.filter((s) => s.isCurrent).length).toBe(1);

      // Revoke the second browser session from ctx1 UI
      await expect(page.getByText(/Current device|当前设备/i).first()).toBeVisible();
      const otherRevokeBtn = page.getByRole("button", { name: /Revoke|退出此设备/i }).first();
      await expect(otherRevokeBtn).toBeVisible();
      await otherRevokeBtn.click();
      const delWait = page.waitForResponse(
        (r) => r.url().includes("/api/v1/auth/sessions/") && r.request().method() === "DELETE"
      );
      await page.getByRole("button", { name: /Confirm|确认/i }).last().click();
      expect((await delWait).status()).toBe(200);

      // Second context must now be invalidated (401)
      const ctx2Me = await ctx2.request.get(`${BASE_URL}/api/v1/auth/me`);
      expect(ctx2Me.status()).toBe(401);

      // Self-service password change and revert back to Orbit1234!
      const tempPass = "OrbitTemp987!";
      try {
        const chgRes = await ctx1.request.post(`${BASE_URL}/api/v1/auth/password`, {
          data: {
            currentPassword: USERS.owner.password,
            newPassword: tempPass,
            revokeOtherSessions: false,
          },
        });
        expect(chgRes.status()).toBe(200);

        const oldLogin = await ctx2.request.post(`${BASE_URL}/api/v1/auth/login`, {
          data: { email: USERS.owner.email, password: USERS.owner.password },
        });
        expect(oldLogin.status()).toBe(401);

        const newLogin = await ctx2.request.post(`${BASE_URL}/api/v1/auth/login`, {
          data: { email: USERS.owner.email, password: tempPass },
        });
        expect(newLogin.status()).toBe(200);
      } finally {
        await ctx1.request.post(`${BASE_URL}/api/v1/auth/password`, {
          data: {
            currentPassword: tempPass,
            newPassword: USERS.owner.password,
            revokeOtherSessions: false,
          },
        });
      }

      monitor.assertClean();
    } finally {
      await ctx1.request
        .patch(`${BASE_URL}/api/v1/auth/me`, {
          data: { locale: "zh-CN", name: USERS.owner.name },
        })
        .catch(() => {});
      await ctx1.close();
      await ctx2.close();
    }
  });

  test("Command palette (Ctrl/Cmd+K) searches real /api/v1/search and navigates to project (AC-49)", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await loginViaApi(ctx.request, USERS.owner.email, USERS.owner.password);
      await switchWorkspaceByType(ctx.request, "ENTERPRISE");
      const page = await ctx.newPage();
      const monitor = attachRuntimeMonitor(page);

      await page.goto("/dashboard");
      await page.keyboard.press("Control+k");
      const palette = page.getByRole("dialog", { name: "全能行动中心" });
      await expect(palette).toBeVisible();
      const input = palette.getByRole("textbox").first();

      const searchWait = page.waitForResponse(
        (r) => r.url().includes("/api/v1/search?") && r.status() === 200
      );
      await input.fill("云原生");
      const searchRes = await searchWait;
      const searchJson = (await searchRes.json()) as {
        items: Array<{ type: string; title: string; href: string }>;
      };
      expect(searchJson.items.length).toBeGreaterThan(0);

      const hitBtn = palette.getByRole("button", { name: /核心交易系统云原生重构/ }).first();
      await expect(hitBtn).toBeVisible();
      await hitBtn.click();
      await page.waitForURL(/\/projects\/[a-z0-9]+/i);

      monitor.assertClean();
    } finally {
      await ctx.close();
    }
  });
});
