# OrbitPlan REST API 契约规约（v1.4）

> 基线来源：`src/app/api/**` 全量 **75 个路由文件**（基线提交 `cd05aa3`，PR #10–#43 已合入）  
> 文档内容：全局约定 + 现有 75 个路由完整契约表 + v1.1、v1.2、v1.3 与 v1.3.1 / v1.4（PR #37–#43）Delta 契约汇总。

---

## 1. 全局约定

### 1.1 认证与鉴权层次
- **会话凭证**：Cookie `orbit_session`（`HttpOnly`、`SameSite=Lax`、HTTPS 下 `Secure`、有效期 30 天，DB 存 SHA-256 `tokenHash`）。
- **统一入口**：除 `/api/health`、`/api/v1/auth/login`、`/api/v1/auth/register`、`/api/v1/auth/logout` 及定时任务 `/api/v1/cron/reset-demo` 外，全部强制调用 `requireApiAuth()`，未登录统一返回 `401`；服务端组件内通过 `React.cache()` 请求内去重。
- **定时任务凭证**：`GET /api/v1/cron/reset-demo` 不走 Cookie 会话，而是强制校验 `Authorization: Bearer <CRON_SECRET>`（`timingSafeEqual` 定长比对）；未配置 `CRON_SECRET` 时直接返回 `503` 防止无鉴权裸跑。
- **空间角色权限快捷标记**（定义于 `src/lib/permissions.ts`）：
  - `canEditTask`：`MEMBER+`（>=20）
  - `canCreateProject` / `canApproveTimesheet`：`PROJECT_MANAGER+`（>=30）
  - `canManagePortfolio`：`PMO+`（>=40）
  - `canManageWorkspace`：`ADMIN+`（>=50）
  - `OWNER`（60）：仅 `OWNER` 可授/撤/移除 `OWNER`
- **项目级细粒度授权**（定义于 `src/lib/project-access.ts`）：
  - `canManageProject`：`PERSONAL` 空间，或 `ENTERPRISE` 下 `PMO+` / `Project.ownerId === userId` / `ProjectMember.role === "PM"`。
  - `canMutateProjectTasks(auth, projectId, opts?)`：`canEditTask` 且（`PERSONAL` / `PMO+` / 项目 owner / 任意 `ProjectMember` 记录）；**v1.3-1b 默认拦截终态项目（`COMPLETED`/`CANCELLED`/`ARCHIVED` 返回 `403`）**，仅 `RAID` 路由显式传 `{ allowTerminalStatus: true }`。
  - `canApproveProjectTimesheet`（v1.2-1 统一）：严禁自审；`ENTERPRISE` 下须 `canApproveTimesheet` 且（`PMO+` / `ownerId` / `ProjectMember.role === "PM"`）。

### 1.2 标准状态码与特殊结构化错误

| HTTP 状态码 | 含义与触发场景 |
| :---: | :--- |
| `200` / `201` | 成功读取或更新 / 成功创建资源 |
| `400` | Zod 参数校验失败、非法状态转移、环路依赖、交付物门禁、结项阻塞门禁、里程碑挂子项、AI 自定义 WBS 严格校验失败、个人空间调用经营简报、双口径反西瓜校验未通过（含 `ANTI_WATERMELON_OVERRIDE_REQUIRED`）等 |
| `401` | 未登录、凭证无效/过期，或 Cron 令牌缺失/错误 |
| `403` | RBAC 权限不足、非项目成员越权/禁报工、严禁自审、立项门禁、预算/财务/任务终态锁、交付物防解绑/删门禁、行级关账期锁、基线/变更 PMO 门禁、导出数据集越权、非演示空间/非 `OWNER` 触发重置 |
| `404` | 资源不存在或属于其他租户空间（防 ID 枚举） |
| `409` | 唯一编号冲突、重复依赖、`autoLaborCosting` 防重算、`BUDGET_CAP_EXCEEDED` 预算帽特批拦截、非空项目禁硬删、已提交/已批/已实施/已引用 `CHANGE` 变更单禁删 |
| `429` | 触发 Postgres 原子共享速率限制（附 `Retry-After`） |
| `500` / `503` | 服务端异常 / `/api/health` 数据库不可达或 `/api/v1/cron/reset-demo` 未配置 `CRON_SECRET` |

