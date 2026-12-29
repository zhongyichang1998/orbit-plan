import type { DemoAccountKey } from "@/lib/demo-accounts";

export type GuideRoleId = "boss" | "pmo" | "pm";
export type GuideMatrixRoleKey = "owner" | "pmo" | "pm" | "member" | "viewer";
export type GuideMatrixCellValue = "allow" | "conditional" | "deny";

export interface GuideLink { label: string; href: string; hint: string }
export interface GuideMechanism { tag: string; title: string; detail: string }
export interface GuideSection { id: string; label: string }
export interface GuideHeroHighlight { index: string; title: string; detail: string }

export interface GuideRole {
  id: GuideRoleId; tabLabel: string; title: string; subtitle: string;
  demoKey: DemoAccountKey; demoLead: string;
  painPoints: string[]; mustSee: GuideLink[]; mechanisms: GuideMechanism[]; steps: string[];
}

export interface GuideMemberCard { title: string; summary: string; points: GuideLink[]; footnote: string }

export interface GuideLifecycleStep {
  step: number; title: string; owner: string; entry: string; href: string; guard: string; detail: string;
}

export interface GuideMatrixRole { key: GuideMatrixRoleKey; label: string; sub: string }

export interface GuideMatrixRow {
  action: string; hint: string; cells: Record<GuideMatrixRoleKey, GuideMatrixCellValue>;
}

export interface GuideFaqItem { question: string; answer: string }

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  { id: "overview", label: "手册导读" },
  { id: "roles", label: "三类核心角色指南" },
  { id: "lifecycle", label: "七步全周期闭环" },
  { id: "matrix", label: "权限与治理红线矩阵" },
  { id: "demo", label: "演示账号体验" },
  { id: "faq", label: "高频问答 FAQ" },
];

export const GUIDE_HERO_HIGHLIGHTS: readonly GuideHeroHighlight[] = [
  { index: "01", title: "双口径挣值预警",
    detail: "已批口径与含待批工时风险口径并行呈现，含待批 CPI 低于 0.75 立即触发熔断预警。" },
  { index: "02", title: "5 条刚性治理红线",
    detail: "立项门禁、冻结基线、变更审批、反西瓜（防“外绿内红”报喜不报忧）周报、结项硬门禁，全部由系统强制执行并留痕。" },
  { index: "03", title: "7 步全周期闭环",
    detail: "从需求立项到终态财务落锁，每一步标明主责角色、真实系统入口与保护机制。" },
];

