# OrbitPlan REST API 契约规约（v1.1）

> 基线来源：`src/app/api/**` 全量 **68 个路由文件**（基线提交 `993eb37`，PR #12 + #15 + #18 已合入）  
> 文档内容：全局约定 + 现有 68 个路由完整契约表 + 6 项已交付 Delta 契约与 PR #15 边界加固记录（`GAP-01 ~ GAP-06`）。

---

## 1. 全局约定

### 1.1 认证与鉴权层次
- **会话凭证**：Cookie `orbit_session`（`HttpOnly`、`SameSite=Lax`、HTTPS 下 `Secure`、有效期 30 天，DB 存 SHA-256 `tokenHash`）。
- **统一入口**：除 `/api/health`、`/api/v1/auth/login`、`/api/v1/auth/register`、`/api/v1/auth/logout` 外，全部强制调用 `requireApiAuth()`，未登录统一返回 `401`。
- **空间角色权限快捷标记**（定义于 `src/lib/permissions.ts`）：
  - `canEditTask`：`MEMBER+`（>=20）
  - `canCreateProject` / `canApproveTimesheet`：`PROJECT_MANAGER+`（>=30）
  - `canManagePortfolio`：`PMO+`（>=40）
  - `canManageWorkspace`：`ADMIN+`（>=50）
  - `OWNER`（60）：仅 `OWNER` 可授/撤/移除 `OWNER`
- **项目级细粒度授权**（定义于 `src/lib/project-access.ts`）：
  - `canManageProject`：`PERSONAL` 空间，或 `ENTERPRISE` 下 `PMO+` / `Project.ownerId === userId` / `ProjectMember.role === "PM"`。
  - `canMutateProjectTasks`：`canEditTask` 且（`PERSONAL` / `PMO+` / 项目 owner / 任意 `ProjectMember` 记录）。

### 1.2 标准状态码与特殊结构化错误

| HTTP 状态码 | 含义与触发场景 |
| :---: | :--- |
| `200` / `201` | 成功读取或更新 / 成功创建资源 |
| `400` | Zod 参数校验失败、非法状态转移、环路依赖、交付物门禁拦截、反西瓜校验未通过等 |
| `401` | 未登录或凭证无效/过期 |
| `403` | RBAC 权限不足、非项目成员越权、严禁自审、立项门禁、预算锁、财务关账期锁 |
| `404` | 资源不存在或属于其他租户空间（防 ID 枚举） |
| `409` | 唯一编号冲突、重复依赖、`autoLaborCosting` 防重算、`BUDGET_CAP_EXCEEDED` 预算帽特批拦截 |
| `429` | 触发登录/注册/改密速率限制 |
| `500` / `503` | 服务端异常 / `/api/health` 数据库不可达 |

**预算帽特批拦截响应（`409 Conflict`）**：
```json
{
  "code": "BUDGET_CAP_EXCEEDED",
  "error": "预算将超出所属项目组合/项目群预算帽，请填写特批理由后二次确认提交",
  "budgetCapWarnings": ["项目群 PG-01 预计 BAC ¥1,200,000 将超出预算帽 ¥1,000,000"]
}
```
前端捕获 `code === "BUDGET_CAP_EXCEEDED"` 后应弹窗展示 `budgetCapWarnings`，收集用户输入并回传 `budgetCapOverrideReason` 重试。

### 1.3 出站 Webhook 签名与事件目录
- **请求头**：
  - `X-OrbitPlan-Event`：事件类型（测试为 `webhook.ping`）
  - `X-OrbitPlan-Timestamp`：ISO-8601 UTC 时间戳
  - `X-OrbitPlan-Signature`：`sha256=<hex>`（HMAC-SHA256，签名原文 `${timestamp}.${rawBody}`）
- **13 类事件目录**（`src/lib/webhook.ts`）：`*`, `project.created`, `project.updated`, `project.deleted`, `wbs.imported`, `task.completed`, `raid.critical`, `report.published`, `timesheet.submitted`, `timesheet.reviewed`, `demand.reviewed`, `demand.converted`, `member.changed`。

---