**预算帽特批拦截响应（`409 Conflict`）**：
```json
{
  "code": "BUDGET_CAP_EXCEEDED",
  "error": "预算将超出所属项目组合/项目群预算帽，请填写特批理由后二次确认提交",
  "budgetCapWarnings": ["项目群 PG-01 预计 BAC ¥1,200,000 将超出预算帽 ¥1,000,000"]
}
```

**项目直改健康度反西瓜拦截响应（`400 Bad Request`，v1.3-1b 新增）**：
```json
{
  "code": "ANTI_WATERMELON_OVERRIDE_REQUIRED",
  "error": "当前客观挣值指标处于严重偏差（CRITICAL），将项目健康度设为 GREEN 必须填写偏差解释理由"
}
```

**项目结项门禁拦截响应（`400 Bad Request`，v1.2-1 新增）**：
```json
{
  "error": "项目收尾门禁未通过：仍存在未关闭的收尾阻塞项，请先完成阻塞项后再结项",
  "blockers": ["未完成叶子任务 2 项：...", "未关闭的 CRITICAL 级 RAID 1 项：..."]
}
```

### 1.3 出站 Webhook 签名与事件目录
- **请求头**：`X-OrbitPlan-Event`、`X-OrbitPlan-Timestamp`、`X-OrbitPlan-Signature`（`sha256=<hex>`，HMAC-SHA256）。
- **13 类事件目录**（`src/lib/webhook.ts`）：`*`, `project.created`, `project.updated`, `project.deleted`, `wbs.imported`, `task.completed`, `raid.critical`, `report.published`, `timesheet.submitted`, `timesheet.reviewed`, `demand.reviewed`, `demand.converted`, `member.changed`。

---

## 2. 现有 75 个 API 路由契约表

### 2.1 健康检查与认证会话（8 路由）

| Method | Path | 权限 / 限流 | 核心参数 / 响应 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | 公开 | 无 → `{ status, app, version, database, latencyMs, uptimeSeconds, timestamp }`（`Cache-Control: no-store`） | `200`, `503` |
| `POST` | `/api/v1/auth/login` | 公开，共享限流 30 次/5m（IP+email） | `{ email, password }` → 设置 `orbit_session`；采用 `checkRateLimitShared`（PR #25） | `200`, `400`, `401`, `429` |
| `POST` | `/api/v1/auth/register` | 公开，共享限流 15 次/10m（IP） | `{ name, email, password(>=8) }` → 自动建个人空间与会话；`checkRateLimitShared`（PR #25） | `201`, `400`, `409`, `429` |
| `POST` | `/api/v1/auth/logout` | 公开 | 吊销当前 DB `Session` 并清空 Cookie | `200` |
| `GET` / `PATCH` | `/api/v1/auth/me` | 登录 | `GET` 返回 `AuthContextDTO`；`PATCH` `{ name?, locale?, avatarUrl? }` | `200`, `400`, `401` |
| `POST` | `/api/v1/auth/password` | 登录，共享限流 10 次/10m | `{ currentPassword, newPassword(8..128, trim后>=8), revokeOtherSessions? }`；`checkRateLimitShared`（PR #25） | `200`, `400`, `401`, `429` |
| `GET` | `/api/v1/auth/sessions` | 登录 | 返回本人活跃会话列表并标识 `isCurrent` | `200`, `401` |
| `DELETE` | `/api/v1/auth/sessions/[sessionId]` | 登录（仅本人） | 精准吊销指定会话（删当前会话同步清 Cookie；越权/不存在 `404`） | `200`, `401`, `404` |

### 2.2 工作空间、成员、节假日与沙箱重置（8 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/workspaces` | 登录 | 创建工作空间 `{ name, description?, switchToNew? }` | `200`, `201`, `400` |
| `POST` | `/api/v1/workspaces/switch` | 登录 | `{ workspaceId }` → 更新 `Session.activeWorkspaceId` | `200`, `400`, `403` |
| `PATCH` | `/api/v1/workspaces/[workspaceId]` | `canManageWorkspace` | `{ name?, description?, enforceDemandIntake?, financialClosedThrough? }`；写 `WORKSPACE_UPDATED` | `200`, `400`, `403` |
| `POST` | `/api/v1/workspaces/[workspaceId]/reset-demo` | 仅当前空间 `OWNER` + 白名单 slug，共享限流 2 次/5m | **（PR #40）** 事务清空并重播两个演示沙箱（含解除 `financialClosedThrough` 与账号标志复位），不删 `Workspace / User / Session`；非演示空间一律 `403`；`no-store` | `200`, `401`, `403`, `429`, `500` |
| `GET` / `POST` | `/api/v1/workspaces/[workspaceId]/members` | `canManageWorkspace` | 新增/邀请 `{ email, name, password?, role }`；写 `MEMBER_ADDED` | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/workspaces/[workspaceId]/members/[memberId]` | `canManageWorkspace`（动 `OWNER` 须 `OWNER`） | 禁止移除或降级末位 `OWNER` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/workspaces/holidays` | `GET` 登录；`POST` `PMO+` / `ADMIN+` | Upsert `{ date, name, isWorkday }` | `200`, `201`, `400`, `403` |
| `DELETE` | `/api/v1/workspaces/holidays/[holidayId]` | `PMO+` / `ADMIN+` | 删除节假日/补班记录 | `200`, `403`, `404` |

