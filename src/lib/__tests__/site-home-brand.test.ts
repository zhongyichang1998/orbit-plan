import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, resolveDemoAccountParam } from "@/lib/demo-accounts";
import { SITE_CONFIG } from "@/lib/site-config";

const ROOT = process.cwd();
const HOME_COMPONENTS_DIR = path.resolve(ROOT, "src/components/home");
const HOME_COMPONENT_FILES = fs
  .readdirSync(HOME_COMPONENTS_DIR)
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => `src/components/home/${file}`);
const PUBLIC_PAGE_FILES = [
  "src/app/page.tsx",
  "src/app/login/page.tsx",
  ...HOME_COMPONENT_FILES,
];

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.resolve(ROOT, relativePath), "utf8");
}

function countLines(source: string): number {
  return source.split("\n").length - (source.endsWith("\n") ? 1 : 0);
}

/**
 * 找出所有未受 SITE_CONFIG.showPublicGuide 守卫的 "/guide" 字面量位置。
 * 判定方式：向上回溯到最近一层未闭合的 `{ ... }` JSX 表达式，检查表达式前缀是否包含守卫。
 */
function findUnguardedGuideHrefs(source: string): number[] {
  const needle = '"/guide"';
  const hits: number[] = [];
  let index = source.indexOf(needle);
  while (index !== -1) {
    let depth = 0;
    let openBrace = -1;
    for (let i = index - 1; i >= 0; i -= 1) {
      const char = source[i];
      if (char === "}") depth += 1;
      else if (char === "{") {
        if (depth === 0) {
          openBrace = i;
          break;
        }
        depth -= 1;
      }
    }
    const guardPrefix = openBrace >= 0 ? source.slice(openBrace, index) : "";
    if (!guardPrefix.includes("SITE_CONFIG.showPublicGuide")) hits.push(index);
    index = source.indexOf(needle, index + needle.length);
  }
  return hits;
}

describe("SITE_CONFIG（向晓科技统一品牌与官网配置）", () => {
  it("锁定公司名、产品名、商务邮箱、版权与公开手册开关", () => {
    expect(SITE_CONFIG.companyName).toBe("向晓科技");
    expect(SITE_CONFIG.companyNameEn).toBe("Xiangxiao Tech");
    expect(SITE_CONFIG.productName).toBe("星轨 · OrbitPlan");
    expect(SITE_CONFIG.productShortName).toBe("星轨");
    expect(SITE_CONFIG.contactEmail).toBe("zhongyichang98@gmail.com");
    expect(SITE_CONFIG.showPublicGuide).toBe(false);
    expect(SITE_CONFIG.copyright).toBe("© 2027 向晓科技（Xiangxiao Tech）· 保留所有权利");
  });

  it("下载中心包含 Web / macOS / Windows 三项且桌面端下载位预留结构正确", () => {
    expect(SITE_CONFIG.downloads).toHaveLength(3);
    expect(SITE_CONFIG.downloads.map((item) => item.key)).toEqual(["web", "macos", "windows"]);
    expect(SITE_CONFIG.downloads[0]).toMatchObject({
      key: "web",
      label: "Web 浏览器版",
      subtitle: "全平台免安装 · 实时同步",
      status: "available",
      href: "/login",
    });
    expect(SITE_CONFIG.downloads[1]).toMatchObject({
      key: "macos",
      label: "macOS 桌面端",
      subtitle: "Apple Silicon / Intel",
      status: "coming_soon",
      href: null,
    });
    expect(SITE_CONFIG.downloads[2]).toMatchObject({
      key: "windows",
      label: "Windows 桌面端",
      subtitle: "Windows 10 / 11 (64-bit)",
      status: "coming_soon",
      href: null,
    });
  });
});

