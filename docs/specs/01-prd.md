# OrbitPlan 单页 PRD（v1.4 交付基线 + v1.5 规划）

> 基线提交：`cd05aa3`（PR #10–#43 已合入 `main`，QA Phase B 签核 **GO**，v1.4 自动化验证 `55` 文件 / `513` 单测全绿，`6` 个 E2E spec / `22` 用例）  
> 品牌与生产环境：**向晓科技（Xiangxiao Tech）· 星轨 OrbitPlan** · 官网与工作台：https://www.orbitplan.live （Vercel `sin1` + Neon PostgreSQL `aws-ap-southeast-1`，12/12 迁移已同步，生产 `CRON_SECRET` 已生效；旧版 `/guide` 暂通过 `SITE_CONFIG.showPublicGuide = false` 重定向至 `/#resources`，待推广期重开新版手册）  
> 文档定位：产品唯一事实源（SSOT），区分 **已上线基线（✅）** 与 **v1.5 规划候选（⏸️）**。

---

## 1. 产品定位与目标用户

**星轨 · OrbitPlan** 是向晓科技打造的面向 **个人日常管理 + 企业级项目管理（PM）+ 企业级项目组合管理（PPM）** 的一体化管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM。

### 1.1 目标角色与权限模型
采用 **空间级 6 级 RBAC**（`src/lib/permissions.ts`）叠加 **项目级成员角色**（`ProjectMember.role = PM | MEMBER`）的双层授权：

| 空间角色 | 等级值 | 关键权限边界 |
| :--- | :---: | :--- |
| `VIEWER` | 10 | 只读浏览所属工作空间内项目与报表 |
| `MEMBER` | 20 | 仅可在 `PERSONAL` 空间或已加入 `ProjectMember` 的项目内编辑任务、提交本人参与项目的工时与需求草稿（不可审批工时，即使被设为项目 owner；不可解绑/删关联任务交付物） |
| `PROJECT_MANAGER` | 30 | 可创建项目（受 `enforceDemandIntake` 约束）、管理自己负责或任 `PM` 的项目、审批所辖项目（含 `ProjectMember.role = PM`）分片工时、导出本人负责项目的财务与工时分片 |
| `PMO` | 40 | 组合/项目群/立项评审与转换、变更单批准/驳回、基线重设/停用/删除、预算锁解锁、止损终止（`CANCELLED`）、已完成重开（`COMPLETED → ACTIVE`）、删除空壳项目、冲红重开工时、资源确认、审计日志与敏感数据集导出、节假日/请假管理、AI 经营/治理简报 |
| `ADMIN` | 50 | 工作空间设置（含立项门禁、财务关账日）、成员管理（不可动 `OWNER`）、Webhook 管理、工时冲红重开、删除空壳项目、AI 经营/治理简报 |
| `OWNER` | 60 | 空间最高权限，唯一可授/撤/移除 `OWNER`（且禁止移除或降级空间最后一名 `OWNER`）；演示沙箱白名单空间唯一可执行手动一键重置 |

> **企业三层治理心智映射（v1.3 / v1.4 固化）**：  
> **总经理 / 投资人（`OWNER` / `ADMIN`，演示：孙晓戈）** 只管三件事：*投不投、投多少、是否接着投* → **PMO 总监（`PMO`，演示：钟益昌）** 对上汇报经营真相，对下守住五条系统红线 → **项目经理（`PROJECT_MANAGER`，演示：张博源）** 聚焦单项目全屏 WBS 编排、工时审批与客观周报（研发工程师演示：张乾）。  
> 个人空间（`PERSONAL`）免除企业级立项门禁、项目成员隔离、变更审批人与基线重设锁定，保障个人轻量化使用体验。

---

## 2. 功能模块全景矩阵（v1.4 已上线 ✅ vs v1.5 规划候选 ⏸️）

