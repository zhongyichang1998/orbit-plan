# OrbitPlan DB Schema 与领域数据不变量规约

> 基线来源：[schema.prisma](file:///home/antigravity/zhongyichang1998/orbit-plan/prisma/schema.prisma)（33 个模型、20 个枚举、10 个迁移，基线提交 `993eb37`）  
> 约束声明：本文档只做规约定义，本对话**不直接修改** `prisma/schema.prisma`；文末 Delta Schema 表记录已合入状态与 v1.2 待办建议。

---

## 1. 数据层基线与迁移历史

- **数据库**：PostgreSQL 16 + Prisma 6（`6.19.3`）
- **连接模型**：`DATABASE_URL`（连接池，如 Neon Pooler / Supabase Transaction Pooler）、`DIRECT_URL`（直连，用于 `prisma migrate deploy`）。
- **主键与时间戳**：统一 `@id @default(cuid())`；业务日期使用 UTC 午夜归一化；审计数/快照字段使用 `DateTime @default(now())`。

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
| 10 | `20261226054221_add_user_must_change_password` | PR #12 / `GAP-03`：`User` 新增 `mustChangePassword Boolean @default(false)` |

---

## 2. 核心实体关系图（按子域）

```mermaid
erDiagram
    User ||--o{ Session : has
    User ||--o{ WorkspaceMember : joins
    Workspace ||--o{ WorkspaceMember : contains
    Workspace ||--o{ Project : owns
    Workspace ||--o{ PersonalTodo : scopes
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
    ProjectBaseline ||--o{ BaselineTaskSnapshot : freezes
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

## 3. 20 个枚举完整字典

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
    state "ProjectStatus（企业空间）" as PS {
        [*] --> PLANNING
        PLANNING --> ACTIVE : PMO+ 或关联需求立项
        PLANNING --> ON_HOLD
        ACTIVE --> ON_HOLD : 记录 pausedAt，冻结 PV
        ON_HOLD --> ACTIVE : 清除 pausedAt，可选批量顺延
        ACTIVE --> COMPLETED
        ON_HOLD --> COMPLETED
        PLANNING --> CANCELLED : 仅 PMO+，释放预算与未来分配
        ACTIVE --> CANCELLED : 仅 PMO+，rag=RED
        ON_HOLD --> CANCELLED : 仅 PMO+，rag=RED
        COMPLETED --> ARCHIVED
        note right of PLANNING : 非 PMO 离开 PLANNING 后禁止退回（防绕预算锁）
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
        DRAFT --> SUBMITTED : SUBMIT (本人, totalHours>0)
        REJECTED --> SUBMITTED : SUBMIT (本人)
        SUBMITTED --> DRAFT : RECALL (本人)
        SUBMITTED --> APPROVED : APPROVE (非本人, PM/PMO+, 冻结费率快照)
        SUBMITTED --> REJECTED : REJECT (非本人, PM/PMO+, 必填 comment)
        APPROVED --> DRAFT : REOPEN (PMO/ADMIN, 必填 comment)
    }
```

> `AllocationStatus` 流转：成员/PM 创建默认或强制为 `PROPOSED`（通用岗位占位 `userId: null` 亦为 `PROPOSED`）；仅 `PMO+` 可将 `PROPOSED` 确认为 `CONFIRMED`。

---

## 4. 33 个数据表结构总览

### 4.1 租户、认证与空间日历（7 表）

| Model | 关键字段（含默认值/可空） | 级联策略 | 唯一键 / 索引 |
| :--- | :--- | :--- | :--- |
| `User` | `id`, `email`, `name`, `passwordHash?`, `avatarUrl?`, `locale="zh-CN"`, `mustChangePassword=false` | — | `@unique(email)` |
| `Session` | `id`, `tokenHash`, `userId`, `activeWorkspaceId?`, `expiresAt` | `user → Cascade` | `@unique(tokenHash)`, `@@index(userId)`, `@@index(expiresAt)` |
| `Workspace` | `id`, `name`, `slug`, `type`, `description?`, `enforceDemandIntake=true`, `financialClosedThrough?` | — | `@unique(slug)` |
| `WorkspaceMember` | `id`, `workspaceId`, `userId`, `role=MEMBER`, `joinedAt` | `workspace/user → Cascade` | `@@unique([workspaceId, userId])`, `@@index(userId)`, `@@index(workspaceId)` |
| `PersonalTodo` | `id`, `workspaceId`, `userId`, `title`, `notes?`, `completed=false`, `completedAt?`, `isMyDay=false`, `priority=MEDIUM`, `dueDate?`, `tags=[]`, `projectId?` | `workspace/user → Cascade`, `project → SetNull` | `@@index([workspaceId, userId, completed])`, `@@index([workspaceId, dueDate])` |
| `WorkspaceHoliday` | `id`, `workspaceId`, `date`, `name`, `isWorkday=false` | `workspace → Cascade` | `@@unique([workspaceId, date])`, `@@index([workspaceId, date])` |
| `UserTimeOff` | `id`, `workspaceId`, `userId`, `startDate`, `endDate`, `reason?` | `workspace/user → Cascade` | `@@index([workspaceId, userId, startDate])` |

### 4.2 项目执行与企业治理（9 表）

| Model | 关键字段（含默认值/可空） | 级联策略 | 唯一键 / 索引 |
| :--- | :--- | :--- | :--- |
| `Project` | `id`, `workspaceId`, `portfolioId?`, `programId?`, `code`, `name`, `status=PLANNING`, `ragStatus=GREEN`, `priority=MEDIUM`, `ownerId?`, `startDate?`, `endDate?`, `progress=0`, `autoScheduleDates=true`, `autoLaborCosting=true`, `pausedAt?`, `cancelledAt?`, `cancelReason?`, `releasedBudget=0` | `workspace → Cascade`, `portfolio/program/owner → SetNull` | `@@unique([workspaceId, code])`, `@@index([workspaceId, status])`, `@@index(portfolioId)`, `@@index(programId)` |
| `ProjectMember` | `id`, `projectId`, `userId`, `role="MEMBER"`（业务约定 `"PM" \| "MEMBER"`）, `joinedAt` | `project/user → Cascade` | `@@unique([projectId, userId])`, `@@index(userId)`, `@@index(projectId)` |
| `WbsTask` | `id`, `projectId`, `parentId?`, `wbsCode`, `sortOrder=0`, `title`, `type=TASK`, `status=TODO`, `priority=MEDIUM`, `assigneeId?`, `startDate?`, `endDate?`, `estimatedHours=8`, `progress=0` | `project/parent → Cascade`, `assignee → SetNull` | `@@index([projectId, parentId, sortOrder])`, `@@index(assigneeId)` |
| `TaskDependency` | `id`, `projectId`, `predecessorId`, `successorId`, `type=FS`, `lagDays=0`, `isCrossProject=false` | `project/predecessor/successor → Cascade` | `@@unique([predecessorId, successorId])`, `@@index(projectId/predecessorId/successorId)` |
| `ProjectBaseline` | `id`, `projectId`, `name`, `description?`, `isActive=true`, `createdById?` | `project → Cascade`, `createdBy → SetNull` | `@@index([projectId, createdAt])` |
| `BaselineTaskSnapshot` | `id`, `baselineId`, `taskId`, `wbsCode`, `title`, `startDate?`, `endDate?`, `progress=0`, `estimatedHours?` | `baseline → Cascade` | `@@unique([baselineId, taskId])`, `@@index(baselineId)` |
| `RaidItem` | `id`, `projectId`, `code`, `type`, `title`, `status=OPEN`, `severity=MEDIUM`, `probability?`, `mitigationPlan?`, `ownerId?`, `dueDate?` | `project → Cascade`, `owner → SetNull` | `@@unique([projectId, code])`, `@@index([projectId, type, status])` |
| `Deliverable` | `id`, `projectId`, `taskId?`, `name`, `category="文档"`, `version="v1.0"`, `status=NOT_STARTED`, `ownerId?`, `dueDate?`, `submittedAt?`, `artifactUrl?`, `notes?` | `project → Cascade`, `task/owner → SetNull` | `@@index([projectId, status])` |
| `StatusReport` | `id`, `projectId`, `periodLabel`, `reportDate`, `overallRag`, `scheduleRag`, `scopeRag`, `riskRag`, `progressSnapshot=0`, `summary`, `accomplishments?`, `nextWeekPlan?`, `blockers?`, `evmHealthSnapshot?`, `cpiSnapshot?`, `spiSnapshot?`, `ragOverrideReason?`, `authorId?` | `project → Cascade`, `author → SetNull` | `@@index([projectId, reportDate])` |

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

## 5. 14 条领域数据不变量（`INV-01 ~ INV-14`）

| 编号 | 规则说明 | 归属模块 |
| :--- | :--- | :--- |
| **`INV-01`** | **WBS 树无环与自动汇总**：修改 `parentId` 时禁止自引用与成环；每次任务变更事务内重排 `wbsCode`（`1`, `1.1`, `1.1.2`）、累加子节点 `estimatedHours`、按工时加权计算进度（无工时按权重 `1`）、收敛父节点状态（全 `DONE→DONE`；全 `TODO` 且 `progress=0→TODO`；含 `IN_REVIEW` 且余下全 `DONE/IN_REVIEW→IN_REVIEW`；其余 `IN_PROGRESS`）并包络日期；仅 `Project.autoScheduleDates=true` 时回写项目起止日期。 | `src/lib/wbs-rollup.ts` |
| **`INV-02`** | **真叶子任务防双计**：`selectTrueLeafTasks` 严格剔除 `PHASE` 以及任何拥有子节点的任务，避免工时、PV 权重与热力图重复计算。 | `src/lib/project-governance.ts` |
| **`INV-03`** | **里程碑交付物门禁**：`WbsTask.type === "MILESTONE"` 拟变为 `DONE` 或 `progress === 100` 时，其关联的 `Deliverable` 必须全部为 `APPROVED`，否则拒绝。 | `src/app/api/v1/projects/[projectId]/tasks/[taskId]/route.ts` |
| **`INV-04`** | **需求四维加权评分与 ROI**：`weightedScore = round1(((s*0.35 + v*0.30 + u*0.20 + (6-r)*0.15) / 5) * 100)`，各维度钳制 `[1..5]`；`roiPct = estimatedBudget > 0 ? round((expectedBenefit - estimatedBudget) / estimatedBudget * 100) : null`。 | `src/lib/ppm.ts` |
| **`INV-05`** | **EVM 核心公式与 PV 优先级**：`BAC = capexPlanned + opexPlanned`；`AC = capexActual + opexActual`（含手工费用 + 已审批工时成本，排除 `REJECTED`）；`PV = BAC * schedulePlannedPct`；`EV = BAC * (progress/100)`；`CV = EV - AC`；`SV = EV - PV`；`CPI = AC==0 ? 1 : round3(EV/AC)`；`SPI = PV==0 ? 1 : round3(EV/PV)`；`EAC = (AC==0 || CPI<=0) ? BAC : BAC/CPI`；`ETC = max(0, EAC-AC)`；`VAC = BAC-EAC`；`TCPI = (BAC-AC)>0 ? round3((BAC-EV)/(BAC-AC)) : null`。PV 优先级：`ACTIVE Baseline → 叶子 WBS 加权 → 项目起止线性`。`ON_HOLD` 时冻结为 `pausedAt`（`pvBasis = "FROZEN"`）。 | `src/lib/evm.ts` |
| **`INV-06`** | **工时费率快照冻结与防重算**：工时分片批准时写入 `TimesheetEntry.unitRateSnapshot`，后续修改岗位费率不得改写历史 `AC/CPI`；当 `Project.autoLaborCosting === true` 时禁止手工登记 `category === "LABOR"` 的 `CostEntry`（`409`）。 | `src/lib/evm.ts`, `.../timesheets/[timesheetId]/action`, `.../finance/costs` |
| **`INV-07`** | **严禁自审与分片派生状态**：任何人不得审批或驳回本人提交的工时分片（`403`）；周主表 `Timesheet.status` 派生规则：全 `APPROVED → APPROVED`，任一 `SUBMITTED → SUBMITTED`，任一 `REJECTED → REJECTED`，否则 `DRAFT`。 | `src/lib/timesheet.ts` |
| **`INV-08`** | **财务关账期锁（已全覆盖）**：`weekStart <= Workspace.financialClosedThrough` 时，禁止提交、撤回、审批、驳回或冲红重开工时（`403`）；手工费用 `CostEntry` 的 `POST` / `PATCH` / `DELETE` 亦已全量校验 `incurredDate <= financialClosedThrough` 返回 `403`，且优先于 `autoLaborCosting` `409` 检查（PR #12 + #15 已修复）。 | `.../timesheets/[timesheetId]/action`, `.../finance/costs` |
| **`INV-09`** | **PPM 三级防双计与健康推导**：聚合自动排除 `ARCHIVED` 与 `CANCELLED`；同一项目仅归属一个 `Program` 或直属 `Portfolio`（绝不双计）；`avgProgress` 优先级为 `BAC` 加权 → 工时加权 → 算术平均；`derivedRagStatus` 取子项最差 RAG 与 `classifyEvmHealth(cpi, spi)`（`<0.85 CRITICAL→RED`, `<0.95 WATCH→AMBER`, 其余 `HEALTHY`）之更严者；`needsKillReview` 触发条件为 `ACTIVE/ON_HOLD` 下 `AC>0 && CPI<0.75` 或 `PV>0 && SPI<0.75` 或未闭 `CRITICAL` RAID > 0。 | `src/lib/ppm.ts` |
| **`INV-10`** | **立项门禁与预算锁**：`ENTERPRISE` 空间开启 `enforceDemandIntake` 时，非 `PMO+` 仅可新建 `PLANNING` 项目，不可将无来源需求项目切为 `ACTIVE`；离开 `PLANNING` 后非 `PMO+` 不可退回 `PLANNING` 且不可变更 `BudgetLine`；仅 `PMO+` 可执行 `CANCELLED` 止损终止。 | `src/lib/project-governance.ts` |
| **`INV-11`** | **预算帽特批门禁（已全覆盖）**：新增预算、增加预算、需求批准/立项、项目重绑至 `Portfolio`/`Program`、以及从 `ARCHIVED`/`CANCELLED` 重激活项目且 `BAC > 0`（PR #12 已修复）时，若超出 `budgetCap` 且未提供非空 `budgetCapOverrideReason`，统一返回 `409 { code: "BUDGET_CAP_EXCEEDED", budgetCapWarnings }`。 | `src/lib/project-governance.ts`, `src/lib/project-finance.ts`, `.../projects/[projectId]` |
| **`INV-12`** | **CPM 独占 1 天 FS 约定与日历运算**：非里程碑前置任务覆盖 `[start..end]` 时独占结束点 `EF = end + 1d`（`FS lag=0` 要求后置 `start >= end + 1d`）；里程碑 `EF = D`（`FS lag=0` 要求后置 `start >= D`）。所有排期与级联均使用 UTC 午夜整数天算术，可选感知 `WorkspaceHoliday` 与 `UserTimeOff`。 | `src/lib/cpm.ts`, `src/lib/work-calendar.ts` |
| **`INV-13`** | **跨项目依赖边界与无环**：`isCrossProject = true` 依赖必须两端属于同一 `Program` 且不同项目，且不得在同 `Program` 依赖图中成环（`400`）；重复 `(predecessorId, successorId)` 返回 `409`。 | `.../projects/[projectId]/dependencies` |
| **`INV-14`** | **止损释放、重激活清理与 WBS 拆分历史保底**：项目进入 `CANCELLED` 时计算 `releasedBudget = max(0, BAC - AC)`、`ragStatus = RED`、删除未开始（`startDate >= now`）资源分配并保留已发生沉没成本；从 `CANCELLED` 重激活为非 `CANCELLED` 状态时清空 `cancelledAt = null`、`cancelReason = null`、`releasedBudget = 0`，并在 `AuditLog` 中保留原止损快照字段（`previousCancelledAt` / `previousCancelReason` / `previousReleasedBudget`，PR #15 已修复）；WBS 子树拆分新项目时，原项目关联该子树的 `TimesheetEntry` 保留在原项目财务中并置 `taskId = null`。 | `.../projects/[projectId]`, `.../tasks/[taskId]/split` |

---

## 6. Delta Schema 变更状态表

| 关联缺口 | 变更内容（Prisma 片段） | 说明与兼容状态 |
| :--- | :--- | :--- |
| **`GAP-03`** | `User` 新增 `mustChangePassword Boolean @default(false)` | ✅ **已合入**（PR #12，迁移 #10 `20261226054221_add_user_must_change_password`）；存量数据默认 `false`，零破坏。 |
| **`GAP-01`** | 原建议 `StatusReport` 新增 `updatedById String?` | ℹ️ **无需改表**（已通过 `AuditLog` 的 `REPORT_UPDATED` / `REPORT_DELETED` 事件完整满足修订人与变更追踪，PR #12 + #15）。 |
| **`GAP-08`** | `PersonalTodo` 新增 `linkedTaskId String?` + `linkedTask WbsTask? @relation(fields: [linkedTaskId], references: [id], onDelete: SetNull)` + `@@index([linkedTaskId])` | ⏸️ **延后至 v1.2 Backlog**（待办轻量关联具体 WBS 任务）。 |
| **`GAP-09`** | 可选新增 `RateLimitBucket`（`key @id`, `count Int`, `resetAt DateTime`）或改接外部 Redis | ⏸️ **延后至 v1.2 Backlog**（多实例共享限流）。 |