export const GUIDE_ROLES: readonly GuideRole[] = [
  {
    id: "boss",
    tabLabel: "老板 / 管理层",
    title: "只看三件事：钱花得值不值、项目会不会爆雷、该批的批不批",
    subtitle: "用企业驾驶舱与项目组合看板掌握真实进展，把「临近交付才爆雷」变成提前数周出现的预警信号。",
    demoKey: "owner",
    demoLead: "张明 · 老板 / 企业所有者（含个人 + 企业双空间）",
    painPoints: [
      "汇报口径不一：周报一片绿灯，临近交付却突然爆雷",
      "成本不透明：未审批工时与已发生费用混在一起，算不清真实成本",
      "决策缺抓手：项目该不该批、要不要止损，缺少统一量化依据",
      "跨项目看不清：组合里哪些健康、哪些失控，只能靠人肉汇总表格",
    ],
    mustSee: [
      { label: "企业驾驶舱", href: "/dashboard", hint: "组合健康度、待审工时、风险项目与关键指标总览" },
      { label: "项目组合看板（高管驾驶舱）", href: "/portfolios", hint: "组合 → 项目群 → 项目三级聚合与挣值四象限气泡图" },
      { label: "需求池与立项评审", href: "/portfolios?tab=demands", hint: "四维双轨打分，待评审需求一目了然，批准后可一键转立项" },
      { label: "财务与挣值（项目内）", href: "/projects", hint: "从项目列表进入任意项目 →「财务与 EVM」页签，查看 S 曲线与双口径指标" },
    ],
    mechanisms: [
      { tag: "双口径挣值", title: "已批口径 vs 含待批工时风险口径",
        detail: "除了已审批入账的实际成本，系统同步给出含待批工时口径的 CPI 与健康灯：未审批工时的预估成本也会计入，老板不用等审批入账就能提前看到真实成本压力。" },
      { tag: "高危熔断", title: "含待批 CPI 低于 0.75 即刻触发止损预警",
        detail: "当已批口径或含待批口径的 CPI 跌破 0.75，组合层止损预警（Kill Criteria）立即标红，并注明待批人工金额，督促管理层提前决策，而不是等结项才发现亏损。" },
      { tag: "反西瓜周报", title: "红灯项目不许无理由「报喜」",
        detail: "反西瓜（防“外绿内红”报喜不报忧）：客观挣值已是严重偏差时，周报整体健康灯要选绿色必须填写偏差解释；新建与编辑周报都按已批 + 含待批双口径拦截，粉饰进度过不了系统这道关。" },
    ],
    steps: [
      "用老板演示账号登录，打开「企业驾驶舱」，先看组合健康度与双口径 CPI 主卡",
      "进入「项目组合看板」，切到「需求池与立项评审」，对一条待评审需求执行「批准」并「转立项」",
      "从项目列表进入任意进行中项目，打开「财务与 EVM」页签，对比 CPI 与含待批 CPI",
      "打开任一项目「周报」页签，尝试把严重偏差周报的整体灯改成绿色，观察系统要求填写偏差解释",
      "回到组合看板，确认刚立项的项目已进入组合与项目群的实时聚合",
    ],
  },
  {
    id: "pmo",
    tabLabel: "PMO 总监",
    title: "守住 5 条系统级治理红线，让流程刚性而不靠人盯",
    subtitle: "从立项门禁到结项硬门禁，每条红线都由系统强制执行并写入审计日志，治理有据可查。",
    demoKey: "pmo",
    demoLead: "林悦 · PMO总监",
    painPoints: [
      "制度挂在墙上：立项绕过、计划随意改、生效基线说重设就重设",
      "变更没留痕：范围一扩再扩，工期和预算却没人签字确认",
      "收尾靠催办：任务没完、核心交付物没验收、重大风险还开着就要结项",
      "审计靠翻箱倒柜：谁在什么时候改了基线、批了变更，拿不出完整记录",
    ],
    mustSee: [
      { label: "需求池与立项评审", href: "/portfolios?tab=demands", hint: "发起评审、批准 / 驳回立项、指派项目经理一键转立项" },
      { label: "项目 WBS 与计划基线", href: "/projects", hint: "进入项目 →「WBS 树表」，保存首次生效基线，查看基线延期与漂移提示" },
      { label: "RAID 台账（变更单）", href: "/projects", hint: "进入项目 →「RAID 台账」，审批变更单并锁定已批准的影响字段" },
      { label: "周报", href: "/projects", hint: "进入项目 →「周报」页签，复核双口径反西瓜校验与成本快照" },
      { label: "治理中心（审计与导出）", href: "/governance", hint: "审计日志检索与导出、导入导出中心、通知与上线体检" },
      { label: "空间设置", href: "/settings", hint: "立项需求门禁、财务关账日、成员与角色权限管理" },
    ],
    mechanisms: [
      { tag: "红线 ① 立项与状态机", title: "立项需求门禁 + 显式项目状态机",
        detail: "开启立项需求门禁后，未关联已批准需求的项目不能被普通角色切为「进行中」；项目状态只能按状态矩阵流转，禁止越级归档或结项；取消或归档后重启仅 PMO 及以上可执行，并必须填写「重启说明」全程留痕。" },
      { tag: "红线 ② 冻结基线", title: "冻结任务结构（含叶子节点漂移检测）与冻结预算基线",
        detail: "保存基线时同步固化每个任务的叶子判定与预算基线（BAC）作为后续挣值基准；重设、停用或删除生效基线仅 PMO 及以上可执行，企业空间还必须关联一张已批准变更单或填写不少于 5 个字的重设原因。" },
      { tag: "红线 ③ 变更审批链", title: "变更单四段审批与已批影响字段锁",
        detail: "变更单严格按「草稿 → 待审批 → 已批准 / 已驳回 → 已实施」流转；已批准或已实施变更单的影响字段，以及审批意见，仅 PMO 及以上可修改，越权写入一律拒绝并记入审计。" },
      { tag: "红线 ④ 反西瓜周报", title: "新建与编辑双口径拦截",
        detail: "无论新建还是编辑周报，客观挣值在已批口径或含待批口径下为严重偏差时，将整体健康灯设为绿色必须填写偏差解释；周报快照固化已批 / 待批人工成本、含待批 CPI 与缺估算叶子数，事后无法偷换口径。" },
      { tag: "红线 ⑤ 结项与审计", title: "结项三项硬门禁 + 终态财务落锁 + 审计导出",
        detail: "企业空间项目转为「已完成」前必须通过三项检查：无未完成叶子任务、里程碑关联交付物全部验收通过、无未关闭的严重级 RAID；终态项目预算永久锁定，全部治理动作写入审计日志，可在治理中心检索并导出。" },
    ],
    steps: [
      "用 PMO 演示账号登录，进入「需求池与立项评审」，将一条待评审需求转为「评审中」并批准",
      "打开任意进行中项目的「WBS 树表」，尝试重设生效基线，确认必须关联已批准变更单或填写重设原因",
      "在「RAID 台账」新建一张变更单并提交，再以 PMO 身份批准，观察审批意见与已批影响字段锁定",
      "打开「周报」页签，尝试把严重偏差周报改为绿色且不填原因，确认被系统拦截",
      "对一个仍有未完成叶子任务的项目执行结项，查看阻塞清单；最后到「治理中心」检索本次操作的审计日志",
    ],
  },
  {
    id: "pm",
    tabLabel: "项目经理 PM",
    title: "5 大提效工作流，把计划排得清、工时收得齐、周报写得快",
    subtitle: "从 WBS 编排到客观周报草稿，把重复劳动交给系统，把专业判断留给项目经理。",
    demoKey: "pm",
    demoLead: "陈浩 · 项目经理",
    painPoints: [
      "排计划慢：从零拆 WBS、反复调层级，表格版本满天飞",
      "进度不联动：改一个任务日期，下游任务和里程碑全靠手工顺延",
      "工时收不齐：谁在哪个项目花了多少时间、该由谁审批，口径混乱",
      "周报编得累：翻任务、抄进度、凑文字，还常和客观数据对不上",
    ],
    mustSee: [
      { label: "项目管理列表", href: "/projects", hint: "负责或参与的项目，查看状态、健康灯与基线延期徽标" },
      { label: "项目 WBS 树表", href: "/projects", hint: "导入模板 / 复制现有项目计划，行内调整层级与编辑负责人、日期、工时" },
      { label: "看板视图与甘特图", href: "/projects", hint: "三视图联动，甘特图展示关键路径、今日线与基线对比" },
      { label: "工时填报与审批", href: "/timesheets", hint: "仅进行中项目可报工，项目负责人 / 项目 PM 统一审批" },
      { label: "资源负载", href: "/resources", hint: "成员产能档案、三级负载热力图与未来 12 周余量预测" },
      { label: "项目周报", href: "/projects", hint: "一键生成客观草稿，自动带入真实任务与成本快照" },
    ],
    mechanisms: [
      { tag: "工作流 ① WBS 编排", title: "易趋式 WBS 编排",
        detail: "支持导入标准模板（空白 / 敏捷 / 瀑布）或复制同空间现有项目计划；节点行内缩进、升级、上移、下移调整层级；行内编辑负责人、起止日期与工时，未填写时显示「待估算」；连续修改按任务串行乐观更新，互不覆盖；里程碑不允许挂子节点，避免误挂。" },
      { tag: "工作流 ② 三视图联动", title: "WBS / 看板 / 甘特图实时联动 + 基线徽标",
        detail: "同一份任务数据在 WBS 树表、看板与甘特图三视图联动；激活计划基线后，列表与甘特图会显示基线延期、进度落后徽标与结构漂移提示，偏差一眼可见。" },
      { tag: "工作流 ③ 工时治理", title: "仅进行中项目可报工，仅项目成员可填报",
        detail: "企业空间处于「规划中」的项目禁止报工，非项目成员无法填报；审批权统一交给项目负责人、项目成员角色为 PM 的人以及 PMO 及以上，且任何人不能审批自己的工时，避免既当运动员又当裁判。" },
      { tag: "工作流 ④ 客观周报", title: "一键生成客观周报草稿",
        detail: "在周报页签点击「自动生成客观草稿」，系统自动提取周期内真实完成的任务、进度与成本快照，生成有数据支撑的周报初稿，项目经理只需补充判断与下一步计划。" },
      { tag: "工作流 ⑤ 偏差预警与待办直达", title: "任务工时偏差软预警 + 个人待办关联 WBS 任务",
        detail: "更新任务进度、状态或估算工时时，若与已登记工时出现偏差会即时弹出非阻塞预警；个人待办可关联同空间的企业 WBS 任务，点击即可跳转到 WBS 树表并定位到具体任务行。" },
    ],
    steps: [
      "用项目经理演示账号登录，进入自己负责的项目「WBS 树表」，点击「导入模板」，选择标准模板或从已有项目复制计划",
      "在任务行内试试缩进、升级、上移、下移，修改一个任务的负责人与日期，观察父节点日期自动汇总",
      "切换到「看板视图」拖动一张任务卡，再切到「甘特图」确认同一任务日期已同步",
      "打开「工时填报与审批」，提交一条属于自己项目的工时，再切到审批视角确认不能审批本人工时",
      "进入「周报」页签点击「自动生成客观草稿」，保存一份有真实数据支撑的周报",
    ],
  },
];