## 2. 现有 68 个 API 路由契约表

### 2.1 健康检查与认证会话（8 路由）

| Method | Path | 权限 / 限流 | 核心参数 / 响应 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | 公开 | 无 → `{ status, app, version, database, latencyMs, uptimeSeconds, timestamp }`（`Cache-Control: no-store`） | `200`, `503` |
| `POST` | `/api/v1/auth/login` | 公开，限流 30 次/5m（IP+email） | `{ email, password }` → 设置 `orbit_session`，返回用户信息与空间 | `200`, `400`, `401`, `429` |
| `POST` | `/api/v1/auth/register` | 公开，限流 15 次/10m（IP） | `{ name, email, password(>=8) }` → 自动建个人空间与会话 | `201`, `400`, `409`, `429` |
| `POST` | `/api/v1/auth/logout` | 公开 | 吊销当前 DB `Session` 并清空 Cookie | `200` |
| `GET` / `PATCH` | `/api/v1/auth/me` | 登录 | `GET` 返回 `AuthContextDTO`（user, sessionId, activeWorkspace, role, permissions, workspaces）；`PATCH` `{ name?, locale?, avatarUrl? }` 更新资料与语言偏好（PR #12） | `200`, `400`, `401` |
| `POST` | `/api/v1/auth/password` | 登录，限流 10 次/10m | `{ currentPassword, newPassword(8..128, trim后>=8拒绝纯空格), revokeOtherSessions? }`；清除 `User.mustChangePassword` 并写 `PASSWORD_CHANGED` 审计（PR #12/#15） | `200`, `400`, `401`, `429` |
| `GET` | `/api/v1/auth/sessions` | 登录 | 返回本人活跃会话列表并标识 `isCurrent`（PR #12） | `200`, `401` |
| `DELETE` | `/api/v1/auth/sessions/[sessionId]` | 登录（仅本人） | 精准吊销指定会话（删当前会话同步清 Cookie；越权/不存在 `404`，PR #12） | `200`, `401`, `404` |

### 2.2 工作空间、成员与节假日（7 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/workspaces` | 登录 | 创建工作空间 `{ name, description?, switchToNew? }` | `200`, `201`, `400` |
| `POST` | `/api/v1/workspaces/switch` | 登录 | `{ workspaceId }` → 更新 `Session.activeWorkspaceId` | `200`, `400`, `403` |
| `PATCH` | `/api/v1/workspaces/[workspaceId]` | `canManageWorkspace` | `{ name?, description?, enforceDemandIntake?, financialClosedThrough? }`；写 `WORKSPACE_UPDATED` | `200`, `400`, `403` |
| `GET` / `POST` | `/api/v1/workspaces/[workspaceId]/members` | `canManageWorkspace` | 新增/邀请 `{ email, name, password?(初始默认 Orbit1234!), role }`；写 `MEMBER_ADDED` + 通知/Webhook | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/workspaces/[workspaceId]/members/[memberId]` | `canManageWorkspace`（动 `OWNER` 须本人是 `OWNER`） | `{ role }`；禁止移除或降级末位 `OWNER`；写 `MEMBER_ROLE_UPDATED` / `MEMBER_REMOVED` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/workspaces/holidays` | `GET` 登录；`POST` `PMO+` / `ADMIN+` | Upsert `{ date, name, isWorkday }`；写 `CALENDAR_UPDATED` | `200`, `201`, `400`, `403` |
| `DELETE` | `/api/v1/workspaces/holidays/[holidayId]` | `PMO+` / `ADMIN+` | 删除节假日/补班记录；写 `CALENDAR_UPDATED` | `200`, `403`, `404` |

### 2.3 个人待办（2 路由）

