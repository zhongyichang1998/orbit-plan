# OrbitPlan 单页 PRD（v1.2 交付基线 + v1.3 规划）

> 基线提交：`afc9e0e`（PR #10–#28 已合入 `main`，QA Phase B 签核 **GO**，v1.2 自动化验证 `35` 文件 / `270` 单测全绿）  
> 生产环境：https://www.orbitplan.live （Vercel `sin1` + Neon PostgreSQL `aws-ap-southeast-1`，12/12 迁移已同步）  
> 文档定位：产品唯一事实源（SSOT），区分 **已上线基线（✅）** 与 **v1.3 规划候选（⏸️）**。

---

## 1. 产品定位与目标用户

**星轨 · OrbitPlan** 是面向 **个人日常管理 + 企业级项目管理（PM）+ 企业级项目组合管理（PPM）** 的一体化管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM。

### 1.1 目标角色与权限模型
采用 **空间级 6 级 RBAC**（`src/lib/permissions.ts`）叠加 **项目级成员角色**（`ProjectMember.role = PM | MEMBER`）的双层授权：

| 空间角色 | 等级值 | 关键权限边界 |
| :--- | :---: | :--- |
| `VIEWER` | 10 | 只读浏览所属工作空间内项目与报表 |
| `MEMBER` | 20 | 仅可在 `PERSONAL` 空间或已加入 `ProjectMember` 的项目内编辑任务、提交本人参与项目的工时与需求草稿（不可审批工时，即使被设为项目 owner） |
| `PROJECT_MANAGER` | 30 | 可创建项目（受 `enforceDemandIntake` 约束）、管理自己负责或任 `PM` 的项目、审批所辖项目（含 `ProjectMember.role = PM`）分片工时 |
| `PMO` | 40 | 组合/项目群/立项评审与转换、变更单批准/驳回、基线重设/停用/删除、预算锁解锁、止损终止（`CANCELLED`）、已完成重开（`COMPLETED → ACTIVE`）、删除空壳项目、冲红重开工时、资源确认、审计日志导出、节假日/请假管理 |
| `ADMIN` | 50 | 工作空间设置（含立项门禁、财务关账日）、成员管理（不可动 `OWNER`）、Webhook 管理、工时冲红重开、删除空壳项目 |
| `OWNER` | 60 | 空间最高权限，唯一可授/撤/移除 `OWNER`（且禁止移除或降级空间最后一名 `OWNER`） |

> 个人空间（`PERSONAL`）免除企业级立项门禁、项目成员隔离、变更审批人与基线重设锁定，保障个人轻量化使用体验。

---

## 2. 功能模块全景矩阵（v1.2 已上线 ✅ vs v1.3 规划候选 ⏸️）