| 模块 | 已实现基线能力（v1.1 ~ v1.4 已交付 ✅） | v1.5 规划候选（⏸️） |
| :--- | :--- | :--- |
| **M1 认证、官网品牌、双空间与演示沙箱** | • **`v1.4-1`（PR #39）**：向晓科技苹果风官网 `/`（匿名 0 查库、登录不强跳并统一展示「进入工作台」、瓷白/曜石双主题、3 视角交互预览、桌面端下载占位预留、`zhongyichang98@gmail.com`）、全量演示人名换代（孙晓戈 / 钟益昌 / 张博源 / 张乾）、隐藏旧 `/guide`（`SITE_CONFIG.showPublicGuide = false` → `/#resources`）<br/>• **`v1.4-2`（PR #40）**：共享幂等播种引擎 `demo-seed-core.ts` + 演示沙箱白名单每日 03:00 自动重置 Cron（`/api/v1/cron/reset-demo`，生产 `CRON_SECRET` 已生效返回 `401`）+ 设置页 `OWNER` 一键重置（含解除 `financialClosedThrough` 与账号状态复位、保留登录态、限流 2 次/5m）<br/>• `scryptSync` + `Session`（SHA-256 `tokenHash` + 30 天 TTL）、**`GAP-09`** 认证共享限流 `RateLimitBucket`、**`v1.2-0`** `sin1` + `React.cache()` 去重 + 骨架屏、**`GAP-03`** 改密/资料/多端会话吊销 | • 推广期重开新版图文产品手册（`SITE_CONFIG.showPublicGuide = true`）<br/>• macOS / Windows 桌面安装包上线挂载<br/>• 公开页动态语言切换 |
| **M2 个人工作台、角色化导航与 AI 经营简报** | • **`v1.4-3b`（PR #42）**：企业驾驶舱顶部新增 **`AI 经营简报`** / **`AI 治理简报`** 抽屉（仅 `ENTERPRISE` + `canManagePortfolio` 可见与调用；服务端实时聚合并复用 `summarizeInvestorDecisions` / `summarizePmoRedlines` / `computeCapacityHeatmap`；固定三段决策/治理结构、实时事实锚点、双引擎透明降级与 **一键复制 Markdown**）<br/>• **`v1.3.1`（PR #38）**：投资人决策三止损清单与组合驾驶舱统一以 `needsKillReview` 为单源，并支持 `/portfolios?filter=kill` 聚焦视图<br/>• **`v1.3-3`（PR #34）**：6 级角色分组降噪侧边栏（含实时待办角标）与 4 套差异化驾驶舱视角<br/>• **`v1.3-1a` / `v1.3-2`**：`/dashboard` 排除终态并叠加日历、`/my-tasks?taskId=`、`formatUtcDateKey` 根治负时区与 `#418`、**`GAP-08`** `linkedTaskId` 与 **`GAP-06`** `CommandPalette` | • AI 简报支持事实数字/编号白名单二次校验<br/>• 超大空间待办关联任务下拉按关键词异步检索<br/>• 角色分组标题并入 `next-intl` |
| **M3 项目执行、WBS、浮层加固与 AI 拆解** | • **`v1.4-3a`（PR #41）**：OpenAI 兼容双引擎 AI 客户端（`src/lib/ai/client.ts`，默认 DeepSeek 端点，无 Key/超时/校验失败无感降级规则引擎）+ **AI 自然语言生成 WBS**（零落库预览 `ai/wbs-draft` + `apply-template` `mode: "custom"` 严格校验落库；WBS 工具栏与全屏顶栏双入口，节点上限与里程碑不变量完全对齐）<br/>• **`v1.3.1`（PR #37）**：`ClientPortal` 包裹 `Dialog`/`Drawer`/`CommandPalette`/全屏层，消除 `backdrop-blur` 与入场动画包含块错位；全屏 `F` 键限计划页签且弹窗开启时屏蔽防误触；`WorkspaceSwitcher` 改 `pointerdown + Escape`<br/>• **`v1.3-1a` / `v1.3-1b` / `v1.3-2`**：CPM 纯逻辑 `ES=0`、`ON_HOLD` 恢复顺延项目 `endDate`、终态项目写锁、模板/复制导入与串行乐观 PATCH、可空估算与软预警 | • **P1-6**：任务 `BLOCKED` 状态、逾期自动扫描通知（`TASK_OVERDUE`）、`startedAt/completedAt` 实际周期偏差<br/>• **P1-7**：项目章程与项目「概览」页签<br/>• **`AUDIT-P2-03`**：项目工作区 `en-US` 全面 i18n |
| **M4 企业项目治理与零幻觉 AI 周报** | • **`v1.4-3b`（PR #42）**：**零幻觉 AI 项目周报润色草稿**（保留「快速客观草稿」并新增 `AI 智能润色草稿`，服务端实时聚合 EVM/基线/RAID 事实，反西瓜单调钳制严禁大模型洗绿，长度硬截断与发布 Schema 对齐，零写库）<br/>• **`v1.3-1b`（PR #32）**：直改 `ragStatus=GREEN` 反西瓜门禁、防 `MEMBER` 解绑/删交付物、禁删已提交/已批/已实施/已引用 `CHANGE`、终态写锁<br/>• **`v1.2-4` / `v1.2-5a` / `v1.2-5b`**：基线冻结预算/`isLeaf`、`CHANGE` 四段审批与影响字段锁、双口径反西瓜周报 | • AI 周报补充「关注点（`focusNote`）」UI 输入口与就地事实锚点条；RAID 超 8 条真实 `count` 独立查询<br/>• **P1-4 / P1-5**：周报两段审阅、风险敞口矩阵、`RISK→ISSUE` 转化、交付物防自批 |
| **M5 资源池与分片工时** | • **`v1.3-1a` / `v1.3-2`（PR #31/#33）**：统一 `computeUtilizationPct`（整周休假零产能有排期一致判 `999%` / 「休假冲突」）；工时财务关账锁统一按明细行 `workDate`（冻结行原样回传、开放日期可编辑保存）<br/>• **`v1.2-1`（PR #23）**：企业 `PLANNING` 项目禁报工、非成员 `403`、统一 `ProjectMember(role=PM)` 审批与严禁自审、费率快照冻结与冲红重开 | • **P1-2**：暂停/恢复同步顺延基线与资源分配、周 EVM 快照 Cron 定时固化<br/>• **P1-3**：资源冲突检测纳入 WBS 叶子任务需求与超载特批理由 |
| **M6 PPM 组合、需求立项与财务 EVM** | • **`v1.3.1`（PR #38）**：`ProjectFinancialSummaryDTO.hasActiveBaseline` 修复基线缺口误报；周 EVM 自动快照纯 UTC ISO 周键 + `pg_advisory_xact_lock` 去重（已清理线上 11 条历史重复快照）<br/>• **`v1.3-1a`（PR #31）**：`autoLaborCosting = false` 不双计；`PV`/`EV` 同取实时 `BAC`（`pvBacSource = "LIVE_BAC"`）保留只读基线对照；`EV = 0 ∧ AC > 0` 取 `EAC = AC + BAC`<br/>• **`v1.2-1` / `v1.2-4` / `v1.2-5a`**：三级防双计实时聚合、双口径止损预警、预算帽特批门禁 | • **P1-1**：组合层拆分「在管组合」与「含已终止项目财务全口径」<br/>• **P2-1 / P2-2**：需求转立项多预算科目拆分 |
| **M7 治理审计、导入导出与生态集成** | • **`v1.3-1b`（PR #32）**：`/api/v1/exports` 企业空间全数据集 RBAC 收紧（防侧信道总工时 + `CAPEX`/`OPEX` 拆行）<br/>• 补齐 `DELIVERABLE_UPDATED`、`DELIVERABLE_DELETED`、`RAID_DELETED`、`BASELINE_*`、`CHANGE_*` 中文审计标签<br/>• RFC 4180 CSV + 10 类 `.xls` 多表导出、WBS CSV 两阶段导入、站内通知抽屉、HMAC-SHA256 Webhook（SSRF 防护、Dry-Run）、`(app)` 双语 284 键对称 | • **P2-9**：项目收尾证据包（`closure-pack`）与基线对比导出<br/>• **P2-10**：`projects`/`wbs`/`raid` 导出可见性分级与分页 |