### 2.3 个人待办（2 路由）

| Method | Path | 权限 | 核心 Query / Body 参数 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/personal/todos` | 登录（按 `workspaceId + userId` 隔离） | Query: `completed`, `from`, `to`, `priority`, `search`, `tag`, `view`；Body 支持 `projectId?` + **`linkedTaskId?`**（PR #25：校验同空间、自动补齐 `projectId`、归属冲突返回 `400`） | `200`, `201`, `400` |
| `PATCH` / `DELETE` | `/api/v1/personal/todos/[todoId]` | 登录（本人） | 更新或删除待办；`PATCH` 切换/清空 `projectId`（未传 `linkedTaskId`）自动将 `linkedTaskId` 置 `null`（PR #25） | `200`, `400`, `404` |

### 2.4 项目与项目成员（3 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects` | `GET` 登录；`POST` `canCreateProject` | Query: `search`, `status`；`POST` 受 `enforceDemandIntake` 门禁，`ProjectSummary` 含 `totalTaskCount`（PR #24） | `200`, `201`, `400`, `403`, `409` |
| `GET` / `PATCH` / `DELETE` | `/api/v1/projects/[projectId]` | `GET` 登录；`PATCH` `canManageProject`；`DELETE` `PMO+`/`ADMIN+`（PR #23 收紧） | `PATCH` 遵循 `PROJECT_STATUS_TRANSITIONS`、`→ COMPLETED` 强检阻塞项 + `closureSummary`、`COMPLETED → ACTIVE` 限 PMO+ 必填 `reopenReason`、`ON_HOLD` 恢复顺延同步 `!autoScheduleDates` 项目 `endDate`（PR #31）；**非同值直改 `ragStatus = "GREEN"` 过双口径反西瓜门禁（缺 `ragOverrideReason` 返回 `400 ANTI_WATERMELON_OVERRIDE_REQUIRED`，PR #32）**；`DELETE` 有 7 类业务引用返回 `409` | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` / `DELETE` | `/api/v1/projects/[projectId]/members` | `GET` 登录；`POST`/`DELETE` `canManageProject` | `{ userId, role }`（`DELETE` Query `userId`）管理 `ProjectMember` | `200`, `201`, `400`, `404` |

### 2.5 WBS 任务、依赖、模板、AI 草案、结构调整、拆分与导入（9 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects/[projectId]/tasks` | `GET` 登录；`POST` `canMutateProjectTasks` | `POST` 未传 `estimatedHours` 默认 **`null`**（PR #26）；拒绝 `MILESTONE` 作父节点（`400`）；**终态项目返回 `403`（PR #32）** | `200`, `201`, `400`, `403`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/tasks/[taskId]` | `canMutateProjectTasks` | 含 `cascadeDependents`/`respectCalendar`、里程碑交付物/父级约束；改 `progress`/`status`/`estimatedHours` 返回 `warnings[]`；**终态项目 `403`** | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/projects/[projectId]/tasks/apply-template` | `canMutateProjectTasks` | **（PR #24/#41）** 预设模板、同空间源项目复制或 `mode: "custom"`（AI 草案写入，经 `validateCustomWbsNodesStrict` 强校验：叶子 `≤2000h`、父 `≤120000h`、深 `≤3`、节点 `1..60`），拦截挂载至 `MILESTONE`；**终态项目 `403`** | `201`, `400`, `403`, `404` |
| `POST` | `/api/v1/projects/[projectId]/ai/wbs-draft` | `canMutateProjectTasks`，共享限流 10 次/5m | **（PR #41）** 零落库纯预览 `{ goal, style?, baseStartDate?, durationWeeks?, teamSize? }`；双引擎（`llm` / `rules`）透明回显，强制 `Cache-Control: no-store` | `200`, `400`, `401`, `403`, `404`, `429`, `500` |
| `POST` | `/api/v1/projects/[projectId]/tasks/[taskId]/structure` | `canMutateProjectTasks` | **（PR #24）** 行内结构操作（`indent`/`outdent`/`moveUp`/`moveDown`）；**终态项目 `403`** | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/projects/[projectId]/tasks/[taskId]/split` | `canManageProject` + 终态锁 | 拆分新项目并保留原项目 `TimesheetEntry`（`taskId: null`）；写 `PROJECT_SPLIT`；**终态项目 `403`（PR #32）** | `201`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/projects/[projectId]/tasks/import` | `canMutateProjectTasks` | 两阶段校验预览/事务导入；**终态项目 `403`** | `201`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/dependencies` | `GET` 登录；`POST` `canMutateProjectTasks` | 同 `Program` 跨项目里程碑依赖（`isCrossProject`），防环路/重复；**终态项目 `403`** | `200`, `201`, `400`, `403`, `404`, `409` |
| `DELETE` | `/api/v1/projects/[projectId]/dependencies/[dependencyId]` | `canMutateProjectTasks` | 删除依赖关系；**终态项目 `403`** | `200`, `403`, `404` |