| 模块 | 已实现基线能力（v1.1 + v1.2 已交付 ✅） | v1.3 规划候选（⏸️） |
| :--- | :--- | :--- |
| **M1 认证、会话与双空间切换** | • `scryptSync` + 16 字节随机盐 + `timingSafeEqual` 密码校验<br/>• `Session` 持久化（SHA-256 `tokenHash` + 30 天 TTL + `orbit_session` HttpOnly Cookie，HTTPS 下自动 `Secure`）<br/>• **`GAP-09`（PR #25）**：登录（30 次/5m）、注册（15 次/10m）、改密（10 次/10m）全部切换为 Postgres 原子共享限流 `RateLimitBucket`（含 `limit+1` 封顶、过期桶机会式清理、异常/内存模式安全降级）<br/>• **`v1.2-0`（PR #22）**：`getAuthContext` 请求内 `React.cache()` 去重、`(app)/loading.tsx` 自适应骨架屏、`vercel.json` 固定 `sin1` 区域<br/>• `PERSONAL` / `ENTERPRISE` 双空间切换、成员管理与末位 `OWNER` 保护<br/>• **`GAP-03`（PR #12/#15/#16）**：自助改密（`mustChangePassword`、禁纯空格、可选吊销其他会话）、个人资料/语言偏好与活跃会话列表/吊销 | • 公开页（`/`、`/login`、`/register`）动态语言切换 |
| **M2 个人工作台** | • 今日待办（`/my-day`）、收件箱（`/inbox`）、周日程（`/schedule`）、跨项目任务汇总（`/my-tasks`）<br/>• **`GAP-08`（PR #25）**：`PersonalTodo` 支持轻量关联同空间 `WbsTask`（`linkedTaskId`），后端强校验归属一致性（自动补全/冲突 400/改清项目自动解绑），SSR 收窄非终态项目，列表/抽屉/周日程支持一键跳转 `?tab=wbs&taskId=...`；`todo-workspace.tsx` 已模块化拆分<br/>• **`GAP-06`（PR #12/#16）**：`CommandPalette` 真实跨模块检索 `GET /api/v1/search` | • 超大空间待办关联任务下拉按关键词异步检索 |
| **M3 项目执行、WBS 与排期引擎** | • 空白 / 敏捷 / 瀑布三大项目模板（默认不派人）<br/>• **`v1.2-2`（PR #24）**：易趋风格 WBS 模板与跨项目计划复制导入（`POST .../tasks/apply-template`）、节点行内类型/层级结构操作（`POST .../tasks/[taskId]/structure`）、行内日期/工时编辑、里程碑不可含子节点全域不变量、按任务串行乐观 PATCH 队列<br/>• **`v1.2-4` / `v1.2-5b`（PR #26/#28）**：`WbsTask.estimatedHours` 默认留空（`null`），WBS 叶子节点显示「待估算」角标并支持行内补填/清空；更新进度/状态/估算时聚合工时返回非阻塞软预警并在前端 `toast.warning`<br/>• **`v1.2-1` / `v1.2-5b`（PR #23/#28）**：显式生命周期状态机（禁越级归档/结项）、`→ COMPLETED` 硬门禁（结项说明 + 未完成叶子/严重 RAID/未批交付物阻塞清单弹窗）、`COMPLETED → ACTIVE` 仅 PMO+ 填重开理由；`DELETE` 仅 PMO+/ADMIN+ 且有 7 类关联业务数据的项目拦截 `409`<br/>• 多级 WBS 自动汇总、拖拽看板、交互式甘特图 + CPM 关键路径、下游级联与工作日历感知、同 `Program` 跨项目里程碑依赖、`ON_HOLD` 恢复顺延、`CANCELLED` 止损与 WBS 子树拆分 | • **P1-6**：任务 `BLOCKED` 状态、逾期自动扫描通知（`TASK_OVERDUE`）、`startedAt/completedAt` 实际周期偏差、看板/我的任务统一过滤父级任务<br/>• **P1-7**：项目章程（目标/范围/成功标准/发起人）、`ProjectMember` 角色扩展与项目「概览」页签<br/>• `projects/[projectId]/page.tsx` 按页签懒加载优化 |
| **M4 企业项目治理** | • **`v1.2-4` / `v1.2-5a` / `v1.2-5b`（PR #26/#27/#28）**：<br/>  - **基线冻结预算（P0-3）**：`ProjectBaseline` 同步快照 `BaselineBudgetSnapshot` 与 `bacSnapshot`，PV 优先用冻结 `baselineBac`；企业空间重设/停用/删除生效基线收归 PMO+ 并须关联已批准变更单或填重设原因<br/>  - **基线叶子固化（P1-8）**：`BaselineTaskSnapshot.isLeaf` 固化真叶子判定（历史老基线回退 `wbsCode` 前缀），新增结构漂移检测与纯进度落后型 `DELAYED` 判定/文案修复<br/>  - **`CHANGE` 审批链（P0-3）**：`DRAFT → SUBMITTED → APPROVED/REJECTED → IMPLEMENTED` 状态机、影响天数/预算字段、审批意见与已批影响字段权限保护、前端审批控制区<br/>  - **双口径反西瓜周报（P0-2）**：`POST` 与 `PATCH` 周报统一按已批与含待批 `healthWithPending` 拦截无理由报绿；快照固化已批/待批人工成本、含待批 CPI 与缺估算叶子数并在详情展示<br/>• 交付物清单与里程碑交付物 `APPROVED` 完成门禁 | • **P1-4**：反西瓜规则扩展至 `WATCH` 预警确认、周报同周期唯一约束与 PMO 审阅两段式<br/>• **P1-5**：风险敞口矩阵排序、`RISK→ISSUE` 转化、交付物独立验收人防自批、交付物回退联动里程碑状态 |
| **M5 资源池与分片工时** | • 部门、岗位费率、成员产能档案、3 层负载热力图、12 周余量预测、通用占位与 `PROPOSED → CONFIRMED` 协商、超载告警、节假日/请假扣减<br/>• **`v1.2-1`（PR #23）**：企业空间 `PLANNING` 项目禁止报工/提交/审批（`/timesheets` 首屏同步排除规划期任务）；非项目成员禁止填报工时（`403`）；统一 `ProjectMember(role=PM)` + `ownerId` + `PMO+`（且须 `canApproveTimesheet`）工时审批可见范围、角标与动作权限<br/>• 严禁自审、批准冻结 `unitRateSnapshot` 与 `CAPEX/OPEX`、财务关账期锁、冲红重开（`REOPEN`） | • **P1-2**：暂停/恢复同步顺延基线与资源分配、周 EVM 快照 Cron 定时固化<br/>• **P1-3**：资源冲突检测纳入 WBS 叶子任务需求与超载特批理由 |
| **M6 PPM 组合、需求立项与财务 EVM** | • `Portfolio → Program → Project` 三级防双计实时聚合、Kill Criteria 止损预警（**PR #26 新增** `cpiWithPending < 0.75` 含待批工时熔断预警）<br/>• 需求池四维双轨打分、岗位余量预估、状态机与一键转立项<br/>• **`v1.2-1`（PR #23）**：`assertProjectFinancialWritable` 收口财务写锁（企业空间仅 `ACTIVE` 可写 `CostEntry`；终态 `COMPLETED/ARCHIVED/CANCELLED` 永久锁死 `BudgetLine`）<br/>• **`v1.2-4` / `v1.2-5a`（PR #26/#27）**：EVM 双口径指标（`acWithPending`/`cpiWithPending`/`cvWithPending`/`pendingLaborSharePct`/`healthWithPending`）、`PV` 冻结基准来源与估算覆盖率 UI 展示；预算关联 `CHANGE` 强制已批准（前端兼容保留历史未批绑定且不误触 `400`）<br/>• 关账期锁全覆盖（`403` 优先于 `409`）、费用 `PATCH` 编辑、重激活 `budgetCap` 校验与止损字段清理留痕 | • **P1-1**：组合层拆分「在管组合」与「含已终止项目财务全口径」，排除已完工拉低平均进度、加权健康度提示<br/>• **P2-1 / P2-2 / P2-5**：需求转立项多预算科目拆分、按日关账锁统一 |
| **M7 治理审计、导入导出与生态集成** | • 全链路 `AuditLog`（**PR #27 补齐** `BASELINE_REBASELINED` / `BASELINE_ACTIVATED` / `BASELINE_DEACTIVATED` / `CHANGE_SUBMITTED` / `CHANGE_APPROVED` / `CHANGE_REJECTED` / `CHANGE_IMPLEMENTED` / `CHANGE_IMPACT_UPDATED` 等 8 个中文标签）<br/>• RFC 4180 CSV（含公式注入中和）+ 10 类 `.xls` 多表导出、WBS CSV 两阶段导入、站内通知抽屉、HMAC-SHA256 出站 Webhook（SSRF 防护、Dry-Run）、安全响应头与增强版 `/api/health`<br/>• `(app)` 用户级 `next-intl` 动态切换（`zh-CN`/`en-US` 284 键对称） | • **P2-9**：项目收尾证据包（`closure-pack`）与基线对比导出<br/>• **P2-10**：企业空间非成员项目读路径可见性分级评估 |

