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

/** 演示沙箱空间白名单（客户端安全，单一事实源）：重置与一键还原只作用于这两个 slug。 */
export const DEMO_WORKSPACE_SLUGS = ["demo-personal", "orbit-tech-demo"] as const;

export function isDemoWorkspaceSlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return (DEMO_WORKSPACE_SLUGS as readonly string[]).includes(slug);
}

const DEMO_ACCOUNT_SEEDS: ReadonlyArray<Omit<DemoAccount, "password" | "loginHref">> = [
  { key: "owner", name: "孙晓戈", roleLabel: "总经理", roleCode: "OWNER", email: "demo@orbitplan.local", hasPersonalSpace: true,
    summary: "聚焦经营结果与投资回报：拍板投不投、看清投多少、及时止损是否接着投（含个人 + 企业双空间）。" },
  { key: "pmo", name: "钟益昌", roleLabel: "PMO 总监", roleCode: "PMO", email: "pmo@orbitplan.local", hasPersonalSpace: false,
    summary: "向经营决策层汇报经营真相，对下守住立项、基线、变更、资源与审计五道红线。" },
  { key: "pm", name: "张博源", roleLabel: "项目经理", roleCode: "PROJECT_MANAGER", email: "pm@orbitplan.local", hasPersonalSpace: false,
    summary: "聚焦单项目高效交付：全屏 WBS 编排、模板导入、工时审批与客观周报。" },
  { key: "dev", name: "张乾", roleLabel: "研发工程师", roleCode: "MEMBER", email: "dev@orbitplan.local", hasPersonalSpace: false,
    summary: "一线项目成员：处理个人待办、联动企业任务并按周填报工时。" },
];

export const DEMO_ACCOUNTS: readonly DemoAccount[] = DEMO_ACCOUNT_SEEDS.map((seed) => ({
  ...seed,
  password: DEMO_PASSWORD,
  loginHref: `/login?demo=${seed.key}`,
}));

export function isDemoUserEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return DEMO_ACCOUNTS.some((account) => account.email.toLowerCase() === normalized);
}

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
