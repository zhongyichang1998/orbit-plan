# 多对话协同与运行配合规约（OrbitPlan）

> 基线提交：`cd05aa3`（PR #10–#43 已合入 `main`，`v1.2.0` / `v1.3.0` / `v1.3.1` 已发 Release，v1.4 代码与 QA 回归全量收官，55 测试文件 / 513 单测全绿，6 个 E2E spec / 22 用例，运行于 https://www.orbitplan.live ）  
> 文档状态：v1.5（v1.4 收口基线与多工具常青协同规约）  
> 适用对象：`01-总控`（Antigravity）、`DS-施工开发`（DeepSeek）、`豆包-产品与PR初审`（豆包）及本地 Gemini 辅助；保留 v1.1 五角色历史映射

---

## 1. 现状诊断（v1.4 收口快照）

### 1.1 运行环境与同步机制约束
- 各代理运行在**相互隔离的会话 / 远程 Linux VM** 中，不共享磁盘、进程、本地分支或对话上下文。
- **GitHub 仓库 `zhongyichang1998/orbit-plan` 是唯一跨工具同步通道**，仓库级红线统一固化于根目录 [`AGENTS.md`](file:///home/antigravity/zhongyichang1998/orbit-plan/AGENTS.md)。
- **`01-总控`（Antigravity）** 承担需求规约、迭代派发、终审与发版门禁职责：所有 PR 合并与生产 Neon 迁移均在此核查实时远端状态与 CI 后执行。

### 1.2 原 4 大协同风险处置状态
1. **缺少 `docs/specs/` 唯一事实源（SSOT）** → ✅ **已解决**：PR #10 确立基线，PR #20 刷新至 v1.1，PR #29 刷新至 v1.2，PR #36 刷新至 v1.3，本轮收口刷新至 v1.4 交付状态。
2. **超大文件高概率冲突** → ✅ **已持续拆分（含 v1.1 + v1.2 + v1.3 + v1.4）**：
   - **v1.1 前端 5 个超大客户端组件（PR #14）**：
     - `src/components/ppm/portfolios-client.tsx`（2,394 → **480** 行）
     - `src/components/resources/resources-client.tsx`（2,168 → **425** 行）
     - `src/components/governance/governance-client.tsx`（1,621 → **201** 行）
     - `src/components/timesheets/timesheets-client.tsx`（1,525 → **697** 行）
     - `src/components/projects/project-workspace.tsx`（1,375 → **640** 行）
   - **v1.1 后端 2 个超大 API 路由（PR #18）**：
     - `src/app/api/v1/exports/route.ts`（765 → **101** 行，拆至 `src/lib/exports/*`）
     - `src/app/api/v1/timesheets/route.ts`（550 → **81** 行，拆至 `src/lib/timesheets/*`）
   - **v1.2 前后端模块拆分（PR #23、#25、#26、#27、#28）**：
     - `src/components/personal/todo-workspace.tsx`（612 → **232** 行，拆出 `todo-quick-add` / `todo-filters` / `todo-row` / `todo-edit-drawer` / `todo-utils`）
     - `src/components/projects/project-finance-view.tsx`（1,019 → **354** 行，拆出 `evm-s-curve-chart` / `finance-evm-cards` / `finance-dialogs`）
     - `src/components/projects/raid-register-view.tsx`（574 → **186** 行，拆出 `raid-dialogs`）
     - `src/components/projects/status-reports-view.tsx`（603 → **297** 行，拆出 `report-create-dialog`）
     - `src/components/projects/project-workspace.tsx`（640 → **318** 行，拆出 `project-workspace-tabs`）
     - `src/components/projects/project-workspace-dialogs.tsx`（553 → **250** 行，拆出 `baseline-save-dialog` / `task-create-dialog` / `project-lifecycle-dialogs`）
     - `src/app/api/v1/projects/[projectId]/route.ts`（586 → **374** 行，逻辑下沉 `src/lib/project-lifecycle.ts`）
     - `src/app/api/v1/timesheets/[timesheetId]/action/route.ts`（512 → **331** 行）
     - `src/app/api/v1/projects/[projectId]/tasks/[taskId]/route.ts`（399 → **374** 行，级联逻辑下沉 `src/lib/wbs-task-cascade.ts`）
   - **v1.3 前端核心骨架与全屏/手册模块拆分（PR #33、#34、#35）**：
     - `src/components/layout/app-shell.tsx`（994 → **287** 行，拆出 `sidebar-nav` 225 / `workspace-switcher` 155 / `app-topbar` 92 / `notification-center` 255 / `workspace-create-dialog` 106 / `use-shell-shortcuts` 100 + `src/lib/navigation.ts` 155）
     - `src/components/dashboard/dashboard-overview.tsx`（651 → **107** 行，拆出 `investor-dashboard-view` 245 / `pmo-dashboard-view` 267 / `pm-member-dashboard-view` 292 / `dashboard-types` 68 + `src/lib/dashboard-role.ts` 130）
     - `src/components/projects/` 新增专注全屏与特批弹窗子模块（`project-focus-bar` **124**、`project-override-dialog` **104**、`use-project-focus-keys` **63**、`use-project-override` **96** 行）
     - `src/components/guide/*` 全员 **≤ 226** 行（`guide-role-section` 226、`guide-workspace` 193、`guide-data` 193、`guide-lifecycle-and-matrix` 184、`guide-demo-and-faq` 179、`guide-section-header` 21）
   - **v1.3.1 + v1.4 拆分与新增模块（PR #38、#39、#40、#41、#42）**：
     - `src/components/ppm/portfolios-client.tsx`（485 → **355** 行，拆出 `portfolio-cockpit-tab` 200 / `portfolio-header-bar` 83 / `use-demand-action` 69）
     - `src/components/projects/report-create-dialog.tsx`（333 → **278** 行，拆出 `report-draft-helpers` 125）
     - 向晓科技官网 `src/components/home/*`（5 模块全员 **≤ 277** 行：`home-hero-preview` 277、`home-about-and-footer` 220、`home-demo-and-downloads` 199、`home-capabilities-bento` 103、`home-navbar` 85）
     - AI 副驾驶模块 `src/lib/ai/*`（`executive-brief` 334、`wbs-generator` 320、`report-drafter` 296、`client` 159、`types` 158、`wbs-rules` 132）与前端浮层 `ai-wbs-dialog.tsx`（**289** 行）、`ai-executive-brief-drawer.tsx`（**236** 行）
   - *后续常青规则*：所有新建/实质修改的客户端组件与 API 路由严格控制在 **350–400 行以内**；`gantt-chart-view.tsx`（898 行）、`task-drawer.tsx`（693 行）、`timesheets-client.tsx`、`projects-client.tsx`（585 行）等存量较大型文件在下次实质改造时按同规则当场拆分。
3. **旧 VM 基线过期** → ⚠️ **常青约束**：各代理开工前必须执行 `git fetch origin && git checkout main && git rebase origin/main && npm ci && npx prisma generate`。
4. **含迁移 PR 零中断发布顺序** → ✅ **已固化**：凡新增 `prisma/migrations/**` 的 PR，经总控终审确认后必须**先对 Neon 生产库执行 `npx prisma migrate deploy`（确认 `up to date`），再合并 PR**，避免 Vercel 新代码上线瞬间缺表/缺列。

---

## 2. 协作运行原则

坚持 **「角色目录所有权 + 分支前缀 + 单批串行小 PR + SSOT 规约驱动」** 模式：

- **先合后派**：先看 GitHub 是否存在绿灯 Open PR；有则先审后合，避免并行基线漂移。
- **单批聚焦**：每轮 PR 控制在单一可验收切片（如后端纯逻辑+迁移 / 纯前端 UI+拆分），严禁中途无边界插队。
- **双重把关**：`DS-施工开发` 提 PR 且 CI 全绿 → `豆包-产品与PR初审` 执行只读六项初审 → `01-总控` 复核实时远端与 CI 并经用户显式确认「合并」后落地。

---

## 3. 活跃 3 角色多工具矩阵（v1.4 现行）

| 角色 / 工具 | 分支前缀 | 主责范围 | 禁止直接修改 / 操作 |
| :--- | :--- | :--- | :--- |
| **`01-总控`（Antigravity）** | `docs/spec-*` | `docs/specs/**`、`AGENTS.md`、迭代任务单、PR 终审与合并、Neon `prisma migrate deploy` | 不写业务代码与依赖；未经用户确认不执行 GitHub 写操作 |
| **`DS-施工开发`（豆包 DeepSeek）** | `feat/*` / `fix/*` | `prisma/**`、`src/lib/**`、`src/app/api/**`、`src/types/domain.ts`、`src/components/**`、`src/app/(app)/**`、公开页 `src/app/{page,login/page,register/page,guide/page}.tsx`、`src/app/globals.css`、`src/app/layout.tsx` 及 `vercel.json` 区域/Cron 配置（按迭代单授权）及对应单测 | 不改 `package*.json`（除非确需加依赖并兼容 npm 10）、不改 `docs/specs/**`、`AGENTS.md`、`.github/**`、`e2e/**`、`messages/**` |
| **`豆包-产品与PR初审`（豆包）** | 只读审查 | PR diff 六项清单初审（范围红线 / 权限与状态机防绕过 / 前后端契约与 SSR / 迁移 SQL / UI 语义变量与文案 / 测试与 CI） | 严禁改代码、push 或合 PR；严禁打印任何密钥或连接串 |
| **本地 Gemini（按需辅助）** | 无 | `Gemini in Chrome` 侧边栏操作已登录网页/Preview；`Gemini for macOS` 负责本地 CLI 与截图核对 | 不接收生产密钥/数据库连接串 |

> **历史归档参考（v1.1 五角色分工）**：`01-Spec`（`docs/spec-*`）、`02-Core`（`feat/core-*` / `fix/core-*`）、`03-UX`（`feat/ux-*`）、`04-QA`（`test/qa-*`，仅改 `e2e/**`、`src/**/__tests__/**`、`playwright.config.ts`、`docs/specs/qa-reports/**`）、`05-Arch`（`refactor/arch-*`）。如需专职 QA E2E 回归，仍按 `04-QA` 边界执行。

---

## 4. 交付台账（v1.1 + v1.2 + v1.3 + v1.4）

### 4.1 v1.1 交付台账（PR #10 ~ PR #19，QA 签核 GO）

| PR | 波次 / 阶段 | 负责角色 | 分支 | 核心交付 | 状态 |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **#10** | 项目 Wave 0 | `01-Spec` | `docs/spec-baseline` | 建立 `docs/specs/` SSOT（PRD/DB/API/AC/协同规约） | ✅ 已合入 |
| **#11** | UX Wave 1–2 | `03-UX` | `feat/ux-craft-wave1-wave2` | `DESIGN_SYSTEM.md`、Apple/Craft 双轴主题、Bento 仪表盘、`src/components/ppm/*` | ✅ 已合入 |
| **#12** | 项目 Wave 1 | `02-Core` | `fix/core-gap-p0-p1` | `GAP-01 ~ GAP-06` 后端修补与新接口、`mustChangePassword` 迁移 #10 | ✅ 已合入 |
| **#13** | QA Phase A | `04-QA` | `test/qa-phase-a-api-gates` | 6 个 API 门禁测试文件（56 用例）与 `phase-a-api-report.md` | ✅ 已合入 |
| **#14** | 项目 Wave 1 | `05-Arch` | `refactor/arch-split-large-clients` | 纯结构拆分 5 个超大客户端组件（29 个子模块） | ✅ 已合入 |
| **#15** | Wave 2 修复 | `02-Core` | `fix/core-qa-phase-a-findings` | 修复 Phase A 1 P1 + 3 P2（重激活清止损字段、`403` 优先于 `409`、禁纯空格密码、`REPORT_DELETED` 审计） | ✅ 已合入 |
| **#16** | UX Wave 3 | `03-UX` | `feat/ux-wave3-polish-and-gaps` | 接入 `GAP-01/03/04/06/07` 弹窗/面板/`(app)` 动态 i18n 与 51 文件设计收口 | ✅ 已合入 |
| **#17** | Wave 3 / QA Phase B | `04-QA` | `test/qa-phase-b-e2e-signoff` | Playwright E2E + 真实 PostgreSQL API 矩阵（16 用例）与 `final-signoff-report.md`（**GO**） | ✅ 已合入 |
| **#18** | P2 收尾波 | `05-Arch` | `refactor/arch-split-large-routes` | 纯结构拆分 `exports/route.ts`（765→101）与 `timesheets/route.ts`（550→81） | ✅ 已合入 |
| **#19** | P2 收尾波 | `03-UX` | `feat/ux-p2-i18n-polish` | 清零 `AC-50` 唯一 P2（`app-shell`、`theme-switcher`、`dashboard-overview` 284/284 键对称） | ✅ 已合入 |

### 4.2 v1.2 交付台账（PR #20 ~ PR #28，`v1.2.0` Release 已发布）

| PR | 迭代切片 | 负责角色 | 分支 | 核心交付 | 状态 |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **#20** | v1.1 收口 | `01-总控` | `docs/spec-v1.1-closeout` | 刷新 `docs/specs/00..04*.md` 至 v1.1 交付基线（68 路由 / 10 迁移 / 50 AC） | ✅ 已合入 |
| **#21** | 协同规约固化 | `01-总控` | `docs/spec-agents-md` | 新增仓库根目录 `AGENTS.md`（跨工具红线、CI 锁文件与 Vercel+Neon 不变量） | ✅ 已合入 |
| **#22** | `v1.2-0` | `DS-施工开发` | `feat/perf-sin1-cache-loading` | `vercel.json` 固定 `sin1` 区域、`getAuthContext` 请求内 `React.cache()` 去重、`(app)/loading.tsx` 骨架屏 | ✅ 已合入 |
| **#23** | `v1.2-1` | `DS-施工开发` | `fix/v1.2-1-governance-gates` | PM 评审 P0-1/P0-4/P0-5：项目状态机矩阵与结项门禁、财务终态锁、非空项目禁删 `409`、统一 `ProjectMember(role=PM)` 工时审批与 `PLANNING`/非成员报工拦截、拆瘦两核心路由 | ✅ 已合入 |
| **#24** | `v1.2-2` | `DS-施工开发` | `feat/v1.2-2-wbs-templates-optimistic` | 易趋风格 WBS 模板/项目复制导入（`apply-template`）、行内结构与属性编辑（`structure`）、里程碑不可含子节点不变量、按任务串行乐观 PATCH 队列 | ✅ 已合入 |
| **#25** | `v1.2-3` | `DS-施工开发` | `feat/v1.2-3-gap-08-09` | `GAP-08` 个人待办关联 WBS 任务（含一致性校验与 `todo-workspace.tsx` 拆分）+ `GAP-09` Postgres 原子共享限流 `RateLimitBucket`（**迁移 #11**，已先于合入部署 Neon） | ✅ 已合入 |
| **#26** | `v1.2-4` | `DS-施工开发` | `feat/v1.2-4-evm-baseline-change-controls` | PM 评审 P0-2/P0-3/P1-8/P2-3：双口径 EVM（含待批工时）、基线冻结预算 `BaselineBudgetSnapshot`/`bacSnapshot`、`CHANGE` 审批状态机、重设/停用/删除基线门禁、`isLeaf` 快照、默认可空 `estimatedHours`、任务工时偏差软预警（**迁移 #12**，已先于合入部署 Neon） | ✅ 已合入 |
| **#27** | `v1.2-5a` | `DS-施工开发` | `feat/v1.2-5a-finance-change-baseline-ui` | 财务 EVM 双口径 UI、预算历史绑定兼容、`CHANGE` 审批流 UI、基线重设弹窗、可空估算新建弹窗、8 个审计动作中文标签与 4 个大组件拆分 | ✅ 已合入 |
| **#28** | `v1.2-5b` | `DS-施工开发` | `feat/v1.2-5b-closure-reports-wbs-ui` | 状态下拉矩阵对齐、结项/重开门禁弹窗、周报双口径反西瓜（含 `PATCH` 漏传补齐与快照展示）、WBS 待估算角标/软预警 Toast 与基线进度落后文案修复 | ✅ 已合入 |

### 4.3 v1.2.1 + v1.3 交付台账（PR #29 ~ PR #35，0 数据库迁移）

| PR | 迭代切片 | 负责角色 | 分支 | 核心交付 | 状态 |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **#29** | v1.2 收口 | `01-总控` | `docs/spec-v1.2-closeout` | 同步 `docs/specs/00..04*.md` 至 v1.2 基线（70 路由 / 12 迁移 / 62 AC）并发布 `v1.2.0` Release | ✅ 已合入 |
| **#30** | `v1.2.1` | `DS-施工开发` | `feat/v1.2.1-public-user-guide` | 免登录公开产品使用手册 `/guide`（支持 A4 横竖向 PDF 导出打印）、`src/lib/demo-accounts.ts` 分角色 `?demo=` 登录预填、首页与登录页入口打通 | ✅ 已合入 |
| **#31** | `v1.3-1a` | `DS-施工开发` | `fix/v1.3-1a-evm-closelock-capacity-cpm` | 清零 3 P0 + 3 算法 P1：`autoLaborCosting=false` 不双计、同口径 `SPI` 完工收敛 `1.0`、零进度 `EAC=AC+BAC`、按 `workDate` 行级跨期关账锁（冻结行解耦校验链防死锁）、休假周 `computeUtilizationPct`（`999%`）+ `/dashboard` 过滤终态叠加日历、CPM 逻辑 `ES=0` + `ON_HOLD` 恢复同步顺延项目 `endDate` | ✅ 已合入 |
| **#32** | `v1.3-1b` | `DS-施工开发` | `fix/v1.3-1b-governance-gates-and-exports-rbac` | 封堵 5 项安全/治理侧门 P1：直改 `ragStatus=GREEN` 反西瓜门禁（`400 ANTI_WATERMELON_OVERRIDE_REQUIRED`）、防 `MEMBER` 解绑/删交付物（`403` + 空串归一 `null` + 审计）、禁删已提交/已批/已引用 `CHANGE`（`409` + 事务复检 + `RAID_DELETED` 审计）、终态项目 10 路由文件写锁（`403`）、`/api/v1/exports` 企业空间全数据集 RBAC + 防侧信道总工时 + CAPEX/OPEX 拆行 | ✅ 已合入 |
| **#33** | `v1.3-2` | `DS-施工开发` | `feat/v1.3-2-wbs-fullscreen-utc-dates-and-ux-gaps` | 专家痛点 1：WBS/甘特/看板 `F` 键全屏专注模式（`z-40`、`Esc` 防误关）；`formatUtcDateKey` 全局根治 14 组件负时区回退与 React `#418`；超帽重激活 `409` / 洗绿 `400` 统一弹窗；财务 Tab 保存即时刷新、`/my-tasks?taskId=`；跨期周单元格关账（`buildTimesheetSaveEntries` 原样回传冻结行）、休假冲突徽标与 EVM `LIVE_BAC` 口径修复 | ✅ 已合入 |
| **#34** | `v1.3-3` | `DS-施工开发` | `feat/v1.3-3-role-differentiated-nav-and-dashboard` | 专家痛点 2 & 3：侧栏实时待办角标（`pendingDemands`/`pendingChanges`/`pendingTimesheets`）、6 级角色分组降噪导航、`app-shell.tsx`（994→287）与 `dashboard-overview.tsx`（651→107）彻底拆分；`/dashboard` 分化为投资人（「投不投/投多少/是否接着投」）/ PMO 治理中枢 / PM / 成员 4 套视角与高权限切换 | ✅ 已合入 |
| **#35** | `v1.3-4` | `DS-施工开发` | `feat/v1.3-4-guide-investor-clarity-and-minimal-typography` | `/guide` 重构为「投资人 / 经营决策层 → PMO 总监 → 项目经理 PM」三层心智；全目录严格 4 档字号并加自动化回归测试锁死；去视觉套娃与裸露 URL 参数；权限矩阵默认收起、打印自动全展开；校准「6 级角色权限」与 `PMO 总监` 等文案 | ✅ 已合入 |

### 4.4 v1.3.1 + v1.4 交付台账（PR #36 ~ PR #43，0 数据库迁移）

| PR | 迭代切片 | 负责角色 | 分支 | 核心交付 | 状态 |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **#36** | v1.3 收口 | `01-总控` | `docs/spec-v1.3-closeout` | 同步 `AGENTS.md` 与 `docs/specs/00..04*.md` 至 v1.3 基线并发布 `v1.3.0` Release | ✅ 已合入 |
| **#37** | `v1.3.1` PR-1 | `DS-施工开发` | `fix/v1.3.1-portal-overlay-and-focus-keys` | 新增 `ClientPortal` 包裹 `Dialog`/`Drawer`/`CommandPalette`/全屏层；8 处进场动画改 `backwards`；`WorkspaceSwitcher` 外点关闭修复；全屏 `F` 键限计划页签且有弹窗时屏蔽 | ✅ 已合入 |
| **#38** | `v1.3.1` PR-2 | `DS-施工开发` | `fix/v1.3.1-pmo-baseline-evm-and-dashboard-polish` | 补 `hasActiveBaseline` 修复缺基线误报；周 EVM 自动快照纯 UTC 周键与 `pg_advisory_xact_lock` 去重（同步清理线上 11 条历史重复快照）；止损清单单源聚焦与 `/portfolios?filter=kill`（`portfolios-client` 485→355）；发布 `v1.3.1` Release | ✅ 已合入 |
| **#39** | `v1.4-1` | `DS-施工开发` | `feat/v1.4-official-website-and-xiangxiao-brand` | 向晓科技苹果风官网 `/`（匿名 0 查库、登录不强跳、瓷白/曜石双主题、3 视角预览、桌面端下载占位、`zhongyichang98@gmail.com`）、全量演示人名换代（孙晓戈/钟益昌/张博源/张乾，已同步 Neon）、隐藏旧 `/guide`（→ `/#resources`） | ✅ 已合入 |
| **#40** | `v1.4-2` | `DS-施工开发` | `feat/v1.4-2-demo-sandbox-auto-reset` | 抽出共享幂等播种引擎 `src/lib/demo-seed-core.ts`；新增每日 `0 19 * * *`（北京时间 03:00）Vercel Cron 自动重置（`CRON_SECRET` 已在 Vercel Production 生效返回 `401`）与 `OWNER` 一键重置（含复位 `financialClosedThrough` / `avatarUrl` / `mustChangePassword`、白名单单一事实源迁至 `demo-accounts.ts`） | ✅ 已合入 |
| **#41** | `v1.4-3a` | `DS-施工开发` | `feat/v1.4-3a-ai-engine-and-wbs-generator` | OpenAI 兼容双引擎 AI 客户端（`src/lib/ai/client.ts`，默认 DeepSeek 端点，无 Key/超时/校验失败无感降级规则引擎）；新增 `ai/wbs-draft` 预览与 `apply-template` `mode: "custom"` 严格校验落库（叶子 ≤2000h / 父 ≤120000h 口径对齐、里程碑禁子节点且不占 60 配额） | ✅ 已合入 |
| **#42** | `v1.4-3b` | `DS-施工开发` | `feat/v1.4-3b-ai-status-report-and-executive-brief` | 零幻觉 AI 项目周报润色草稿（实时 EVM/RAID/基线事实 + 反西瓜单调钳制 + 长度截断 + 零写库）；总经理/PMO AI 经营/治理简报抽屉（`ENTERPRISE` + `canManagePortfolio` 双隔离、固定三段决策/治理结构、实时事实锚点与一键复制 Markdown） | ✅ 已合入 |
| **#43** | `v1.4-4a` | `04-QA` | `test/qa-v1.4-e2e-regression` | 同步 `e2e/helpers.ts` 向晓科技最新人名与注释；新增 `e2e/06-v1.4-website-sandbox-ai.spec.ts`（6 用例）及 `docs/specs/qa-reports/v1.4-e2e-report.md` | ✅ 已合入 |

---

## 5. 每次开工 3 步同步协议

所有代理在开始任何新任务前必须依次执行：

1. **同步远端基线与依赖**：
   ```bash
   git fetch origin && git checkout main && git rebase origin/main && npm ci && npx prisma generate
   ```
   涉及真实数据库或 Playwright E2E 时，额外执行 `npx prisma migrate deploy`。若工作区有未提交改动（如本地 `.neon` / `.gitignore`），严禁盲目 `git add .` 或 `git reset --hard`。
   > **CI 锁文件注意（npm 12 vs npm 10）**：远程 VM 内置 `npm 12`，而 GitHub Actions Node 22 使用 `npm 10`。**不新增依赖时严禁改动 `package.json` / `package-lock.json`**；确需新增依赖时须保留/补齐 npm 10 所需的两条 `@swc/helpers@0.5.24` 锁文件条目（参考历史提交 `52c89f6` / `c60d3f8`），确保 CI 的 `npm ci` 通过。
2. **核对 SSOT 规约**：先阅读 `docs/specs/` 下相关文档（PRD / DB Schema / API 契约 / 验收清单），确认字段名、状态码、RBAC 门禁和审计事件名。
3. **分支 + PR + CI + 迁移合入**：只在对应前缀分支上提交，推送后开启 PR 到 `main`；必须等待 `.github/workflows/ci.yml` 全量通过，禁止直接推送 `main`；含新迁移的 PR 合入前须先对 Neon 执行 `npx prisma migrate deploy`。

---

## 6. 跨对话缺口移交总表（`GAP-01 ~ GAP-10` — 10/10 全部清零）

| 编号 | 优先级 | 缺口概要 | 主责角色 | 对应 AC | 交付状态 / PR |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `GAP-01` | **P0** | `PATCH /api/v1/projects/[projectId]/reports/[reportId]` 绕过反西瓜校验且缺 `AuditLog` | `02-Core` / `03-UX` | `AC-25` | ✅ 已交付（PR #12, #15, #16, #28） |
| `GAP-02` | **P0** | 手工费用登记/删除未拦截财务关账期锁 `financialClosedThrough` | `02-Core` | `AC-35`, `AC-42` | ✅ 已交付（PR #12, #15） |
| `GAP-03` | **P0** | 缺失自助改密、个人资料/语言偏好修改及多端会话管理/吊销 API 与页面 | `02-Core` / `03-UX` | `AC-05`, `AC-06` | ✅ 已交付（PR #12, #15, #16） |
| `GAP-04` | **P1** | 费用记录 `CostEntry` 缺少 `PATCH` 编辑接口与弹窗 | `02-Core` / `03-UX` | `AC-43` | ✅ 已交付（PR #12, #16） |
| `GAP-05` | **P1** | 项目从 `ARCHIVED`/`CANCELLED` 重激活未触发 `budgetCap` 预算帽校验 | `02-Core` | `AC-40` | ✅ 已交付（PR #12, #15） |
| `GAP-06` | **P1** | 缺少跨模块真实全局搜索 API（`/api/v1/search`），`CommandPalette` 待升级 | `02-Core` / `03-UX` | `AC-49` | ✅ 已交付（PR #12, #16） |
| `GAP-07` | **P2** | `next-intl` 字典未在前端全量接通与动态切换 | `03-UX` | `AC-50` | ✅ 已交付（PR #16, #19；公开页沿用 `DEFAULT_LOCALE`） |
| `GAP-08` | **P2** | `PersonalTodo` 与 `WbsTask` 之间缺少轻量引用关联 | `DS-施工开发` | `AC-55` | ✅ 已交付（PR #25，迁移 #11） |
| `GAP-09` | **P2** | 登录/注册/改密限流为单机内存 `Map`，多实例不共享计数 | `DS-施工开发` | `AC-55` | ✅ 已交付（PR #25，迁移 #11） |
| `GAP-10` | **P1** | 超大组件/路由拆分、API 集成测试与 Playwright 多角色 E2E 补齐 | `05-Arch` + `04-QA` | `AC-01 ~ AC-50` | ✅ 已交付（PR #13, #14, #17, #18） |