### 2.6 项目治理（基线、RAID、交付物、周报与 AI 周报草稿，9 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects/[projectId]/baselines` | `GET` 登录；`POST` `canManageProject`（重设生效基线须 `PMO+`） | **（PR #26 升级）** 同步固化 `BaselineTaskSnapshot.isLeaf`、`BaselineBudgetSnapshot` 与 `bacSnapshot`；企业重设生效基线须关联已批 `CHANGE` 或 `>=5` 字 `rebaselineReason`，写 `BASELINE_CREATED`/`BASELINE_REBASELINED` | `200`, `201`, `400`, `403`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/baselines/[baselineId]` | `canManageProject`（重设/停用/删除生效基线须 `PMO+`） | **（PR #26 升级）** `PATCH` 按真实 `otherActive` 判定激活 vs 重设并沿用既有变更依据；`ENTERPRISE` 非 PMO 停用/删除生效基线返回 `403`；写 `BASELINE_ACTIVATED`/`DEACTIVATED`/`REBASELINED` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/raid` | `GET` 登录；`POST` `canMutateProjectTasks`（`allowTerminalStatus: true`） | **（PR #26/#32）** `CHANGE` 支持影响天数/预算与初始 `DRAFT`/`SUBMITTED`；终态项目允许复盘补录 RAID | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/raid/[itemId]` | `canMutateProjectTasks`（`allowTerminalStatus: true`；变更审批限 `PMO+`） | **（PR #26/#32）** `CHANGE` 防重放伪造审批、非 PMO 禁改意见或已批影响字段；**`DELETE` 严禁删除 `SUBMITTED`/`APPROVED`/`IMPLEMENTED` `CHANGE` 或被预算行/基线引用项（`409`，事务内复检），允许删除后写 `RAID_DELETED` 审计** | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/deliverables` | `GET` 登录；`POST` `canMutateProjectTasks` | 交付物清单维护（空串 `taskId` 归一 `null`）；**终态项目 `403`（PR #32）** | `200`, `201`, `400`, `403`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/deliverables/[deliverableId]` | `canMutateProjectTasks`（审批/改 `taskId`/改已批/删已关联或 `SUBMITTED`/`APPROVED` 须 `canManageProject`） | **（PR #32 加固）** 空串 `taskId` 归一 `null`；写 `DELIVERABLE_UPDATED` / `DELIVERABLE_DELETED` 审计；**终态项目 `403`** | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/reports` | `GET` 登录；`POST` `canManageProject` | **（PR #26 升级）** 双口径反西瓜（`health` **或** `healthWithPending === "CRITICAL"` 设 `GREEN` 无理由 `400`）；快照增加已批/待批人工、含待批 CPI 与缺估算叶子数 | `200`, `201`, `400`, `404` |
| `POST` | `/api/v1/projects/[projectId]/ai/status-report-draft` | `canManageProject`，共享限流 10 次/5m | **（PR #42）** 零落库纯预览 `{ periodLabel?, focusNote? }`；服务端实时聚合 EVM/基线/RAID 事实，反西瓜单调钳制严禁洗绿，字段硬截断对齐 `createReportSchema`；`no-store` | `200`, `400`, `401`, `403`, `404`, `429`, `500` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/reports/[reportId]` | `canManageProject` | **（PR #28 对齐）** `PATCH` 同步补齐 `healthWithPending`/`cpiWithPending` 反西瓜校验与 `REPORT_UPDATED`；`DELETE` 写 `REPORT_DELETED` | `200`, `400`, `404` |