| Method | Path | 权限 | 核心 Query / Body 参数 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/personal/todos` | 登录（按 `workspaceId + userId` 隔离） | Query: `completed`, `from`, `to`, `priority`, `search`, `tag`, `view`；Body: `{ title, notes?, isMyDay?, priority?, dueDate?, tags?, projectId? }` | `200`, `201`, `400` |
| `PATCH` / `DELETE` | `/api/v1/personal/todos/[todoId]` | 登录（本人） | 更新或删除待办（同步维护 `completedAt`） | `200`, `400`, `404` |

### 2.4 项目与项目成员（3 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects` | `GET` 登录；`POST` `canCreateProject` | Query: `search`, `status`；`POST` 受 `enforceDemandIntake` 门禁（非 PMO 仅 `PLANNING`），支持 `template`（默认不派人）与 `autoScheduleDates` | `200`, `201`, `400`, `403`, `409` |
| `GET` / `PATCH` / `DELETE` | `/api/v1/projects/[projectId]` | `GET` 登录；`PATCH` `canManageProject`；`DELETE` `ADMIN+` 或 `canCreateProject` 且为 owner | `PATCH` 含状态门禁、重绑组合/项目群与 `ARCHIVED`/`CANCELLED` 重激活 `budgetCap` 校验（`409`）、`ON_HOLD` 冻结 `pausedAt`、`ON_HOLD→ACTIVE` 批量顺延、`CANCELLED` 止损释放未花预算与未来分配、从 `CANCELLED` 重激活时清空 `cancelledAt`/`cancelReason`/`releasedBudget=0` 并在 `AuditLog` 保留原止损快照（PR #12/#15） | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` / `DELETE` | `/api/v1/projects/[projectId]/members` | `GET` 登录；`POST`/`DELETE` `canManageProject` | `{ userId, role }`（`DELETE` Query `userId`）管理 `ProjectMember` | `200`, `201`, `400`, `404` |

