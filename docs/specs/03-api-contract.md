# OrbitPlan REST API 契约规约（v1.2）

> 基线来源：`src/app/api/**` 全量 **70 个路由文件**（基线提交 `afc9e0e`，PR #10–#28 已合入）  
> 文档内容：全局约定 + 现有 70 个路由完整契约表 + v1.1（`GAP-01 ~ GAP-06`）与 v1.2（PR #23–#28）Delta 契约汇总。

---

## 1. 全局约定

### 1.1 认证与鉴权层次
- **会话凭证**：Cookie `orbit_session`（`HttpOnly`、`SameSite=Lax`、HTTPS 下 `Secure`、有效期 30 天，DB 存 SHA-256 `tokenHash`）。
- **统一入口**：除 `/api/health`、`/api/v1/auth/login`、`/api/v1/auth/register`、`/api/v1/auth/logout` 外，全部强制调用 `requireApiAuth()`，未登录统一返回 `401`；服务端组件内通过 `React.cache()` 请求内去重。
- **空间角色权限快捷标记**（定义于 `src/lib/permissions.ts`）：
  - `canEditTask`：`MEMBER+`（>=20）
  - `canCreateProject` / `canApproveTimesheet`：`PROJECT_MANAGER+`（>=30）
  - `canManagePortfolio`：`PMO+`（>=40）
  - `canManageWorkspace`：`ADMIN+`（>=50）
  - `OWNER`（60）：仅 `OWNER` 可授/撤/移除 `OWNER`
- **项目级细粒度授权**（定义于 `src/lib/project-access.ts`）：
  - `canManageProject`：`PERSONAL` 空间，或 `ENTERPRISE` 下 `PMO+` / `Project.ownerId === userId` / `ProjectMember.role === "PM"`。
  - `canMutateProjectTasks`：`canEditTask` 且（`PERSONAL` / `PMO+` / 项目 owner / 任意 `ProjectMember` 记录）。
  - `canApproveProjectTimesheet`（v1.2-1 统一）：严禁自审；`ENTERPRISE` 下须 `canApproveTimesheet` 且（`PMO+` / `ownerId` / `ProjectMember.role === "PM"`）。

### 1.2 标准状态码与特殊结构化错误

| HTTP 状态码 | 含义与触发场景 |
| :---: | :--- |
| `200` / `201` | 成功读取或更新 / 成功创建资源 |
| `400` | Zod 参数校验失败、非法状态转移、环路依赖、交付物门禁、结项阻塞门禁、里程碑挂子项、双口径反西瓜校验未通过等 |
| `401` | 未登录或凭证无效/过期 |
| `403` | RBAC 权限不足、非项目成员越权/禁报工、严禁自审、立项门禁、预算/财务终态锁、关账期锁、基线/变更 PMO 门禁 |
| `404` | 资源不存在或属于其他租户空间（防 ID 枚举） |
| `409` | 唯一编号冲突、重复依赖、`autoLaborCosting` 防重算、`BUDGET_CAP_EXCEEDED` 预算帽特批拦截、非空项目禁硬删 |
| `429` | 触发 Postgres 原子共享速率限制（附 `Retry-After`） |
| `500` / `503` | 服务端异常 / `/api/health` 数据库不可达 |

**预算帽特批拦截响应（`409 Conflict`）**：
```json
{
  "code": "BUDGET_CAP_EXCEEDED",
  "error": "预算将超出所属项目组合/项目群预算帽，请填写特批理由后二次确认提交",
  "budgetCapWarnings": ["项目群 PG-01 预计 BAC ¥1,200,000 将超出预算帽 ¥1,000,000"]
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

## 2. 现有 70 个 API 路由契约表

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

### 2.2 工作空间、成员与节假日（7 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/workspaces` | 登录 | 创建工作空间 `{ name, description?, switchToNew? }` | `200`, `201`, `400` |
| `POST` | `/api/v1/workspaces/switch` | 登录 | `{ workspaceId }` → 更新 `Session.activeWorkspaceId` | `200`, `400`, `403` |
| `PATCH` | `/api/v1/workspaces/[workspaceId]` | `canManageWorkspace` | `{ name?, description?, enforceDemandIntake?, financialClosedThrough? }`；写 `WORKSPACE_UPDATED` | `200`, `400`, `403` |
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
| `GET` / `PATCH` / `DELETE` | `/api/v1/projects/[projectId]` | `GET` 登录；`PATCH` `canManageProject`；`DELETE` `PMO+`/`ADMIN+`（PR #23 收紧） | `PATCH` 遵循 `PROJECT_STATUS_TRANSITIONS`、`→ COMPLETED` 强检收尾阻塞项 + `closureSummary`/`closureExceptionReason`、`COMPLETED → ACTIVE` 限 PMO+ 必填 `reopenReason`、`CANCELLED → ARCHIVED` 保留止损字段；`DELETE` 存在 7 类业务引用返回 `409`（逻辑下沉 `src/lib/project-lifecycle.ts`） | `200`, `400`, `403`, `404`, `409` |
| `GET` / `POST` / `DELETE` | `/api/v1/projects/[projectId]/members` | `GET` 登录；`POST`/`DELETE` `canManageProject` | `{ userId, role }`（`DELETE` Query `userId`）管理 `ProjectMember` | `200`, `201`, `400`, `404` |

