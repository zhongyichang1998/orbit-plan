/**
 * 演示账号单一事实源（与 prisma/seed.ts 完全一致）。
 * 供登录页预填（?demo=owner|pmo|pm|dev，兼容旧参数 ?demo=1）与 /guide 演示卡片共用。
 */
export type DemoAccountKey = "owner" | "pmo" | "pm" | "dev";

export interface DemoAccount {
  key: DemoAccountKey;
  name: string;
  roleLabel: string;
  roleCode: "OWNER" | "PMO" | "PROJECT_MANAGER" | "MEMBER";
  email: string;
  password: string;
  summary: string;
  loginHref: string;
  hasPersonalSpace: boolean;
}

export const DEMO_PASSWORD = "Orbit1234!";

const DEMO_ACCOUNT_SEEDS: ReadonlyArray<Omit<DemoAccount, "password" | "loginHref">> = [
  { key: "owner", name: "张明", roleLabel: "老板 / 企业所有者", roleCode: "OWNER", email: "demo@orbitplan.local", hasPersonalSpace: true,
    summary: "企业最高权限，含个人 + 企业双空间，纵览组合健康度、双口径 EVM 与立项审批。" },
  { key: "pmo", name: "林悦", roleLabel: "PMO总监", roleCode: "PMO", email: "pmo@orbitplan.local", hasPersonalSpace: false,
    summary: "治理红线守门人：立项评审、基线重设、变更批复、审计日志与数据导出。" },
  { key: "pm", name: "陈浩", roleLabel: "项目经理", roleCode: "PROJECT_MANAGER", email: "pm@orbitplan.local", hasPersonalSpace: false,
    summary: "负责项目端到端交付：WBS 编排、成员分工、工时审批与客观周报。" },
  { key: "dev", name: "苏然", roleLabel: "研发工程师", roleCode: "MEMBER", email: "dev@orbitplan.local", hasPersonalSpace: false,
    summary: "一线项目成员：处理个人待办、关联企业任务并填报工时。" },
];

export const DEMO_ACCOUNTS: readonly DemoAccount[] = DEMO_ACCOUNT_SEEDS.map((seed) => ({
  ...seed,
  password: DEMO_PASSWORD,
  loginHref: `/login?demo=${seed.key}`,
}));

export function findDemoAccount(key: DemoAccountKey): DemoAccount {
  return DEMO_ACCOUNTS.find((account) => account.key === key) ?? DEMO_ACCOUNTS[0];
}

const DEMO_PARAM_ALIASES: Record<string, DemoAccountKey> = {
  "1": "owner",
  owner: "owner",
  pmo: "pmo",
  pm: "pm",
  dev: "dev",
};

/**
 * 解析登录页 ?demo= 查询参数：兼容旧参数 1（映射 owner）与 owner/pmo/pm/dev，
 * 大小写不敏感；空值或未知值返回 null。
 */
export function resolveDemoAccountParam(param: string | null): DemoAccount | null {
  if (!param) return null;
  const key = DEMO_PARAM_ALIASES[param.trim().toLowerCase()];
  if (!key) return null;
  return DEMO_ACCOUNTS.find((account) => account.key === key) ?? null;
}