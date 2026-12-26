# QA Phase A 验收报告（后端 API 与治理门禁）

- **测试分支**：`test/qa-phase-a-api-gates`
- **基线提交（`origin/main`）**：`e03a7d1`（含 PR #11、PR #12 `GAP-01 ~ GAP-06` 后端修补与新接口）
- **依据文档**：`docs/specs/03-api-contract.md`、`docs/specs/04-acceptance-checklist.md`（`AC-01 ~ AC-50`）
- **目录红线核验**：仅新增 `src/app/api/v1/__tests__/*.test.ts` 与 `docs/specs/qa-reports/phase-a-api-report.md`；**未修改任何业务实现代码**。
- **测试边界说明**：遵循仓库既有 API 单测约定（参考 `src/app/api/health/__tests__/route.test.ts`），本轮 API 路由测试对 `@/lib/db`（Prisma）进行 Mock 校验路由鉴权、状态机、门禁拦截、审计参数与序列化契约。真实 PostgreSQL 集成测试与 Playwright 多角色 E2E 留待 Phase B / CI 闭环。

---

## 1. 自动化验证结果

命令：`npm run typecheck && npm run lint && npm test && npm run build`（exit `0`）

| 检查项 | 结果 | 详情 |
| --- | --- | --- |
| `npm run typecheck` | PASS | 0 错误 |
| `npm run lint` | PASS | `No ESLint warnings or errors` |
| `npm test` | PASS | `24 passed (24)` 测试文件，`139 passed (139)` 用例（耗时 `7.95s`；其中本轮新增 **6 个文件 / 56 个用例**） |
| `npm run build` | PASS | Next.js 生产构建通过，全部 API 与页面路由编译成功 |

### 新增测试文件明细

| 测试文件 | 用例数 | 覆盖范围 |
| --- | --- | --- |
| `src/app/api/v1/__tests__/reports-anti-watermelon.test.ts` | 9 | `GAP-01` / `AC-25` |
| `src/app/api/v1/__tests__/finance-costs-gates.test.ts` | 12 | `GAP-02` & `GAP-04` / `AC-35`, `AC-42`, `AC-43` |
| `src/app/api/v1/__tests__/auth-profile-password-sessions.test.ts` | 13 | `GAP-03` / `AC-05`, `AC-06` |
| `src/app/api/v1/__tests__/project-reactivation-budget-cap.test.ts` | 6 | `GAP-05` / `AC-40`, `AC-41` |
| `src/app/api/v1/__tests__/search-api.test.ts` | 4 | `GAP-06` / `AC-49` |
| `src/app/api/v1/__tests__/core-p0-gates.test.ts` | 12 | `AC-04`, `AC-24`, `AC-31 ~ AC-35`, `AC-41` |
| **小计（新增）** | **56** | — |

> 说明：首轮执行 `npm test` 时 `core-p0-gates.test.ts` 出现 2 个测试 Mock 形状缺失（`makeTimesheet` 未提供 `serializeTimesheet` 所需的 `createdAt` / `updatedAt` 及分片 `timesheetId`），仅修正测试文件后重跑全绿，非业务代码缺陷。

---

## 2. `AC-xx` 验收覆盖矩阵

### 2.1 本轮 Phase A 已通过自动化测试覆盖（重点 Delta + 核心 P0 门禁）