### 2.5 WBS 任务、依赖、模板、结构调整、拆分与导入（8 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects/[projectId]/tasks` | `GET` 登录；`POST` `canMutateProjectTasks` | `POST` 未传 `estimatedHours` 默认 **`null`**（PR #26）；拒绝将 `MILESTONE` 设为 `parentId`（`400`，PR #24） | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/tasks/[taskId]` | `canMutateProjectTasks` | 含 `cascadeDependents`/`respectCalendar`（下沉 `wbs-task-cascade.ts`）、里程碑交付物/父级约束；改 `progress`/`status`/`estimatedHours` 时聚合非驳回工时返回非阻塞 `warnings[]`（PR #26） | `200`, `400`, `403`, `404` |
| `POST` | `/api/v1/projects/[projectId]/tasks/apply-template` | `canMutateProjectTasks` | **（PR #24 新增）** 按预设模板或同空间源项目（跨空间 `404`）批量导入 WBS 树，支持 `appendMode`/`parentId`（冲突 `400`）并拦截挂载至 `MILESTONE` | `201`, `400`, `404` |
| `POST` | `/api/v1/projects/[projectId]/tasks/[taskId]/structure` | `canMutateProjectTasks` | **（PR #24 新增）** 行内结构操作（`indent`/`outdent`/`moveUp`/`moveDown`），强制里程碑叶节点不变量并事务重算汇总 | `200`, `400`, `404` |
| `POST` | `/api/v1/projects/[projectId]/tasks/[taskId]/split` | `canManageProject` | 将子树拆分为新项目，保留原项目关联 `TimesheetEntry`（置 `taskId: null`）；写 `PROJECT_SPLIT` | `201`, `400`, `404`, `409` |
| `POST` | `/api/v1/projects/[projectId]/tasks/import` | `canMutateProjectTasks` | `{ csvText(<=1MB), mode: "preview" \| "commit" }` → 两阶段校验预览/事务导入 | `201`, `400`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/dependencies` | `GET` 登录；`POST` `canMutateProjectTasks` | 同 `Program` 跨项目里程碑依赖（`isCrossProject`），防自引用/环路/重复 | `200`, `201`, `400`, `404`, `409` |
| `DELETE` | `/api/v1/projects/[projectId]/dependencies/[dependencyId]` | `canMutateProjectTasks` | 删除依赖关系 | `200`, `404` |

### 2.6 项目治理（基线、RAID、交付物、周报，8 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/projects/[projectId]/baselines` | `GET` 登录；`POST` `canManageProject`（重设生效基线须 `PMO+`） | **（PR #26 升级）** 同步固化 `BaselineTaskSnapshot.isLeaf`、`BaselineBudgetSnapshot` 与 `bacSnapshot`；企业重设生效基线须关联已批 `CHANGE` 或 `>=5` 字 `rebaselineReason`，写 `BASELINE_CREATED`/`BASELINE_REBASELINED` | `200`, `201`, `400`, `403`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/baselines/[baselineId]` | `canManageProject`（重设/停用/删除生效基线须 `PMO+`） | **（PR #26 升级）** `PATCH` 按真实 `otherActive` 判定激活 vs 重设并沿用既有变更依据；`ENTERPRISE` 非 PMO 停用/删除生效基线返回 `403`；写 `BASELINE_ACTIVATED`/`DEACTIVATED`/`REBASELINED` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/raid` | `GET` 登录；`POST` `canMutateProjectTasks` | **（PR #26 升级）** `CHANGE` 支持 `impactScheduleDays`/`impactBudget` 与初始 `DRAFT`/`SUBMITTED`（拒绝直建其他状态 `400`） | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/raid/[itemId]` | `canMutateProjectTasks`（变更审批与已批影响评估限 `PMO+`） | **（PR #26 升级）** `CHANGE` 遵循 `validateChangeApprovalTransition`；禁止同状态重放覆盖审批人或伪造审计；非 PMO 修改意见或已批影响字段返回 `403`；写 `CHANGE_*` 审计 | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/deliverables` | `GET` 登录；`POST` `canMutateProjectTasks` | 交付物清单维护 | `200`, `201`, `400`, `403`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/deliverables/[deliverableId]` | `canMutateProjectTasks`（审批须 `canManageProject`） | 置 `SUBMITTED` 自动记录 `submittedAt` | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/projects/[projectId]/reports` | `GET` 登录；`POST` `canManageProject` | **（PR #26 升级）** 双口径反西瓜（`health` **或** `healthWithPending === "CRITICAL"` 设 `GREEN` 无理由 `400`）；快照增加已批/待批人工、含待批 CPI 与缺估算叶子数 | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/projects/[projectId]/reports/[reportId]` | `canManageProject` | **（PR #28 对齐）** `PATCH` 同步补齐 `healthWithPending`/`cpiWithPending` 反西瓜校验与 `REPORT_UPDATED`；`DELETE` 写 `REPORT_DELETED` | `200`, `400`, `404` |

