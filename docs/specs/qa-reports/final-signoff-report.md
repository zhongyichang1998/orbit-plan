# OrbitPlan 最终发版签核验收报告（Phase B / `AC-01 ~ AC-50`）

- **测试分支**：`test/qa-phase-b-e2e-signoff`
- **基线提交（`origin/main`）**：`94e3457`（含 PR #13 Phase A、PR #14 组件拆分、PR #15 修复 1 P1 + 3 P2、PR #16 Wave 3 前端收口）
- **真实测试环境**：Docker `postgres:16-alpine`（全部 10 个迁移已 `migrate deploy`、`db:seed` 预置 4 角色账号）+ Next.js 15.5.31 生产构建（`next start`）+ Google Chrome `158.0.8127.36` + `@playwright/test`
- **目录与依赖红线核验**：仅新增/编辑 `playwright.config.ts`、`e2e/*.ts`、`docs/specs/qa-reports/final-signoff-report.md`，以及 `package.json`（仅增 `devDependencies.@playwright/test` 与 `scripts.test:e2e`）与同步的 `package-lock.json`。**未修改任何业务实现代码，未改动 `.github/workflows/ci.yml`**。

---

## 1. 发版签核门禁结论

> **最终结论：通过（GO）—— 满足发版签核门禁。**

| 门禁项 | 要求 | 实测结果 | 结论 |
| --- | --- | --- | --- |
| 全量校验链路 | `npm ci` + `prisma generate` + `typecheck` + `lint` + `test` + `build` | 全部 exit `0` | PASS |
| P0 AC 通过率 | 100% 且 P0 缺陷清零 | `AC-01~06`, `AC-14~16`, `AC-24~25`, `AC-31~35`, `AC-39~42`, `AC-45`, `AC-48` 全部 PASS，P0=0 / P1=0 | PASS |
| 多角色 E2E 与真实库集成 | `OWNER` / `PMO` / `PM` / `MEMBER` 关键闭环 | Playwright `16 passed (1.0m)`，无 console/pageerror/5xx 报错 | PASS |

---

## 2. 自动化测试与构建结果

| 命令 | 结果 | 详情 |
| --- | --- | --- |
| `npm ci` | PASS | `added 497 packages, and audited 504 packages`（验证 `package.json` 与 `package-lock.json` 同步） |
| `npx prisma generate` | PASS | Prisma Client `v6.19.3` |
| `npm run typecheck` | PASS | 0 错误（含 `playwright.config.ts` 与 `e2e/`） |
| `npm run lint` | PASS | `No ESLint warnings or errors`（含 `playwright.config.ts` 与 `e2e/`） |
| `npm test` | PASS | `24 passed (24)` 测试文件，`141 passed (141)` 用例（耗时 `7.96s`；较 Phase A 的 139 例新增 PR #15 的 2 条回归测试） |
| `npm run build` | PASS | Next.js 生产构建通过，`.next` 完整产出 |
| `npm run test:e2e` | PASS | `16 passed (1.0m)`（5 个 spec 文件，真实 PostgreSQL 16 + `next start` + Chrome） |

### 新增 E2E / 真实库集成测试文件

| 文件 | 用例数 | 主要覆盖 |
| --- | --- | --- |
| `e2e/01-auth-settings-search.spec.ts` | 3 | `AC-02`, `AC-05`, `AC-06`, `AC-07`, `AC-49`, `AC-50`, PR #15 空白密码 |
| `e2e/02-personal-workspace-and-theme.spec.ts` | 3 | `AC-08`, `AC-09`, 4 角色 Light/Dark 主题与全主路由零 5xx/console 错误 |
| `e2e/03-ppm-projects-reports-finance.spec.ts` | 3 | `AC-10~13`, `AC-15`, `AC-18`, `AC-21~25`, `AC-35~43`, PR #15 全部其余 3 项 |
| `e2e/04-timesheets-resources.spec.ts` | 2 | `AC-20`, `AC-26~34` |
| `e2e/05-api-integration-matrix.spec.ts` | 5 | `AC-01`, `AC-03`, `AC-14`, `AC-16`, `AC-17`, `AC-19`, `AC-44~48`, `AC-50` 健康探针 |
| **合计** | **16** | — |

---

## 3. PR #15 修复复验（1 P1 + 3 P2）

