import { describe, expect, it } from "vitest";
import {
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  resolveDemoAccountParam,
} from "@/lib/demo-accounts";
import {
  GUIDE_FAQ,
  GUIDE_HERO_HIGHLIGHTS,
  GUIDE_LIFECYCLE_STEPS,
  GUIDE_MATRIX_CELL_LABELS,
  GUIDE_MATRIX_ROLES,
  GUIDE_MATRIX_ROWS,
  GUIDE_MEMBER_CARD,
  GUIDE_ROLES,
  GUIDE_SECTIONS,
} from "@/components/guide/guide-data";

describe("resolveDemoAccountParam（登录页 ?demo= 参数解析）", () => {
  it("兼容旧参数 ?demo=1 并映射为老板账号", () => {
    const account = resolveDemoAccountParam("1");
    expect(account?.key).toBe("owner");
    expect(account?.email).toBe("demo@orbitplan.local");
  });

  it("支持 owner / pmo / pm / dev 四个角色 key", () => {
    expect(resolveDemoAccountParam("owner")).toMatchObject({
      key: "owner",
      name: "张明",
      email: "demo@orbitplan.local",
      roleCode: "OWNER",
    });
    expect(resolveDemoAccountParam("pmo")).toMatchObject({
      key: "pmo",
      name: "林悦",
      email: "pmo@orbitplan.local",
      roleCode: "PMO",
    });
    expect(resolveDemoAccountParam("pm")).toMatchObject({
      key: "pm",
      name: "陈浩",
      email: "pm@orbitplan.local",
      roleCode: "PROJECT_MANAGER",
    });
    expect(resolveDemoAccountParam("dev")).toMatchObject({
      key: "dev",
      name: "苏然",
      email: "dev@orbitplan.local",
      roleCode: "MEMBER",
    });
  });

  it("大小写不敏感并忽略首尾空白", () => {
    expect(resolveDemoAccountParam("PMO")?.key).toBe("pmo");
    expect(resolveDemoAccountParam(" Owner ")?.key).toBe("owner");
    expect(resolveDemoAccountParam("DEV")?.key).toBe("dev");
  });

  it("未知值、空值与 null 一律返回 null", () => {
    expect(resolveDemoAccountParam("unknown")).toBeNull();
    expect(resolveDemoAccountParam("boss")).toBeNull();
    expect(resolveDemoAccountParam("")).toBeNull();
    expect(resolveDemoAccountParam("   ")).toBeNull();
    expect(resolveDemoAccountParam(null)).toBeNull();
  });
});

