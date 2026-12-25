# 星轨 · OrbitPlan 架构设计说明

## 1. 多租户双空间模型

OrbitPlan 采用 **单一账号 + 双模式工作空间（Workspace）** 隔离方案：

```text
User (统一账号 + scrypt 密码哈希)
 ├── Session (数据库存储 tokenHash + activeWorkspaceId + HttpOnly Cookie)
 └── WorkspaceMember (role: WorkspaceRole)
      └── Workspace (type: PERSONAL | ENTERPRISE)
           ├── [PERSONAL]   PersonalTodo (今日/收件箱/周日程) + 个人轻项目
           └── [ENTERPRISE] Portfolio (项目组合, P4)
                             └── Program (项目群, P4)
                                  └── Project (项目, P1)
                                       ├── WbsTask (多级 WBS 树 / 阶段 / 里程碑, P1)
                                       ├── Dependency / Baseline / RAID / Report (P2)
                                       ├── ResourceAllocation / Timesheet (P3)
                                       └── BudgetLine / CostEntry / EvmSnapshot (P4)
```

## 2. 认证与安全策略（Phase 1）
- **密码存储**：使用 `node:crypto` `scryptSync` + 16 字节随机盐 + `timingSafeEqual` 常量时间比对（`src/lib/password.ts`）。
- **会话机制**：随机 32 字节 Base64URL Token 写入 HttpOnly / SameSite=Lax Cookie；数据库仅保存 SHA-256 `tokenHash`，支持随时吊销与多端隔离。
- **Cookie Secure**：按 `NEXT_PUBLIC_APP_URL` 是否为 `https://` 自动切换，兼容 Vercel HTTPS 与本地 HTTP 冒烟验证。
- **租户隔离**：所有 `/api/v1/*` 接口强制通过 `requireApiAuth()` 校验会话，并在 Prisma 查询中附加 `workspaceId`（个人待办额外校验 `userId`）。

## 3. RBAC 权限矩阵

定义在 `src/lib/permissions.ts`：

| 角色 | 等级值 | 工作空间/成员管理 | 组合/立项管理 (PMO) | 创建项目 / 审批工时 | 编辑任务 | 只读浏览 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `VIEWER` | 10 | — | — | — | — | ✅ |
| `MEMBER` | 20 | — | — | — | ✅ | ✅ |
| `PROJECT_MANAGER` | 30 | — | — | ✅ | ✅ | ✅ |
| `PMO` | 40 | — | ✅ | ✅ | ✅ | ✅ |
| `ADMIN` | 50 | ✅ | ✅ | ✅ | ✅ | ✅ |
| `OWNER` | 60 | ✅ | ✅ | ✅ | ✅ | ✅ |

成员管理接口额外防止非 `OWNER` 调整/赋予 `OWNER`，且禁止移除或降级空间最后一名 `OWNER`。

## 4. WBS 汇总与甘特图引擎

- **编号与进度汇总（`src/lib/wbs.ts` + `src/lib/wbs-rollup.ts`）**：
  - 每次创建/更新/删除任务后在事务内调用 `recalculateProjectRollups`，重排 `1`、`1.1`、`1.1.2` 编号，按子任务 `estimatedHours` 加权计算父级与项目整体 `progress`。
  - 对于含子节点的 `PHASE` 阶段节点，起止日期自动包络其子节点最小 `startDate` 与最大 `endDate`。
  - 调整 `parentId` 时通过 `wouldCreateCycle` 防止自引用与环路。
- **甘特图数学层（`src/lib/gantt.ts`）**：支持 `day`（36px/天）、`week`（16px/天）、`month`（6px/天）三种缩放粒度、月度分组表头与日期偏移换算。

## 5. 数据库演进路线（Prisma Migrations）

- **Phase 0**：`User`、`Workspace`、`WorkspaceMember`。
- **Phase 1**：`Session`、`Project`、`WbsTask`、`PersonalTodo` 及状态/健康度/优先级/任务类型枚举。
- **Phase 2**：`TaskDependency`、`ProjectBaseline`、`BaselineTaskSnapshot`、`RaidItem`、`Deliverable`、`StatusReport`，配套纯算法模块 `src/lib/cpm.ts` 与 `src/lib/baseline.ts`。
- **Phase 3**：`Department`、`JobRole`、`ResourceProfile`、`ResourceAllocation`、`Timesheet`、`TimesheetEntry`，配套纯算法模块 `src/lib/resource-capacity.ts` 与 `src/lib/timesheet.ts`（UTC 周一归一化、工作日折算与审批状态机）。
- **Phase 4**：`Portfolio`、`Program`、`DemandRequest`、`BudgetLine`、`CostEntry`、`EvmSnapshot`，配套纯算法模块 `src/lib/evm.ts`、`src/lib/ppm.ts` 与服务端汇总模块 `src/lib/project-finance.ts`（四维打分、三级防双计聚合、CAPEX/OPEX 与实时工时联动 EVM 核算）。
- **Phase 5（当前）**：`AuditLog`、`Notification`、`WebhookEndpoint`、`WebhookDelivery`，配套核心模块 `src/lib/csv.ts`（RFC 4180 CSV + 防公式注入 + 多工作表 SpreadsheetML `.xls` + WBS CSV 解析）、`src/lib/webhook.ts`（HMAC-SHA256 签名与 SSRF 拦截）、`src/lib/rate-limit.ts`（认证接口固定窗口限流）与 `src/lib/governance.ts`（全链路审计、通知与出站 Webhook 编排）。

## 6. Webhook 签名校验规范（Phase 5）

出站 Webhook 请求携带以下请求头：
- `X-OrbitPlan-Event`：事件类型（如 `demand.converted`、`raid.critical`、`timesheet.reviewed`）
- `X-OrbitPlan-Timestamp`：ISO-8601 UTC 时间戳
- `X-OrbitPlan-Signature`：`sha256=<hex>`，签名原文为 `${timestamp}.${rawBody}`，使用端点独立密钥（`whsec_...`）通过 HMAC-SHA256 计算。

接收方应使用常量时间比对函数（如 `crypto.timingSafeEqual`）验证签名，防止重放与伪造。生产环境默认拦截指向 `localhost`、`*.local`、`*.internal` 及私有/回环/链路本地 IP 段的回调地址。