| 原 Phase A 编号 | 修复内容 | Phase B 复验方式 | 结论 |
| --- | --- | --- | --- |
| **P1-待确认 (`AC-15`/`AC-40`)** | 重激活 `CANCELLED` 项目清空 `cancelledAt`/`cancelReason`/`releasedBudget`，并在审计日志保留原止损值 | `e2e/03` 真实 DB 全链路（`CANCELLED` → `ACTIVE`）+ `vitest` `project-reactivation-budget-cap.test.ts`（7 例） | **VERIFIED PASS** |
| **P2 (`AC-35`/`AC-42`)** | `POST .../finance/costs` 统一先校验财务关账期锁（`403`），再校验 `autoLaborCosting`（`409`） | `e2e/03` 真实 DB 设 `financialClosedThrough` 后 `POST LABOR` 实测返回 `403` + `vitest` `finance-costs-gates.test.ts`（13 例） | **VERIFIED PASS** |
| **P2 (`AC-05`)** | `POST /api/v1/auth/password` 拒绝 8 位以上纯空格密码（`400`） | `e2e/01` 真实 API 传入 `"        "` 实测返回 `400` + `vitest` | **VERIFIED PASS** |
| **P2 (`AC-25`/`AC-45`)** | `DELETE .../reports/[reportId]` 写入 `REPORT_DELETED` 审计日志 | `e2e/03` 真实 DB 删除周报后查 `/api/v1/audit-logs?action=REPORT_DELETED` 实测命中 + `vitest` | **VERIFIED PASS** |

---

## 4. `AC-01 ~ AC-50` 逐条验收矩阵

> 图例：`E2E` = Playwright 浏览器 UI；`Real-DB API` = Playwright 连接真实 PostgreSQL + `next start` API 集成测试；`Phase A` = `src/app/api/v1/__tests__/` API 单测；`Unit` = `src/lib/__tests__/` 纯算法单测。