---

## 3. Backlog 总表（`GAP-01 ~ GAP-10` — 全部清零）

| 编号 | 优先级 | 问题描述 | 验收编号 | 交付状态 / PR |
| :--- | :---: | :--- | :--- | :--- |
| **`GAP-01`** | **P0** | 周报编辑绕过反西瓜校验且缺 `AuditLog` | `AC-25` | ✅ 已交付（PR #12, #15, #16, #28） |
| **`GAP-02`** | **P0** | 手工费用未校验 `financialClosedThrough` 关账锁 | `AC-35`, `AC-42` | ✅ 已交付（PR #12, #15） |
| **`GAP-03`** | **P0** | 缺失自助改密、资料/语言修改与多端会话吊销 | `AC-05`, `AC-06` | ✅ 已交付（PR #12, #15, #16） |
| **`GAP-04`** | **P1** | `CostEntry` 缺少 `PATCH` 编辑接口与弹窗 | `AC-43` | ✅ 已交付（PR #12, #16） |
| **`GAP-05`** | **P1** | 重激活项目未触发 `budgetCap` 校验 | `AC-40` | ✅ 已交付（PR #12, #15） |
| **`GAP-06`** | **P1** | 缺乏后端真实跨模块搜索 API（`/api/v1/search`） | `AC-49` | ✅ 已交付（PR #12, #16） |
| **`GAP-07`** | **P2** | `next-intl` 未接通用户级动态切换 | `AC-50` | ✅ 已交付（PR #16, #19） |
| **`GAP-08`** | **P2** | `PersonalTodo` 与 `WbsTask` 缺乏轻量引用联动 | `AC-55` | ✅ 已交付（PR #25，迁移 #11） |
| **`GAP-09`** | **P2** | 单机内存限流器在多实例 Serverless 环境不共享计数 | `AC-55` | ✅ 已交付（PR #25，迁移 #11） |
| **`GAP-10`** | **P1** | 超大组件/路由拆分、API 门禁与 Playwright E2E 补齐 | `AC-01 ~ AC-50` | ✅ 已交付（PR #13, #14, #17, #18） |