---

## 3. Backlog 总表（`GAP-01 ~ GAP-10` — 全部清零）

| 编号 | 优先级 | 问题描述 | 验收编号 | 交付状态 / PR |
| :--- | :---: | :--- | :--- | :--- |
| **`GAP-01`** | **P0** | 周报编辑绕过反西瓜校验且缺 `AuditLog` | `AC-25` | ✅ 已交付（PR #12, #15, #16, #28） |
| **`GAP-02`** | **P0** | 手工费用未校验 `financialClosedThrough` 关账锁 | `AC-35`, `AC-42` | ✅ 已交付（PR #12, #15） |
| **`GAP-03`** | **P0** | 缺失自助改密、资料/语言修改与多端会话吊销 | `AC-05`, `AC-06` | ✅ 已交付（PR #12, #15, #16） |
| **`GAP-04`** | **P1** | `CostEntry` 缺少 `PATCH` 编辑接口与弹窗 | `AC-43` | ✅ 已交付（PR #12, #16） |
| **`GAP-05`** | **P1** | 重激活项目未触发 `budgetCap` 校验 | `AC-40` | ✅ 已交付（PR #12, #15） |
| **`GAP-06`** | **P1** | 缺乏后端真实跨模块搜索 API（`/api/v1/search`） | `AC-49` | ✅ 已交付（PR #12, #16） |
| **`GAP-07`** | **P2** | `next-intl` 未接通用户级动态切换 | `AC-50` | ✅ 已交付（PR #16, #19） |
| **`GAP-08`** | **P2** | `PersonalTodo` 与 `WbsTask` 缺乏轻量引用联动 | `AC-55` | ✅ 已交付（PR #25，迁移 #11） |
| **`GAP-09`** | **P2** | 单机内存限流器在多实例 Serverless 环境不共享计数 | `AC-55` | ✅ 已交付（PR #25，迁移 #11） |
| **`GAP-10`** | **P1** | 大组件/路由拆分、API 门禁与 Playwright E2E 补齐 | `AC-01 ~ AC-50` | ✅ 已交付（PR #13, #14, #17, #18） |