### 2.7 项目财务与 EVM（7 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/projects/[projectId]/finance` | 登录 | 返回预算、费用、快照与双口径 EVM（`acWithPending`/`cpiWithPending`/`healthWithPending`/`baselineBac`/`baselinePv`/`baselineEv`/`budgetDeltaFromBaseline`/`autoLaborCosting`/`estimateCoveragePct`；`pvBacSource` 恒 `"LIVE_BAC"`，PR #31） | `200`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/finance/budgets` | `GET` 登录；`POST` `canManageProject`（非 `PLANNING` 须 `PMO+`） | **（PR #23/#26 升级）** 终态 `COMPLETED/ARCHIVED/CANCELLED` 一律 `403`；企业空间关联 `changeRaidItemId` 须已批准（`400`）；校验 `budgetCap`（`409`） | `200`, `201`, `400`, `403`, `404`, `409` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/finance/budgets/[budgetId]` | 同上 | 同上（未传 `changeRaidItemId` 时保留原历史绑定，兼容编辑其他字段） | `200`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/projects/[projectId]/finance/costs` | `canManageProject` | **（PR #23 升级）** 企业空间仅 `ACTIVE` 可写（否则 `403`）；先关账锁（`403`）再防重算（`409`） | `201`, `400`, `403`, `404`, `409` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/finance/costs/[costId]` | `canManageProject` | 企业空间仅 `ACTIVE` 可写（`403`）；关账锁优先于 `409` | `200`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/projects/[projectId]/finance/evm-snapshots` | `canManageProject` | `{ mode: "AUTO_BACKFILL" }` 或 `{ mode?: "MANUAL", label, notes? }` | `200`/`201`, `400`, `404` |
| `DELETE` | `/api/v1/projects/[projectId]/finance/evm-snapshots/[snapshotId]` | `canManageProject` | 删除历史 EVM 快照 | `200`, `404` |

### 2.8 资源池与休假（9 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/resources/departments` | `GET` 登录；`POST` `canManagePortfolio` | `{ name, code?, description? }` | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/resources/departments/[departmentId]` | `canManagePortfolio` | 更新/删除部门 | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` | `/api/v1/resources/roles` | `GET` 登录；`POST` `canManagePortfolio` | `{ name, hourlyRate, currency?, description? }` | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/resources/roles/[roleId]` | `canManagePortfolio` | 更新/删除岗位费率（不影响已冻结 `unitRateSnapshot`） | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` | `/api/v1/resources/profiles` | `GET` 登录；`POST` `canManagePortfolio` | Upsert 成员产能与费率档案 | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/resources/allocations` | `GET` 登录；`POST` `canManageProject` | 通用占位、非 PMO 仅 `PROPOSED`、>100% 冲突检测（与热力图共用 `computeUtilizationPct`，零产能有需求一致 `999%`，PR #31） | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/resources/allocations/[allocationId]` | `canManageProject`（锁定须 `PMO+`） | 超载冲突检测与审计 | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/resources/time-off` | `GET` 登录；`POST` `canManagePortfolio` | 登记请假记录 | `200`, `201`, `400`, `403`, `404` |
| `DELETE` | `/api/v1/resources/time-off/[timeOffId]` | `canManagePortfolio` | 删除请假记录 | `200`, `403`, `404` |

