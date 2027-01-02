import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";

export const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";

export const USERS = {
  owner: { email: "demo@orbitplan.local", password: "Orbit1234!", name: "孙晓戈 · 总经理" },
  pmo: { email: "pmo@orbitplan.local", password: "Orbit1234!", name: "钟益昌 · PMO总监" },
  pm: { email: "pm@orbitplan.local", password: "Orbit1234!", name: "张博源 · 项目经理" },
  member: { email: "dev@orbitplan.local", password: "Orbit1234!", name: "张乾 · 研发工程师" },
} as const;

export type RoleKey = keyof typeof USERS;

export interface MonitorResult {
  consoleErrors: string[];
  pageErrors: string[];
  serverErrors: string[];
  assertClean: () => void;
}

export function attachRuntimeMonitor(page: Page): MonitorResult {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Ignore expected 4xx resource loads during negative-path assertions
      if (text.includes("Failed to load resource: the server responded with a status of 4")) {
        return;
      }
      consoleErrors.push(text);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    serverErrors,
    assertClean() {
      expect(serverErrors, `Unexpected 5xx responses: ${serverErrors.join("; ")}`).toEqual([]);
      expect(pageErrors, `Unexpected page errors: ${pageErrors.join("; ")}`).toEqual([]);
      expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join("; ")}`).toEqual([]);
    },
  };
}

export async function loginViaApi(request: APIRequestContext, email: string, password: string) {
  const res = await request.post(`${BASE_URL}/api/v1/auth/login`, {
    data: { email, password },
  });
  expect(res.status(), `Login failed for ${email}`).toBe(200);
  return res;
}

export async function switchWorkspaceByType(
  request: APIRequestContext,
  type: "ENTERPRISE" | "PERSONAL"
) {
  const meRes = await request.get(`${BASE_URL}/api/v1/auth/me`);
  expect(meRes.status()).toBe(200);
  const me = (await meRes.json()) as {
    activeWorkspace: { id: string; type: string };
    workspaces: Array<{ id: string; type: string; slug: string }>;
  };
  if (me.activeWorkspace.type === type) {
    return me.activeWorkspace;
  }
  const target = me.workspaces.find((w) => w.type === type);
  expect(target, `Workspace of type ${type} not found`).toBeTruthy();
  const sw = await request.post(`${BASE_URL}/api/v1/workspaces/switch`, {
    data: { workspaceId: target!.id },
  });
  expect(sw.status()).toBe(200);
  return target!;
}

export async function createAuthedContext(
  browser: Browser,
  role: RoleKey,
  workspaceType: "ENTERPRISE" | "PERSONAL" = "ENTERPRISE"
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const creds = USERS[role];
  await loginViaApi(context.request, creds.email, creds.password);
  if (role === "owner") {
    await switchWorkspaceByType(context.request, workspaceType);
  }
  const page = await context.newPage();
  return { context, page };
}

export async function findProjectIdByCode(
  request: APIRequestContext,
  code: string
): Promise<string> {
  const res = await request.get(`${BASE_URL}/api/v1/projects`);
  expect(res.status()).toBe(200);
  const data = (await res.json()) as { projects: Array<{ id: string; code: string }> };
  const found = data.projects.find((p) => p.code === code);
  expect(found, `Project ${code} not found`).toBeTruthy();
  return found!.id;
}

export async function parseLuminance(rgb: string): Promise<number | null> {
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return null;
  const r = Number(match[1]) / 255;
  const g = Number(match[2]) / 255;
  const b = Number(match[3]) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function isoDateOffset(days: number): string {
  const dt = new Date();
  dt.setUTCHours(0, 0, 0, 0);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}