### 3.1 资深 PM 深度评审收敛台账（v1.2 闭环 vs v1.3 候选）

| 评审编号 | 主题 | 状态 |
| :--- | :--- | :--- |
| **`P0-1`** | 项目显式状态机、收尾硬门禁（结项说明 + 阻塞项）与受控重开 | ✅ 已交付（PR #23 后端 + PR #28 UI） |
| **`P0-2`** | 双口径 EVM（已批 + 含待批）、止损/周报反西瓜双口径校验、进度-工时软预警 | ✅ 已交付（PR #26 后端 + PR #27/#28 UI） |
| **`P0-3`** | 基线冻结预算（`BaselineBudgetSnapshot` / `bacSnapshot`）、`CHANGE` 审批状态机、重设/停用/删除门禁 | ✅ 已交付（PR #26 后端 + PR #27 UI） |
| **`P0-4`** | `PLANNING` 禁报工、终态财务写锁、非空项目禁硬删 `409` | ✅ 已交付（PR #23 后端 + PR #27 UI） |
| **`P0-5`** | 统一 `ProjectMember(role=PM)` 工时审批、非成员报工拦截 `403` | ✅ 已交付（PR #23） |
| **`P1-8`** | `BaselineTaskSnapshot.isLeaf` 固化真叶子判定与漂移检测 | ✅ 已交付（PR #26） |
| **`P2-3`** | `WbsTask.estimatedHours` 默认留空（`null`）与估算覆盖率提示 | ✅ 已交付（PR #26 后端 + PR #27/#28 UI） |
| **`P1-1 ~ P1-7`** | 组合全口径财务、暂停顺延资源/基线与 Cron 快照、资源需求冲突、周报两段审阅、风险敞口与交付物防自批、任务阻塞/逾期扫描、项目章程与概览页签 | ⏸️ v1.3 候选 |

---

## 4. 非功能性需求（NFR）

- **NFR-01 安全与鉴权**：所有 `/api/v1/*`（除 `/auth/login`、`/auth/register`、`/auth/logout`）必须通过 `requireApiAuth()`；密码采用 `scrypt` 随机盐；Cookie 为 `HttpOnly` + `SameSite=Lax`（HTTPS 开启 `Secure` + HSTS）；认证接口使用 Postgres 原子共享限流 `RateLimitBucket`（计数封顶、过期桶清理、DB 异常/内存模式安全降级）；出站 Webhook 生产环境强制 HTTPS 并执行 SSRF 防护；CSV 导出中和公式注入前缀。
- **NFR-02 多租户与越权隔离**：所有读写查询必须限定 `workspaceId`；越权或跨空间 ID 统一返回 `404`（不泄露存在性）；`ENTERPRISE` 空间下普通 `MEMBER` 修改任务/RAID/交付物/依赖及填报工时均受 `ProjectMember` 校验约束。
- **NFR-03 数据一致性与事务**：WBS 层级/日期/工时/进度重算、模板/项目复制导入、基线冻结（任务 + 预算快照）、需求转立项、项目终止释放资源、WBS 子树拆分、分片工时审批与状态汇总均须在 Prisma `$transaction` 内原子完成。
- **NFR-04 性能与可观测性**：Vercel 计算区域固定为 `sin1`，与 Neon 生产库 `aws-ap-southeast-1` 同区（热查询延迟降至 ~3ms）；`getAuthContext` 请求内 `React.cache()` 去重，动态路由配套 `loading.tsx` 骨架屏；`/api/health` 返回 DB 连通状态、延迟 `latencyMs` 与 `uptimeSeconds`（`no-store`）；核心写操作均写入 `AuditLog`（含 `ipAddress`、`userAgent`、`metadata`）。
- **NFR-05 兼容性与可访问性**：兼容现代桌面浏览器（Chrome / Edge / Safari / Firefox 最新两版）；核心交互支持键盘快捷键与 3 套实时语义主题变量（兼容 Light/Dark）；`(app)` 支持 `zh-CN` / `en-US` 动态切换。