describe("DEMO_ACCOUNTS（与 prisma/seed.ts 演示账号对齐）", () => {
  it("包含 4 个演示账号且密码统一为 Orbit1234!", () => {
    expect(DEMO_PASSWORD).toBe("Orbit1234!");
    expect(DEMO_ACCOUNTS).toHaveLength(4);
    expect(DEMO_ACCOUNTS.map((account) => account.key)).toEqual(["owner", "pmo", "pm", "dev"]);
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
});

describe("guide-data 结构化手册内容完整性", () => {
  it("覆盖老板 / PMO / 项目经理 3 大核心角色且内容非空", () => {
    expect(GUIDE_ROLES.map((role) => role.id)).toEqual(["boss", "pmo", "pm"]);
    for (const role of GUIDE_ROLES) {
      expect(role.tabLabel.length).toBeGreaterThan(0);
      expect(role.title.length).toBeGreaterThan(0);
      expect(role.subtitle.length).toBeGreaterThan(0);
      expect(role.demoLead.length).toBeGreaterThan(0);
      expect(role.painPoints.length).toBeGreaterThanOrEqual(3);
      expect(role.mustSee.length).toBeGreaterThanOrEqual(3);
      expect(role.mechanisms.length).toBeGreaterThanOrEqual(3);
      expect(role.steps.length).toBeGreaterThanOrEqual(4);
      for (const point of role.painPoints) expect(point.trim().length).toBeGreaterThan(0);
      for (const link of role.mustSee) {
        expect(link.label.trim().length).toBeGreaterThan(0);
        expect(link.hint.trim().length).toBeGreaterThan(0);
      }
      for (const mechanism of role.mechanisms) {
        expect(mechanism.tag.trim().length).toBeGreaterThan(0);
        expect(mechanism.title.trim().length).toBeGreaterThan(0);
        expect(mechanism.detail.trim().length).toBeGreaterThan(0);
      }
      for (const step of role.steps) expect(step.trim().length).toBeGreaterThan(0);
    }
  });

  it("角色演示账号 key 与 DEMO_ACCOUNTS 对齐", () => {
    const accountKeys = DEMO_ACCOUNTS.map((account) => account.key);
    for (const role of GUIDE_ROLES) {
      expect(accountKeys).toContain(role.demoKey);
      expect(resolveDemoAccountParam(role.demoKey)?.key).toBe(role.demoKey);
    }
    expect(GUIDE_ROLES.map((role) => role.demoKey)).toEqual(["owner", "pmo", "pm"]);
  });

  it("包含 7 步全周期闭环，编号连续且每步有主责角色、入口与门禁", () => {
    expect(GUIDE_LIFECYCLE_STEPS).toHaveLength(7);
    expect(GUIDE_LIFECYCLE_STEPS.map((step) => step.step)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const step of GUIDE_LIFECYCLE_STEPS) {
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.owner.trim().length).toBeGreaterThan(0);
      expect(step.entry.trim().length).toBeGreaterThan(0);
      expect(step.guard.trim().length).toBeGreaterThan(0);
      expect(step.detail.trim().length).toBeGreaterThan(0);
    }
  });

  it("权限矩阵覆盖 5 个角色列 × 9 项核心操作，只读角色不可执行任何写操作", () => {
    const roleKeys = GUIDE_MATRIX_ROLES.map((role) => role.key);
    expect(roleKeys).toEqual(["owner", "pmo", "pm", "member", "viewer"]);
    expect(GUIDE_MATRIX_ROWS).toHaveLength(9);
    const cellValues = Object.keys(GUIDE_MATRIX_CELL_LABELS);
    for (const row of GUIDE_MATRIX_ROWS) {
      expect(row.action.trim().length).toBeGreaterThan(0);
      expect(row.hint.trim().length).toBeGreaterThan(0);
      expect(Object.keys(row.cells).sort()).toEqual([...roleKeys].sort());
      for (const roleKey of roleKeys) {
        expect(cellValues).toContain(row.cells[roleKey as keyof typeof row.cells]);
      }
      expect(row.cells.viewer).not.toBe("allow");
    }
  });

  it("包含 5 条高频 FAQ、3 项封面亮点与成员空间补充卡", () => {
    expect(GUIDE_FAQ).toHaveLength(5);
    for (const faq of GUIDE_FAQ) {
      expect(faq.question.trim().length).toBeGreaterThan(0);
      expect(faq.answer.trim().length).toBeGreaterThan(0);
    }
    expect(GUIDE_HERO_HIGHLIGHTS).toHaveLength(3);
    expect(GUIDE_MEMBER_CARD.points.length).toBeGreaterThanOrEqual(3);
    expect(GUIDE_MEMBER_CARD.summary.trim().length).toBeGreaterThan(0);
    expect(GUIDE_SECTIONS.length).toBeGreaterThanOrEqual(5);
  });

  it("所有站内链接均以 / 开头并指向真实存在的前端路由", () => {
    const links = [
      ...DEMO_ACCOUNTS.map((account) => account.loginHref),
      ...GUIDE_ROLES.flatMap((role) => role.mustSee.map((link) => link.href)),
      ...GUIDE_MEMBER_CARD.points.map((link) => link.href),
      ...GUIDE_LIFECYCLE_STEPS.map((step) => step.href),
    ];
    expect(links.length).toBeGreaterThan(0);
    const realRoutePrefixes = [
      "/dashboard",
      "/portfolios",
      "/projects",
      "/timesheets",
      "/resources",
      "/governance",
      "/settings",
      "/my-day",
      "/inbox",
      "/schedule",
      "/my-tasks",
      "/login",
    ];
    for (const href of links) {
      expect(href.startsWith("/")).toBe(true);
      expect(href.startsWith("//")).toBe(false);
      expect(
        realRoutePrefixes.some(
          (prefix) => href === prefix || href.startsWith(`${prefix}?`) || href.startsWith(`${prefix}/`)
        )
      ).toBe(true);
    }
  });
});