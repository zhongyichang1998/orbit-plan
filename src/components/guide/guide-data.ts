import type { DemoAccountKey } from "@/lib/demo-accounts";

export type GuideRoleId = "investor" | "pmo" | "pm";
export type GuideMatrixRoleKey = "owner" | "pmo" | "pm" | "member" | "viewer";
export type GuideMatrixCellValue = "allow" | "conditional" | "deny";

export interface GuideSection { id: string; label: string }
export interface GuideHeroHighlight { index: string; title: string; detail: string }
export interface GuideRoleValue { tag: string; text: string }
export interface GuideRoleStep { text: string; entry: string; href: string }

export interface GuideRole {
  id: GuideRoleId; tabLabel: string; title: string; subtitle: string;
  demoKey: DemoAccountKey; demoLead: string;
  painPoints: string[]; values: GuideRoleValue[]; steps: GuideRoleStep[];
}

export interface GuideMemberPoint { label: string; href: string }
export interface GuideMemberCard { title: string; summary: string; points: GuideMemberPoint[]; footnote: string }

export interface GuideLifecycleStep {
  step: number; title: string; owner: string; entry: string; href: string; guard: string; detail: string;
}

export interface GuideMatrixRole { key: GuideMatrixRoleKey; label: string; sub: string }

export interface GuideMatrixRow {
  action: string; hint: string; cells: Record<GuideMatrixRoleKey, GuideMatrixCellValue>;
}

export interface GuideFaqItem { question: string; answer: string }

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  { id: "roles", label: "角色指南" },
  { id: "lifecycle", label: "七步闭环" },
  { id: "demo", label: "演示体验" },
  { id: "matrix", label: "权限矩阵与问答" },
];

export const GUIDE_HERO_HIGHLIGHTS: readonly GuideHeroHighlight[] = [
  { index: "01", title: "投资决策视角", detail: "投不投 · 投多少 · 是否接着投" },
  { index: "02", title: "5 条治理红线", detail: "系统刚性执行，全程留痕可审计" },
  { index: "03", title: "全屏 WBS 与双口径 EVM", detail: "排期更快，成本真相提前看见" },
];

export const GUIDE_ROLES: readonly GuideRole[] = [
  {
    id: "investor",
    tabLabel: "投资人 / 经营决策层",
    title: "只管三件事：投不投、投多少、是否接着投",
    subtitle: "先看投资结果与回报，30 秒掌握组合真相与止损信号。",
    demoKey: "owner",
    demoLead: "张明 · 投资人 / 经营决策层（含个人 + 企业双空间）",
    painPoints: [
      "汇报一片绿灯，临近交付突然爆雷",
      "待批工时没入账，真实成本看不清",
      "批不批、停不停，缺少量化依据",
    ],
    values: [
      { tag: "投不投", text: "立项评分与预算汇总，待审需求一眼看清" },
      { tag: "投多少", text: "组合预算帽与双口径已投入，超帽即时预警" },
      { tag: "是否接着投", text: "高危熔断止损清单 + 反西瓜，防“外绿内红”报喜不报忧" },
    ],
    steps: [
      { text: "打开投资决策台，看双口径 CPI 与止损清单", entry: "投资决策台", href: "/dashboard" },
      { text: "在需求池打分审批待审需求，一键转立项", entry: "需求池与立项评审", href: "/portfolios?tab=demands" },
      { text: "核对组合预算帽占用与项目双口径已投入", entry: "投资组合与立项", href: "/portfolios" },
    ],
  },
  {
    id: "pmo",
    tabLabel: "PMO 总监",
    title: "向经营层汇报真相，对项目群守住红线",
    subtitle: "一个治理收件箱管完审批，五条系统红线全程留痕。",
    demoKey: "pmo",
    demoLead: "林悦 · PMO 总监",
    painPoints: [
      "制度挂墙上，立项基线随意绕过",
      "变更没留痕，范围一扩再扩",
      "收尾靠催办，审计靠翻旧账",
    ],
    values: [
      { tag: "治理收件箱", text: "一站审批待审需求、待批变更、待审工时与休假超载" },
      { tag: "五条红线", text: "立项、基线、变更、反西瓜、结项全程刚性留痕" },
      { tag: "视角切换", text: "一键切到投资决策视角，汇报口径与经营层对齐" },
    ],
    steps: [
      { text: "打开 PMO 治理中枢，清空待审需求、变更与工时", entry: "PMO 治理中枢", href: "/dashboard" },
      { text: "在需求池批准待审需求，指派项目经理并转立项", entry: "需求池与立项评审", href: "/portfolios?tab=demands" },
      { text: "到治理与审计检索红线留痕并导出审计日志", entry: "治理与审计", href: "/governance" },
    ],
  },
  {
    id: "pm",
    tabLabel: "项目经理 PM",
    title: "全屏编排计划，高效管住排期、工时与风险",
    subtitle: "全屏 WBS 专注排期，工时审批与客观周报一步到位。",
    demoKey: "pm",
    demoLead: "陈浩 · 项目经理",
    painPoints: [
      "排计划慢，反复调层级版本满天飞",
      "改一个日期，下游全靠手工顺延",
      "周报翻任务凑字，还和客观数据打架",
    ],
    values: [
      { tag: "全屏 WBS", text: "按 F 键全屏专注，模板导入与项目复制快速起步" },
      { tag: "专属降噪", text: "PM 专属导航与工作台，只聚焦本人负责的项目" },
      { tag: "客观周报", text: "一键生成客观周报草稿，工时超估自动预警" },
    ],
    steps: [
      { text: "打开 PM 工作台，聚焦本人项目的进度与风险", entry: "PM 工作台", href: "/dashboard" },
      { text: "进项目管理按 F 全屏编排 WBS，用模板起步", entry: "项目管理", href: "/projects" },
      { text: "提交并审批工时，再生成一份客观周报草稿", entry: "工时填报与审批", href: "/timesheets" },
    ],
  },
];