describe("DEMO_ACCOUNTS（v1.4 向晓科技四角色演示人设）", () => {
  it("4 位演示账号姓名与角色标签已更新，邮箱与密码保持严格不变", () => {
    expect(DEMO_PASSWORD).toBe("Orbit1234!");
    expect(DEMO_ACCOUNTS.map((account) => account.key)).toEqual(["owner", "pmo", "pm", "dev"]);
    expect(DEMO_ACCOUNTS.map((account) => account.name)).toEqual([
      "孙晓戈",
      "钟益昌",
      "张博源",
      "张乾",
    ]);
    expect(DEMO_ACCOUNTS.map((account) => account.roleLabel)).toEqual([
      "总经理",
      "PMO 总监",
      "项目经理",
      "研发工程师",
    ]);
    expect(DEMO_ACCOUNTS.map((account) => account.email)).toEqual([
      "demo@orbitplan.local",
      "pmo@orbitplan.local",
      "pm@orbitplan.local",
      "dev@orbitplan.local",
    ]);
    for (const account of DEMO_ACCOUNTS) {
      expect(account.password).toBe(DEMO_PASSWORD);
      expect(account.loginHref).toBe(`/login?demo=${account.key}`);
      expect(resolveDemoAccountParam(account.key)).toEqual(account);
    }
  });

  it("seed.ts 已同步演示公司名、个人空间名与 4 位演示账号显示名", () => {
    // v1.4-2 起播种实现迁至 src/lib/demo-seed-core.ts（prisma/seed.ts 仅为 CLI 薄壳），两处一并核对
    const seedSource = `${readRepoFile("prisma/seed.ts")}\n${readRepoFile("src/lib/demo-seed-core.ts")}`;
    for (const expected of [
      '"孙晓戈 · 总经理"',
      '"钟益昌 · PMO总监"',
      '"张博源 · 项目经理"',
      '"张乾 · 研发工程师"',
      '"孙晓戈的个人空间"',
      '"向晓科技（演示企业）"',
    ]) {
      expect(seedSource).toContain(expected);
    }
    for (const legacy of ["张明", "林悦", "陈浩", "苏然", "星轨科技（演示企业）"]) {
      expect(seedSource).not.toContain(legacy);
    }
  });
});

describe("官网首页防回归（Server Shell 与 /guide 隐藏守卫）", () => {
  it("src/app/page.tsx 不再强制跳转、不查库、不显示数据库工程徽章", () => {
    const source = readRepoFile("src/app/page.tsx");
    expect(source).not.toContain("redirect(");
    expect(source).not.toContain("SELECT 1");
    expect(source).not.toContain("数据库已就绪");
    expect(source).not.toContain("checkDatabase");
    expect(source).toContain("getAuthContext");
    expect(source).toContain("workspaceHref");
    expect(countLines(source)).toBeLessThanOrEqual(60);
  });

  it("src/app/guide/page.tsx 在 showPublicGuide 关闭时重定向至 /#resources", () => {
    const source = readRepoFile("src/app/guide/page.tsx");
    expect(source).toContain("!SITE_CONFIG.showPublicGuide");
    expect(source).toContain('redirect("/#resources")');
    expect(source).toContain("向晓科技");
  });

  it("layout.tsx 元数据已同步向晓科技品牌标题与描述", () => {
    const source = readRepoFile("src/app/layout.tsx");
    expect(source).toContain("星轨 · OrbitPlan — 向晓科技企业级项目与组合管理平台");
    expect(source).toContain("向晓科技出品的个人与企业级项目组合管理（PPM）平台");
  });
});

describe("公开页源码防回归扫描（首页 / 登录页 / 官网组件）", () => {
  const FORBIDDEN_LEGACY_NAMES = ["张明", "林悦", "陈浩", "苏然", "星轨科技"];
  const FORBIDDEN_LIGHT_CLASSES = ["bg-white", "bg-slate-", "text-gray-"];

  it("每个官网客户端组件 ≤ 320 行且至少包含 5 个首页模块", () => {
    expect(HOME_COMPONENT_FILES.length).toBeGreaterThanOrEqual(5);
    for (const file of HOME_COMPONENT_FILES) {
      expect(countLines(readRepoFile(file)), file).toBeLessThanOrEqual(320);
    }
  });

  it("不含旧名字 / 旧公司名", () => {
    for (const file of PUBLIC_PAGE_FILES) {
      const source = readRepoFile(file);
      for (const legacy of FORBIDDEN_LEGACY_NAMES) {
        expect(source, `${file} 不应包含旧名称 ${legacy}`).not.toContain(legacy);
      }
    }
  });

  it("不含硬编码浅色类（bg-white / bg-slate- / text-gray-）", () => {
    for (const file of PUBLIC_PAGE_FILES) {
      const source = readRepoFile(file);
      for (const token of FORBIDDEN_LIGHT_CLASSES) {
        expect(source, `${file} 不应包含硬编码浅色类 ${token}`).not.toContain(token);
      }
    }
  });

  it("showPublicGuide 关闭态下首页与登录页不直接暴露未守卫的 href=\"/guide\"", () => {
    for (const file of PUBLIC_PAGE_FILES) {
      const source = readRepoFile(file);
      expect(findUnguardedGuideHrefs(source), `${file} 存在未守卫的 /guide 链接`).toEqual([]);
    }
    const loginSource = readRepoFile("src/app/login/page.tsx");
    expect(loginSource).toContain("返回向晓科技官网");
    expect(loginSource).toContain("向晓科技 · 个人与企业 PPM 平台");
    expect(loginSource).toContain("使用演示账号体验（孙晓戈 · 个人+企业）");
  });
});
