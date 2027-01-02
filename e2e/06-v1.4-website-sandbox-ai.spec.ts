import { test, expect, type Locator } from "@playwright/test";
import {
  BASE_URL,
  USERS,
  attachRuntimeMonitor,
  createAuthedContext,
  findProjectIdByCode,
  loginViaApi,
  switchWorkspaceByType,
} from "./helpers";

const VIEWPORT = { width: 1440, height: 900 };

async function expectFilledChinese(locator: Locator, label: string) {
  await expect(locator, `${label} 应可见`).toBeVisible();
  const value = (await locator.inputValue()).trim();
  expect(value.length, `${label} 不应为空`).toBeGreaterThan(0);
  expect(value, `${label} 应包含中文内容`).toMatch(/[\u4e00-\u9fff]/);
}

test.describe("v1.4 官网、演示沙箱与 AI 副驾驶回归（全程无破坏、零写库残留）", () => {
  test.describe("1. 向晓科技官网与 /guide 隐藏回归", () => {
    test("官网品牌、首屏三视角切换、/guide 重定向、登录预填与登录后首页 CTA", async ({
      browser,
    }) => {
      const context = await browser.newContext({ viewport: VIEWPORT });
      try {
        const page = await context.newPage();
        const monitor = attachRuntimeMonitor(page);

        await page.goto("/");
        await page.waitForLoadState("networkidle");
        await expect(page.getByText("向晓科技").first()).toBeVisible();
        await expect(page.getByText("星轨 · OrbitPlan").first()).toBeVisible();
        await expect(
          page
            .locator("footer")
            .getByText("© 2027 向晓科技（Xiangxiao Tech）· 保留所有权利", { exact: true })
        ).toBeVisible();

        const tablist = page.getByRole("tablist", { name: "产品视角切换" });
        await expect(tablist).toBeVisible();
        const ownerTab = tablist.getByRole("tab", { name: "总经理决策台 · 孙晓戈" });
        const pmoTab = tablist.getByRole("tab", { name: "PMO 治理中枢 · 钟益昌" });
        const wbsTab = tablist.getByRole("tab", { name: "WBS 全屏专注 · 张博源" });

        await expect(ownerTab).toHaveAttribute("aria-selected", "true");
        await expect(page.getByText("决策一 · 投不投")).toBeVisible();

        await pmoTab.click();
        await expect(pmoTab).toHaveAttribute("aria-selected", "true");
        await expect(page.getByText("五道系统硬红线 · 实时校验")).toBeVisible();

        await wbsTab.click();
        await expect(wbsTab).toHaveAttribute("aria-selected", "true");
        await expect(page.getByText("架构设计与服务拆分")).toBeVisible();

        await ownerTab.click();
        await expect(ownerTab).toHaveAttribute("aria-selected", "true");
        await expect(page.getByText("决策三 · 是否接着投")).toBeVisible();

        // /guide 已隐藏，自动重定向至首页 #resources 且不再展示旧手册页
        await page.goto("/guide");
        await page.waitForURL(/\/#resources$/);
        await expect(page).toHaveURL(/\/#resources$/);
        await expect(page.locator("#resources")).toBeVisible();
        await expect(page.getByRole("link", { name: "返回星轨首页" })).toHaveCount(0);

        // /login?demo=owner 预填邮箱与孙晓戈提示
        await page.goto("/login?demo=owner");
        await expect(page.locator("#login-email")).toHaveValue(USERS.owner.email);
        await expect(page.getByText(/已为你预填：孙晓戈 · 总经理/).first()).toBeVisible();

        // owner 登录后访问 / 不强制跳回 /dashboard 或 /my-day，导航与主 CTA 均显示「进入工作台」
        await loginViaApi(context.request, USERS.owner.email, USERS.owner.password);
        await switchWorkspaceByType(context.request, "ENTERPRISE");
        await page.goto("/");
        await page.waitForLoadState("networkidle");
        expect(new URL(page.url()).pathname).toBe("/");
        await expect(
          page.locator("header").getByRole("link", { name: /进入工作台/ })
        ).toBeVisible();
        await expect(
          page.locator("main").getByRole("link", { name: /进入工作台/ }).first()
        ).toBeVisible();

        monitor.assertClean();
      } finally {
        await context.close();
      }
    });
  });

  test.describe("2. 演示沙箱维护隔离与 Cron 门禁（不触发实际重置）", () => {
    test("Cron 门禁、OWNER 演示沙箱维护弹窗与 PMO 隔离 403", async ({ browser, request }) => {
      // 使用独立 request 上下文，不带 Authorization，避免 503/401 触发页面 5xx 监控
      const cronRes = await request.get(`${BASE_URL}/api/v1/cron/reset-demo`);
      expect([401, 503]).toContain(cronRes.status());
      expect(cronRes.status()).not.toBe(200);
      expect(cronRes.headers()["cache-control"] ?? "").toContain("no-store");

      const owner = await createAuthedContext(browser, "owner", "ENTERPRISE");
      try {
        const monitor = attachRuntimeMonitor(owner.page);
        await owner.page.goto("/settings");
        await owner.page.waitForLoadState("networkidle");
        await expect(owner.page.getByText("演示沙箱维护", { exact: true })).toBeVisible();
        const resetTrigger = owner.page.getByRole("button", { name: /一键重置演示数据/ });
        await expect(resetTrigger).toBeVisible();
        await resetTrigger.click();

        const dialog = owner.page.getByRole("dialog", { name: "确认重置演示数据？" });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText("确认重置演示数据？", { exact: true })).toBeVisible();
        await expect(dialog.getByText(/同时清空个人与企业两个演示沙箱/)).toBeVisible();

        // 仅关闭弹窗，绝不点击「确认重置」
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
        await expect(dialog).toBeHidden();
        monitor.assertClean();
      } finally {
        await owner.context.close();
      }

      const pmo = await createAuthedContext(browser, "pmo", "ENTERPRISE");
      try {
        const monitor = attachRuntimeMonitor(pmo.page);
        await pmo.page.goto("/settings");
        await pmo.page.waitForLoadState("networkidle");
        await expect(pmo.page.getByText("演示沙箱维护", { exact: true })).toHaveCount(0);
        await expect(pmo.page.getByRole("button", { name: /一键重置演示数据/ })).toHaveCount(0);

        const meRes = await pmo.context.request.get(`${BASE_URL}/api/v1/auth/me`);
        expect(meRes.status()).toBe(200);
        const me = (await meRes.json()) as { activeWorkspace: { id: string; type: string } };
        expect(me.activeWorkspace.type).toBe("ENTERPRISE");
        const resetRes = await pmo.context.request.post(
          `${BASE_URL}/api/v1/workspaces/${me.activeWorkspace.id}/reset-demo`
        );
        expect(resetRes.status()).toBe(403);
        monitor.assertClean();
      } finally {
        await pmo.context.close();
      }
    });
  });

  test.describe("3. AI 原生项目管理副驾驶三大场景与权限隔离（零落库）", () => {
    test("AI 生成 WBS 预览：快捷示例、引擎徽标、节点统计与取消关闭（不写入）", async ({
      browser,
    }) => {
      const owner = await createAuthedContext(browser, "owner", "ENTERPRISE");
      try {
        const monitor = attachRuntimeMonitor(owner.page);
        const projectId = await findProjectIdByCode(owner.context.request, "PRJ-2026-001");

        await owner.page.goto(`/projects/${projectId}?tab=wbs`);
        await owner.page.waitForLoadState("networkidle");
        const openBtn = owner.page.getByRole("button", { name: /AI 生成 WBS/ });
        await expect(openBtn).toBeVisible();
        await openBtn.click();

        const dialog = owner.page.getByRole("dialog", { name: "AI 生成 WBS" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "企业官网改版上线", exact: true }).click();

        const draftWait = owner.page.waitForResponse(
          (res) =>
            res.url().includes(`/api/v1/projects/${projectId}/ai/wbs-draft`) &&
            res.request().method() === "POST"
        );
        await dialog.getByRole("button", { name: "生成 WBS 草案", exact: true }).click();
        expect((await draftWait).status()).toBe(200);

        await expect(
          dialog.getByText(/^(内置规则引擎|AI 模型增强)(（.+）)?$/).first()
        ).toBeVisible();
        await expect(dialog.getByText("总节点", { exact: true })).toBeVisible();

        const confirmBtn = dialog.getByRole("button", { name: /确认写入 WBS/ });
        await expect(confirmBtn).toBeVisible();
        await expect(confirmBtn).toBeEnabled();
        const confirmText = await confirmBtn.innerText();
        const countMatch = confirmText.match(/确认写入 WBS（\s*(\d+)\s*个节点/);
        expect(countMatch, `确认按钮文案异常：${confirmText}`).toBeTruthy();
        expect(Number(countMatch![1])).toBeGreaterThan(0);

        // 仅取消关闭，绝不点击「确认写入 WBS」
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
        await expect(dialog).toBeHidden();
        monitor.assertClean();
      } finally {
        await owner.context.close();
      }
    });

    test("零幻觉 AI 项目周报润色草稿预览：提示条与四段中文草稿（不发布）", async ({
      browser,
    }) => {
      const owner = await createAuthedContext(browser, "owner", "ENTERPRISE");
      try {
        const monitor = attachRuntimeMonitor(owner.page);
        const projectId = await findProjectIdByCode(owner.context.request, "PRJ-2026-001");

        await owner.page.goto(`/projects/${projectId}?tab=wbs`);
        await owner.page.waitForLoadState("networkidle");
        await owner.page
          .getByRole("tablist", { name: "项目视图切换" })
          .getByRole("tab", { name: /周报/ })
          .click();

        const publishBtn = owner.page.getByRole("button", { name: /发布周报/ });
        await expect(publishBtn).toBeVisible();
        await publishBtn.click();

        const dialog = owner.page.getByRole("dialog", { name: "发布项目周报" });
        await expect(dialog).toBeVisible();
        await expect(
          dialog.getByRole("button", { name: "快速客观草稿", exact: true })
        ).toBeVisible();
        const aiBtn = dialog.getByRole("button", { name: /AI 智能润色草稿/ });
        await expect(aiBtn).toBeVisible();

        const draftWait = owner.page.waitForResponse(
          (res) =>
            res.url().includes(`/api/v1/projects/${projectId}/ai/status-report-draft`) &&
            res.request().method() === "POST"
        );
        await aiBtn.click();
        expect((await draftWait).status()).toBe(200);

        await expect(
          dialog.getByText(/已基于实时 EVM \/ RAID \/ 基线事实生成/)
        ).toBeVisible();
        await expectFilledChinese(
          dialog.locator('label:has-text("总体概述") + textarea'),
          "总体概述"
        );
        await expectFilledChinese(
          dialog.locator('label:has-text("本周完成重点") + textarea'),
          "本周完成重点"
        );
        await expectFilledChinese(
          dialog.locator('label:has-text("下周计划") + textarea'),
          "下周计划"
        );
        await expectFilledChinese(
          dialog.locator('label:has-text("阻塞与需协调事项") + textarea'),
          "阻塞与需协调事项"
        );

        // 仅取消关闭，绝不点击「确认发布」
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
        await expect(dialog).toBeHidden();
        monitor.assertClean();
      } finally {
        await owner.context.close();
      }
    });

    test("总经理 AI 经营简报与 PMO AI 治理简报抽屉（企业空间）", async ({ browser }) => {
      const owner = await createAuthedContext(browser, "owner", "ENTERPRISE");
      try {
        const monitor = attachRuntimeMonitor(owner.page);
        await owner.page.goto("/dashboard");
        await owner.page.waitForLoadState("networkidle");

        const investorBtn = owner.page.getByRole("button", { name: "AI 经营简报", exact: true });
        await expect(investorBtn).toBeVisible();
        const investorWait = owner.page.waitForResponse(
          (res) =>
            res.url().includes("/api/v1/ai/executive-brief") &&
            res.request().method() === "POST"
        );
        await investorBtn.click();
        expect((await investorWait).status()).toBe(200);

        const investorDrawer = owner.page.getByRole("dialog", { name: "AI 经营简报" });
        await expect(investorDrawer).toBeVisible();
        for (const text of [
          "核心结论",
          "实时事实锚点",
          "决策一 · 投不投",
          "决策二 · 投多少",
          "决策三 · 是否接着投",
        ]) {
          await expect(investorDrawer.getByText(text, { exact: true }).first(), `缺少：${text}`).toBeVisible();
        }
        await expect(investorDrawer.getByRole("button", { name: /复制 Markdown/ })).toBeVisible();
        await investorDrawer.getByRole("button", { name: "关闭抽屉" }).click();
        await expect(investorDrawer).toBeHidden();

        await owner.page.getByRole("button", { name: "PMO 治理中枢", exact: true }).click();
        const pmoBtn = owner.page.getByRole("button", { name: "AI 治理简报", exact: true });
        await expect(pmoBtn).toBeVisible();
        const pmoWait = owner.page.waitForResponse(
          (res) =>
            res.url().includes("/api/v1/ai/executive-brief") &&
            res.request().method() === "POST"
        );
        await pmoBtn.click();
        expect((await pmoWait).status()).toBe(200);

        const pmoDrawer = owner.page.getByRole("dialog", { name: "AI 治理简报" });
        await expect(pmoDrawer).toBeVisible();
        for (const text of [
          "治理一 · 审批堵点",
          "治理二 · 制度红线",
          "治理三 · 资源负载与高危风险",
        ]) {
          await expect(pmoDrawer.getByText(text, { exact: true }).first(), `缺少：${text}`).toBeVisible();
        }
        await pmoDrawer.getByRole("button", { name: "关闭抽屉" }).click();
        await expect(pmoDrawer).toBeHidden();

        monitor.assertClean();
      } finally {
        await owner.context.close();
      }
    });

    test("AI 简报权限隔离：owner 个人空间无入口且 400，PM 无入口且 403", async ({ browser }) => {
      const ownerPersonal = await createAuthedContext(browser, "owner", "PERSONAL");
      try {
        const monitor = attachRuntimeMonitor(ownerPersonal.page);
        await ownerPersonal.page.goto("/dashboard");
        await ownerPersonal.page.waitForLoadState("networkidle");
        expect(new URL(ownerPersonal.page.url()).pathname).toBe("/dashboard");
        await expect(
          ownerPersonal.page.getByRole("button", { name: "AI 经营简报", exact: true })
        ).toHaveCount(0);
        await expect(
          ownerPersonal.page.getByRole("button", { name: "AI 治理简报", exact: true })
        ).toHaveCount(0);

        const briefRes = await ownerPersonal.context.request.post(
          `${BASE_URL}/api/v1/ai/executive-brief`,
          { data: { perspective: "investor" } }
        );
        expect(briefRes.status()).toBe(400);
        monitor.assertClean();
      } finally {
        await ownerPersonal.context.close();
      }

      const pm = await createAuthedContext(browser, "pm", "ENTERPRISE");
      try {
        const monitor = attachRuntimeMonitor(pm.page);
        await pm.page.goto("/dashboard");
        await pm.page.waitForLoadState("networkidle");
        await expect(
          pm.page.getByRole("button", { name: "AI 经营简报", exact: true })
        ).toHaveCount(0);
        await expect(
          pm.page.getByRole("button", { name: "AI 治理简报", exact: true })
        ).toHaveCount(0);

        const briefRes = await pm.context.request.post(`${BASE_URL}/api/v1/ai/executive-brief`, {
          data: { perspective: "investor" },
        });
        expect(briefRes.status()).toBe(403);
        monitor.assertClean();
      } finally {
        await pm.context.close();
      }
    });
  });
});