### 2.9 工时与项目分片审批（3 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `PUT` | `/api/v1/timesheets` | `GET` 登录；`PUT` `canEditTask`（本人） | **（PR #23/#31 升级）** 审批队列统一纳入 `ProjectMember(role=PM)`；企业 `PLANNING` 禁报工（`400`），非成员 `403`；**关账锁改为按明细行 `workDate`**：冻结行须原样回传（跳过可编辑校验链防死锁），删改冻结行 `403` | `200`, `400`, `403` |
| `POST` | `/api/v1/timesheets/quick-log` | `canEditTask`（本人） | 同上：`PLANNING` 禁报工（`400`）、企业非成员 `403`、按 `workDate <= closedThrough` 判关账（`403`） | `200`/`201`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/timesheets/[timesheetId]/action` | 本人（`SUBMIT`/`RECALL`）；非本人且 `canApproveTimesheet` 的 `owner`/`PM`/`PMO+`（`APPROVE`/`REJECT`）；`PMO`/`ADMIN`（`REOPEN`） | `PLANNING` 锁、严禁自审、**按所涉明细行 `workDate` 校验关账锁（PR #31）**、冻结费率快照、审计与通知 | `200`, `400`, `403`, `404` |

### 2.10 PPM 组合、项目群与需求立项（7 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/ppm/portfolios` | `GET` 登录；`POST` `canManagePortfolio` | `GET` 返回实时 `ExecutiveSummaryDTO` 三级聚合 | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/ppm/portfolios/[portfolioId]` | `canManagePortfolio` | 组合更新/删除 | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/ppm/programs` | `GET` 登录；`POST` `canManagePortfolio` | 项目群列表/创建 | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/ppm/programs/[programId]` | `canManagePortfolio` | 项目群更新/删除 | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/ppm/demands` | `GET` 登录；`POST` `canEditTask` | 需求池四维自评与 `roleEstimates[]` | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/ppm/demands/[demandId]` | 发起人（`DRAFT/REJECTED`）或 `PMO+` | 独立校准分仅 `PMO+` | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/ppm/demands/[demandId]/action` | 按 `validateDemandTransition` | 评审流转与 `CONVERT` 一键立项（含 `budgetCap` 门禁 `409`） | `200`, `400`, `403`, `404`, `409` |

### 2.11 治理审计、通知、Webhook、导出与全局搜索（8 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/audit-logs` | `canManagePortfolio` | 多维筛选、分页检索 | `200`, `403` |
| `GET` / `PATCH` | `/api/v1/notifications` | 登录（仅本人） | 未读筛选 / 批量已读 | `200`, `400` |
| `PATCH` / `DELETE` | `/api/v1/notifications/[notificationId]` | 登录（本人） | 单条已读切换 / 删除 | `200`, `400`, `404` |
| `GET` / `POST` | `/api/v1/webhooks` | `canManageWorkspace` | SSRF 校验，响应仅返回 `secretPreview` | `200`, `201`, `400`, `403` |
| `PATCH` / `DELETE` | `/api/v1/webhooks/[endpointId]` | `canManageWorkspace` | 支持 `rotateSecret: true` | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/webhooks/[endpointId]/test` | `canManageWorkspace` | `{ dryRun?: boolean }`（默认 `true`） | `200`, `403`, `404` |
| `GET` | `/api/v1/exports` | **（PR #32 收紧）** `audit-logs`/`portfolios`/`demands`/`ppm-pack` 限 `PMO+`；`finance`/`project-pack` 限 `canManageProject`；`timesheets` 按本人/负责项目逐行过滤 | 10 类 `dataset`，`csv`（防公式注入）/ `xls`；非 PMO 审批人「周总工时」仅汇总可见明细行防侧信道；财务导出按 `CAPEX`/`OPEX` 工时拆行（零值跳过） | `200`, `400`, `403`, `404` |
| `GET` | `/api/v1/search` | 登录（严格空间隔离） | `q`（1..80）, `types?`, `limit?`（默认 20，上限 50） | `200`, `400`, `401` |

### 2.12 定时任务与企业级 AI 副驾驶（2 路由）

| Method | Path | 权限 / 限流 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/cron/reset-demo` | `Authorization: Bearer <CRON_SECRET>`（`timingSafeEqual`） | **（PR #40）** Vercel Cron 每日 `0 19 * * *`（北京时间 03:00）调用，事务清空并重播两个演示沙箱；未配置密钥返回 `503`；`Cache-Control: no-store` | `200`, `401`, `500`, `503` |
| `POST` | `/api/v1/ai/executive-brief` | 仅 `ENTERPRISE` + `canManagePortfolio`，共享限流 10 次/5m | **（PR #42）** 零落库纯预览 `{ perspective: "investor" \| "pmo" }`；实时聚合 PPM/需求/变更/工时/资源/RAID/里程碑事实，固定三段结构 + `markdown` 导出；双引擎透明降级；`no-store` | `200`, `400`, `401`, `403`, `429`, `500` |

---

## 3. v1.1 Delta API 契约（`GAP-01 ~ GAP-06` — ✅ 已交付）