### 2.7 项目财务与 EVM（7 路由）

| Method | Path | 权限 | 核心参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/projects/[projectId]/finance` | 登录 | 返回预算、费用、快照与双口径 EVM（`acWithPending`/`cpiWithPending`/`healthWithPending`/`baselineBac`/`estimateCoveragePct`） | `200`, `404` |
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
| `GET` / `POST` | `/api/v1/resources/allocations` | `GET` 登录；`POST` `canManageProject` | 通用占位、非 PMO 仅 `PROPOSED`、>100% 冲突检测 | `200`, `201`, `400`, `404` |
| `PATCH` / `DELETE` | `/api/v1/resources/allocations/[allocationId]` | `canManageProject`（锁定须 `PMO+`） | 超载冲突检测与审计 | `200`, `400`, `403`, `404` |
| `GET` / `POST` | `/api/v1/resources/time-off` | `GET` 登录；`POST` `canManagePortfolio` | 登记请假记录 | `200`, `201`, `400`, `403`, `404` |
| `DELETE` | `/api/v1/resources/time-off/[timeOffId]` | `canManagePortfolio` | 删除请假记录 | `200`, `403`, `404` |

### 2.9 工时与项目分片审批（3 路由）

| Method | Path | 权限 | 核心 Query / Body 参数与副作用 | 状态码 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `PUT` | `/api/v1/timesheets` | `GET` 登录；`PUT` `canEditTask`（本人） | **（PR #23 升级）** 审批队列/计数统一纳入 `ProjectMember(role=PM)`；企业空间 `PLANNING` 项目禁报工（`400`），非项目成员禁填报（`403`） | `200`, `400`, `403` |
| `POST` | `/api/v1/timesheets/quick-log` | `canEditTask`（本人） | 同上：`PLANNING` 项目禁报工（`400`）、企业空间非成员返回 `403` | `200`/`201`, `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/timesheets/[timesheetId]/action` | 本人（`SUBMIT`/`RECALL`）；非本人且 `canApproveTimesheet` 的 `owner`/`PM`/`PMO+`（`APPROVE`/`REJECT`）；`PMO`/`ADMIN`（`REOPEN`） | `PLANNING` 锁、严禁自审、关账锁、冻结费率快照、审计与通知 | `200`, `400`, `403`, `404` |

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
| `GET` | `/api/v1/exports` | 登录（`audit-logs` 须 `PMO+`） | 10 类 `dataset`，`csv`（防公式注入）/ `xls` | `200`, `400`, `403`, `404` |
| `GET` | `/api/v1/search` | 登录（严格空间隔离） | `q`（1..80）, `types?`, `limit?`（默认 20，上限 50） | `200`, `400`, `401` |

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