| AC 编号 | 级别 / 来源 | 验收结论 | 自动化断言要点 |
| --- | --- | --- | --- |
| **`AC-04`** | P0 基线 | PASS | `ADMIN` 不可修改、提升或移除 `OWNER`（`403`）；唯一 `OWNER` 自我降级或移除返回 `400`；存在 >= 2 名 `OWNER` 时允许移除另一名（`200`） |
| **`AC-05`** | P0 Delta (`GAP-03`) | PASS（含 1 条 P2 观察） | `PATCH /auth/me` 未登录 `401`、非法 `avatarUrl`/`locale`/空 `name` `400`、空体不写库、正常更新并规范化空头像与审计；`POST /auth/password` 错密 `401`、同密/短密 `400`、成功改密清除 `mustChangePassword: false` 并按 `revokeOtherSessions` 吊销其他会话、写 `PASSWORD_CHANGED` 审计、10 次/10 分钟限流 `429` |
| **`AC-06`** | P0 Delta (`GAP-03`) | PASS | `GET /auth/sessions` 仅查当前用户活跃会话并准确标记 `isCurrent`；`DELETE /auth/sessions/[id]` 越权/不存在 `404`、吊销他端不清理当前 Cookie、吊销当前会话清理 Cookie |
| **`AC-24`** | P0 基线 | PASS | 里程碑存在未 `APPROVED` 交付物时置 `DONE` 或 `progress=100` 返回 `400`；普通 `MEMBER` 审批/驳回交付物返回 `403` |
| **`AC-25`** | P0 基线 + Delta (`GAP-01`) | PASS（含 1 条 P2 观察） | `PATCH .../reports/[reportId]` 未登录 `401`、越权 `403`、`CRITICAL` EVM 下切 `GREEN` 缺理由或空白理由返回 `400`、清掉既有 `GREEN` 报告理由返回 `400`、实时财务 bundle 为空时回退 `evmHealthSnapshot` 仍拦截 `400`、填写理由保存并写 `REPORT_UPDATED`、仅在 `syncProjectRag: true` 时同步 `Project.ragStatus` |
| **`AC-31`** | P0 基线 | PASS | 项目 A 的 PM 不可审批项目 B 的工时分片（`403`）；仅可审批本项目分片（`200`） |
| **`AC-32`** | P0 基线 | PASS | 即使 `OWNER`/`PMO`，自审本人提交的工时分片均返回 `403` |
| **`AC-33`** | P0 基线 | PASS | 审批分片时冻结 `unitRateSnapshot` |
| **`AC-34`** | P0 基线 | PASS | `REOPEN` 仅允许 `PMO+` 操作（PM 调用 `403`、缺原因 `400`），重开后清除 `unitRateSnapshot`（`200`） |
| **`AC-35`** | P0 基线 + Delta (`GAP-02`) | PASS（含 1 条 P2 观察） | 工时动作命中 `financialClosedThrough` 返回 `403`；手工费用 `POST`（`incurredDate <= D`）、`PATCH`（原日期在关账期或改入关账期）、`DELETE`（原日期在关账期）均返回 `403` |
| **`AC-40`** | P0 基线 + Delta (`GAP-05`) | PASS（含 1 条 P1 待确认） | `ARCHIVED -> ACTIVE`、`CANCELLED -> PLANNING` 超 `budgetCap` 无特批原因返回 `409 BUDGET_CAP_EXCEEDED`；提供 `budgetCapOverrideReason` 放行并审计（`200`）；`BAC = 0` 不误拦（`200`） |
| **`AC-41`** | P0 基线 | PASS | `enforceDemandIntake` 开启时，非 `PMO` 直建 `ACTIVE`/`ON_HOLD` 或将 `ON_HOLD -> ACTIVE` 返回 `403`，建 `PLANNING` 放行（`201`）；项目进入 `ACTIVE` 后，非 `PMO` 对 `BudgetLine` 执行 `POST`/`PATCH`/`DELETE` 返回 `403`，`PMO` 在预算帽内可新增（`201`） |
| **`AC-42`** | P0 基线 + Delta (`GAP-02`) | PASS | `autoLaborCosting: true` 时手工 `POST` `category === "LABOR"` 或 `PATCH` 改为 `LABOR` 均返回 `409`；关闭 `autoLaborCosting` 后允许手工录入 `LABOR`（`201`） |
| **`AC-43`** | P1 Delta (`GAP-04`) | PASS | 未关账期 `PATCH .../finance/costs/[costId]` 更新金额/类型/科目后返回 `{ cost, evm }` 并记录 `COST_UPDATED` 审计；不存在返回 `404` |
| **`AC-49`** | P1 Delta (`GAP-06`) | PASS | `GET /api/v1/search` 未登录 `401`、缺/空/超长 `q` 及非法 `types`/`limit` 返回 `400`；5 类实体查询全部严格携带 `activeWorkspace.id` 租户条件并交错聚合；传 `types` 时仅查询指定类别 |

### 2.2 既有单元测试已覆盖的纯算法模块

仓库已有 `src/lib/__tests__/` 下 17 个单元测试文件（`cpm`, `evm`, `ppm`, `wbs`, `wbs-rollup`, `gantt`, `baseline`, `timesheet`, `resource-capacity`, `project-governance`, `project-templates`, `permissions`, `password`, `rate-limit`, `csv`, `webhook`, `search`）及 `src/app/api/health/__tests__/route.test.ts`，全部通过。

### 2.3 留待 Phase B（真实 DB 集成 / Playwright E2E / 后续 API 补测）的 AC

- **认证与租户**：`AC-01`（登录/注册限流端到端）、`AC-02`（Cookie 属性与登出失效）、`AC-03`（跨租户真实 CRUD 全端点隔离）
- **个人空间与工作台**：`AC-07 ~ AC-09`
- **项目/WBS/拆分/止损**：`AC-10 ~ AC-16`（含 `ON_HOLD` 顺延、`CANCELLED` 释放资源、`split` 事务迁移）
- **甘特/CPM/跨项目依赖/日历**：`AC-17 ~ AC-21`
- **基线与 RAID**：`AC-22`, `AC-23`
- **资源池与热力图**：`AC-26 ~ AC-29`
- **工时补齐**：`AC-30`（quick-log 与周一归一化 API 级）
- **PPM/需求/EVM 快照**：`AC-36 ~ AC-39`, `AC-44`
- **审计导出/导入/通知/Webhook/i18n**：`AC-45 ~ AC-48`, `AC-50`（UI 切换持久化部分；`/api/health` 已有单测）

---