export const GUIDE_MEMBER_CARD: GuideMemberCard = {
  title: "一线成员与个人静谧空间",
  summary: "企业推行的最大阻力往往在一线：填报太麻烦、个人待办和项目任务两张皮。星轨用「个人静谧空间 + 企业任务轻关联」把两者接起来，让成员低摩擦处理个人事务，企业侧也能看到真实任务进展。",
  points: [
    { label: "今日待办", href: "/my-day", hint: "回车极速收集今日待办，聚焦当下最重要的事" },
    { label: "收件箱", href: "/inbox", hint: "按优先级、标签与完成状态筛选，统一管理所有待办" },
    { label: "周日程", href: "/schedule", hint: "按周查看个人待办与被指派的企业项目任务" },
    { label: "我的任务", href: "/my-tasks", hint: "跨项目汇总指派给我的 WBS 任务" },
  ],
  footnote: "个人待办可关联同空间的企业 WBS 任务，点击直接跳转到项目 WBS 并定位到该任务；企业空间成员在所属项目内可维护任务与填报工时。",
};

export const GUIDE_LIFECYCLE_STEPS: readonly GuideLifecycleStep[] = [
  { step: 1, title: "需求立项", owner: "需求发起人 / PMO", entry: "需求池与立项评审", href: "/portfolios?tab=demands",
    guard: "立项需求门禁 · 四维双轨打分",
    detail: "成员可提交需求草稿；PMO 发起评审、批准后指派项目经理，一键转化为正式项目并继承组合 / 项目群归属。" },
  { step: 2, title: "WBS 规划与预算", owner: "项目经理 PM", entry: "WBS 树表 / 财务与 EVM", href: "/projects",
    guard: "里程碑不可挂子节点 · 模板 / 跨项目复制",
    detail: "用模板或复制现有项目搭建 WBS，行内补齐负责人、日期与工时；同步编制预算科目，未填工时的叶子节点显示「待估算」。" },
  { step: 3, title: "基线冻结与启动", owner: "项目经理 PM（重设仅 PMO+）", entry: "WBS 树表 · 保存基线", href: "/projects",
    guard: "冻结任务结构与预算基线 · 重设须变更单或原因",
    detail: "保存首次生效基线，冻结叶子结构与预算基线作为挣值基准；项目由「规划中」切为「进行中」，启用立项门禁时须关联已批准需求。" },
  { step: 4, title: "成员报工与资源负载", owner: "项目成员 / 项目负责人或项目 PM", entry: "工时填报与审批 / 资源负载", href: "/timesheets",
    guard: "规划中禁报工 · 非成员禁填报 · 严禁自审",
    detail: "仅进行中项目且仅项目成员可填报工时；项目负责人、项目 PM 与 PMO 统一审批并禁止自审；在资源页查看成员负载热力图与 12 周余量。" },
  { step: 5, title: "双口径挣值与变更审批", owner: "项目经理 PM / PMO", entry: "财务与 EVM / RAID 台账", href: "/projects",
    guard: "变更审批链 · 已批影响字段锁 · 预算绑定已批变更",
    detail: "实时查看已批与含待批口径的 CPI / SPI 与 S 曲线；范围或工期变化走变更单：草稿 → 待审批 → 已批准 / 已驳回 → 已实施，仅 PMO 及以上可批复。" },
  { step: 6, title: "反西瓜周报", owner: "项目经理 PM / PMO 复核", entry: "项目周报", href: "/projects",
    guard: "双口径反西瓜 · 成本与估算快照固化",
    detail: "一键生成客观草稿或手工提交周报；客观挣值为严重偏差时，整体健康灯选绿必须填写偏差解释，新建与编辑均按双口径校验。" },
  { step: 7, title: "三项硬门禁结项与终态落锁", owner: "项目经理 PM 发起 / PMO 把关", entry: "项目状态 / 治理中心审计", href: "/governance",
    guard: "未完成叶子 · 未验收里程碑交付物 · 未闭环严重 RAID",
    detail: "结项前系统自动检查三项阻塞清单，全部清零才能转为「已完成」；终态项目预算与费用永久落锁，重启须 PMO 及以上并填写「重启说明」，全过程写入审计日志并可导出。" },
];

