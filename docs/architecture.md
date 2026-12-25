# 星轨 · OrbitPlan 架构设计说明

## 1. 多租户双空间模型

OrbitPlan 采用 **单一账号 + 双模式工作空间（Workspace）** 隔离方案：

```text
User (统一账号)
 └── WorkspaceMember (role: WorkspaceRole)
      └── Workspace (type: PERSONAL | ENTERPRISE)
           ├── [PERSONAL]   个人待办 / 收件箱 / 周计划 / 个人轻项目
           └── [ENTERPRISE] Portfolio (项目组合, P4)
                             └── Program (项目群, P4)
                                  └── Project (项目, P1)
                                       ├── WbsTask (多级 WBS / 里程碑 / 依赖, P1–P2)
                                       ├── Baseline / RAID / Deliverable / Report (P2)
                                       ├── ResourceAllocation / Timesheet (P3)
                                       └── BudgetLine / CostEntry / EvmSnapshot (P4)
```

- **数据隔离规则**：自 Phase 1 起所有业务表均携带 `workspaceId`（或通过所属 `Project` 强制关联），服务端接口必须先校验当前会话用户在目标 `workspaceId` 中的成员关系与角色等级。
- **个人空间**：每个用户注册后自动创建唯一的 `PERSONAL` 空间并担任 `OWNER`，界面隐藏审批、资源池与财务成本等重型菜单。
- **企业空间**：支持同一账号创建或加入多个 `ENTERPRISE` 空间，并在导航栏一键切换。

## 2. RBAC 权限矩阵

权限等级由低到高严格递增（定义在 `src/lib/permissions.ts`）：

| 角色 | 等级值 | 工作空间/成员管理 | 组合/立项管理 (PMO) | 创建项目 / 审批工时 | 编辑任务 / 填报工时 | 只读浏览 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `VIEWER` | 10 | — | — | — | — | ✅ |
| `MEMBER` | 20 | — | — | — | ✅ | ✅ |
| `PROJECT_MANAGER` | 30 | — | — | ✅ | ✅ | ✅ |
| `PMO` | 40 | — | ✅ | ✅ | ✅ | ✅ |
| `ADMIN` | 50 | ✅ | ✅ | ✅ | ✅ | ✅ |
| `OWNER` | 60 | ✅ | ✅ | ✅ | ✅ | ✅ |

## 3. WBS 领域核心约定

定义在 `src/lib/wbs.ts` 的纯函数负责为 Phase 1+ 的 WBS 树与甘特图提供无副作用的计算基础：
- **编号规则**：`1`、`1.1`、`1.1.2`（1-based 层级递增）。
- **排序规则**：按分段数值比较，确保 `1.2` 始终排在 `1.10` 之前。
- **进度汇总**：支持等权与按权重（如计划工时）汇总子任务进度，结果自动收敛至 `0–100` 整数。

## 4. API 与接口规范

- **统一前缀**：业务接口统一挂在 `/api/v1/*`，运维健康探针保留在 `/api/health`。
- **动态渲染**：涉及数据库或实时状态的 API 与页面显式声明 `export const dynamic = "force-dynamic"`，避免构建期依赖真实数据库。
- **状态码约定**：`200/201` 成功、`400` 参数校验失败（Zod）、`401` 未登录、`403` 无权限、`404` 资源不存在、`503` 依赖服务（如数据库）暂不可用。

## 5. 数据库演进路线（Prisma Migrations）

- **Phase 0（当前）**：`User`、`Workspace`、`WorkspaceMember` 与枚举 `WorkspaceType`、`WorkspaceRole`。
- **Phase 1**：`PersonalTask`、`Project`、`WbsTask`、Auth 会话/凭证字段。
- **Phase 2**：`TaskDependency`、`ProjectBaseline`、`BaselineSnapshot`、`RaidItem`、`Deliverable`、`StatusReport`。
- **Phase 3**：`Department`、`JobRole`、`ResourceAllocation`、`Timesheet`、`TimesheetEntry`。
- **Phase 4**：`DemandRequest`、`Portfolio`、`Program`、`BudgetLine`、`CostEntry`、`EvmSnapshot`。
- **Phase 5**：`AuditLog`、`Notification`、`WebhookEndpoint`。