全部 6 项 Delta 契约已由 PR #12 / #15 / #16 完成前后端闭环并经 Phase A/B 验收通过：`PATCH .../reports/[reportId]`（反西瓜与审计）、`POST/PATCH/DELETE .../finance/costs`（关账期锁优先于 `409` + 费用编辑）、`PATCH /auth/me` + `POST /auth/password` + `GET/DELETE /auth/sessions`、`PATCH /projects/[projectId]`（重激活 `budgetCap` 校验与止损字段清理留痕）、`GET /api/v1/search`。

---

## 4. v1.2 Delta API 契约汇总（PR #23 ~ PR #28 — ✅ 已交付）

| PR | 变更范围 | 核心契约变化 |
| :---: | :--- | :--- |
| **#23** | 项目生命周期 / 财务 / 工时 | 显式 `PROJECT_STATUS_TRANSITIONS`、`→ COMPLETED` 硬门禁返回 `400 { error, blockers }`、`COMPLETED → ACTIVE` 限 PMO+；`DELETE /projects/[projectId]` 收紧为 PMO+/ADMIN+ 且有 7 类关联数据 `409`；企业费用仅 `ACTIVE` 可写、终态预算永锁；`PLANNING` 禁报工、非成员 `403`、统一 `ProjectMember(role=PM)` 工时审批与 `/timesheets` SSR 视图 |
| **#24** | WBS 模板与结构操作 | 新增 `POST .../tasks/apply-template`（预设模板或跨项目复制）与 `POST .../tasks/[taskId]/structure`（缩进/升降级/排序）；全接口拒绝 `MILESTONE` 作为父节点；`ProjectSummary` 新增 `totalTaskCount` |
| **#25** | `GAP-08` / `GAP-09` | `PersonalTodo` 新增 `linkedTaskId` + `linkedTask`（空间校验、自动补全 `projectId`、归属冲突 `400`、改清项目自动解绑）；`auth/{login,register,password}` 切换为异步 `checkRateLimitShared`（Postgres 原子限流 + 降级回退） |
| **#26** | `v1.2-4` EVM / 基线 / 变更 / 估算 | `POST /tasks` 默认 `estimatedHours: null`；`PATCH /tasks/[taskId]` 返回非阻塞 `warnings[]`；`baselines` 冻结 `bacSnapshot`/`BaselineBudgetSnapshot`/`isLeaf` 并保护重设/停用/删除；`raid` 新增 `CHANGE` 审批状态机、影响字段锁与防重放伪造；`budgets` 强制关联已批 `CHANGE`；`reports` 新增双口径反西瓜与成本/估算快照 |
| **#28** | 周报 `PATCH` 双口径对齐 | `PATCH /api/v1/projects/[projectId]/reports/[reportId]` 补传 `healthWithPending` / `cpiWithPending` 至 `evaluateReportRagOverride`，消除与 `POST` 的校验差异 |

---

## 5. v1.3 Delta API 与产品契约汇总（PR #30 ~ PR #35 — ✅ 已交付）

| PR | 变更范围 | 核心契约变化 |
| :---: | :--- | :--- |
| **#30 / #35** | 公开使用手册 `/guide` | 新增免登录静态页 `/guide`（不查库、不重定向已登录用户），支持 `/login?demo=owner\|pmo\|pm\|dev`（兼容 `?demo=1`）分角色预填；严格 4 档字号回归测试锁死，A4 打印自动全展开三角色/矩阵/FAQ |
| **#31** | EVM / 行级关账 / 休假 / CPM | `computeProjectEvm` 接入 `autoLaborCosting`、`PV`/`EV` 统一 `LIVE_BAC` 并增补只读 `baselinePv`/`baselineEv`/`budgetDeltaFromBaseline`、`EV=0 ∧ AC>0` 取 `EAC=AC+BAC`；工时关账统一按 `workDate`（冻结行跳过可编辑校验防死锁）；休假周统一 `computeUtilizationPct`（`999%`）；`/dashboard` 排除终态并叠加日历；CPM 根任务逻辑 `ES=0`、`ON_HOLD` 恢复同步顺延项目 `endDate` |
| **#32** | 治理侧门 / 终态锁 / 导出 RBAC | `PATCH /projects/[projectId]` 非同值切 `GREEN` 校验 `ragOverrideReason`（缺理由 `400 ANTI_WATERMELON_OVERRIDE_REQUIRED`）；`deliverables` 禁非管理者解绑/换绑/改已批/删已关联或 `SUBMITTED`/`APPROVED`（`403` + 空串归一 `null` + 审计）；`raid` 禁删 `SUBMITTED`/`APPROVED`/`IMPLEMENTED` `CHANGE` 或被引用项（`409` + 事务复检 + `RAID_DELETED`）；终态项目锁定 10 个任务/依赖/交付物路由文件（`403`，`RAID` 豁免）；`/api/v1/exports` 收紧全数据集 RBAC、防总工时侧信道、财务工时按 `CAPEX`/`OPEX` 拆行 |
| **#33** | 全屏模式 / UTC 日期 / 前端闭环 | WBS/甘特/看板 `F` 键全屏（`z-40`、`Esc` 防误关）；`src/lib/date-key.ts` 全局替换 14 组件纯日期格式化；`ProjectOverrideDialog` 对接 `409`/`400`；`buildTimesheetSaveEntries` 纯函数原样回传冻结行，矩阵按单元格冻结；休假冲突徽标、财务 Tab 即时刷新、`/my-tasks?taskId=` |
| **#34** | 角色分组导航与差异化工作台 | `(app)/layout.tsx` 并行注入 `pendingDemands`/`pendingChanges`/`pendingTimesheets` 角标；`navigation.ts` 驱动 6 级角色分组降噪导航；`dashboard-role.ts` 驱动投资人/PMO/PM/成员 4 套差异化工作台视角，止损卡统一 `decision.killList.length`（`ACTIVE`/`ON_HOLD` + `needsKillReview`） |