### 2.5 WBS 任务、依赖、拆分与导入（6 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects/[projectId]/tasks` | `GET` 登录；`POST` `canMutateProjectTasks` | `{ parentId?, title, description?, type?, status?, priority?, assigneeId?, startDate?, endDate?, estimatedHours?, progress? }`；事务重算 WBS 汇总 | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/tasks/[taskId]` | `canMutateProjectTasks` | 支持 `cascadeDependents` / `respectCalendar` 级联顺延、`status ↔ progress` 双向同步、**里程碑交付物 `APPROVED` 门禁**、任务指派自动加入 `ProjectMember`；事务重算汇总 | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/projects/[projectId]/tasks/[taskId]/split` | `canManageProject`（企业空间需满足项目创建/PMO 规则） | `{ name, code?, ownerId?, keepPortfolioProgram? }` → 将子树拆分为新项目，保留原项目关联 `TimesheetEntry`（置 `taskId: null`）；写 `PROJECT_SPLIT` | `201`, `400`, `404`, `409` |
| `POST` | `/api/v1/projects/[projectId]/tasks/import` | `canMutateProjectTasks` | `{ csvText(<=1MB), mode: "preview" \| "commit" }` → 两阶段校验预览/父级优先事务导入；写 `TASK_IMPORTED` | `201`, `400`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/dependencies` | `GET` 登录；`POST` `canMutateProjectTasks` | `{ predecessorId, successorId, type, lagDays }`；支持同 `Program` 跨项目里程碑依赖（`isCrossProject`），防自引用/环路/重复；写 `DEPENDENCY_CREATED` | `200`, `201`, `400`, `404`, `409` |
| `DELETE` | `/api/v1/projects/[projectId]/dependencies/[dependencyId]` | `canMutateProjectTasks` | 删除依赖关系 | `200`, `404` |

### 2.6 项目治理（基线、RAID、交付物、周报，8 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects/[projectId]/baselines` | `GET` 登录；`POST` `canManageProject` | `{ name, description?, setActive? }` → 固化所有 WBS 快照；写 `BASELINE_CREATED` | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/baselines/[baselineId]` | `canManageProject` | `{ name?, description?, isActive? }` | `200`, `400`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/raid` | `GET` 登录；`POST` `canMutateProjectTasks` | Query: `status`, `type`；高/严重级别触发 `RAID_CRITICAL` 通知与 `raid.critical` Webhook；写 `RAID_CREATED` | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/raid/[itemId]` | `canMutateProjectTasks` | 更新/删除 RAID 台账条目 | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/deliverables` | `GET` 登录；`POST` `canMutateProjectTasks` | `{ taskId?, name, category?, version?, status?, ownerId?, dueDate?, artifactUrl?, notes? }` | `200`, `201`, `400`, `403`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/deliverables/[deliverableId]` | `canMutateProjectTasks`（变更为 `APPROVED`/`REJECTED` 须 `canManageProject`） | 置 `SUBMITTED` 自动记录 `submittedAt` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/reports` | `GET` 登录；`POST` `canManageProject` | 发布周报并快照 EVM/进度；反西瓜拦截（`evm.health === "CRITICAL"` 且 `overallRag === "GREEN"` 缺 `ragOverrideReason` 返回 `400`）；支持 `syncProjectRag`；写 `REPORT_PUBLISHED` + 通知/Webhook | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/reports/[reportId]` | `canManageProject` | `PATCH` 含反西瓜校验（`ragOverrideReason`）、`syncProjectRag` 与 `REPORT_UPDATED` 审计（PR #12）；`DELETE` 补写 `REPORT_DELETED` 审计（PR #15） | `200`, `400`, `404` |

### 2.7 项目财务与 EVM（7 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/projects/[projectId]/finance` | 登录 | 返回预算科目、费用列表、实时 EVM 指标、EVM 快照列表（并按需回填本周自动快照） | `200`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/finance/budgets` | `GET` 登录；`POST` `canManageProject`（企业非 `PLANNING` 须 `PMO+`） | `{ name, type, category, plannedAmount, changeRaidItemId?, notes?, budgetCapOverrideReason? }`；校验 `budgetCap`；写 `BUDGET_CREATED` | `200`, `201`, `400`, `403`, `404`, `409` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/finance/budgets/[budgetId]` | `canManageProject`（企业非 `PLANNING` 须 `PMO+`） | 增加预算校验 `budgetCap`（`409`）；写 `BUDGET_UPDATED` / `BUDGET_DELETED` | `200`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/projects/[projectId]/finance/costs` | `canManageProject` | `{ budgetLineId?, title, type, category, amount, incurredDate, vendor?, notes? }`；**先校验关账期锁（`403`），再校验 `autoLaborCosting` 防重算（`409`）**；写 `COST_RECORDED`（PR #12/#15） | `201`, `400`, `403`, `404`, `409` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/finance/costs/[costId]` | `canManageProject` | 关账期锁（`403` 优先于 `409`）；`PATCH` 编辑金额/类型/科目并返回 `{ cost, evm }` + `COST_UPDATED` 审计；`DELETE` 删除并返回最新 `evm` + `COST_DELETED` 审计（PR #12） | `200`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/projects/[projectId]/finance/evm-snapshots` | `canManageProject` | `{ mode: "AUTO_BACKFILL" }` 或 `{ mode?: "MANUAL", label, notes? }` | `200`/`201`, `400`, `404` |
| `DELETE` | `/api/v1/projects/[projectId]/finance/evm-snapshots/[snapshotId]` | `canManageProject` | 删除历史 EVM 快照 | `200`, `404` |

### 2.8 资源池与休假（9 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/resources/departments` | `GET` 登录；`POST` `canManagePortfolio` | `{ name, code?, description? }` | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/resources/departments/[departmentId]` | `canManagePortfolio` | 更新/删除部门 | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` | `/api/v1/resources/roles` | `GET` 登录；`POST` `canManagePortfolio` | `{ name, hourlyRate, currency?, description? }` | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/resources/roles/[roleId]` | `canManagePortfolio` | 更新/删除岗位费率（不影响已冻结 `unitRateSnapshot`） | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` | `/api/v1/resources/profiles` | `GET` 登录；`POST` `canManagePortfolio` | Upsert `{ userId, departmentId?, jobRoleId?, title?, weeklyCapacityHours?, hourlyRateOverride?, skills?, active? }` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/resources/allocations` | `GET` 登录；`POST` `canManageProject` | Query: `jobRoleId`, `projectId`, `status`, `userId`；支持通用岗位占位（`userId: null`）；非 PMO 仅可建 `PROPOSED`；返回 `conflicts` 并触发 >100% 超载告警 | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/resources/allocations/[allocationId]` | `canManageProject`（`PROPOSED→CONFIRMED` 须 `PMO+`） | 同步执行超载冲突检测与审计（`RESOURCE_ALLOCATION_CONFIRMED` / `UPDATED` / `DELETED`） | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/resources/time-off` | `GET` 登录；`POST` `canManagePortfolio` | Query: `userId`；Body: `{ userId, startDate, endDate, reason? }`；写 `CALENDAR_UPDATED` | `200`, `201`, `400`, `403`, `404` |
| `DELETE` | `/api/v1/resources/time-off/[timeOffId]` | `canManagePortfolio` | 删除请假记录；写 `CALENDAR_UPDATED` | `200`, `403`, `404` |