export const GUIDE_MATRIX_ROLES: readonly GuideMatrixRole[] = [
  { key: "owner", label: "老板 / OWNER", sub: "空间最高权限" },
  { key: "pmo", label: "PMO", sub: "治理与基线" },
  { key: "pm", label: "项目经理 PM", sub: "所辖项目" },
  { key: "member", label: "成员 MEMBER", sub: "所属项目内协作" },
  { key: "viewer", label: "只读 VIEWER", sub: "仅浏览" },
];

export const GUIDE_MATRIX_ROWS: readonly GuideMatrixRow[] = [
  { action: "需求评审立项", hint: "提交需求草稿登录即可；发起评审、批准 / 驳回与一键转立项仅 PMO 及以上。",
    cells: { owner: "allow", pmo: "allow", pm: "deny", member: "deny", viewer: "deny" } },
  { action: "WBS 编排与模板导入", hint: "PMO 及以上可操作任意项目；项目经理与成员须为该项目负责人或项目成员，且仅限所属项目；只读角色不可。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "首次保存基线", hint: "须为该项目负责人、被设为项目成员角色 PM，或 PMO 及以上；只读角色不可。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "重设 / 停用 / 删除生效基线", hint: "仅 PMO 及以上可执行，企业空间须关联已批准变更单或填写重设原因。",
    cells: { owner: "allow", pmo: "allow", pm: "deny", member: "deny", viewer: "deny" } },
  { action: "变更单 PMO 批复", hint: "成员可提交变更单；批准 / 驳回、审批意见与已批影响字段仅 PMO 及以上可操作。",
    cells: { owner: "allow", pmo: "allow", pm: "deny", member: "deny", viewer: "deny" } },
  { action: "项目工时审批", hint: "具备审批权限的项目负责人、项目成员角色 PM 与 PMO 及以上；须为所辖项目且严禁审批本人工时，普通成员不可审批。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "deny", viewer: "deny" } },
  { action: "预算与费用录入", hint: "规划中项目由项目负责人或项目 PM 编制预算并录入费用；非规划期调整预算须 PMO 及以上；终态项目与关账期一律锁定。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "结项与重启审批", hint: "结项由项目负责人、项目成员角色 PM 或 PMO 发起并通过三项硬门禁；已完成重开与止损终止仅 PMO 及以上，并须填写「重启说明」。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "deny" } },
  { action: "审计日志与数据导出", hint: "常规业务数据集登录后即可导出（非审批人仅导出本人相关数据）；审计日志查看与「审计日志」数据集导出仅 PMO 及以上；WBS 导入需成员及以上。",
    cells: { owner: "allow", pmo: "allow", pm: "conditional", member: "conditional", viewer: "conditional" } },
];