### 3.1 资深 PM 深度评审收敛台账

| 评审编号 | 主题 | 状态 |
| :--- | :--- | :--- |
| **`P0-1 ~ P0-5`** | 状态机与结项门禁、双口径 EVM 与反西瓜、冻结基线与 `CHANGE` 审批、`PLANNING`/终态财务锁与禁删、统一 `PM` 工时审批 | ✅ 已交付（PR #23, #26–#28） |
| **`P1-8` / `P2-3`** | `BaselineTaskSnapshot.isLeaf` 漂移检测、`WbsTask.estimatedHours` 默认留空 | ✅ 已交付（PR #26–#28） |
| **`P1-1 ~ P1-7`** | 组合全口径财务、暂停顺延资源/基线与 Cron 快照、资源需求冲突、周报两段审阅、风险敞口与交付物防自批、任务阻塞/逾期扫描、项目章程与概览页签 | ⏸️ v1.5 候选 |

### 3.2 深度自检报告与专家实测闭环台账（v1.3）

| 来源 / 编号 | 核心问题概要 | 对应 AC | 交付状态 / PR |
| :--- | :--- | :--- | :--- |
| **`AUDIT-P0-01`** | `autoLaborCosting = false` 失效导致人力成本双计 | `AC-63` | ✅ 已清零（PR #31） |
| **`AUDIT-P0-02`** | `PV`/`EV` 混用 `baselineBac`/`bac` 导致 `SPI` 发散至 `3.90` | `AC-63` | ✅ 已清零（PR #31, #33） |
| **`AUDIT-P0-03`** | 跨月/跨年关账锁 `quick-log` 与 `PUT`/`SUBMIT` 口径矛盾死锁 | `AC-64` | ✅ 已清零（PR #31, #33） |
| **`AUDIT-P1-01`** | 零进度已支出项目 `EAC=BAC / VAC=0` 掩盖穿仓 | `AC-63` | ✅ 已清零（PR #31） |
| **`AUDIT-P1-02`** | `PATCH /projects/[id]` 直改 `GREEN` 绕过反西瓜门禁 | `AC-66` | ✅ 已清零（PR #32, #33） |
| **`AUDIT-P1-03`** | `MEMBER` 解绑/删交付物绕过里程碑完成门禁 | `AC-67` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-04`** | 负责人可无审计删除已批且挂预算的 `CHANGE` 变更单 | `AC-67` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-05`** | `COMPLETED` 终态项目锁费用不锁任务导致进度归零 | `AC-67` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-06`** | 超预算帽重激活 `CANCELLED` 项目缺少特批理由弹窗 | `AC-66` | ✅ 已清零（PR #33） |
| **`AUDIT-P1-07`** | 休假周热力图 `0%` vs 冲突 `999%`；看板未滤终态项目 | `AC-65` | ✅ 已清零（PR #31, #33） |
| **`AUDIT-P1-08`** | `/api/v1/exports` 多数据集缺 RBAC、周总工时侧信道、CAPEX 标 OPEX | `AC-68` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-09`** | 客户端 14 处 UTC 日期受负时区影响回退减 1 天及 React `#418` | `AC-70` | ✅ 已清零（PR #33） |
| **`AUDIT-P1-10`** | CPM 末尾无依赖短任务误标关键路径；暂停恢复不顺延项目 `endDate` | `AC-65` | ✅ 已清零（PR #31） |
| **`AUDIT-P2-01 / 02`** | 财务 Tab 保存属性不自动刷新；`/my-tasks` 缺 `?taskId=` | `AC-69` | ✅ 已清零（PR #33） |
| **`AUDIT-P2-03`** | 项目工作区内页 `en-US` 全面国际化 | — | ⏸️ v1.5 规划候选 |
| **专家意见 1–3 & 体验反馈** | WBS 全屏专注模式；投资人「投不投/投多少/是否接着投」三层心智；PMO 与 PM 导航及工作台分化；`/guide` 严格 4 档字号减负 | `AC-69`, `AC-71`, `AC-72` | ✅ 已清零（PR #30, #33, #34, #35） |

