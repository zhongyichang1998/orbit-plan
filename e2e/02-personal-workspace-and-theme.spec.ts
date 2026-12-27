import { test, expect } from "@playwright/test";
import {
  BASE_URL,
  attachRuntimeMonitor,
  createAuthedContext,
  parseLuminance,
  type RoleKey,
} from "./helpers";

test.describe("Personal Workspace, My Tasks & Multi-Role Light/Dark Theme Regression (AC-08, AC-09)", () => {
  test("Personal todos CRUD and isolation on /my-day & /inbox (AC-08)", async ({ browser }) => {
    const { context, page } = await createAuthedContext(browser, "owner", "PERSONAL");
    try {
      const monitor = attachRuntimeMonitor(page);

      const title = `QA-Todo-${Date.now()}`;
      const createRes = await context.request.post(`${BASE_URL}/api/v1/personal/todos`, {
        data: { title, isMyDay: true, priority: "HIGH" },
      });
      expect(createRes.status()).toBe(201);
      const { todo } = (await createRes.json()) as {
        todo: { id: string; title: string; completed: boolean; completedAt: string | null };
      };
      expect(todo.completedAt).toBeNull();

      try {
        await page.goto("/my-day");
        await expect(page.getByText(title)).toBeVisible();

        // Mark completed -> completedAt populated
        const doneRes = await context.request.patch(`${BASE_URL}/api/v1/personal/todos/${todo.id}`, {
          data: { completed: true },
        });
        expect(doneRes.status()).toBe(200);
        const doneJson = (await doneRes.json()) as { todo: { completedAt: string | null } };
        expect(doneJson.todo.completedAt).toBeTruthy();

        // Ensure MEMBER cannot read OWNER's personal todo
        const memberCtx = await browser.newContext();
        try {
          await memberCtx.request.post(`${BASE_URL}/api/v1/auth/login`, {
            data: { email: "dev@orbitplan.local", password: "Orbit1234!" },
          });
          const leakRes = await memberCtx.request.patch(
            `${BASE_URL}/api/v1/personal/todos/${todo.id}`,
            { data: { title: "hijack" } }
          );
          expect([403, 404]).toContain(leakRes.status());
        } finally {
          await memberCtx.close();
        }
      } finally {
        await context.request.delete(`${BASE_URL}/api/v1/personal/todos/${todo.id}`);
      }

      await page.goto("/inbox");
      await expect(page.locator("body")).not.toBeEmpty();
      await page.goto("/schedule");
      await expect(page.locator("body")).not.toBeEmpty();

      monitor.assertClean();
    } finally {
      await context.close();
    }
  });

  test("My Tasks cross-project list renders assigned tasks for MEMBER without errors (AC-09)", async ({
    browser,
  }) => {
    const { context, page } = await createAuthedContext(browser, "member", "ENTERPRISE");
    try {
      const monitor = attachRuntimeMonitor(page);
      await page.goto("/my-tasks");
      await expect(page.locator("main")).toBeVisible();
      // Should see at least one task or clean empty state with no 5xx/console errors
      const text = await page.locator("main").innerText();
      expect(text.trim().length).toBeGreaterThan(0);
      monitor.assertClean();
    } finally {
      await context.close();
    }
  });

  test("Light & Dark theme switching has no white-background regression or console/500 errors across main pages", async ({
    browser,
  }) => {
    const routesByRole: Array<{ role: RoleKey; routes: string[] }> = [
      {
        role: "owner",
        routes: [
          "/dashboard",
          "/projects",
          "/portfolios",
          "/resources",
          "/timesheets",
          "/governance",
          "/settings",
          "/settings/members",
        ],
      },
      { role: "pmo", routes: ["/dashboard", "/portfolios", "/resources", "/timesheets"] },
      { role: "pm", routes: ["/dashboard", "/projects", "/timesheets"] },
      { role: "member", routes: ["/my-tasks", "/timesheets", "/projects"] },
    ];

    for (const group of routesByRole) {
      const { context, page } = await createAuthedContext(browser, group.role, "ENTERPRISE");
      try {
        const monitor = attachRuntimeMonitor(page);

        for (const route of group.routes) {
          await page.goto(route);
          await page.waitForLoadState("networkidle");
          await expect(page.locator("main")).toBeVisible();

          if (group.role === "owner" && route === "/dashboard") {
            // Light mode check
            const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
            const lightLum = await parseLuminance(lightBg);
            expect(lightLum === null || lightLum > 0.7).toBe(true);

            // Switch to Dark mode via ThemeSwitcher UI
            await page.getByRole("button", { name: "外观与主题设置" }).first().click();
            await page.getByRole("button", { name: "曜石" }).click();
            await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
            await page.keyboard.press("Escape");
          }

          if (group.role === "owner") {
            // Verify dark mode persists across route transitions and body isn't stuck white
            const attr = await page.locator("html").getAttribute("data-appearance");
            expect(attr).toBe("dark");
            const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
            const darkLum = await parseLuminance(darkBg);
            expect(darkLum, `Dark background on ${route} was ${darkBg}`).not.toBeNull();
            expect(darkLum!, `Dark background too bright on ${route}: ${darkBg}`).toBeLessThan(0.35);

            const bodyTextColor = await page.evaluate(() => getComputedStyle(document.body).color);
            const textLum = await parseLuminance(bodyTextColor);
            if (textLum !== null) {
              expect(textLum, `Dark text color too dark on ${route}: ${bodyTextColor}`).toBeGreaterThan(0.5);
            }
          }
        }

        monitor.assertClean();
      } finally {
        await context.close();
      }
    }
  });
});