---

## 6. `v1.3.1 + v1.4` Delta API 与产品契约汇总（PR #37 ~ PR #43 — ✅ 已交付）

| PR | 变更范围 | 核心契约变化 |
| :---: | :--- | :--- |
| **#37** | Portal 全局浮层与快捷键 | 新增 `ClientPortal` 包裹 `Dialog`/`Drawer`/`CommandPalette`/全屏层；8 处进场动画改 `backwards`；`WorkspaceSwitcher` 外点关闭修复；全屏 `F` 键限 `wbs/kanban/gantt` 且模态打开时屏蔽 |
| **#38** | 基线标记 / 快照去重 / 止损聚焦 | `ProjectFinancialSummaryDTO` 新增 `hasActiveBaseline`；`ensureWeeklyEvmSnapshot` 使用纯 UTC ISO 周键 + `txClient.$transaction` 成员调用 + `pg_advisory_xact_lock` 去重；`/portfolios` 支持 `?filter=kill` 聚焦视图 |
| **#39** | 向晓科技官网与品牌换代 | `/` 重构为向晓科技官网（匿名 0 查库、登录不强跳）；`/guide` 在 `SITE_CONFIG.showPublicGuide = false` 时 `redirect("/#resources")`；演示账号显示名全面更新（邮箱与密码不变） |
| **#40** | 演示沙箱自动/手动重置 | 新增 `GET /api/v1/cron/reset-demo`（`CRON_SECRET` 定长比对，未配 `503`）与 `POST /api/v1/workspaces/[workspaceId]/reset-demo`（`OWNER` + 白名单 slug + 2 次/5m 限流）；`DEMO_WORKSPACE_SLUGS` 收口至客户端安全的 `demo-accounts.ts`；重置事务复位 `financialClosedThrough` 与账号标志并保留登录态 |
| **#41** | AI 双引擎底座 + AI WBS | 新增 `src/lib/ai/client.ts`（默认 DeepSeek OpenAI 兼容端点，无 Key/超时/校验失败无感降级规则引擎）与 `POST /api/v1/projects/[projectId]/ai/wbs-draft`（零落库 `no-store`）；扩展 `POST .../tasks/apply-template` 支持 `mode: "custom"` + `validateCustomWbsNodesStrict`（叶子 `≤2000h`、父 `≤120000h`、深 `≤3`、总数 `1..60`） |
| **#42** | AI 周报草稿 + AI 经营/治理简报 | 新增 `POST /api/v1/projects/[projectId]/ai/status-report-draft`（实时查库事实 + 反西瓜单调钳制 + 长度截断对齐 + 零写库）与 `POST /api/v1/ai/executive-brief`（仅 `ENTERPRISE` `400` + `canManagePortfolio` `403` + 三段固定结构与 `markdown` 导出 + 10 次/5m 共享限流） |
| **#43** | `v1.4` QA/E2E 回归 | 同步 `e2e/helpers.ts` 演示账号展示名与注释，新增 `e2e/06-v1.4-website-sandbox-ai.spec.ts`（6 用例）及 `docs/specs/qa-reports/v1.4-e2e-report.md` |