### 3.3 `v1.3.1 + v1.4` 专项闭环与新能力台账

| 迭代 / 编号 | 核心内容概要 | 对应 AC | 交付状态 / PR |
| :--- | :--- | :--- | :--- |
| **`v1.3.1` 巡检加固** | `ClientPortal` 全局浮层脱离包含块、`backdrop-blur` 动画 `backwards`、全屏 `F` 键防误触、`WorkspaceSwitcher` 外点关闭 | `AC-73` | ✅ 已交付（PR #37） |
| **`v1.3.1` 数据口径** | `hasActiveBaseline` 修复、周 EVM 自动快照纯 UTC 周键 + `pg_advisory_xact_lock` 去重、止损清单单源收敛与 `/portfolios?filter=kill`、清理线上 11 条重复自动快照 | `AC-74` | ✅ 已交付（PR #38） |
| **`v1.4-1` 官网与品牌** | 向晓科技官网 `/`（零匿名查库、瓷白/曜石双主题、3 视角预览、联系邮箱、桌面端占位）、演示账号换名与 Neon 同步、隐藏旧 `/guide` | `AC-75` | ✅ 已交付（PR #39） |
| **`v1.4-2` 沙箱自动重置** | 共享播种引擎 `demo-seed-core.ts`、每日 03:00 Cron 重置（`CRON_SECRET` 生产生效返回 `401`）、`OWNER` 设置页一键重置与状态复位 | `AC-76` | ✅ 已交付（PR #40） |
| **`v1.4-3a` AI WBS** | OpenAI 兼容双引擎客户端（默认 DeepSeek 端点，无 Key 降级规则引擎）+ `ai/wbs-draft` 预览 + `apply-template` `mode: "custom"` 严格校验落库 | `AC-77` | ✅ 已交付（PR #41） |
| **`v1.4-3b` AI 周报** | 零幻觉 AI 项目周报润色草稿（实时查库事实 + 反西瓜单调钳制 + 发布长度硬截断 + 零写库） | `AC-78` | ✅ 已交付（PR #42） |
| **`v1.4-3b` AI 简报** | 总经理/PMO AI 经营/治理简报抽屉（企业+角色双隔离、三段固定结构、事实锚点与一键复制 Markdown） | `AC-79` | ✅ 已交付（PR #42） |
| **`v1.4-4a` QA/E2E** | 更新 `e2e/helpers.ts` 向晓科技人名与注释，新增 `e2e/06-v1.4-website-sandbox-ai.spec.ts`（6 用例）及 QA 报告 | `AC-80` | ✅ 已交付（PR #43） |