## 3. 发现的问题与设计观察（不改动业务代码，供 `02-Core` 确认/修复）

未发现阻断性 **P0** 缺陷。静态走查与测试期间记录以下 4 项问题/观察：

### [P1-待确认] `AC-15` / `AC-40`：重激活 `CANCELLED` 项目未重置止损残留字段
- **定位**：`src/app/api/v1/projects/[projectId]/route.ts:249-295`
- **现象**：从 `ON_HOLD` 恢复 `ACTIVE` 时代码会清除 `pausedAt = null`（L251-253），但从 `CANCELLED` 重激活为 `ACTIVE`/`PLANNING` 时，虽然 `GAP-05` 正确执行了 `budgetCap` 校验，但 `cancelledAt`、`cancelReason` 与 `releasedBudget` 仍保留原止损值未被清除。
- **复现步骤**：
  1. 以 `PMO` 将项目 A 设为 `CANCELLED`（填写 `cancelReason`，记录 `cancelledAt` 与 `releasedBudget`）。
  2. 以 `PMO` 调用 `PATCH /api/v1/projects/{projectId}` 将 `status` 改为 `ACTIVE`（若超帽附带 `budgetCapOverrideReason`）。
  3. 观察返回的项目记录：`status` 已变为 `ACTIVE`，但 `cancelledAt`、`cancelReason`、`releasedBudget` 仍保留旧值。
- **建议**：请 `02-Core` 与产品确认期望语义——若需保留历史痕迹应写入审计/独立字段并注明口径；若要求业务状态自洽，重激活时应清空 `cancelledAt`、`releasedBudget`（或归零）并视情况保留/清理 `cancelReason`。

### [P2-低] `AC-35` / `AC-42`：手工费用 `POST` 与 `PATCH` 拦截优先级不一致
- **定位**：
  - `src/app/api/v1/projects/[projectId]/finance/costs/route.ts:56-81`（先查 `autoLaborCosting` 返回 `409`，后查关账期返回 `403`）
  - `src/app/api/v1/projects/[projectId]/finance/costs/[costId]/route.ts:81-118`（先查关账期返回 `403`，后查 `autoLaborCosting` 返回 `409`）
- **复现步骤**：
  1. 在已设置 `financialClosedThrough = 2026-12-31` 的工作空间中，对开启 `autoLaborCosting: true` 的项目：
  2. 调用 `POST /api/v1/projects/{projectId}/finance/costs`，传 `category: "LABOR"`、`incurredDate: "2026-12-15"` → 返回 `409`。
  3. 调用 `PATCH /api/v1/projects/{projectId}/finance/costs/{costId}`，对原日期 `2026-12-15` 的费用传 `category: "LABOR"` → 返回 `403`。
- **建议**：统一将财务关账锁（`403`）置于防重算（`409`）之前，语义更一致（已关账期间不可产生任何变更）。

### [P2-低] `AC-05`：修改密码接口未拒绝纯空格 8 位以上字符串
- **定位**：`src/app/api/v1/auth/password/route.ts:13-16`
- **现象**：`newPassword` 仅校验 `z.string().min(8).max(128)`，未校验 `trim().length` 或非空白要求。
- **复现步骤**：调用 `POST /api/v1/auth/password`，传入正确 `currentPassword` 与 `newPassword: "        "`（8 个空格），校验将通过并写入纯空格密码哈希。
- **建议**：补充 `.refine((v) => v.trim().length >= 8, ...)`（或同步检查注册接口策略保持一致）。

### [P2-低] `AC-25` / `AC-45`：`DELETE /api/v1/projects/[projectId]/reports/[reportId]` 未记录审计日志
- **定位**：`src/app/api/v1/projects/[projectId]/reports/[reportId]/route.ts:171-194`
- **现象**：`GAP-01` 要求的 `PATCH` 已正确写入 `REPORT_UPDATED`，但 `DELETE` 删除周报后直接返回 `{ ok: true }`，未调用 `emitGovernanceEvent`。
- **复现步骤**：调用 `DELETE /api/v1/projects/{projectId}/reports/{reportId}` 删除一份已发布周报，检查 `AuditLog` 无对应删除事件。
- **建议**：如后续强化治理可追溯性，可在 `DELETE` 补写 `REPORT_DELETED` 审计日志（`GAP-01` 本身未强制要求，故仅作观察项）。

---

## 4. 下一步建议（Phase B）

1. 在带真实 PostgreSQL 的测试环境补齐 Playwright 多角色 E2E（`OWNER` / `PMO` / `PM` / `MEMBER`）覆盖 `AC-01 ~ AC-03`、`AC-07 ~ AC-23`、`AC-26 ~ AC-30`、`AC-36 ~ AC-39`、`AC-44 ~ AC-48`、`AC-50`。
2. 请 `02-Core` 对上述 `[P1-待确认]`（重激活 `CANCELLED` 残留字段）与 3 条 `[P2-低]` 观察项给出处理结论。
