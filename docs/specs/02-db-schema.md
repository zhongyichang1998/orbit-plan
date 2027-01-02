# OrbitPlan DB Schema 与领域数据不变量规约

> 基线来源：[schema.prisma](file:///home/antigravity/zhongyichang1998/orbit-plan/prisma/schema.prisma)（**35 个模型、21 个枚举、12 个迁移**，基线提交 `cd05aa3`；`v1.2.1 / v1.3 / v1.3.1 / v1.4` 全程 **0 新增迁移**）  
> 生产状态：Neon PostgreSQL `neondb`（`aws-ap-southeast-1`）已完成 **12 / 12** 迁移同步（`Database schema is up to date!`），并已完成历史 **11 条**重复 `isAuto = true` 周 EVM 快照事务清理与向晓科技演示账号展示名同步  
> 约束声明：本文档只做规约定义，本角色**不直接修改** `prisma/schema.prisma`。

---

## 1. 数据层基线与迁移历史

- **数据库**：CI 为 PostgreSQL 16，生产为 Neon PostgreSQL 18 + Prisma 6（`6.19.3`）
- **连接模型**：`DATABASE_URL`（连接池）、`DIRECT_URL`（直连，用于 `prisma migrate deploy`；本地执行 Neon 迁移时通过 `DIRECT_URL="$DATABASE_URL_UNPOOLED"` 注入，绝不打印密钥）。
- **主键与时间戳**：统一 `@id @default(cuid())`；业务日期使用 UTC 午夜归一化；审计/快照字段使用 `DateTime @default(now())`。

| 序号 | 迁移目录 | 演进阶段与核心变更 |
| :---: | :--- | :--- |
| 1 | `20261225005610_init_foundation` | Phase 0：`User`、`Workspace`、`WorkspaceMember` |
| 2 | `20261225011007_phase1_mvp_core` | Phase 1：`Session`、`Project`、`WbsTask`、`PersonalTodo` |
| 3 | `20261225041136_phase2_enterprise_governance` | Phase 2：`TaskDependency`、`ProjectBaseline`、`BaselineTaskSnapshot`、`RaidItem`、`Deliverable`、`StatusReport` |
| 4 | `20261225042921_phase3_resources_timesheets` | Phase 3：`Department`、`JobRole`、`ResourceProfile`、`ResourceAllocation`、`Timesheet`、`TimesheetEntry` |
| 5 | `20261225050530_phase4_ppm_finance_evm` | Phase 4：`Portfolio`、`Program`、`DemandRequest`、`BudgetLine`、`CostEntry`、`EvmSnapshot` |
| 6 | `20261225062027_phase5_audit_notifications_webhooks` | Phase 5：`AuditLog`、`Notification`、`WebhookEndpoint`、`WebhookDelivery` |
| 7 | `20261225073905_stage1_p0_data_governance_integrity` | PR #9 P0：`ProjectMember`、`TimesheetProjectApproval`、`Workspace.enforceDemandIntake/financialClosedThrough`、`Project.autoScheduleDates/autoLaborCosting/pausedAt/cancelledAt/cancelReason/releasedBudget`、`TimesheetEntry.costType/unitRateSnapshot`、`Portfolio/Program.ragOverrideReason`、`DemandRequest.reviewer*Score`、`BudgetLine.changeRaidItemId` |
| 8 | `20261225075917_stage2_p1_ux_negotiation_evm` | PR #9 P1：`AllocationStatus`、`ResourceAllocation.jobRoleId/status`（`userId` 改为可空支持占位）、`DemandRequest.roleEstimates`、`StatusReport.evmHealthSnapshot/cpiSnapshot/spiSnapshot/ragOverrideReason`、`EvmSnapshot.weekKey/isAuto` |
| 9 | `20261225233223_stage3_p2_calendar_cross_deps` | PR #9 P2：`WorkspaceHoliday`、`UserTimeOff`、`TaskDependency.isCrossProject` |
| 10 | `20261226054221_add_user_must_change_password` | PR #12 / `GAP-03`：`User.mustChangePassword Boolean @default(false)` |
| 11 | `20261229060000_add_todo_linked_task_and_rate_limit_bucket` | PR #25 / `GAP-08 & GAP-09`：`PersonalTodo.linkedTaskId`（外键 `WbsTask`，`SetNull`）+ 索引；新增 `RateLimitBucket` 表 + `resetAt` 索引 |
| 12 | `20261229080000_v1_2_4_evm_baseline_change_controls` | PR #26 / `v1.2-4`：新增 `ChangeApprovalStatus` 枚举、`BaselineBudgetSnapshot` 表；`WbsTask.estimatedHours` 移除默认值；`BaselineTaskSnapshot.isLeaf`；`ProjectBaseline` 新增 `bacSnapshot`/`changeRaidItemId`/`rebaselineReason`/`approvedById`；`RaidItem` 新增变更审批与影响字段；`StatusReport` 新增已批/待批人工、含待批 CPI、缺估算叶子快照字段 |

---

## 2. 核心实体关系图（按子域）

```mermaid
erDiagram
    User ||--o{ Session : has
    User ||--o{ WorkspaceMember : joins
    Workspace ||--o{ WorkspaceMember : contains
    Workspace ||--o{ Project : owns
    Workspace ||--o{ PersonalTodo : scopes
    WbsTask o|--o{ PersonalTodo : links
    Workspace ||--o{ WorkspaceHoliday : defines
    Workspace ||--o{ UserTimeOff : tracks
    User ||--o{ UserTimeOff : takes

    Portfolio ||--o{ Program : groups
    Portfolio ||--o{ Project : contains
    Program ||--o{ Project : contains
    Portfolio ||--o{ DemandRequest : targets
    Program ||--o{ DemandRequest : targets
    DemandRequest o|--o| Project : converts_to

    Project ||--o{ ProjectMember : authorizes
    Project ||--o{ WbsTask : decomposes
    WbsTask ||--o{ WbsTask : parent_children
    WbsTask ||--o{ TaskDependency : predecessor
    WbsTask ||--o{ TaskDependency : successor
    Project ||--o{ ProjectBaseline : snapshots
    ProjectBaseline ||--o{ BaselineTaskSnapshot : freezes_tasks
    ProjectBaseline ||--o{ BaselineBudgetSnapshot : freezes_budget
    RaidItem o|--o{ ProjectBaseline : authorizes_rebaseline
    Project ||--o{ RaidItem : registers
    Project ||--o{ Deliverable : tracks
    WbsTask o|--o{ Deliverable : gates_milestone
    Project ||--o{ StatusReport : publishes

    Workspace ||--o{ Department : organizes
    Workspace ||--o{ JobRole : prices
    Department o|--o{ ResourceProfile : groups
    JobRole o|--o{ ResourceProfile : assigns
    User ||--o{ ResourceProfile : profiled
    Project ||--o{ ResourceAllocation : consumes
    User o|--o{ ResourceAllocation : allocated
    JobRole o|--o{ ResourceAllocation : placeholder
    Workspace ||--o{ Timesheet : scopes
    Timesheet ||--o{ TimesheetEntry : contains
    Timesheet ||--o{ TimesheetProjectApproval : slices
    Project ||--o{ TimesheetProjectApproval : approves

    Project ||--o{ BudgetLine : plans
    RaidItem o|--o{ BudgetLine : justifies_change
    Project ||--o{ CostEntry : records
    BudgetLine o|--o{ CostEntry : consumes
    Project ||--o{ EvmSnapshot : trends

    Workspace ||--o{ AuditLog : audits
    Workspace ||--o{ Notification : notifies
    Workspace ||--o{ WebhookEndpoint : configures
    WebhookEndpoint ||--o{ WebhookDelivery : logs
```

---

## 3. 21 个枚举完整字典

| 枚举名 | 枚举值 | 说明 |
| :--- | :--- | :--- |
| `WorkspaceType` | `PERSONAL`, `ENTERPRISE` | 个人 / 企业双模式空间 |
| `WorkspaceRole` | `OWNER`, `ADMIN`, `PMO`, `PROJECT_MANAGER`, `MEMBER`, `VIEWER` | 6 级空间角色（等级值 60→10） |
| `ProjectStatus` | `PLANNING`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`, `CANCELLED` | 项目生命周期状态 |
| `RagStatus` | `GREEN`, `AMBER`, `RED` | 红黄绿健康度灯号 |
| `Priority` | `URGENT`, `HIGH`, `MEDIUM`, `LOW` | 通用优先级 |
| `TaskType` | `PHASE`, `TASK`, `MILESTONE` | WBS 节点类型 |
| `TaskStatus` | `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE` | 任务执行状态 |
| `DependencyType` | `FS`, `SS`, `FF`, `SF` | 前后置依赖类型 |
| `RaidType` | `RISK`, `ASSUMPTION`, `ISSUE`, `DECISION`, `CHANGE` | RAID 条目类型 |
| `RaidStatus` | `OPEN`, `IN_PROGRESS`, `MITIGATED`, `RESOLVED`, `CLOSED` | RAID 处理状态 |
| `ChangeApprovalStatus` | `DRAFT`, `SUBMITTED`, `APPROVED`, `REJECTED`, `IMPLEMENTED` | `CHANGE` 类型 RAID 审批状态机（PR #26） |
| `ImpactLevel` | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` | 影响/严重度/概率等级 |
| `DeliverableStatus` | `NOT_STARTED`, `IN_PROGRESS`, `SUBMITTED`, `APPROVED`, `REJECTED` | 交付物评审状态 |
| `TimesheetStatus` | `DRAFT`, `SUBMITTED`, `APPROVED`, `REJECTED` | 工时单与项目分片状态 |
| `AllocationStatus` | `PROPOSED`, `CONFIRMED` | 资源占位/申请 vs 已确认锁定 |
| `PortfolioStatus` | `ACTIVE`, `ON_HOLD`, `ARCHIVED` | 组合/项目群状态 |
| `DemandStatus` | `DRAFT`, `SUBMITTED`, `REVIEWING`, `APPROVED`, `REJECTED`, `CONVERTED` | 立项需求池状态 |
| `BudgetType` | `CAPEX`, `OPEX` | 资本性 / 运营性支出 |
| `BudgetCategory` | `LABOR`, `HARDWARE`, `SOFTWARE`, `VENDOR`, `TRAVEL`, `OTHER` | 预算/费用科目分类 |
| `NotificationType` | `TASK_ASSIGNED`, `TIMESHEET_SUBMITTED`, `TIMESHEET_REVIEWED`, `DEMAND_REVIEWED`, `RAID_CRITICAL`, `REPORT_PUBLISHED`, `MEMBER_CHANGED`, `SYSTEM` | 站内通知类型 |
| `WebhookDeliveryStatus` | `SUCCESS`, `FAILED`, `SKIPPED` | Webhook 投递状态（`SKIPPED` 用于 Dry-Run 演练） |

### 3.1 核心业务状态机

```mermaid
stateDiagram-v2
    direction LR
    state "ProjectStatus（企业空间 PROJECT_STATUS_TRANSITIONS）" as PS {
        [*] --> PLANNING
        PLANNING --> ACTIVE : PMO+ 或关联需求立项
        PLANNING --> CANCELLED : 仅 PMO+，释放预算与未来分配
        ACTIVE --> ON_HOLD : 记录 pausedAt，冻结 PV
        ACTIVE --> COMPLETED : 结项硬门禁 + 必填 closureSummary
        ACTIVE --> CANCELLED : 仅 PMO+，rag=RED
        ON_HOLD --> ACTIVE : 清除 pausedAt，可选批量顺延
        ON_HOLD --> CANCELLED : 仅 PMO+，rag=RED
        COMPLETED --> ARCHIVED : 归档锁定
        COMPLETED --> ACTIVE : 仅 PMO+，必填 reopenReason
        ARCHIVED --> ACTIVE : 仅 PMO+，重检 budgetCap
        ARCHIVED --> PLANNING : 仅 PMO+，重检 budgetCap
        CANCELLED --> ACTIVE : 仅 PMO+，清止损字段+审计快照
        CANCELLED --> PLANNING : 仅 PMO+，清止损字段+审计快照
        CANCELLED --> ARCHIVED : 仅 PMO+，保留止损字段
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "ChangeApprovalStatus（CHANGE 类型 RAID）" as CS {
        [*] --> DRAFT
        DRAFT --> SUBMITTED : 提交 PMO 审批
        REJECTED --> DRAFT : 退回修订
        REJECTED --> SUBMITTED : 重新提交
        SUBMITTED --> APPROVED : 仅 PMO+（个人空间豁免）
        SUBMITTED --> REJECTED : 仅 PMO+，必填审批意见
        APPROVED --> IMPLEMENTED : 标记已实施
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "DemandStatus" as DS {
        [*] --> DRAFT
        DRAFT --> SUBMITTED : SUBMIT (发起人/PMO+)
        REJECTED --> SUBMITTED : SUBMIT (重提)
        SUBMITTED --> REVIEWING : START_REVIEW (PMO+)
        SUBMITTED --> APPROVED : APPROVE (PMO+)
        REVIEWING --> APPROVED : APPROVE (PMO+)
        SUBMITTED --> REJECTED : REJECT (PMO+, 必填 opinion)
        REVIEWING --> REJECTED : REJECT (PMO+, 必填 opinion)
        APPROVED --> CONVERTED : CONVERT (PMO+, 必填 endDate/ownerId)
        CONVERTED --> [*]
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "TimesheetProjectApproval（按项目分片）" as TS {
        [*] --> DRAFT
        DRAFT --> SUBMITTED : SUBMIT (本人, 仅 ACTIVE 非规划期且须项目成员)
        REJECTED --> SUBMITTED : SUBMIT (本人)
        SUBMITTED --> DRAFT : RECALL (本人)
        SUBMITTED --> APPROVED : APPROVE (非本人, PM/owner/PMO+ 且 canApproveTimesheet, 冻结费率)
        SUBMITTED --> REJECTED : REJECT (非本人, 必填 comment)
        APPROVED --> DRAFT : REOPEN (PMO/ADMIN, 必填 comment)
    }
```

> `AllocationStatus` 流转：成员/PM 创建默认或强制为 `PROPOSED`（通用岗位占位 `userId: null` 亦为 `PROPOSED`）；仅 `PMO+` 可将 `PROPOSED` 确认为 `CONFIRMED`。

---

## 4. 35 个数据表结构总览

### 4.1 租户、认证、待办、日历与限流（8 表）

| Model | 关键字段（含默认值/可空） | 级联策略 | 唯一键 / 索引 |
| :--- | :--- | :--- | :--- |
| `User` | `id`, `email`, `name`, `passwordHash?`, `avatarUrl?`, `locale="zh-CN"`, `mustChangePassword=false` | — | `@unique(email)` |
| `Session` | `id`, `tokenHash`, `userId`, `activeWorkspaceId?`, `expiresAt` | `user → Cascade` | `@unique(tokenHash)`, `@@index(userId)`, `@@index(expiresAt)` |
| `Workspace` | `id`, `name`, `slug`, `type`, `description?`, `enforceDemandIntake=true`, `financialClosedThrough?` | — | `@unique(slug)` |
| `WorkspaceMember` | `id`, `workspaceId`, `userId`, `role=MEMBER`, `joinedAt` | `workspace/user → Cascade` | `@@unique([workspaceId, userId])`, `@@index(userId)`, `@@index(workspaceId)` |
| `PersonalTodo` | `id`, `workspaceId`, `userId`, `title`, `notes?`, `completed=false`, `completedAt?`, `isMyDay=false`, `priority=MEDIUM`, `dueDate?`, `tags=[]`, `projectId?`, **`linkedTaskId?`** | `workspace/user → Cascade`, `project/linkedTask → SetNull` | `@@index([workspaceId, userId, completed])`, `@@index([workspaceId, dueDate])`, **`@@index(linkedTaskId)`** |
| `RateLimitBucket` | `key` (`@id`), `count`, `resetAt` | — | `@@index(resetAt)` |
| `WorkspaceHoliday` | `id`, `workspaceId`, `date`, `name`, `isWorkday=false` | `workspace → Cascade` | `@@unique([workspaceId, date])`, `@@index([workspaceId, date])` |
| `UserTimeOff` | `id`, `workspaceId`, `userId`, `startDate`, `endDate`, `reason?` | `workspace/user → Cascade` | `@@index([workspaceId, userId, startDate])` |

### 4.2 项目执行与企业治理（10 表）

| Model | 关键字段（含默认值/可空） | 级联策略 | 唯一键 / 索引 |
| :--- | :--- | :--- | :--- |
| `Project` | `id`, `workspaceId`, `portfolioId?`, `programId?`, `code`, `name`, `status=PLANNING`, `ragStatus=GREEN`, `priority=MEDIUM`, `ownerId?`, `startDate?`, `endDate?`, `progress=0`, `autoScheduleDates=true`, `autoLaborCosting=true`, `pausedAt?`, `cancelledAt?`, `cancelReason?`, `releasedBudget=0` | `workspace → Cascade`, `portfolio/program/owner → SetNull` | `@@unique([workspaceId, code])`, `@@index([workspaceId, status])`, `@@index(portfolioId)`, `@@index(programId)` |
| `ProjectMember` | `id`, `projectId`, `userId`, `role="MEMBER"`（业务约定 `"PM" \| "MEMBER"`）, `joinedAt` | `project/user → Cascade` | `@@unique([projectId, userId])`, `@@index(userId)`, `@@index(projectId)` |
| `WbsTask` | `id`, `projectId`, `parentId?`, `wbsCode`, `sortOrder=0`, `title`, `type=TASK`, `status=TODO`, `priority=MEDIUM`, `assigneeId?`, `startDate?`, `endDate?`, **`estimatedHours?`（无默认值）**, `progress=0` | `project/parent → Cascade`, `assignee → SetNull` | `@@index([projectId, parentId, sortOrder])`, `@@index(assigneeId)` |
| `TaskDependency` | `id`, `projectId`, `predecessorId`, `successorId`, `type=FS`, `lagDays=0`, `isCrossProject=false` | `project/predecessor/successor → Cascade` | `@@unique([predecessorId, successorId])`, `@@index(projectId/predecessorId/successorId)` |
| `ProjectBaseline` | `id`, `projectId`, `name`, `description?`, `isActive=true`, **`bacSnapshot?`**, **`changeRaidItemId?`**, **`rebaselineReason?`**, **`approvedById?`**, `createdById?` | `project → Cascade`, `createdBy/approvedBy/changeRaidItem → SetNull` | `@@index([projectId, createdAt])`, **`@@index(changeRaidItemId)`** |
| `BaselineBudgetSnapshot` | `id`, `baselineId`, `budgetLineId?`, `name`, `type`, `category`, `plannedAmount` | `baseline → Cascade` | `@@index(baselineId)` |
| `BaselineTaskSnapshot` | `id`, `baselineId`, `taskId`, `wbsCode`, `title`, `startDate?`, `endDate?`, `progress=0`, `estimatedHours?`, **`isLeaf?`** | `baseline → Cascade` | `@@unique([baselineId, taskId])`, `@@index(baselineId)` |
| `RaidItem` | `id`, `projectId`, `code`, `type`, `title`, `status=OPEN`, `severity=MEDIUM`, `probability?`, `mitigationPlan?`, `ownerId?`, `dueDate?`, **`changeApprovalStatus?`**, **`impactScheduleDays?`**, **`impactBudget?`**, **`changeReviewedById?`**, **`changeReviewedAt?`**, **`changeReviewNotes?`** | `project → Cascade`, `owner/changeReviewedBy → SetNull` | `@@unique([projectId, code])`, `@@index([projectId, type, status])` |
| `Deliverable` | `id`, `projectId`, `taskId?`, `name`, `category="文档"`, `version="v1.0"`, `status=NOT_STARTED`, `ownerId?`, `dueDate?`, `submittedAt?`, `artifactUrl?`, `notes?` | `project → Cascade`, `task/owner → SetNull` | `@@index([projectId, status])` |
| `StatusReport` | `id`, `projectId`, `periodLabel`, `reportDate`, `overallRag`, `scheduleRag`, `scopeRag`, `riskRag`, `progressSnapshot=0`, `summary`, `accomplishments?`, `nextWeekPlan?`, `blockers?`, `evmHealthSnapshot?`, `cpiSnapshot?`, `spiSnapshot?`, **`approvedLaborCostSnapshot?`**, **`pendingLaborCostSnapshot?`**, **`cpiWithPendingSnapshot?`**, **`unestimatedLeafCountSnapshot?`**, `ragOverrideReason?`, `authorId?` | `project → Cascade`, `author → SetNull` | `@@index([projectId, reportDate])` |

### 4.3 资源池与分片工时（7 表）

| Model | 关键字段（含默认值/可空） | 级联策略 | 唯一键 / 索引 |
| :--- | :--- | :--- | :--- |
| `Department` | `id`, `workspaceId`, `name`, `code?`, `description?` | `workspace → Cascade` | `@@unique([workspaceId, name])`, `@@index(workspaceId)` |
| `JobRole` | `id`, `workspaceId`, `name`, `hourlyRate=300`, `currency="CNY"`, `description?` | `workspace → Cascade` | `@@unique([workspaceId, name])`, `@@index(workspaceId)` |
| `ResourceProfile` | `id`, `workspaceId`, `userId`, `departmentId?`, `jobRoleId?`, `title?`, `weeklyCapacityHours=40`, `hourlyRateOverride?`, `skills=[]`, `active=true` | `workspace/user → Cascade`, `department/jobRole → SetNull` | `@@unique([workspaceId, userId])`, `@@index([workspaceId, departmentId])` |
| `ResourceAllocation` | `id`, `workspaceId`, `projectId`, `userId?`, `jobRoleId?`, `status=CONFIRMED`, `startDate`, `endDate`, `allocatedHoursPerWeek=20`, `roleLabel?`, `notes?` | `workspace/project/user → Cascade`, `jobRole → SetNull` | `@@index([workspaceId, userId])`, `@@index([workspaceId, jobRoleId])`, `@@index([workspaceId, status])`, `@@index(projectId)` |
| `Timesheet` | `id`, `workspaceId`, `userId`, `weekStart`, `status=DRAFT`, `totalHours=0`, `submittedAt?`, `reviewedById?`, `reviewedAt?`, `reviewComment?` | `workspace/user → Cascade`, `reviewedBy → SetNull` | `@@unique([workspaceId, userId, weekStart])`, `@@index([workspaceId, status, weekStart])` |
| `TimesheetEntry` | `id`, `timesheetId`, `projectId`, `taskId?`, `workDate`, `hours`, `billable=true`, `costType=OPEX`, `unitRateSnapshot?`, `notes?` | `timesheet/project → Cascade`, `task → SetNull` | `@@index(timesheetId)`, `@@index([projectId, taskId])` |
| `TimesheetProjectApproval` | `id`, `timesheetId`, `projectId`, `status=DRAFT`, `totalHours=0`, `submittedAt?`, `reviewedById?`, `reviewedAt?`, `reviewComment?` | `timesheet/project → Cascade`, `reviewedBy → SetNull` | `@@unique([timesheetId, projectId])`, `@@index([projectId, status])`, `@@index([timesheetId, status])` |

### 4.4 PPM 组合、财务 EVM 与治理集成（10 表）

| Model | 关键字段（含默认值/可空） | 级联策略 | 唯一键 / 索引 |
| :--- | :--- | :--- | :--- |
| `Portfolio` | `id`, `workspaceId`, `code`, `name`, `strategicTheme?`, `status=ACTIVE`, `ragStatus=GREEN`, `ragOverrideReason?`, `ownerId?`, `fiscalYear=2026`, `budgetCap=0` | `workspace → Cascade`, `owner → SetNull` | `@@unique([workspaceId, code])`, `@@index([workspaceId, status])` |
| `Program` | `id`, `workspaceId`, `portfolioId?`, `code`, `name`, `status=ACTIVE`, `ragStatus=GREEN`, `ragOverrideReason?`, `managerId?`, `budgetCap=0`, `startDate?`, `endDate?` | `workspace → Cascade`, `portfolio/manager → SetNull` | `@@unique([workspaceId, code])`, `@@index([workspaceId, portfolioId])` |
| `DemandRequest` | `id`, `workspaceId`, `code`, `title`, `businessCase?`, `status=DRAFT`, `priority=MEDIUM`, `requesterId?`, `reviewerId?`, `portfolioId?`, `programId?`, `estimatedBudget=0`, `expectedBenefit=0`, `strategicScore=3`, `valueScore=3`, `urgencyScore=3`, `riskScore=3`, `weightedScore=60`, `reviewerStrategicScore?`, `reviewerValueScore?`, `reviewerUrgencyScore?`, `reviewerRiskScore?`, `reviewerWeightedScore?`, `reviewNotes?`, `roleEstimates?` (JSON), `convertedProjectId?` | `workspace → Cascade`, 其余 `SetNull` | `@@unique([workspaceId, code])`, `@unique(convertedProjectId)`, `@@index([workspaceId, status])` |
| `BudgetLine` | `id`, `projectId`, `name`, `type=OPEX`, `category=LABOR`, `plannedAmount=0`, `changeRaidItemId?`, `notes?` | `project → Cascade`, `changeRaidItem → SetNull` | `@@index([projectId, type])` |
| `CostEntry` | `id`, `projectId`, `budgetLineId?`, `title`, `type=OPEX`, `category=OTHER`, `amount`, `incurredDate`, `vendor?`, `notes?`, `recordedById?` | `project → Cascade`, `budgetLine/recordedBy → SetNull` | `@@index([projectId, incurredDate])` |
| `EvmSnapshot` | `id`, `projectId`, `snapshotDate`, `label`, `bac`, `pv`, `ev`, `ac`, `cpi`, `spi`, `eac`, `vac`, `weekKey?`, `isAuto=false`, `notes?`, `createdById?` | `project → Cascade`, `createdBy → SetNull` | `@@index([projectId, snapshotDate])`, `@@index([projectId, weekKey])` |
| `AuditLog` | `id`, `workspaceId`, `actorId?`, `action`, `entityType`, `entityId?`, `entityLabel?`, `summary`, `metadata?` (JSON), `ipAddress?`, `userAgent?` | `workspace → Cascade`, `actor → SetNull` | `@@index([workspaceId, createdAt])`, `@@index([workspaceId, entityType, createdAt])`, `@@index(actorId)` |
| `Notification` | `id`, `workspaceId`, `recipientId`, `actorId?`, `type=SYSTEM`, `title`, `body?`, `linkUrl?`, `entityType?`, `entityId?`, `readAt?` | `workspace/recipient → Cascade`, `actor → SetNull` | `@@index([recipientId, workspaceId, readAt, createdAt])`, `@@index([workspaceId, createdAt])` |
| `WebhookEndpoint` | `id`, `workspaceId`, `name`, `url`, `secret`, `events=[]`, `active=true`, `description?`, `createdById?`, `lastTriggeredAt?`, `lastStatusCode?` | `workspace → Cascade`, `createdBy → SetNull` | `@@index([workspaceId, active])` |
| `WebhookDelivery` | `id`, `endpointId`, `workspaceId`, `event`, `status`, `statusCode?`, `durationMs?`, `requestPayload?` (JSON), `responseSnippet?`, `errorMessage?` | `endpoint/workspace → Cascade` | `@@index([endpointId, createdAt])`, `@@index([workspaceId, createdAt])` |

---

## 5. 19 条领域数据不变量（`INV-01 ~ INV-19`）

| 编号 | 规则说明 | 归属模块 |
| :--- | :--- | :--- |
| **`INV-01`** | **WBS 树无环、里程碑叶约束与自动汇总**：修改 `parentId` 时禁止自引用与成环；**里程碑（`MILESTONE`）严禁包含子节点**（PR #24 全链路拦截）；每次任务变更事务内重排 `wbsCode`、累加子节点 `estimatedHours`、按工时加权计算进度、收敛父状态并包络日期；仅 `Project.autoScheduleDates=true` 时回写项目起止日期。 | `src/lib/wbs-rollup.ts`, `src/lib/wbs-task-rules.ts`, `src/lib/wbs-structure.ts` |
| **`INV-02`** | **真叶子任务防双计**：`selectTrueLeafTasks` 严格剔除 `PHASE` 以及任何拥有子节点的任务，避免工时、PV 权重与热力图重复计算。 | `src/lib/project-governance.ts` |
| **`INV-03`** | **里程碑交付物门禁与防侧门（PR #32 加固）**：`WbsTask.type === "MILESTONE"` 拟变为 `DONE` 或 `progress === 100` 时，其关联的 `Deliverable` 必须全部为 `APPROVED`，否则拒绝；非 `canManageProject` 禁止修改交付物 `taskId`（解绑/换绑）、修改已 `APPROVED` 交付物或删除已关联任务 / `SUBMITTED` / `APPROVED` 交付物（`403`）；空串 `taskId` 归一为 `null`；相关操作写入 `DELIVERABLE_UPDATED` / `DELIVERABLE_DELETED` 审计。 | `.../projects/[projectId]/tasks/[taskId]/route.ts`, `.../deliverables/**` |
| **`INV-04`** | **需求四维加权评分与 ROI**：`weightedScore = round1(((s*0.35 + v*0.30 + u*0.20 + (6-r)*0.15) / 5) * 100)`，各维度钳制 `[1..5]`；`roiPct = estimatedBudget > 0 ? round((expectedBenefit - estimatedBudget) / estimatedBudget * 100) : null`。 | `src/lib/ppm.ts` |
| **`INV-05`** | **EVM 双口径、同源 PV 与穿仓 EAC（v1.3-1a 修正）**：`BAC = capexPlanned + opexPlanned`；**当 `Project.autoLaborCosting === false` 时，保留工时成本统计展示字段，但不将已批/待批工时成本计入 `capexActual` / `opexActual` / `actualByCat.LABOR` / `AC` / `acWithPending`**（避免与手工结算双计）。`PV = bac * schedulePlannedPct` 与 `EV = bac * progress` **严格同取实时 `BAC`（`pvBacSource = "LIVE_BAC"`）**，保证追加预算未重设基线时 `SPI` 不发散且 100% 完工收敛 `1.0`；冻结基线仅作为只读对照字段（`baselineBac`、`baselinePv`、`baselineEv`、`budgetDeltaFromBaseline`）输出。`EV === 0 && AC > 0` 时改用 PMBOK 兜底 `EAC = AC + BAC`（`VAC = -AC`）如实暴露穿仓。基线叶子优先读取 `BaselineTaskSnapshot.isLeaf`（历史全 `null` 时回退 `wbsCode` 前缀）。`ON_HOLD` 时冻结为 `pausedAt`（`pvBasis = "FROZEN"`）。 | `src/lib/evm.ts`, `src/lib/project-finance.ts` |
| **`INV-06`** | **工时费率快照冻结与防重算**：工时分片批准时写入 `TimesheetEntry.unitRateSnapshot`，后续修改岗位费率不得改写历史 `AC/CPI`；当 `Project.autoLaborCosting === true` 时禁止手工登记 `category === "LABOR"` 的 `CostEntry`（`409`）。 | `src/lib/evm.ts`, `.../timesheets/[timesheetId]/action`, `.../finance/costs` |
| **`INV-07`** | **严禁自审、审批范围与成员边界（v1.2-1 统一）**：任何人不得审批本人提交的工时分片（`403`）；企业空间审批权统一为 `canApproveTimesheet`（`PROJECT_MANAGER+`）且为 `ownerId` / `ProjectMember(role=PM)` / `PMO+`；企业空间填报工时须为项目成员/owner/PMO 且项目处于 `ACTIVE`（`PLANNING` 锁止）。 | `src/lib/timesheet.ts`, `src/lib/timesheets/*`, `src/lib/project-access.ts` |
| **`INV-08`** | **财务关账期锁（v1.3-1a/v1.3-2 升级为行级口径）**：工时关账锁统一按明细行 **`workDate <= Workspace.financialClosedThrough`** 判定——`PUT /timesheets` 要求已关账冻结行由客户端原样回传（`buildTimesheetSaveEntries`），经 `closedEntriesArePreserved` 多重集严格校验（跳过可编辑行的项目状态锁与成员边界校验防死锁，事务 `deleteMany` 限定 `workDate > closedThrough`），开放期明细可正常保存、任何增改删冻结行返回 `403`；分片/整周 `SUBMIT`/`APPROVE`/`REJECT`/`RECALL`/`REOPEN` 仅当所涉明细行含 `workDate <= closedThrough` 时返回 `403`。前端工时矩阵仅在整周 7 天均关账时锁整周，跨期周按单元格冻结。手工费用 `CostEntry` 的 `POST`/`PATCH`/`DELETE` 维持 `incurredDate <= financialClosedThrough` 返回 `403`，且优先于 `autoLaborCosting` `409` 检查。 | `src/lib/timesheets/close-lock.ts`, `src/lib/timesheets/save.ts`, `src/lib/timesheets/client-close-lock.ts`, `.../timesheets/[timesheetId]/action`, `.../finance/costs` |
| **`INV-09`** | **PPM 三级防双计、休假利用率与看板口径（v1.3-1a 扩展）**：聚合自动排除 `ARCHIVED` 与 `CANCELLED`；`derivedRagStatus` 取子项最差 RAG 与 `classifyEvmHealth(cpi, spi)` 之更严者；`needsKillReview` 在原 `CPI<0.75` / `SPI<0.75` / 未闭 `CRITICAL` RAID 外，含 `cpi >= 0.75 && cpiWithPending < 0.75` 含待批工时熔断预警（关闭自动计价时 `acWithPending = ac`）。资源热力图与冲突检测共用 `computeUtilizationPct`（`capacityHours <= 0 && demandHours > 0` 一致返回 `999%` / `OVERLOADED`）；`/dashboard` 排除 `CANCELLED`/`ARCHIVED` 项目里程碑与高危 RAID 并叠加节假日/休假。 | `src/lib/ppm.ts`, `src/lib/resource-capacity.ts`, `src/app/(app)/dashboard/page.tsx` |
| **`INV-10`** | **立项门禁、生命周期矩阵、终态全锁与防洗绿（v1.3-1b 升级）**：企业空间严格遵循 `PROJECT_STATUS_TRANSITIONS` 显式矩阵；`→ COMPLETED` 须过结项硬门禁并填 `closureSummary`；`COMPLETED → ACTIVE` 须 `PMO+` 且填 `reopenReason`；企业空间仅 `ACTIVE` 可写 `CostEntry`，终态 `COMPLETED/ARCHIVED/CANCELLED` 永久锁死 `BudgetLine`，**且 `canMutateProjectTasks` 默认同步拦截终态项目任务/依赖/交付物写操作（`403`，仅 `RAID` 传 `allowTerminalStatus: true`）**；企业空间 `PATCH /projects/[projectId]` 非同值将 `ragStatus` 切为 `GREEN` 时须通过双口径反西瓜门禁（缺理由返回 `400 ANTI_WATERMELON_OVERRIDE_REQUIRED`，仅真实严重偏差记洗绿审计）；`DELETE /projects/[projectId]` 仅限 `PMO+`/`ADMIN+` 且存在 7 类关联数据时返回 `409`。 | `src/lib/project-governance.ts`, `src/lib/project-lifecycle.ts`, `src/lib/project-access.ts` |
| **`INV-11`** | **预算帽特批门禁（已全覆盖）**：新增预算、增加预算、需求批准/立项、项目重绑至 `Portfolio`/`Program`、以及从 `ARCHIVED`/`CANCELLED` 重激活项目且 `BAC > 0` 时，若超出 `budgetCap` 且未提供非空 `budgetCapOverrideReason`，统一返回 `409 { code: "BUDGET_CAP_EXCEEDED", budgetCapWarnings }`。 | `src/lib/project-governance.ts`, `src/lib/project-finance.ts` |
| **`INV-12`** | **CPM 纯逻辑网络、独占 1 天 FS 约定与暂停顺延（v1.3-1a 修正）**：非里程碑前置任务覆盖 `[start..end]` 时独占结束点 `EF = end + 1d`；里程碑 `EF = D`。正向传递无前置根任务从逻辑 `ES = 0` 起算（消除末尾独立短任务误标关键路径），依赖违约检测保留真实日历日期校验。`ON_HOLD` 恢复顺延未完任务且 `!autoScheduleDates`（未显式传 `endDate`）时同步将项目 `endDate` 平移 `+shiftDays`。所有排期与级联均使用 UTC 午夜整数天算术，可选感知 `WorkspaceHoliday` 与 `UserTimeOff`。 | `src/lib/cpm.ts`, `src/lib/work-calendar.ts`, `src/lib/project-lifecycle.ts` |
| **`INV-13`** | **跨项目依赖边界与无环**：`isCrossProject = true` 依赖必须两端属于同一 `Program` 且不同项目，且不得在同 `Program` 依赖图中成环（`400`）；重复 `(predecessorId, successorId)` 返回 `409`。 | `.../projects/[projectId]/dependencies` |
| **`INV-14`** | **止损释放、重激活清理与 WBS 拆分历史保底**：`CANCELLED` 时释放未花预算与未来资源分配；从 `CANCELLED` 重激活清空止损字段并在 `AuditLog` 留存原快照（`CANCELLED → ARCHIVED` 保留止损字段）；WBS 子树拆分新项目时，原项目关联 `TimesheetEntry` 保留在原项目并置 `taskId = null`。 | `src/lib/project-lifecycle.ts`, `.../tasks/[taskId]/split` |
| **`INV-15`** | **基线冻结预算与变更审批/禁删不变量（PR #32 加固）**：创建基线同时固化 `BaselineTaskSnapshot.isLeaf` 与 `BaselineBudgetSnapshot` / `bacSnapshot`；企业空间下重设、停用或删除生效基线均限 `PMO+`（`403`），重设须关联 `APPROVED`/`IMPLEMENTED` 的 `CHANGE` 或填写 `>= 5` 字 `rebaselineReason`；预算关联 `CHANGE` 须已批准；`CHANGE` 审批仅真实状态迁移写审批人/时间/审计，禁止同状态重放伪造审批，非 PMO 不可改审批意见或已批影响评估；**处于 `SUBMITTED`/`APPROVED`/`IMPLEMENTED` 的 `CHANGE` 或被任何预算行/基线引用的 RAID 严禁物理删除（`409`，事务内复检引用），允许删除的 RAID 补写 `RAID_DELETED` 审计**。 | `src/lib/change-control.ts`, `.../baselines/**`, `.../raid/**` |
| **`INV-16`** | **Postgres 原子共享限流（GAP-09 新增）**：`checkRateLimitShared` 通过单条 `INSERT ... ON CONFLICT ("key") DO UPDATE ... RETURNING` 完成固定窗口重置/递增并将计数封顶在 `limit + 1`；每 50 次调用机会式非阻塞清理过期桶；`RATE_LIMIT_STORE === "memory"`、`$queryRaw` 不可用或数据库瞬断时降级回退进程内限流不抛 500。 | `src/lib/rate-limit.ts` |
| **`INV-17`** | **周 EVM 自动快照纯 UTC 周键与事务锁去重（v1.3.1 / PR #38 新增）**：`src/lib/evm-snapshot-utils.ts` 统一按纯 UTC ISO 周生成 `weekKey` 并提供读层去重 `dedupeWeeklyAutoSnapshots`；`ensureWeeklyEvmSnapshot` 在 `txClient.$transaction` 成员调用内先执行 `pg_advisory_xact_lock` 再查重写入（避免并发重复写入与 `this` 绑定丢失）；仅对 `ACTIVE` 项目自动写入。 | `src/lib/evm-snapshot-utils.ts`, `src/lib/project-finance.ts` |
| **`INV-18`** | **演示沙箱白名单重置隔离与状态复位（v1.4-2 / PR #40 新增）**：`DEMO_WORKSPACE_SLUGS`（`demo-personal`、`orbit-tech-demo`）单一事实源位于客户端安全的 `src/lib/demo-accounts.ts`；`resetDemoSandboxes` 在事务内加 `pg_advisory_xact_lock`（`timeout: 45000ms`），严格按 `workspaceId IN demoWsIds` 清空 17 张业务子表，同步复位 `Workspace.financialClosedThrough = null` 与 4 位演示账号 `avatarUrl = null`、`mustChangePassword = false` 后调用 `seedDemoSandboxes(tx)`；不删除 `Workspace / User / Session`，确保登录态有效且绝不触碰任何真实注册空间。 | `src/lib/demo-accounts.ts`, `src/lib/demo-reset.ts`, `src/lib/demo-seed-core.ts` |
| **`INV-19`** | **AI 副驾驶零落库预览、WBS 写入契约与周报反西瓜钳制（v1.4-3 / PR #41–#42 新增）**：三个 AI 预览接口（`ai/wbs-draft`、`ai/status-report-draft`、`ai/executive-brief`）严禁写任何业务表且响应头强制 `Cache-Control: no-store`；`sanitizeAiWbsTree`（里程碑先于递归处理不占配额、单叶工时封顶 `2000h`）与 `validateCustomWbsNodesStrict` 口径完全一致（叶子 `≤2000h`、父节点 `≤120000h`、深度 `≤3`、总数 `1..60`、里程碑禁子节点且起止同日）；AI 周报 `clampRecommendedRag` 逐维取更严者且双口径任一 `CRITICAL` 强制 `overall = "RED"`，字段长度硬截断对齐 `createReportSchema`（`summary <= 2000`、分项 `<= 4000`、`periodLabel <= 80`）。 | `src/lib/ai/*`, `.../tasks/apply-template/route.ts` |

---

## 6. Delta Schema 变更状态表（全部已合入并同步生产）

| 关联迭代 / 缺口 | 变更内容（Prisma 片段） | 状态与迁移号 |
| :--- | :--- | :--- |
| **`GAP-03`** | `User.mustChangePassword Boolean @default(false)` | ✅ 已合入并落库（PR #12，迁移 #10） |
| **`GAP-01`** | 周报修订追踪（通过 `AuditLog` `REPORT_UPDATED` / `REPORT_DELETED` 实现） | ✅ 无需改表（PR #12 + #15） |
| **`GAP-08`** | `PersonalTodo.linkedTaskId String?` + 外键 `WbsTask`（`SetNull`）+ 索引 | ✅ 已合入并落库（PR #25，迁移 #11） |
| **`GAP-09`** | `RateLimitBucket`（`key @id`, `count Int`, `resetAt DateTime`）+ `@@index([resetAt])` | ✅ 已合入并落库（PR #25，迁移 #11） |
| **`v1.2-4`** | `ChangeApprovalStatus`、`BaselineBudgetSnapshot`、`WbsTask.estimatedHours` 去默认值、`ProjectBaseline` 预算与变更字段、`BaselineTaskSnapshot.isLeaf`、`RaidItem` 变更审批字段、`StatusReport` 双口径/估算快照字段 | ✅ 已合入并落库（PR #26，迁移 #12） |
