# 多对话协同与运行配合规约（OrbitPlan）

> 基线提交：`993eb37`（PR #10–#19 已合入 `main`，v1.1 达成 QA 签核 **GO**）  
> 文档状态：v1.2（v1.1 收口基线与常青协同规约）  
> 适用对象：`01-Spec 需求与数据规约`、`02-Core PPM核心开发`、`03-UX 界面与交互打磨`、`04-QA 特性测试与验收`、`05-Arch 架构与债清理`

---

## 1. 现状诊断（v1.1 收口快照）

### 1.1 运行环境与同步机制约束
- 5 个并行对话（`01-Spec` ~ `05-Arch`）分别运行在**相互隔离的远程 Linux VM** 中，不共享磁盘、进程、本地分支或对话上下文。
- **GitHub 仓库 `zhongyichang1998/orbit-plan` 是唯一跨对话同步通道**。每次开工前仍须先同步最新 `origin/main`。
- 本对话（`01-Spec`）同时承担总控台职责：任意对话提交 PR 后，统一在此核查 CI、目录红线与文件重叠并编排下一步派发。

### 1.2 原 4 大协同风险处置状态
1. **缺少 `docs/specs/` 唯一事实源（SSOT）** → ✅ **已解决**：PR #10 确立基线，本轮收口刷新至 v1.1 交付状态。
2. **超大文件高概率冲突** → ✅ **已拆分**：
   - **前端 5 个超大客户端组件（PR #14）**：
     - `src/components/ppm/portfolios-client.tsx`（2,394 → **480** 行）
     - `src/components/resources/resources-client.tsx`（2,168 → **425** 行）
     - `src/components/governance/governance-client.tsx`（1,621 → **201** 行）
     - `src/components/timesheets/timesheets-client.tsx`（1,525 → **697** 行）
     - `src/components/projects/project-workspace.tsx`（1,375 → **640** 行）
   - **后端 2 个超大 API 路由（PR #18）**：
     - `src/app/api/v1/exports/route.ts`（765 → **101** 行，拆至 `src/lib/exports/*`）
     - `src/app/api/v1/timesheets/route.ts`（550 → **81** 行，拆至 `src/lib/timesheets/*`）
   - *后续常青规则*：若再触碰 `project-finance-view.tsx` / `gantt-chart-view.tsx` 等较大型文件，仍须保证 `03-UX` 与 `05-Arch` 互斥调度。
3. **旧 VM 基线过期** → ⚠️ **常青约束**：各对话开工前必须执行 `git fetch origin && git checkout main && git rebase origin/main && npm ci && npx prisma generate`（含 DB/E2E 时补 `npx prisma migrate deploy`）。
4. **波次编排与目录所有权边界** → ✅ **已固化**：按第 3 节矩阵与第 4 节波次规则持续执行。

---

## 2. 协作运行原则

坚持 **「角色目录所有权 + 分支前缀 + 波次（Wave）调度 + SSOT 规约驱动」** 模式：

- **先合后派**：先看 GitHub 是否存在绿灯 Open PR；有则先审后合，避免并行基线漂移。
- **分区并行**：仅当目录零重叠时并行派发（如 `02-Core` 后端、`05-Arch` 非重叠模块、`03-UX` 前端收口）。
- **互斥避撞**：`03-UX` 与 `05-Arch` 不得在同一批次共改同一批 UI 大文件；后端路由拆分亦不得与 `02-Core` 同批改动同一文件。

---

## 3. 角色 → 分支前缀 → 文件所有权矩阵

| 对话角色 | 分支前缀 | 主责目录 / 文件范围 | 禁止直接修改 | 协同规则 |
| :--- | :--- | :--- | :--- | :--- |
| **01-Spec 需求与数据规约** | `docs/spec-*` | `docs/specs/**`（及文档索引链接） | `src/**`、`prisma/**`、`messages/**`、`package*.json` | 仅输出 PRD / DB Schema / API 契约 / 验收清单与协同规约 |
| **02-Core PPM核心开发** | `feat/core-*` / `fix/core-*` | `prisma/**`、`src/lib/**`、`src/app/api/**`、`src/types/domain.ts` | `src/components/**`、`src/app/(app)/**`（除必要的服务端 Props 透传协调） | Schema/API 变更须同步对照 `02-db-schema.md` 与 `03-api-contract.md` |
| **03-UX 界面与交互打磨** | `feat/ux-*` | `src/components/**`、`src/app/(app)/**`、`messages/**`、样式与动效 | `prisma/**`、`src/app/api/**`、`src/lib/**`（算法/鉴权层） | **与 `05-Arch` 互斥调度**，同一批次不得共改同一个 UI 大文件 |
| **04-QA 特性测试与验收** | `test/qa-*` | `src/**/__tests__/**`、`e2e/**`、`playwright.config.ts`、`docs/specs/qa-reports/**` | 业务实现代码（`src/app/api/**`、`src/components/**`、`src/lib/*.ts`） | 发现缺陷通过报告/清单回报 `02-Core` / `03-UX` 修复 |
| **05-Arch 架构与债清理** | `refactor/arch-*` | 超大组件/路由结构拆分、公共校验/序列化抽离、性能与技术债清理 | 不得在重构 PR 中夹带产品语义或交互变更 | 拆分 UI 组件须等 `03-UX` 当轮 PR 合入；拆 API 路由避开 `02-Core` |

---

## 4. 执行波次（Wave 0 → P2 收尾波）与 v1.1 交付台账

> 命名对齐说明：项目总波次为 **Wave 0 → Wave 3 + P2 收尾波**；`03-UX` 内部按设计打磨进度记为 **UX Wave 1–2（PR #11）** 与 **UX Wave 3（PR #16）**；`04-QA` 验收分为 **Phase A（PR #13 API 门禁）** 与 **Phase B（PR #17 真实 PostgreSQL + Playwright E2E）**。

