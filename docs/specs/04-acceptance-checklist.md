# OrbitPlan 分角色端到端验收清单（`AC-01 ~ AC-62`）

> 基线提交：`afc9e0e`（PR #10–#28 已合入 `main`）  
> 验收状态：  
> - **v1.1 基线（`AC-01 ~ AC-50`）**：**`50 / 50 PASS`（QA Phase B 签核 GO — 0 P0 / 0 P1 / 0 P2）**  
> - **v1.2 增量（`AC-51 ~ AC-62`）**：**`12 / 12` 均已合入并通过 GitHub Actions CI 自动化校验（`35` 个测试文件 / `270` 项单测与路由门禁全绿，Neon `12/12` 迁移同步，生产 `https://www.orbitplan.live` 已上线）**  
> 历史报告：[phase-a-api-report.md](file:///home/antigravity/zhongyichang1998/orbit-plan/docs/specs/qa-reports/phase-a-api-report.md)（PR #13） · [final-signoff-report.md](file:///home/antigravity/zhongyichang1998/orbit-plan/docs/specs/qa-reports/final-signoff-report.md)（PR #17）  
> 标签说明：`[基线]` 原基线回归通过；`[Delta]` v1.1 `GAP-01 ~ GAP-07` 修复通过；`[v1.2]` PR #22–#28 增量并经 CI 单测/路由门禁验证。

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

- [x] **`AC-10` `[基线]` 模板建项不盲目派人**：使用 `AGILE` / `WATERFALL` 模板创建项目后，默认生成任务 `assigneeId` 为 `null`；若显式传入 `endDate`，`autoScheduleDates` 默认为 `false`。
- [x] **`AC-11` `[基线]` WBS 树递归汇总与无环保护**：增删改子任务或调整父级后，`wbsCode`、子工时累加、工时加权进度、父状态收敛及日期包络均原子更新；设为自身或子孙作为父级返回 `400`。
- [x] **`AC-12` `[基线]` 状态 ↔ 进度双向同步**：叶子任务置 `DONE → 100`、`TODO → 0`、`IN_PROGRESS (0/100) → 50`、`IN_REVIEW (<80/100) → 85`；反向改进度同步状态。
- [x] **`AC-13` `[基线]` 行内回车新建与项目成员隔离**：WBS 树表回车连续建任务；企业空间下非 `ProjectMember` 的普通 `MEMBER` 修改/删除他人项目任务返回 `403`。
- [x] **`AC-14` `[基线]` `ON_HOLD` 冻结与恢复批量顺延**：项目切至 `ON_HOLD` 自动记录 `pausedAt` 并冻结 PV；恢复 `ACTIVE` 时支持批量顺延未完成叶子任务。
- [x] **`AC-15` `[基线]` `CANCELLED` 止损终止**：非 `PMO+` 无法终止（`403`）；`PMO+` 终止后 `ragStatus = RED`、`releasedBudget = max(0, BAC - AC)`、删除未来未开始资源分配，保留沉没成本。
- [x] **`AC-16` `[基线]` WBS 子树拆分为独立项目**：`POST .../tasks/[taskId]/split` 成功新建项目并迁移子树；原项目保留历史工时且 `taskId = null`；写 `PROJECT_SPLIT` 审计日志。

## D. 甘特图、CPM 关键路径、跨项目依赖与工作日历（`AC-17 ~ AC-21`）

- [x] **`AC-17` `[基线]` 独占 1 天 FS 约定与环路拦截**：非里程碑/里程碑 FS 约定正确；构造环路返回 `400`，重复依赖返回 `409`。
- [x] **`AC-18` `[基线]` 甘特图拖动级联顺延**：开启 `cascadeDependents` 后推下游任务；开启 `respectCalendar` 时自动跳过周末、节假日与个人请假。
- [x] **`AC-19` `[基线]` 同 `Program` 跨项目里程碑依赖**：同 `Program` 允许 `isCrossProject = true`；不同 `Program` 返回 `400`；上游阻塞/红灯正确告警。
- [x] **`AC-20` `[基线]` 工作日历（节假日/补班）与请假**：`PMO+` / `ADMIN+` 可配置 `WorkspaceHoliday` 及 `UserTimeOff`；非授权返回 `403`。
- [x] **`AC-21` `[基线]` 看板快捷筛选**：按负责人、阶段、关键路径、里程碑组合筛选结果准确。

## E. 项目治理：基线、RAID、交付物门禁与周报（`AC-22 ~ AC-25`）

- [x] **`AC-22` `[基线]` 基线固化与偏差对比**：偏差分析准确呈现 `DELAYED` / `AHEAD` / `ON_TRACK` 天数与进度差。
- [x] **`AC-23` `[基线]` RAID 台账与高优预警**：高/严重 RAID 触发 `RAID_CRITICAL` 站内通知与 `raid.critical` Webhook。
- [x] **`AC-24` `[基线]` 里程碑交付物审批门禁**：非管理者不可审批交付物（`403`）；关联交付物未全部 `APPROVED` 时里程碑标 `DONE`/`100%` 返回 `400`。
- [x] **`AC-25` `[基线 + Delta / GAP-01]` 反西瓜健康度周报**：`POST` 与 `PATCH` 周报在严重偏差下无理由设为 `GREEN` 返回 `400`，填写后写入 `REPORT_PUBLISHED` / `REPORT_UPDATED`。

## F. 资源池、3 层热力图、协商队列与产能扣减（`AC-26 ~ AC-29`）

- [x] **`AC-26` `[基线]` 部门、岗位费率与产能档案**：非 `PMO+` 增改删返回 `403`；改费率不影响历史 `unitRateSnapshot`。
- [x] **`AC-27` `[基线]` 通用岗位占位与 `PROPOSED → CONFIRMED` 协商**：非 `PMO+` 仅可建 `PROPOSED`，仅 `PMO+` 可锁定 `CONFIRMED`。
- [x] **`AC-28` `[基线]` 3 层负载热力图与 >100% 超载冲突**：分层展示分配/真叶子需求/实报工时；超载触发冲突告警。
- [x] **`AC-29` `[基线]` 日历/请假扣减产能**：热力图与 12 周预测余量同步扣减节假日和请假。

## G. 周工时、快速报工、分片审批、反自审与关账（`AC-30 ~ AC-35`）

- [x] **`AC-30` `[基线]` 自然周工时保存与快速报工**：UTC 周一归一化，`/quick-log` 自动同步分片。
- [x] **`AC-31` `[基线]` 按项目分片独立审批**：A 项目 PM 无法越权审批 B 项目分片（`403`）；主表派生状态正确。
- [x] **`AC-32` `[基线]` 严禁自审**：任何角色均不得审批/驳回本人提交的工时分片（`403`）。
- [x] **`AC-33` `[基线]` 审批冻结费率快照与 `CAPEX/OPEX`**：批准冻结 `unitRateSnapshot`；驳回必填 `comment`。
- [x] **`AC-34` `[基线]` 冲红重开（`REOPEN`）**：仅 `PMO`/`ADMIN`/`OWNER` 可冲红 `APPROVED` 分片（必填 `comment`）。
- [x] **`AC-35` `[基线 + Delta / GAP-02]` 财务关账期锁全覆盖**：`<= financialClosedThrough` 的工时流转与手工费用 `POST`/`PATCH`/`DELETE` 均返回 `403`。

## H. PPM 三级聚合、需求评审立项、预算门禁与 EVM（`AC-36 ~ AC-44`）

- [x] **`AC-36` `[基线]` 三级防双计聚合与健康推导**：排除 `ARCHIVED`/`CANCELLED`，BAC/工时加权，绝不双计。
- [x] **`AC-37` `[基线]` Kill Criteria 止损预警**：满足 `CPI<0.75` / `SPI<0.75` / `CRITICAL` RAID > 0 时准确触发。
- [x] **`AC-38` `[基线]` 需求双轨打分与角色余量预估**：保留发起人自评，`PMO` 独立写入校准分。
- [x] **`AC-39` `[基线]` 立项需求状态机与一键转立项**：驳回缺意见 `400`；`CONVERT` 事务建项目/成员/模板任务/初始预算。
- [x] **`AC-40` `[基线 + Delta / GAP-05]` 预算帽特批门禁全路径**：新增/增加预算、批准/转换需求、重绑组合/项目群及重激活项目均触发 `409 BUDGET_CAP_EXCEEDED`。
- [x] **`AC-41` `[基线]` 企业立项门禁与执行期预算锁**：非 `PMO` 无法绕过需求门禁直入 `ACTIVE` 或离开 `PLANNING` 后改预算。
- [x] **`AC-42` `[基线 + Delta / GAP-02]` `autoLaborCosting` 防重算**：开启后手工录入/修改为 `LABOR` 费用返回 `409`。
- [x] **`AC-43` `[Delta / GAP-04]` 手工费用 `PATCH` 编辑闭环**：修改后返回最新 `cost` 与实时 `evm` 并写 `COST_UPDATED`。
- [x] **`AC-44` `[基线]` EVM 指标精度与自动周快照**：`PV` 优先级正确，同周自动快照幂等不重复。

## I. 审计、导出、通知、Webhook、搜索与国际化（`AC-45 ~ AC-50`）

- [x] **`AC-45` `[基线]` 全链路审计日志与 CSV 防注入导出**：`MEMBER` 访问受限 `403`；CSV 中和公式注入；`.xls` 综合包合法。
- [x] **`AC-46` `[基线]` WBS CSV 两阶段导入**：`preview` / `commit` 校验与父级优先事务导入准确。
- [x] **`AC-47` `[基线]` 站内通知与未读计数**：跨用户触发通知，单条/批量已读准确更新。
- [x] **`AC-48` `[基线]` Webhook 签名、轮换与 SSRF 防护**：脱敏预览、内网地址拦截、`dryRun` 可验签。
- [x] **`AC-49` `[Delta / GAP-06]` 全局跨模块搜索**：`/api/v1/search` 严格租户隔离、`CommandPalette` 直达。
- [x] **`AC-50` `[Delta / GAP-07]` 多语言切换与健康探针**：`zh-CN`/`en-US` 284 键对称；`/api/health` 返回 HTTP 200、`database: "connected"`、`no-store`。

## J. v1.2 性能、治理加固、WBS 增强与缺口清零（`AC-51 ~ AC-62`）

- [x] **`AC-51` `[v1.2-0 / PR #22]` 同区低延迟与骨架屏**：`vercel.json` 固定 `sin1`（与 Neon `aws-ap-southeast-1` 同区，`www.orbitplan.live` 热延迟 ~3ms）；`getAuthContext` `React.cache()` 去重；`(app)/loading.tsx` Light/Dark 自适应骨架屏。
- [x] **`AC-52` `[v1.2-1 / PR #23]` 项目状态机、结项门禁与空壳删除**：`validateProjectStatusTransition` 拦截越级迁移（如 `PLANNING → COMPLETED`、`ACTIVE → ARCHIVED`）；`→ COMPLETED` 强检阻塞项清单（`400 { blockers }`）+ 必填 `closureSummary`；`COMPLETED → ACTIVE` 限 `PMO+` 必填 `reopenReason`；企业费用仅 `ACTIVE` 可写、终态预算永锁；`DELETE` 限 `PMO+/ADMIN+` 且存在 7 类关联业务数据时 `409`。
- [x] **`AC-53` `[v1.2-1 / PR #23]` 统一 PM 工时审批与规划期/非成员拦截**：企业空间 `PLANNING` 项目禁止报工/提交/审批且 `/timesheets` 首屏同步排除；非项目成员填报返回 `403`；`ProjectMember(role=PM)` 与 `ownerId`（须 `canApproveTimesheet`）审批权限、待审角标及队列在 API/Dashboard/Timesheets 完全一致。
- [x] **`AC-54` `[v1.2-2 / PR #24]` WBS 模板/项目复制导入、结构操作与乐观队列**：`apply-template` 支持预设模板与同空间源项目复制（跨空间 `404`、冲突参数 `400`）；`structure` 支持缩进/升降级/排序；全接口/UI 拦截 `MILESTONE` 含子节点；父节点日期/工时禁行内编辑；`ProjectSummary.totalTaskCount` 含 PHASE；按任务串行乐观 PATCH 队列防乱序覆盖。
- [x] **`AC-55` `[v1.2-3 / PR #25]` 待办关联任务（`GAP-08`）与共享限流（`GAP-09`）**：`PersonalTodo.linkedTaskId` 校验跨空间归属、自动补齐 `projectId`、冲突 `400`、改/清 `projectId` 自动解绑；列表/抽屉/周日程支持深链直达 `?tab=wbs&taskId=...`；`checkRateLimitShared` 通过 Postgres `RateLimitBucket` 原子 UPSERT 限流（封顶、每 50 次过期清理、DB 异常/内存模式安全降级）。
- [x] **`AC-56` `[v1.2-4 / PR #26]` 双口径 EVM 与含待批止损预警（`P0-2`）**：`computeProjectEvm` 输出 `acWithPending`/`cpiWithPending`/`cvWithPending`/`pendingLaborSharePct`/`healthWithPending`；`evaluateKillCriteria` 在主 CPI 正常但 `cpiWithPending < 0.75` 时触发熔断预警。
- [x] **`AC-57` `[v1.2-4 / PR #26]` 基线冻结预算、`isLeaf` 快照与变更审批门禁（`P0-3`/`P1-8`）**：基线快照固化 `BaselineBudgetSnapshot`、`bacSnapshot`（PV 优先用冻结基准）及 `isLeaf`；`CHANGE` 遵循 `DRAFT → SUBMITTED → APPROVED/REJECTED → IMPLEMENTED`，防同状态重放伪造审批、非 PMO 禁改审批意见及已批影响评估；重设/停用/删除生效基线限 `PMO+`（`403`），激活按真实 `otherActive` 判定并沿用既有依据；预算关联 `CHANGE` 须已批准。
- [x] **`AC-58` `[v1.2-4 / PR #26]` 新建任务可空估算与进度-工时软预警（`P2-3`）**：`POST /tasks` 未传 `estimatedHours` 默认存 `null`；`EvmMetricsDTO` 输出 `estimateCoveragePct`/`unestimatedLeafCount`；`PATCH /tasks/[taskId]` 改进度/状态/估算时聚合工时返回非阻塞 `warnings[]`。
- [x] **`AC-59` `[v1.2-5a / PR #27]` 财务/变更/基线 UI 与审计标签**：财务视图拆分后完整展示双口径 EVM 与冻结 BAC 徽章，编辑历史绑定未批变更单预算科目省略字段不误触 `400`；RAID 抽屉支持 `CHANGE` 一键流转并锁定非 PMO 字段；基线重设弹窗对接已批变更单与个人空间豁免；新建任务弹窗默认留空估算；补齐 8 个新审计动作中文标签。
- [x] **`AC-60` `[v1.2-5b / PR #28]` 结项/重开门禁弹窗**：企业空间状态下拉严格对齐 `PROJECT_STATUS_TRANSITIONS`；切 `COMPLETED` 弹出结项验收弹窗并展示 `blockers` 阻塞清单，重开弹出理由弹窗；网络异常均提供中文错误提示。
- [x] **`AC-61` `[v1.2-5b / PR #28]` 周报双口径反西瓜全链路与快照展示**：`POST`/`PATCH /reports` 及新建/编辑弹窗均按 `health || healthWithPending === "CRITICAL"` 拦截无理由报绿；详情卡展示已批/待批人工、含待批 CPI 与缺估算快照；纯进度落后型 `DELAYED` 在 WBS 表格、页头徽标与自动草稿中均不再显示 `+0天`/`+null天`。
- [x] **`AC-62` `[v1.2-5b / PR #28]` WBS 待估算角标与软预警 Toast**：叶子任务 `estimatedHours === null` 显示「待估算」警示样式并支持行内补填或清空回 `null`；任务更新返回 `warnings` 自动弹出 `toast.warning`。

---

## 发版 QA 签核与验证门禁

1. ✅ **GitHub Actions CI（`main @ afc9e0e`）**：[Run #52482184086](https://github.com/zhongyichang1998/orbit-plan/actions/runs/52482184086) 全步骤（`prisma validate` → `generate` → `migrate deploy` → `typecheck` → `lint` → `test` → `build`）`completed / success`。
2. ✅ **v1.1 全量 QA 签核（`AC-01 ~ AC-50`）**：API 门禁与 Playwright 多角色 E2E（16 用例）留存于 [final-signoff-report.md](file:///home/antigravity/zhongyichang1998/orbit-plan/docs/specs/qa-reports/final-signoff-report.md)（**GO**，0 P0 / 0 P1 / 0 P2）。
3. ✅ **v1.2 自动化与生产核验（`AC-51 ~ AC-62`）**：本地与 CI `npm test` **35 个测试文件 / 270 项用例 100% 通过**；Neon 生产库 **12 / 12** 迁移已同步；生产域名 `https://www.orbitplan.live` 已自动部署。*(可选后续：在 v1.3 前由 QA 针对结项门禁、变更审批与待办关联补跑一轮真机/Playwright E2E 回归。)*
