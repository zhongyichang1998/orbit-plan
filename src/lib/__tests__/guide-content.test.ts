import fs from "node:fs";
import path from "node:path";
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

const GUIDE_COMPONENTS_DIR = path.resolve(process.cwd(), "src/components/guide");
const GUIDE_TSX_FILES = fs
  .readdirSync(GUIDE_COMPONENTS_DIR)
  .filter((file) => file.endsWith(".tsx"));

function collectPublicCopy(): Array<{ where: string; text: string }> {
  const items: Array<{ where: string; text: string }> = [];
  for (const section of GUIDE_SECTIONS) items.push({ where: `section:${section.id}`, text: section.label });
  for (const hero of GUIDE_HERO_HIGHLIGHTS) {
    items.push({ where: "hero.title", text: hero.title });
    items.push({ where: "hero.detail", text: hero.detail });
  }
  for (const role of GUIDE_ROLES) {
    items.push({ where: `${role.id}.tabLabel`, text: role.tabLabel });
    items.push({ where: `${role.id}.title`, text: role.title });
    items.push({ where: `${role.id}.subtitle`, text: role.subtitle });
    items.push({ where: `${role.id}.demoLead`, text: role.demoLead });
    for (const point of role.painPoints) items.push({ where: `${role.id}.painPoint`, text: point });
    for (const value of role.values) {
      items.push({ where: `${role.id}.value.tag`, text: value.tag });
      items.push({ where: `${role.id}.value.text`, text: value.text });
    }
    for (const step of role.steps) {
      items.push({ where: `${role.id}.step.text`, text: step.text });
      items.push({ where: `${role.id}.step.entry`, text: step.entry });
    }
  }
  items.push({ where: "member.title", text: GUIDE_MEMBER_CARD.title });
  items.push({ where: "member.summary", text: GUIDE_MEMBER_CARD.summary });
  items.push({ where: "member.footnote", text: GUIDE_MEMBER_CARD.footnote });
  for (const point of GUIDE_MEMBER_CARD.points) {
    items.push({ where: "member.point", text: point.label });
  }
  for (const step of GUIDE_LIFECYCLE_STEPS) {
    items.push({ where: `lifecycle.${step.step}.title`, text: step.title });
    items.push({ where: `lifecycle.${step.step}.owner`, text: step.owner });
    items.push({ where: `lifecycle.${step.step}.entry`, text: step.entry });
    items.push({ where: `lifecycle.${step.step}.guard`, text: step.guard });
    items.push({ where: `lifecycle.${step.step}.detail`, text: step.detail });
  }
  for (const role of GUIDE_MATRIX_ROLES) {
    items.push({ where: `matrix.role.${role.key}`, text: `${role.label} ${role.sub}` });
  }
  for (const row of GUIDE_MATRIX_ROWS) {
    items.push({ where: "matrix.action", text: row.action });
    items.push({ where: "matrix.hint", text: row.hint });
  }
  for (const faq of GUIDE_FAQ) {
    items.push({ where: "faq.question", text: faq.question });
    items.push({ where: "faq.answer", text: faq.answer });
  }
  return items;
}