export const GUIDE_MEMBER_CARD: GuideMemberCard = {
  title: "执行成员与个人静谧空间",
  summary: "一线成员低摩擦处理个人事务，个人待办可轻关联企业 WBS 任务。",
  points: [
    { label: "今日待办", href: "/my-day" },
    { label: "收件箱", href: "/inbox" },
    { label: "周日程", href: "/schedule" },
    { label: "我的任务", href: "/my-tasks" },
  ],
  footnote: "企业空间成员在所属项目内可维护任务并填报工时。",
};

export const GUIDE_LIFECYCLE_STEPS: readonly GuideLifecycleStep[] = [
  { step: 1, title: "需求立项", owner: "需求发起人 / PMO", entry: "需求池与立项评审", href: "/portfolios?tab=demands",
    guard: "立项门禁", detail: "需求评审通过后一键转立项" },
  { step: 2, title: "WBS 规划与预算", owner: "项目经理 PM", entry: "WBS 树表", href: "/projects",
    guard: "里程碑不可挂子节点", detail: "模板导入或复制，行内补齐工期" },
  { step: 3, title: "基线冻结与启动", owner: "PM / PMO", entry: "保存计划基线", href: "/projects",
    guard: "重设须变更单或原因", detail: "冻结任务结构与预算基线后启动" },
  { step: 4, title: "成员报工与资源负载", owner: "项目成员 / PM", entry: "工时填报与审批", href: "/timesheets",
    guard: "规划中禁报工 · 严禁自审", detail: "仅进行中项目成员可报工并审批" },
  { step: 5, title: "双口径挣值与变更审批", owner: "PM / PMO", entry: "财务与 EVM", href: "/projects",
    guard: "已批影响字段锁", detail: "范围工期变化走变更单，PMO 批复" },
  { step: 6, title: "反西瓜周报", owner: "PM / PMO 复核", entry: "项目周报", href: "/projects",
    guard: "双口径拦截报喜不报忧", detail: "严重偏差选绿灯须填写解释" },
  { step: 7, title: "结项与终态落锁", owner: "PM 发起 / PMO 把关", entry: "治理与审计", href: "/governance",
    guard: "三项硬门禁 · 终态锁", detail: "三项门禁清零才可结项并落锁" },
];

