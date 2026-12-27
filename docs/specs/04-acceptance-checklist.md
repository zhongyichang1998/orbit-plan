# OrbitPlan 分角色端到端验收清单（`AC-01 ~ AC-50`）

> 适用对象：`04-QA 特性测试与验收`（亦供 `02-Core` / `03-UX` 自测）  
> 基线提交：`993eb37`（PR #10–#19 已合入 `main`）  
> 验收结论：**`50 / 50 PASS`（GO — 0 P0 / 0 P1；PR #19 已清零唯一 P2 i18n 观察）**  
> 验收报告：[phase-a-api-report.md](file:///home/antigravity/zhongyichang1998/orbit-plan/docs/specs/qa-reports/phase-a-api-report.md)（PR #13） · [final-signoff-report.md](file:///home/antigravity/zhongyichang1998/orbit-plan/docs/specs/qa-reports/final-signoff-report.md)（PR #17）  
> 标签说明：`[基线]` 表示原基线已实现并回归验证通过；`[Delta]` 表示对应 `GAP-01 ~ GAP-07` 修复后验证通过项。

### 预置测试账号（`npm run db:seed`，密码 `Orbit1234!`）
- `OWNER`：`demo@orbitplan.local`（个人 + 企业空间 `OWNER`）
- `PMO`：`pmo@orbitplan.local`（企业空间 `PMO`）
- `PM`：`pm@orbitplan.local`（企业空间 `PROJECT_MANAGER`）
- `MEMBER`：`dev@orbitplan.local`（企业空间 `MEMBER`）

---

## A. 认证、会话、RBAC 与多租户隔离（`AC-01 ~ AC-06`）

- [x] **`AC-01` `[基线]` 登录限流与无效凭证防护**：连续错误登录返回 `401`；同 IP+email 5 分钟内超过 30 次返回 `429`；注册超 15 次/10m 返回 `429`。
- [x] **`AC-02` `[基线]` 会话生命周期与 Cookie 安全**：登录后下发 `orbit_session`（`HttpOnly`, `SameSite=Lax`，HTTPS 下含 `Secure`）；登出后 DB `Session` 失效，访问 `/api/v1/auth/me` 返回 `401`。
- [x] **`AC-03` `[基线]` 跨租户空间隔离**：使用 A 空间账号携带 B 空间项目/任务/需求/RAID ID 请求任意 CRUD 或导出接口，统一返回 `404` 或 `403`，零数据泄露。
- [x] **`AC-04` `[基线]` 末位 `OWNER` 与角色边界保护**：`ADMIN` 不可调整或移除 `OWNER`（`403`）；唯一 `OWNER` 试图自我降级或被移除时返回 `400`。
- [x] **`AC-05` `[Delta / GAP-03]` 个人资料与自助修改密码**：`PATCH /api/v1/auth/me` 成功修改 `name` / `locale`；`POST /api/v1/auth/password` 校验旧密码正确性，支持 `revokeOtherSessions: true` 并清理其余会话。
- [x] **`AC-06` `[Delta / GAP-03]` 多端活跃会话列表与吊销**：`GET /api/v1/auth/sessions` 正确标识 `isCurrent`；`DELETE /api/v1/auth/sessions/[id]` 可精准踢出另一浏览器会话且无法越权吊销他人会话（`404`）。

## B. 双空间切换与个人工作台（`AC-07 ~ AC-09`）

- [x] **`AC-07` `[基线]` 个人/企业双空间实时切换**：`POST /api/v1/workspaces/switch` 后 `/api/v1/auth/me` 返回对应空间与权限集；个人空间下免除企业立项门禁与 `ProjectMember` 限制。
- [x] **`AC-08` `[基线]` 个人待办隔离与周日程**：`/my-day`、`/inbox`、`/schedule` 中的 `PersonalTodo` 严格按 `workspaceId + userId` 隔离；完成/取消自动维护 `completedAt`。
- [x] **`AC-09` `[基线]` 我的任务跨项目汇总**：`/my-tasks` 仅展示指派给本人的任务，快捷修改状态后自动同步任务进度与父节点汇总。

## C. 项目创建、WBS 汇总、拆分与止损恢复（`AC-10 ~ AC-16`）

- [x] **`AC-10` `[基线]` 模板建项不盲目派人**：使用 `AGILE` / `WATERFALL` 模板创建项目后，默认生成任务 `assigneeId` 为 `null`；若显式传入 `endDate`，`autoScheduleDates` 默认为 `false` 防止被模板日期包络覆盖。
- [x] **`AC-11` `[基线]` WBS 树递归汇总与无环保护**：增删改子任务或调整父级后，`wbsCode`（`1`, `1.1`, `1.1.2`）、子工时累加、工时加权进度、父状态收敛及日期包络均原子更新；设为自身或子孙作为父级返回 `400`。
- [x] **`AC-12` `[基线]` 状态 ↔ 进度双向同步**：叶子任务置 `DONE → progress=100`、`TODO → 0`、`IN_PROGRESS (原 0/100) → 50`、`IN_REVIEW (<80/100) → 85`；反向改 `progress=100 → DONE`、`0 → TODO`、`1..99 → IN_PROGRESS`。
- [x] **`AC-13` `[基线]` 行内回车新建与项目成员隔离**：WBS 树表回车连续建任务；企业空间下非 `ProjectMember` 的普通 `MEMBER` 修改/删除他人项目任务返回 `403`。
- [x] **`AC-14` `[基线]` `ON_HOLD` 冻结与恢复批量顺延**：项目切至 `ON_HOLD` 自动记录 `pausedAt` 并冻结 PV；恢复 `ACTIVE` 时启用 `shiftIncompleteTasks` + `resumeShiftDays` 仅顺延未完成叶子任务，不改已完成任务历史日期。
- [x] **`AC-15` `[基线]` `CANCELLED` 止损终止**：非 `PMO+` 无法终止（`403`）；`PMO+` 终止后 `ragStatus = RED`、`releasedBudget = max(0, BAC - AC)`、未来未开始资源分配被删除，已发生沉没成本与历史工时保留。
- [x] **`AC-16` `[基线]` WBS 子树拆分为独立项目**：`POST .../tasks/[taskId]/split` 成功新建项目并迁移子树；原项目关联该子树的 `TimesheetEntry` 保留在原项目财务中且 `taskId` 置为 `null`；写 `PROJECT_SPLIT` 审计日志。

## D. 甘特图、CPM 关键路径、跨项目依赖与工作日历（`AC-17 ~ AC-21`）

- [x] **`AC-17` `[基线]` 独占 1 天 FS 约定与环路拦截**：非里程碑 `A [Day1..Day3]`、`B FS+0` 要求 `B.start >= Day4`；里程碑 `M [Day3]`、`B FS+0` 要求 `B.start >= Day3`；构造 `A → B → A` 环路返回 `400`，重复依赖返回 `409`。
- [x] **`AC-18` `[基线]` 甘特图拖动级联顺延**：开启 `cascadeDependents: true` 后后移前置任务，所有受约束的下游任务等工期后推（不前拉），开启 `respectCalendar` 时自动跳过周末、节假日与个人请假。
- [x] **`AC-19` `[基线]` 同 `Program` 跨项目里程碑依赖**：跨项目创建依赖时，两端同属一个 `Program` 允许成功并标记 `isCrossProject = true`；不同 `Program` 返回 `400`；上游项目 `ON_HOLD`/`CANCELLED`/逾期/排期违规时下游展示 `BLOCKED` 风险横幅，上游 `RED` 展示 `WARNING`。
- [x] **`AC-20` `[基线]` 工作日历（节假日/补班）与请假**：`PMO+` / `ADMIN+` 可配置 `WorkspaceHoliday`（含 `isWorkday: true` 调休补班）及 `UserTimeOff`；非授权角色返回 `403`。
- [x] **`AC-21` `[基线]` 看板快捷筛选**：看板支持按负责人、阶段、关键路径、里程碑组合筛选，筛选结果与 WBS/CPM 状态一致。

## E. 项目治理：基线、RAID、交付物门禁与周报（`AC-22 ~ AC-25`）

- [x] **`AC-22` `[基线]` 基线固化与偏差对比**：`canManageProject` 可创建/切换激活基线；修改现行任务排期后，偏差分析准确呈现 `DELAYED` / `AHEAD` / `ON_TRACK` 天数与进度差。
- [x] **`AC-23` `[基线]` RAID 台账与高优预警**：新增 `HIGH`/`CRITICAL` RAID 触发 `RAID_CRITICAL` 站内通知与 `raid.critical` Webhook；`CHANGE` 类型 RAID 可关联项目 `BudgetLine.changeRaidItemId`。
- [x] **`AC-24` `[基线]` 里程碑交付物审批门禁**：普通 `MEMBER` 不可将交付物改为 `APPROVED`/`REJECTED`（`403`）；当 `MILESTONE` 存在未 `APPROVED` 的关联交付物时，将其标为 `DONE` 或 `progress=100` 返回 `400`。
- [x] **`AC-25` `[基线 + Delta / GAP-01]` 反西瓜健康度周报**：`evm.health === "CRITICAL"` 时，`POST .../reports` 与 **`PATCH .../reports/[reportId]`（Delta）** 若设 `overallRag = "GREEN"` 且未填 `ragOverrideReason` 均须返回 `400`；填写后允许保存并写入 `REPORT_PUBLISHED` / `REPORT_UPDATED` 审计日志。

## F. 资源池、3 层热力图、协商队列与产能扣减（`AC-26 ~ AC-29`）

- [x] **`AC-26` `[基线]` 部门、岗位费率与产能档案**：非 `PMO+` 增改删部门/岗位/档案返回 `403`；修改 `JobRole.hourlyRate` 不改写已批准工时的历史 `unitRateSnapshot`。
- [x] **`AC-27` `[基线]` 通用岗位占位与 `PROPOSED → CONFIRMED` 协商**：支持 `userId: null` + `jobRoleId` 创建通用岗位占位；非 `PMO+` 仅可建 `PROPOSED` 申请，仅 `PMO+` 可确认为 `CONFIRMED` 并记录 `RESOURCE_ALLOCATION_CONFIRMED`。
- [x] **`AC-28` `[基线]` 3 层负载热力图与 >100% 超载冲突**：热力图正确分层展示分配、WBS 真叶子需求（不双计父节点）与实报工时；分配导致周利用率 >100% 时返回 `conflicts` 并触发告警通知。
- [x] **`AC-29` `[基线]` 日历/请假扣减产能**：在指定周添加法定假日或个人请假后，热力图该单元格 `capacityHours` 减少、`deductedHours` 与 `calendarNotes` 正确显示，12 周岗位预测余量同步扣减。

## G. 周工时、快速报工、分片审批、反自审与关账（`AC-30 ~ AC-35`）

- [x] **`AC-30` `[基线]` 自然周工时保存与快速报工**：任意日期入参按 UTC 周一归一化；`/api/v1/timesheets/quick-log` 可从任务抽屉快速累加当周工时并自动同步 `TimesheetProjectApproval`。
- [x] **`AC-31` `[基线]` 按项目分片独立审批**：同一周包含项目 A 与项目 B 工时时，A 的 PM 仅可审批 A 分片，无法越权审批 B 分片（`403`）；主表 `Timesheet.status` 按派生规则实时汇总。
- [x] **`AC-32` `[基线]` 严禁自审**：即使具备 `PM` / `PMO` / `OWNER` 角色，试图批准或驳回本人提交的工时分片均返回 `403`。
- [x] **`AC-33` `[基线]` 审批冻结费率快照与 `CAPEX/OPEX`**：分片批准时 `TimesheetEntry.unitRateSnapshot` 写入当前有效费率；驳回必须填写 `comment`（否则 `400`）。
- [x] **`AC-34` `[基线]` 冲红重开（`REOPEN`）**：仅 `PMO` / `ADMIN`（或 `OWNER`）可将 `APPROVED` 分片重开为 `DRAFT`（必填 `comment`），PM 角色调用返回 `403`；重开后项目 AC 同步回落。
- [x] **`AC-35` `[基线 + Delta / GAP-02]` 财务关账期锁全覆盖**：设置 `Workspace.financialClosedThrough = D` 后，对 `<= D` 的周工时执行提交/审批/重开返回 `403`；**（Delta）** 对 `incurredDate <= D` 的手工费用执行 `POST` / `PATCH` / `DELETE` 均返回 `403`。

## H. PPM 三级聚合、需求评审立项、预算门禁与 EVM（`AC-36 ~ AC-44`）

- [x] **`AC-36` `[基线]` 三级防双计聚合与健康推导**：`Portfolio → Program → Project` 实时聚合自动排除 `ARCHIVED` 与 `CANCELLED`；同一项目不因同时挂载 `portfolioId` 和 `programId` 而双计；`avgProgress` 按 BAC 加权（无 BAC 按工时）。
- [x] **`AC-37` `[基线]` Kill Criteria 止损预警**：`ACTIVE/ON_HOLD` 项目满足 `AC>0 && CPI<0.75` 或 `PV>0 && SPI<0.75` 或未闭 `CRITICAL` RAID > 0 时，`needsKillReview === true` 且原因完整列出。
- [x] **`AC-38` `[基线]` 需求双轨打分与角色余量预估**：发起人提交自评四维分与 `roleEstimates` 后，`PMO` 独立写入 `reviewer*Score` 校准分（权重 35/30/20/15 反向风险），不覆盖发起人原自评；普通成员调用 `REVIEW_CALIBRATION` 返回 `403`。
- [x] **`AC-39` `[基线]` 立项需求状态机与一键转立项**：驳回缺意见返回 `400`；`CONVERT` 缺 `endDate` 或 `ownerId` 返回 `400`；成功转立项在事务内生成 `Project`、PM 成员、模板任务与初始 `BudgetLine`，重复转换返回 `400`。
- [x] **`AC-40` `[基线 + Delta / GAP-05]` 预算帽特批门禁全路径**：新增预算、增加预算、批准/转换需求、重绑项目组合/项目群、以及 **（Delta）从 `ARCHIVED`/`CANCELLED` 重激活项目** 超出 `budgetCap` 且无 `budgetCapOverrideReason` 时，统一返回 `409 { code: "BUDGET_CAP_EXCEEDED", budgetCapWarnings }`。
- [x] **`AC-41` `[基线]` 企业立项门禁与执行期预算锁**：开启 `enforceDemandIntake` 时，非 `PMO` 直建 `ACTIVE` 项目或将无需求来源项目切 `ACTIVE` 返回 `403`；离开 `PLANNING` 后非 `PMO` 不可退回 `PLANNING` 且不可增删改 `BudgetLine`（`403`）。
- [x] **`AC-42` `[基线 + Delta / GAP-02]` `autoLaborCosting` 防重算**：开启 `autoLaborCosting` 时手工录入 `category === "LABOR"` 费用返回 `409`（`PATCH` 改为 `LABOR` 同理）。
- [x] **`AC-43` `[Delta / GAP-04]` 手工费用 `PATCH` 编辑闭环**：在未关账期修改费用金额/类型/科目后，返回最新 `cost` 与实时重算的 `evm`，并记录 `COST_UPDATED` 审计日志。
- [x] **`AC-44` `[基线]` EVM 指标精度与自动周快照**：核验 `PV` 优先级（`BASELINE → WBS → LINEAR`，`ON_HOLD` 为 `FROZEN`）及 `CPI/SPI/EAC/ETC/VAC/TCPI` 数值精确；进入财务 tab 自动按周回填 `EvmSnapshot(isAuto: true)`，同周幂等不重复生成。

## I. 审计、导出、通知、Webhook、搜索与国际化（`AC-45 ~ AC-50`）

- [x] **`AC-45` `[基线]` 全链路审计日志与 CSV 防注入导出**：核心操作均落库 `AuditLog`（含 IP/UA/元数据）；`MEMBER` 访问 `/api/v1/audit-logs` 或导出 `audit-logs` 返回 `403`；导出 `=SUM(A1)` 文本在 RFC 4180 UTF-8 BOM CSV 中被中和转义；`project-pack` / `ppm-pack` 生成合法多工作表 `.xls`。
- [x] **`AC-46` `[基线]` WBS CSV 两阶段导入**：`mode: "preview"` 不落库且返回逐行校验结果（超 1MB 或非法 WBS 编码准确报错）；`mode: "commit"` 按父级优先事务导入并写 `TASK_IMPORTED`。
- [x] **`AC-47` `[基线]` 站内通知与未读计数**：跨用户触发任务指派/工时提审/需求评审/高优 RAID 时生成通知（默认不给自己发）；单条/批量标已读与删除后 `unreadCount` 精确更新。
- [x] **`AC-48` `[基线]` Webhook 签名、轮换与 SSRF 防护**：列表/详情仅返回 `secretPreview`；创建 `http://localhost` / `http://127.0.0.1` / `http://169.254.169.254` 等地址在 `ALLOW_LOCAL_WEBHOOKS=0` 时被拦截；`test(dryRun: true)` 记录 `SKIPPED` 且 `X-OrbitPlan-Signature` 可通过 `verifyWebhookSignature` 验签。
- [x] **`AC-49` `[Delta / GAP-06]` 全局跨模块搜索**：`CommandPalette` 调用 `GET /api/v1/search?q=...` 实时返回当前工作空间内匹配的项目、WBS 任务、需求、RAID、交付物并可回车直达，严格租户隔离。
- [x] **`AC-50` `[Delta / GAP-07]` 多语言切换与健康探针**：切换 `zh-CN` / `en-US` 后核心导航与表单标签同步更新且持久化至 `User.locale`（PR #19 已清零外壳/主题/仪表盘 P2 硬编码中文观察）；`GET /api/health` 返回 HTTP 200、`database: "connected"`、低 `latencyMs` 与 `Cache-Control: no-store`。

---

## 发版 QA 签核门禁（✅ 全部达成）

1. ✅ GitHub Actions CI（`prisma validate` → `generate` → `migrate deploy` → `typecheck` → `lint` → `test` → `build`）全部通过。
2. ✅ 全部 **P0 AC**（`AC-01~06`, `AC-14~16`, `AC-24~25`, `AC-31~35`, `AC-39~42`, `AC-45`, `AC-48`）通过率 **100%**，**0 P0 / 0 P1 缺陷**；唯一 1 条 P2 i18n 观察已于 **PR #19** 清零。
3. ✅ API 集成测试（Phase A：24 文件 / 141 用例）与 Playwright 核心多角色 E2E（Phase B：`OWNER` / `PMO` / `PM` / `MEMBER`，16 用例）均已覆盖并留存签核报告于 [final-signoff-report.md](file:///home/antigravity/zhongyichang1998/orbit-plan/docs/specs/qa-reports/final-signoff-report.md)（PR #17）。