export const GUIDE_MATRIX_CELL_LABELS: Record<GuideMatrixCellValue, string> = {
  allow: "可执行",
  conditional: "视条件",
  deny: "不可",
};

export const GUIDE_FAQ: readonly GuideFaqItem[] = [
  { question: "个人空间和企业空间有什么区别？数据会串吗？",
    answer: "不会串。个人空间与企业空间是两套独立数据，切换空间后只看到当前空间的项目、任务与报表。个人空间免除企业级立项门禁、项目成员隔离、变更审批与基线重设锁定，适合轻量自用；企业空间启用多租户隔离与 6 级角色权限，所有记录严格按企业空间隔离。" },
  { question: "为什么「规划中」项目不能报工？终态项目为什么不能改财务？",
    answer: "企业空间里只有正式启动（进行中）的项目才允许填报与审批工时，规划中项目尚未获批启动，避免把筹备讨论误记成项目成本。项目进入已完成、已归档或已终止等终态后，预算永久锁定、费用不可再录（企业空间），防止事后改数；确需继续投入，须由 PMO 及以上重开项目并说明理由。" },
  { question: "一线还没审批的工时，会不会让老板看错成本？",
    answer: "不会。系统采用双口径挣值：已批口径只统计已审批入账的工时与费用；含待批口径会把待审批工时的预估成本一并计入，并给出含待批 CPI、含待批偏差以及在待批人工成本中的占比。含待批 CPI 低于 0.75 会立即触发止损熔断预警，周报也按双口径拦截报喜不报忧。" },
  { question: "现有项目计划怎么快速迁入？能导出成 Excel 吗？",
    answer: "可以。在项目「WBS 树表」点击「导入模板」，既可导入内置的空白 / 敏捷 / 瀑布标准模板，也可直接复制同空间已有项目的 WBS 结构；也可在「治理中心 → 导入导出中心」先下载 WBS 模板，填写后按「预览校验 → 确认导入」两阶段导入 CSV。导出支持 10 类数据集，覆盖项目包、组合包等 CSV 与多工作表 Excel 文件。" },
  { question: "怎样一键把这份手册保存成 PDF 离线分发？",
    answer: "直接点击页面顶部「导出 PDF」按钮（或按浏览器打印快捷键），在打印对话框中目标选择「另存为 PDF」。打印样式会自动切换为白底深字，隐藏导航与按钮，自动展开全部三个角色指南与全部问答，并避免卡片跨页截断，导出即可直接分发给管理层传阅。" },
];