---

## 4. 非功能性需求（NFR）

- **NFR-01 安全与鉴权**：所有 `/api/v1/*`（除 `/auth/login`、`/auth/register`、`/auth/logout` 及定时任务 `/cron/reset-demo`）必须通过 `requireApiAuth()`；`/api/v1/cron/reset-demo` 强制以 `Authorization: Bearer <CRON_SECRET>`（`timingSafeEqual`）校验，未配置密钥时返回 `503` 防无鉴权裸跑；密码采用 `scrypt` 随机盐；Cookie 为 `HttpOnly` + `SameSite=Lax`（HTTPS 开启 `Secure` + HSTS）；认证、沙箱手动重置（2 次/5m）与全部 AI 接口（10 次/5m/用户）均使用 Postgres 原子共享限流 `RateLimitBucket`；AI 密钥仅在服务端读取并严禁写入日志或响应；出站 Webhook 生产环境强制 HTTPS 并执行 SSRF 防护；CSV 导出中和公式注入前缀。
- **NFR-02 多租户与越权隔离**：所有读写查询必须限定 `workspaceId`；越权或跨空间 ID 统一返回 `404`（不泄露存在性）；`ENTERPRISE` 空间下普通 `MEMBER` 修改任务/RAID/交付物/依赖及填报工时均受 `ProjectMember` 校验约束；演示沙箱重置严格限定白名单 `DEMO_WORKSPACE_SLUGS`。
- **NFR-03 数据一致性与事务**：WBS 层级/日期/工时/进度重算、模板/项目复制/AI 草案导入、基线冻结（任务 + 预算快照）、需求转立项、项目终止释放资源、WBS 子树拆分、分片工时审批与状态汇总、周 EVM 快照去重及演示沙箱重置均须在 Prisma `$transaction`（含必要 `pg_advisory_xact_lock`）内原子完成。
- **NFR-04 性能与可观测性**：Vercel 计算区域固定为 `sin1`，与 Neon 生产库 `aws-ap-southeast-1` 同区（热查询延迟降至 ~3ms）；`getAuthContext` 请求内 `React.cache()` 去重，动态路由配套 `loading.tsx` 骨架屏；`/api/health` 返回 DB 连通状态、延迟 `latencyMs` 与 `uptimeSeconds`（`no-store`）；核心写操作均写入 `AuditLog`（含 `ipAddress`、`userAgent`、`metadata`）。
- **NFR-05 兼容性与可访问性**：兼容现代桌面浏览器（Chrome / Edge / Safari / Firefox 最新两版）；核心交互支持键盘快捷键与 3 套实时语义主题变量（兼容 Light/Dark，官网与工作台统一瓷白/曜石质感）；`(app)` 支持 `zh-CN` / `en-US` 动态切换。