export const GUIDE_MATRIX_ROLES: readonly GuideMatrixRole[] = [
  { key: "owner", label: "投资人 OWNER", sub: "空间最高权限" },
  { key: "pmo", label: "PMO", sub: "治理与基线" },
  { key: "pm", label: "项目经理 PM", sub: "所辖项目" },
  { key: "member", label: "成员 MEMBER", sub: "所属项目内协作" },
  { key: "viewer", label: "只读 VIEWER", sub: "仅浏览" },
];

export const GUIDE_MATRIX_ROWS: readonly GuideMatrixRow[] = [
  { action: "需求评审立项", hint: "提交草稿登录即可；发起评审、批准 / 驳回与一键转立项仅 PMO 及以上。",
    cells: { owner: "allow", pmo: "allow", pm: "deny", member: "deny", viewer: "deny" } },
  { action: "WBS 编排与模板导入", hint: "PMO 及以上可操作任意项目；PM 与成员限所辖项目；终态项目禁止改任务。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "首次保存基线", hint: "项目负责人、项目成员角色 PM 或 PMO 及以上；冻结任务结构与预算基线。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "重设 / 停用 / 删除生效基线", hint: "仅 PMO 及以上；企业空间须关联已批准变更单或填写重设原因。",
    cells: { owner: "allow", pmo: "allow", pm: "deny", member: "deny", viewer: "deny" } },
  { action: "变更单 PMO 批复", hint: "成员可提交；批准 / 驳回与已批影响字段仅 PMO 及以上；已提交或已批变更单禁删。",
    cells: { owner: "allow", pmo: "allow", pm: "deny", member: "deny", viewer: "deny" } },
  { action: "项目工时审批", hint: "项目负责人、项目 PM 与 PMO 及以上可批；严禁自审；跨期周已关账单元格冻结。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "deny", viewer: "deny" } },
  { action: "预算与费用录入", hint: "规划中由项目负责人或项目 PM 编制；非规划期调整仅 PMO 及以上；终态项目与关账期锁定。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "结项与重启审批", hint: "项目负责人、项目 PM 或 PMO 过三项硬门禁结项；重开与止损终止仅 PMO 及以上并填说明。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "审计日志与数据导出", hint: "常规数据集按 RBAC 导出本人相关数据；审计日志查看与导出仅 PMO 及以上。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "conditional" } },
];

export const GUIDE_MATRIX_CELL_LABELS: Record<GuideMatrixCellValue, string> = {
  allow: "可执行",
  conditional: "视条件",
  deny: "不可",
};

export const GUIDE_FAQ: readonly GuideFaqItem[] = [
  { question: "个人空间和企业空间有什么区别？数据会串吗？",
    answer: "不会串。个人空间与企业空间是两套独立数据，切换空间只看到当前空间。个人空间免除企业级立项门禁、成员隔离与变更审批；企业空间启用多租户隔离与 5 级角色权限。" },
  { question: "为什么规划中项目不能报工？终态项目为什么改不了？",
    answer: "只有进行中项目才允许填报工时，规划中尚未启动，避免筹备讨论混入成本。项目进入已完成、已归档或已终止后，任务与预算永久锁定；确需继续须由 PMO 及以上重启并填写说明。" },
  { question: "未审批工时会不会让成本失真？跨期周怎么关账？",
    answer: "不会。双口径 EVM 同时呈现已批与含待批成本，含待批 CPI 低于 0.75 立即触发高危熔断；财务关账按日冻结，跨期周只锁已关账单元格，未关账日期照常填报。" },
  { question: "现有项目计划怎么迁入？数据导出受什么限制？",
    answer: "在 WBS 树表可直接导入标准模板或复制同空间项目计划，也可经治理中心两阶段导入 CSV。导出遵循角色权限：审计日志仅 PMO 及以上可导，项目财务仅 PMO 及以上或项目负责人 / 项目 PM 可导。" },
  { question: "怎样一键把这份手册保存成 PDF 离线分发？",
    answer: "点击「导出 PDF」或按浏览器打印快捷键，目标选择「另存为 PDF」。打印时自动切换白底深字，隐藏导航与按钮，自动展开全部三类角色指南、权限矩阵与 5 条问答。" },
];