| AC | P0 | 结论 | 证据来源与要点 |
| --- | :-: | :---: | --- |
| `AC-01` | ✓ | PASS | `e2e/05`（合成邮箱错误登录 `401`、连续触发 `429` 限流且不影响预置 `OWNER`）+ `Unit` (`rate-limit.test.ts`) |
| `AC-02` | ✓ | PASS | `e2e/01`（`orbit_session` 含 `HttpOnly`, `SameSite=Lax`, `Path=/`；登出后 `/auth/me` 返回 `401`） |
| `AC-03` | ✓ | PASS | `e2e/05`（新注册外部租户访问企业项目/任务均 `>=403`，`/search` 返回空数组）+ `Phase A` (`search-api.test.ts`) |
| `AC-04` | ✓ | PASS | `Phase A` (`core-p0-gates.test.ts`：`ADMIN` 越权 `403`、唯一 `OWNER` 降级/删除 `400`、双 `OWNER` 可删除 `200`) |
| `AC-05` | ✓ | PASS | `e2e/01`（UI 修改语言持久化、`POST /auth/password` 改密与回滚、拒绝纯空格密码 `400`）+ `Phase A`（`mustChangePassword` 清除、限流 `429`） |
| `AC-06` | ✓ | PASS | `e2e/01`（双浏览器会话列表 `isCurrent` 标识、UI 弹窗吊销另一端并实测 `401`）+ `Phase A`（越权吊销 `404`） |
| `AC-07` | | PASS | `e2e/01`（`PERSONAL` ↔ `ENTERPRISE` 实时切换及 `/auth/me` 校验）+ `e2e/02` |
| `AC-08` | | PASS | `e2e/02`（个人待办创建 `isMyDay`、`/my-day` 可见、`completed: true` 写入 `completedAt`、其他用户访问隔离、`/inbox` 与 `/schedule` 无错渲染） |
| `AC-09` | | PASS | `e2e/02`（`MEMBER` 访问 `/my-tasks` 正常渲染，无 console/5xx 报错） |
| `AC-10` | | PASS | `e2e/03`（`AGILE` 模板转立项传 `endDate` 后 `autoScheduleDates: false`，生成任务 `assigneeId` 均为 `null`）+ `Unit` (`project-templates.test.ts`) |
| `AC-11` | | PASS | `e2e/03`（WBS 增删任务与页面渲染）+ `Unit` (`wbs.test.ts`, `wbs-rollup.test.ts`) |
| `AC-12` | | PASS | `e2e/03`（里程碑置 `DONE` 自动 `progress = 100`）+ `Unit` (`wbs-rollup.test.ts`) |
| `AC-13` | | PASS | `e2e/03`（企业空间非 `ProjectMember` 的 `MEMBER` 改他人项目任务返回 `403`） |
| `AC-14` | ✓ | PASS | `e2e/05`（`ON_HOLD` 写入 `pausedAt`，`ACTIVE` 恢复 `shiftIncompleteTasks` 仅顺延未完成任务，已完成任务日期不变） |
| `AC-15` | ✓ | PASS | `e2e/03`（非 `PMO` 终止 `403`；`PMO` 终止后 `ragStatus=RED`、`cancelledAt`、`releasedBudget>=0`；重激活清空字段符合 PR #15） |
| `AC-16` | ✓ | PASS | `e2e/05`（`POST .../tasks/[taskId]/split` 创建 `newProject` 并迁移子树） |
| `AC-17` | | PASS | `e2e/05`（FS 依赖创建 `201`、重复 `409`、环路 `400`）+ `Unit` (`cpm.test.ts`) |
| `AC-18` | | PASS | `e2e/03`（甘特图 Tab 冒烟渲染无错）+ `Unit` (`gantt.test.ts`) |
| `AC-19` | | PASS | `e2e/05`（同 `Program` 非里程碑跨项目依赖拦截 `400`，含 `MILESTONE` 允许创建并标 `isCrossProject: true`） |
| `AC-20` | | PASS | `e2e/04`（`MEMBER` 维护节假日 `403`，`PMO` 新增假日 `201`） |
| `AC-21` | | PASS | `e2e/03`（看板 Tab 冒烟渲染无错） |
| `AC-22` | | PASS | `e2e/03`（基线 Tab 冒烟渲染无错）+ `Unit` (`baseline.test.ts`) |
| `AC-23` | | PASS | `e2e/03`（RAID Tab 冒烟渲染无错） |
| `AC-24` | ✓ | PASS | `e2e/03`（未审批交付物阻断里程碑 `DONE` 返回 `400`，审批后放行 `200`）+ `Phase A`（`MEMBER` 审批 `403`） |
| `AC-25` | ✓ | PASS | `e2e/03`（UI `ReportEditDialog` 编辑周报 `200`、删除写 `REPORT_DELETED` 审计）+ `Phase A`（`CRITICAL` EVM 反西瓜 `400`、`REPORT_UPDATED`） |
| `AC-26` | | PASS | `e2e/04`（`MEMBER` 创建岗位 `403`，`PMO` 创建 `201`） |
| `AC-27` | | PASS | `e2e/04`（`userId: null` 通用岗位占位 `PROPOSED` → `PMO` 确认 `CONFIRMED`） |
| `AC-28` | | PASS | `e2e/04`（`/resources` 3 层热力图页面无错渲染）+ `Unit` (`resource-capacity.test.ts`) |
| `AC-29` | | PASS | `e2e/04`（新增假日后 `/resources` 正常加载）+ `Unit` (`resource-capacity.test.ts`) |
| `AC-30` | | PASS | `e2e/04`（`quick-log` 按 UTC 周一归一化并自动创建工时单）+ `Unit` (`timesheet.test.ts`) |
| `AC-31` | ✓ | PASS | `e2e/04` + `Phase A`（A 项目 PM 不可审批 B 项目分片 `403`，可审批本项目分片 `200`） |
| `AC-32` | ✓ | PASS | `e2e/04` + `Phase A`（自审本人提交工时分片返回 `403`） |
| `AC-33` | ✓ | PASS | `e2e/04`（批准冻结 `unitRateSnapshot`、驳回缺理由 `400`）+ `Phase A` |
| `AC-34` | ✓ | PASS | `e2e/04`（PM 调用 `REOPEN` 返回 `403`，`PMO` 重开 `200` 并清空 `unitRateSnapshot`）+ `Phase A` |
| `AC-35` | ✓ | PASS | `e2e/03`（关账期锁覆盖 `POST`/`PATCH`/`DELETE` 手工费用 `403`，且优先于 `409`）+ `Phase A`（工时关账锁 `403`） |
| `AC-36` | | PASS | `e2e/03`（`/api/v1/ppm/portfolios` 与 `/portfolios` 聚合渲染）+ `Unit` (`ppm.test.ts`) |
| `AC-37` | | PASS | `e2e/03`（`/portfolios` 视图渲染）+ `Unit` (`ppm.test.ts`) |
| `AC-38` | | PASS | `e2e/03`（`PM` 提需求自评、`MEMBER` 校准打分 `403`）+ `Unit` (`ppm.test.ts`) |
| `AC-39` | ✓ | PASS | `e2e/03`（驳回缺意见 `400`、转立项缺 `endDate`/`ownerId` `400`、正常转立项 `200`、重复转换 `400`） |
| `AC-40` | ✓ | PASS | `e2e/03`（`CANCELLED` 重激活校验并清空止损字段）+ `Phase A`（`409 BUDGET_CAP_EXCEEDED` 全路径） |
| `AC-41` | ✓ | PASS | `Phase A`（`enforceDemandIntake` 禁直建 `ACTIVE` 与执行期 `BudgetLine` 锁 `403`） |
| `AC-42` | ✓ | PASS | `e2e/03`（开放期手工 `POST` `LABOR` 返回 `409`）+ `Phase A`（`PATCH` 同理 `409`） |
| `AC-43` | | PASS | `e2e/03`（UI `CostEditDialog` 编辑费用金额并返回实时 `{ cost, evm }`）+ `Phase A`（`COST_UPDATED` 审计） |
| `AC-44` | | PASS | `e2e/05`（`GET .../finance` 返回 `financeBundle.evm` 含 `bac`/`pvBasis` 并回填周快照）+ `Unit` (`evm.test.ts`) |
| `AC-45` | ✓ | PASS | `e2e/05`（`MEMBER` 访问审计日志与导出返回 `403`；CSV 与 `ppm-pack` 导出 `200`）+ `Unit` (`csv.test.ts` 公式防注入) |
| `AC-46` | | PASS | `e2e/05`（WBS CSV `preview` 零错误与 `commit` `201` 两阶段原子导入）+ `Unit` (`csv.test.ts`) |
| `AC-47` | | PASS | `e2e/05`（`/api/v1/notifications` 返回 `unreadCount`） |
| `AC-48` | ✓ | PASS | `e2e/05`（拦截 `127.0.0.1` 与 `169.254.169.254` SSRF `400`、`secretPreview` 脱敏、`dryRun: true` 记录 `SKIPPED`）+ `Unit` (`webhook.test.ts` 验签) |
| `AC-49` | | PASS | `e2e/01`（`Ctrl+K` 命令面板真实调用 `/api/v1/search` 高亮命中项目并跳转详情页）+ `Phase A` |
| `AC-50` | | PASS（含 P2 观察） | `e2e/01`（`en-US` ↔ `zh-CN` 切换持久化）+ `e2e/05`（`/api/health` 返回 `200`, `database: "connected"`, `Cache-Control: no-store`） |