### 2.9 工时与项目分片审批（3 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `PUT` | `/api/v1/timesheets` | `GET` 登录（审批队列校验 `canApproveTimesheet`）；`PUT` `canEditTask`（本人） | Query: `scope`, `status`, `weekStart`；`PUT` `{ weekStart, entries[] }`（UTC 周一归一化，校验关账锁）。*内部逻辑已于 PR #18 拆至 `src/lib/timesheets/*`，HTTP 契约不变* | `200`, `400`, `403` |
| `POST` | `/api/v1/timesheets/quick-log` | `canEditTask`（本人） | `{ projectId, taskId?, hours, workDate, billable?, costType?, notes? }` → 快速累加至当周分片工时 | `200`/`201`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/timesheets/[timesheetId]/action` | 本人（`SUBMIT`/`RECALL`）；非本人 PM/PMO+（`APPROVE`/`REJECT`）；PMO/ADMIN（`REOPEN`） | `{ action, projectId?, comment? }`；校验关账锁（`403`）；`APPROVE` 冻结 `unitRateSnapshot`；写审计、通知与 Webhook | `200`, `400`, `403`, `404` |

### 2.10 PPM 组合、项目群与需求立项（7 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/ppm/portfolios` | `GET` 登录；`POST` `canManagePortfolio` | `GET` 返回实时 `ExecutiveSummaryDTO` 三级聚合 | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/ppm/portfolios/[portfolioId]` | `canManagePortfolio` | `{ name?, description?, strategicTheme?, status?, ragStatus?, ragOverrideReason?, ownerId?, fiscalYear?, budgetCap? }` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/ppm/programs` | `GET` 登录；`POST` `canManagePortfolio` | `{ code, name, description?, portfolioId?, status?, ragStatus?, managerId?, budgetCap?, startDate?, endDate? }` | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/ppm/programs/[programId]` | `canManagePortfolio` | 同上并支持 `ragOverrideReason` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/ppm/demands` | `GET` 登录；`POST` `canEditTask` | Query: `status`；支持四维自评与 `roleEstimates[]`（对照 12 周产能余量） | `200`, `201`, `400`, `403`, `409` |
| `PATCH` / `DELETE` | `/api/v1/ppm/demands/[demandId]` | `EDIT`: 发起人（`DRAFT/REJECTED`）或 `PMO+`；`REVIEW_CALIBRATION`: 仅 `PMO+`；`DELETE`: `PMO+` 或草稿发起人 | 支持独立评审校准评分 `reviewer*Score`；写 `DEMAND_UPDATED` | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/ppm/demands/[demandId]/action` | 按 `validateDemandTransition`（`SUBMIT` 发起人/PMO+，其余 `PMO+`） | `{ action, reviewNotes?, projectCode?, projectName?, ownerId?, template?, startDate?, endDate?, autoScheduleDates?, budgetCapOverrideReason? }`；`APPROVE`/`CONVERT` 触发 `budgetCap` 门禁（`409`）；`CONVERT` 事务建项目 + PM + 模板任务 + 初始预算 | `200`, `400`, `403`, `404`, `409` |

### 2.11 治理审计、通知、Webhook、导出与全局搜索（8 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/audit-logs` | `canManagePortfolio` | Query: `entityType`, `action`, `actorId`, `search`, `from`, `to`, `page`, `pageSize` | `200`, `403` |
| `GET` / `PATCH` | `/api/v1/notifications` | 登录（仅本人） | Query: `filter`（`all`/`unread`）, `limit`；`PATCH` 批量已读 | `200`, `400` |
| `PATCH` / `DELETE` | `/api/v1/notifications/[notificationId]` | 登录（本人） | 单条已读/未读切换 `{ read }` 或删除 | `200`, `400`, `404` |
| `GET` / `POST` | `/api/v1/webhooks` | `canManageWorkspace` | `{ name, url, events[], active?, description?, secret? }`（SSRF 校验，响应仅返回 `secretPreview` 脱敏值） | `200`, `201`, `400`, `403` |
| `PATCH` / `DELETE` | `/api/v1/webhooks/[endpointId]` | `canManageWorkspace` | 支持 `rotateSecret: true` 轮换密钥 | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/webhooks/[endpointId]/test` | `canManageWorkspace` | `{ dryRun?: boolean }`（默认 `true`，仅模拟并记 `SKIPPED` 投递） | `200`, `403`, `404` |
| `GET` | `/api/v1/exports` | 登录（`audit-logs` 须 `PMO+`） | Query: `dataset`（`projects`, `wbs`, `raid`, `timesheets`, `portfolios`, `demands`, `finance`, `audit-logs`, `project-pack`, `ppm-pack`）, `format`（`csv` / `xls`，综合包强制 `xls`）, `projectId?`；写 `DATA_EXPORTED`。*数据集构建已于 PR #18 拆至 `src/lib/exports/*`，HTTP 契约不变* | `200`, `400`, `403`, `404` |
| `GET` | `/api/v1/search` | 登录（按 `activeWorkspace.id` 严格隔离） | Query: `q`（1..80）, `types?`（`project,task,demand,raid,deliverable`）, `limit?`（默认 20，上限 50）（PR #12） | `200`, `400`, `401` |

---

## 3. Delta 增量与修补 API 契约（`GAP-01 ~ GAP-06` — ✅ 已交付）

> 状态：全部 6 项 Delta API 契约已由 `02-Core`（**PR #12 + PR #15**）落地后端、由 `03-UX`（**PR #16**）完成前端接入，并经 `04-QA`（**PR #13 Phase A + PR #17 Phase B**）验收通过。
>
> **PR #15 边界加固记录**（承接 Phase A 审计报告 1 P1 + 3 P2）：
> 1. `PATCH /api/v1/projects/[projectId]`：从 `CANCELLED` 重激活为非 `CANCELLED` 状态时清空 `cancelledAt = null`、`cancelReason = null`、`releasedBudget = 0`，并在 `AuditLog` 保留 `previousCancelledAt` / `previousCancelReason` / `previousReleasedBudget` 快照。
> 2. `POST /api/v1/projects/[projectId]/finance/costs`：关账期锁（`403`）提前至 `autoLaborCosting` 防重算（`409`）之前，与 `PATCH` 拦截优先级一致。
> 3. `POST /api/v1/auth/password`：`newPassword` 增加 `trim().length >= 8` 校验，拒绝纯空格密码。
> 4. `DELETE /api/v1/projects/[projectId]/reports/[reportId]`：删除后补写 `AuditLog(REPORT_DELETED)` 并在 `AUDIT_ACTION_LABELS` 补充中文标签。

### 3.1 `GAP-01`（P0）修补周报编辑反西瓜门禁与审计
- **Endpoint**：`PATCH /api/v1/projects/[projectId]/reports/[reportId]`
- **新增 Body 字段**：`ragOverrideReason?: string | null`（max 1000）、`syncProjectRag?: boolean`
- **新增校验规则**：
  - 取更新后的有效 `overallRag` 与 `ragOverrideReason`，以及最新 EVM（或周报创建时的 `evmHealthSnapshot`）。
  - 若 `evmHealth === "CRITICAL"` 且 `overallRag === "GREEN"` 且 `ragOverrideReason` 为空，返回 `400` 拒绝覆盖。
- **新增副作用**：写入 `AuditLog(action: "REPORT_UPDATED", entityType: "REPORT")`；若 `syncProjectRag === true`，同步更新 `Project.ragStatus`。

### 3.2 `GAP-02`（P0）修补手工费用关账期锁
- **Endpoint**：`POST /api/v1/projects/[projectId]/finance/costs`、`DELETE .../costs/[costId]`
- **新增校验规则**：查询 `Workspace.financialClosedThrough`；若存在且目标 `incurredDate`（`DELETE` 取待删记录的 `incurredDate`）`<= financialClosedThrough`（按 UTC 日比较），返回 `403`：
  ```json
  { "error": "该费用日期处于已财务关账期间（截止 YYYY-MM-DD），禁止新增、修改或删除" }
  ```

### 3.3 `GAP-03`（P0）新增个人资料、改密与会话管理
| Method | Path | 权限 / 限流 | Body / Query | 响应 / 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `PATCH` | `/api/v1/auth/me` | 登录 | `{ name?: string(1..60), locale?: "zh-CN" \| "en-US", avatarUrl?: string \| null }` | `200 { user }` / `400` |
| `POST` | `/api/v1/auth/password` | 登录，限流 10 次/10m | `{ currentPassword: string, newPassword: string(8..128), revokeOtherSessions?: boolean }`（可选将 `User.mustChangePassword` 置为 `false`） | `200 { ok: true, revokedCount }` / `400` / `401`（旧密错误）/ `429` |
| `GET` | `/api/v1/auth/sessions` | 登录 | 无 | `200 { sessions: [{ id, activeWorkspaceId, createdAt, expiresAt, isCurrent }] }` |
| `DELETE` | `/api/v1/auth/sessions/[sessionId]` | 登录（仅本人） | 吊销指定会话（若删当前会话同步清空 Cookie） | `200 { ok: true }` / `404` |

### 3.4 `GAP-04`（P1）新增手工费用编辑
- **Endpoint**：`PATCH /api/v1/projects/[projectId]/finance/costs/[costId]`
- **权限**：`canManageProject`
- **Body**：`{ budgetLineId?, title?, type?, category?, amount?(>0), incurredDate?, vendor?, notes? }`
- **校验与副作用**：
  1. 关账期锁检查：**原 `incurredDate` 与新 `incurredDate` 均须晚于 `financialClosedThrough`**（否则 `403`）；
  2. `autoLaborCosting` 防重算检查：若 `autoLaborCosting === true` 且变更后 `category === "LABOR"` 返回 `409`；
  3. 写 `AuditLog(action: "COST_UPDATED", entityType: "FINANCE")`，返回 `200 { cost, evm }`。

### 3.5 `GAP-05`（P1）修补重激活项目的 `budgetCap` 校验
- **Endpoint**：`PATCH /api/v1/projects/[projectId]`
- **触发条件**：当 `existing.status` 为 `ARCHIVED` 或 `CANCELLED`，且 `nextStatus` 切换回 `PLANNING` / `ACTIVE` / `ON_HOLD` / `COMPLETED`，同时项目存在有效 `portfolioId` 或 `programId` 且 `projectBac > 0`。
- **校验**：须重新调用 `computeBudgetCapWarnings` + `evaluateBudgetCapGate(..., budgetCapOverrideReason)`，超帽且无特批理由返回 `409 { code: "BUDGET_CAP_EXCEEDED", budgetCapWarnings }`。

### 3.6 `GAP-06`（P1）新增跨模块全局搜索
- **Endpoint**：`GET /api/v1/search`
- **权限**：登录（严格按 `activeWorkspace.id` 隔离）
- **Query**：
  - `q`：必填，1..80 字符（去首尾空格）
  - `types`：可选逗号分隔，默认 `project,task,demand,raid,deliverable`
  - `limit`：可选整数，默认 `20`，上限 `50`
- **响应**：
  ```json
  {
    "query": "星轨",
    "items": [
      {
        "type": "project",
        "id": "...",
        "code": "ORBIT-01",
        "title": "星轨门户升级",
        "subtitle": "进行中 · 65%",
        "url": "/projects/..."
      }
    ]
  }
  ```
- **状态码**：`200`, `400`, `401`。