```mermaid
flowchart LR
    W0A["Wave 0: 01-Spec<br/>PR #10 docs/specs SSOT"] --> W1A["Wave 1: 02-Core<br/>PR #12 GAP-01~06 后端"]
    W0B["UX Wave 1-2: 03-UX<br/>PR #11 设计系统与仪表盘"] --> W1B["Wave 1: 05-Arch<br/>PR #14 拆分 5 个大组件"]
    W1A --> QA["QA Phase A: 04-QA<br/>PR #13 API 门禁测试"]
    QA --> W2FIX["02-Core<br/>PR #15 修复 1 P1 + 3 P2"]
    W1A --> W2UX["UX Wave 3: 03-UX<br/>PR #16 接口接入与收口"]
    W1B --> W2UX
    W2FIX --> QB["Wave 3 / QA Phase B: 04-QA<br/>PR #17 E2E 与 AC-01~50 签核"]
    W2UX --> QB
    QB --> P2["P2 收尾波<br/>PR #18 路由拆分 + PR #19 i18n 清零"]
```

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

---

## 5. 每次开工 3 步同步协议

所有对话在开始任何新任务前必须依次执行：

1. **同步远端基线与依赖**：
   ```bash
   git fetch origin && git checkout main && git rebase origin/main && npm ci && npx prisma generate
   ```
   涉及真实数据库或 Playwright E2E 时，额外执行 `npx prisma migrate deploy`。若工作区有未提交改动，先提交或暂存；严禁基于过期 `main` 直接开发。
   > **CI 锁文件注意（npm 12 vs npm 10）**：远程 VM 内置 `npm 12`，而 GitHub Actions Node 22 使用 `npm 10`。**不新增依赖时严禁改动 `package.json` / `package-lock.json`**；确需新增依赖时须保留/补齐 npm 10 所需的两条 `@swc/helpers@0.5.24` 锁文件条目（参考历史提交 `52c89f6` / `c60d3f8`），确保 CI 的 `npm ci` 通过。
2. **核对 SSOT 规约**：先阅读 `docs/specs/` 下相关文档（PRD / DB Schema / API 契约 / 验收清单），确认字段名、状态码、RBAC 门禁和审计事件名。
3. **分支 + PR + CI 合入**：只在角色对应前缀分支上提交，推送后开启 PR 到 `main`；必须等待 `.github/workflows/ci.yml` 全量通过（`prisma validate` → `prisma generate` → `prisma migrate deploy` → `typecheck` → `lint` → `test` → `build`），禁止直接推送 `main`。

---

## 6. 跨对话缺口移交总表（`GAP-01 ~ GAP-10`）

| 编号 | 优先级 | 缺口概要 | 主责对话 | 依赖/协作对话 | 对应 AC | 交付状态 / PR |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `GAP-01` | **P0** | `PATCH /api/v1/projects/[projectId]/reports/[reportId]` 绕过反西瓜校验且缺 `AuditLog` | `02-Core` | `03-UX`、`04-QA` | `AC-25` | ✅ 已交付（PR #12, #15, #16, #13/#17） |
| `GAP-02` | **P0** | 手工费用登记/删除（`POST`/`DELETE .../finance/costs`）未拦截财务关账期锁 `financialClosedThrough` | `02-Core` | `04-QA` | `AC-35`, `AC-42` | ✅ 已交付（PR #12, #15, #13/#17） |
| `GAP-03` | **P0** | 缺少自助改密、个人资料/语言偏好修改及多端会话管理/吊销 API 与页面 | `02-Core` | `03-UX`、`04-QA` | `AC-05`, `AC-06` | ✅ 已交付（PR #12, #15, #16, #13/#17） |
| `GAP-04` | **P1** | 费用记录 `CostEntry` 缺少 `PATCH` 编辑接口与弹窗 | `02-Core` | `03-UX`、`04-QA` | `AC-43` | ✅ 已交付（PR #12, #16, #13/#17） |
| `GAP-05` | **P1** | 项目从 `ARCHIVED`/`CANCELLED` 重激活至活跃/规划态未触发 `budgetCap` 预算帽校验 | `02-Core` | `04-QA` | `AC-40` | ✅ 已交付（PR #12, #15, #13/#17） |
| `GAP-06` | **P1** | 缺少跨模块真实全局搜索 API（`/api/v1/search`），`CommandPalette` 待升级 | `02-Core` | `03-UX`、`04-QA` | `AC-49` | ✅ 已交付（PR #12, #16, #13/#17） |
| `GAP-07` | **P2** | `next-intl` 已预留 `zh-CN`/`en-US` 字典但未在前端全量接通与动态切换 | `03-UX` | `GAP-03`、`04-QA` | `AC-50` | ✅ 已交付（PR #16, #19；公开页沿用 `DEFAULT_LOCALE`） |
| `GAP-08` | **P2** | `PersonalTodo` 与 `WbsTask` 之间缺少轻量引用关联 | `02-Core` | `03-UX`（待办抽屉联动） | 后续扩展 | ⏸️ 延后至 v1.2 Backlog |
| `GAP-09` | **P2** | 登录/注册限流（`src/lib/rate-limit.ts`）当前为单机内存 `Map`，多实例部署需演进至 Redis/DB | `05-Arch` / `02-Core` | 部署架构决策 | 非功能规约 | ⏸️ 延后至 v1.2 Backlog |
| `GAP-10` | **P1** | 超大组件/路由拆分、API 集成测试与 Playwright 多角色 E2E 补齐 | `05-Arch` + `04-QA` | `03-UX`、`02-Core` | `AC-01 ~ AC-50` | ✅ 已交付（PR #13, #14, #17, #18） |