---

## 5. 缺陷与优化观察汇总

### P0 / P1 缺陷
- **无（0 项）**。

### P2 体验/国际化观察（不阻塞发版）

#### `[P2-UX] AC-50`：`en-US` 模式下部分外壳与看板文案仍为硬编码中文
- **归属**：`03-UX`
- **复现步骤**：
  1. 以 `demo@orbitplan.local` 登录并进入 `/settings?tab=account`。
  2. 将语言切换为 `English`（`en-US`）并保存，刷新跳转 `/dashboard`。
  3. 观察页面：侧边栏导航项（`Dashboard`, `Projects`, `Portfolios (PPM)`, `Resources`, `Timesheets` 等）已正常切换英文，但以下文案仍显示中文：
     - `src/components/layout/app-shell.tsx:561`：分组标题 `"专注与日程"` / `"企业协作"`
     - `src/components/layout/app-shell.tsx:609`：搜索触发按钮 `"搜索或执行操作…"`
     - `src/components/layout/app-shell.tsx:621-622`：`title` / `aria-label` `"展开侧边栏"` / `"收起侧边栏"`
     - `src/components/ui/theme-switcher.tsx:25-26, 254`：主题名 `"深空靛蓝"` / `"靛蓝"` 与 `aria-label="外观与主题设置"`
     - 仪表盘部分卡片标题（如 `"近期关键里程碑"`、`"高优风险与问题预警"`）
- **预期**：`en-US` 模式下上述外壳与高频卡片文案同步接入 `next-intl` 消息文件（`messages/en-US.json` / `messages/zh-CN.json`）。
- **影响**：不影响功能与数据完整性，建议在下一轮 i18n 收口迭代处理。

---

## 6. Light / Dark 视觉与运行时稳定性核验

- `e2e/02` 遍历了 4 个角色（`OWNER` / `PMO` / `PM` / `MEMBER`）共 18 次主路由访问（`/dashboard`, `/projects`, `/portfolios`, `/resources`, `/timesheets`, `/governance`, `/settings`, `/settings/members`, `/my-tasks`）：
  - Light 模式 `body` 背景亮度 > 0.7；通过主题切换器切至曜石（`dark`）后 `html[data-appearance="dark"]` 跨路由保持生效，`body` 背景亮度均 < 0.35、前景色亮度均 > 0.5，无明显白底或不可读深字回归。
  - 全程 `console.error` = 0、`pageerror` = 0、`HTTP >= 500` = 0。