describe("resolveDemoAccountParam（登录页 ?demo= 参数解析）", () => {
  it("兼容旧参数 ?demo=1 并映射为投资决策账号", () => {
    const account = resolveDemoAccountParam("1");
    expect(account?.key).toBe("owner");
    expect(account?.email).toBe("demo@orbitplan.local");
  });

  it("支持 owner / pmo / pm / dev 四个角色 key", () => {
    expect(resolveDemoAccountParam("owner")).toMatchObject({
      key: "owner",
      name: "孙晓戈",
      email: "demo@orbitplan.local",
      roleCode: "OWNER",
    });
    expect(resolveDemoAccountParam("pmo")).toMatchObject({
      key: "pmo",
      name: "钟益昌",
      email: "pmo@orbitplan.local",
      roleCode: "PMO",
    });
    expect(resolveDemoAccountParam("pm")).toMatchObject({
      key: "pm",
      name: "张博源",
      email: "pm@orbitplan.local",
      roleCode: "PROJECT_MANAGER",
    });
    expect(resolveDemoAccountParam("dev")).toMatchObject({
      key: "dev",
      name: "张乾",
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

  it("角色称呼与 v1.4 向晓科技演示人设对齐且与 seed 邮箱一致", () => {
    // v1.4-2 起播种实现迁至 src/lib/demo-seed-core.ts（prisma/seed.ts 仅为 CLI 薄壳），两处一并核对
    const seedSource = [
      fs.readFileSync(path.resolve(process.cwd(), "prisma/seed.ts"), "utf8"),
      fs.readFileSync(path.resolve(process.cwd(), "src/lib/demo-seed-core.ts"), "utf8"),
    ].join("\n");
    const byKey = Object.fromEntries(DEMO_ACCOUNTS.map((account) => [account.key, account]));
    expect(byKey.owner.name).toBe("孙晓戈");
    expect(byKey.owner.roleLabel).toBe("总经理");
    expect(byKey.owner.summary).toBe(
      "聚焦经营结果与投资回报：拍板投不投、看清投多少、及时止损是否接着投（含个人 + 企业双空间）。"
    );
    expect(byKey.pmo.name).toBe("钟益昌");
    expect(byKey.pmo.summary).toBe(
      "向经营决策层汇报经营真相，对下守住立项、基线、变更、资源与审计五道红线。"
    );
    expect(byKey.pm.name).toBe("张博源");
    expect(byKey.pm.summary).toBe(
      "聚焦单项目高效交付：全屏 WBS 编排、模板导入、工时审批与客观周报。"
    );
    expect(byKey.dev.name).toBe("张乾");
    expect(byKey.dev.summary).toBe(
      "一线项目成员：处理个人待办、联动企业任务并按周填报工时。"
    );
    for (const account of DEMO_ACCOUNTS) {
      expect(seedSource).toContain(`"${account.email}"`);
    }
  });
});

describe("guide-data 结构化手册内容完整性", () => {
  it("覆盖投资人 / PMO / 项目经理 3 层角色，并锁定「投不投 · 投多少 · 是否接着投」定位", () => {
    expect(GUIDE_ROLES.map((role) => role.id)).toEqual(["investor", "pmo", "pm"]);
    const investor = GUIDE_ROLES[0];
    const positioning = [
      investor.title,
      ...investor.values.map((value) => `${value.tag}${value.text}`),
    ].join(" ");
    expect(positioning).toContain("投不投");
    expect(positioning).toContain("投多少");
    expect(positioning).toContain("是否接着投");
    for (const role of GUIDE_ROLES) {
      expect(role.tabLabel.length).toBeGreaterThan(0);
      expect(role.title.length).toBeGreaterThan(0);
      expect(role.subtitle.length).toBeGreaterThan(0);
      expect(role.demoLead.length).toBeGreaterThan(0);
      expect(role.painPoints).toHaveLength(3);
      expect(role.values).toHaveLength(3);
      expect(role.steps).toHaveLength(3);
      for (const point of role.painPoints) {
        expect(point.trim().length).toBeGreaterThan(0);
        expect(point.length).toBeLessThanOrEqual(22);
      }
      for (const value of role.values) {
        expect(value.tag.trim().length).toBeGreaterThan(0);
        expect(value.text.trim().length).toBeGreaterThan(0);
        expect(value.text.length).toBeLessThanOrEqual(36);
      }
      for (const step of role.steps) {
        expect(step.text.trim().length).toBeGreaterThan(0);
        expect(step.entry.trim().length).toBeGreaterThan(0);
        expect(step.href.startsWith("/")).toBe(true);
      }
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

  it("包含 7 步全周期闭环，编号连续且每步说明不超过 20 字", () => {
    expect(GUIDE_LIFECYCLE_STEPS).toHaveLength(7);
    expect(GUIDE_LIFECYCLE_STEPS.map((step) => step.step)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const step of GUIDE_LIFECYCLE_STEPS) {
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.owner.trim().length).toBeGreaterThan(0);
      expect(step.entry.trim().length).toBeGreaterThan(0);
      expect(step.guard.trim().length).toBeGreaterThan(0);
      expect(step.detail.trim().length).toBeGreaterThan(0);
      expect(step.detail.length).toBeLessThanOrEqual(20);
    }
  });

  it("6 级角色权限矩阵（5 列）× 9 项核心操作，只读角色不可执行任何写操作", () => {
    const roleKeys = GUIDE_MATRIX_ROLES.map((role) => role.key);
    expect(roleKeys).toEqual(["owner", "pmo", "pm", "member", "viewer"]);
    expect(GUIDE_MATRIX_ROWS).toHaveLength(9);
    const matrixSource = fs.readFileSync(
      path.join(GUIDE_COMPONENTS_DIR, "guide-lifecycle-and-matrix.tsx"),
      "utf8"
    );
    expect(matrixSource).toContain("6 级角色权限与治理红线矩阵");
    expect(matrixSource).toContain("管理员与所有者同列展示");
    expect(matrixSource).toContain("展开查看 6 级角色（5 列）× 9 项治理权限矩阵");
    expect(matrixSource).toContain("收起 6 级角色（5 列）× 9 项治理权限矩阵");
    expect(matrixSource).not.toContain("5 角色权限与治理红线矩阵");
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

  it("包含 5 条高频 FAQ、3 项轻量亮点与成员空间说明条，并覆盖 v1.3 治理机制", () => {
    expect(GUIDE_FAQ).toHaveLength(5);
    for (const faq of GUIDE_FAQ) {
      expect(faq.question.trim().length).toBeGreaterThan(0);
      expect(faq.answer.trim().length).toBeGreaterThan(0);
    }
    expect(GUIDE_HERO_HIGHLIGHTS).toHaveLength(3);
    expect(GUIDE_MEMBER_CARD.points.length).toBeGreaterThanOrEqual(3);
    expect(GUIDE_MEMBER_CARD.summary.trim().length).toBeGreaterThan(0);
    expect(GUIDE_SECTIONS.map((section) => section.id)).toEqual([
      "roles",
      "lifecycle",
      "demo",
      "matrix",
    ]);
    const governanceCopy = [
      ...GUIDE_MATRIX_ROWS.map((row) => row.hint),
      ...GUIDE_FAQ.map((faq) => faq.answer),
    ].join(" ");
    for (const keyword of ["禁删", "终态", "导出", "关账"]) {
      expect(governanceCopy).toContain(keyword);
    }
    const faqCopy = GUIDE_FAQ.map((faq) => faq.answer).join(" ");
    expect(faqCopy).toContain("6 级");
    expect(faqCopy).not.toContain("5 级角色权限");
  });

  it("所有站内链接均以 / 开头并指向真实存在的前端路由", () => {
    const links = [
      ...DEMO_ACCOUNTS.map((account) => account.loginHref),
      ...GUIDE_ROLES.flatMap((role) => role.steps.map((step) => step.href)),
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

  it("对外文案不含裸露技术查询参数或站内路径代码", () => {
    for (const { where, text } of collectPublicCopy()) {
      expect(text, where).not.toMatch(/[?&][a-zA-Z][\w-]*=/);
      expect(text, where).not.toMatch(/(^|\s)\/(dashboard|portfolios|projects|timesheets|resources|governance|settings|login)\b/);
    }
  });
});

describe("guide 字号规范回归（严格 4 档字号）", () => {
  const FORBIDDEN_FONT_CLASSES = [
    "text-[11px]",
    "text-[13px]",
    "text-[15px]",
    "text-base",
    "text-[22px]",
    "text-[28px]",
    "text-[40px]",
  ];
  const ALLOWED_SIZE_TOKENS = ["text-xs", "text-sm", "text-xl", "text-2xl", "text-[32px]"];
  const SIZE_TOKEN_PATTERN =
    /(?<![\w-])(?:(?:sm|md|lg|xl|2xl|print|hover|focus-visible|group-hover):)*text-(?:\[[^\]]+\]|xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl)/g;

  it("src/components/guide/*.tsx 不含任何禁用字号类", () => {
    expect(GUIDE_TSX_FILES.length).toBeGreaterThan(0);
    for (const file of GUIDE_TSX_FILES) {
      const source = fs.readFileSync(path.join(GUIDE_COMPONENTS_DIR, file), "utf8");
      for (const forbidden of FORBIDDEN_FONT_CLASSES) {
        expect(source, `${file} 不应包含 ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  it("所有字号工具类仅落在 4 档字号（Hero 主标题 text-2xl → sm:text-[32px]）", () => {
    let heroTitleCount = 0;
    for (const file of GUIDE_TSX_FILES) {
      const source = fs.readFileSync(path.join(GUIDE_COMPONENTS_DIR, file), "utf8");
      heroTitleCount += (source.match(/text-2xl/g) ?? []).length;
      for (const match of source.matchAll(SIZE_TOKEN_PATTERN)) {
        const token = match[0];
        if (token.includes("text-[var(")) continue; // 语义颜色变量，非字号
        const allowed = ALLOWED_SIZE_TOKENS.some((candidate) => token.endsWith(candidate));
        expect(allowed, `${file} 出现未授权字号：${token}`).toBe(true);
      }
    }
    expect(heroTitleCount).toBe(1);
  });
});
