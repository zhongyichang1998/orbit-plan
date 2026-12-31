# OrbitPlan 单页 PRD（v1.3 交付基线 + v1.4 规划）

> 基线提交：`28a3115`（PR #10–#35 已合入 `main`，QA Phase B 签核 **GO**，v1.3 自动化验证 `48` 文件 / `388` 单测全绿）  
> 生产环境：https://www.orbitplan.live · 使用手册：https://www.orbitplan.live/guide （Vercel `sin1` + Neon PostgreSQL `aws-ap-southeast-1`，12/12 迁移已同步）  
> 文档定位：产品唯一事实源（SSOT），区分 **已上线基线（✅）** 与 **v1.4 规划候选（⏸️）**。

---

## 1. 产品定位与目标用户

**星轨 · OrbitPlan** 是面向 **个人日常管理 + 企业级项目管理（PM）+ 企业级项目组合管理（PPM）** 的一体化管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM。

### 1.1 目标角色与权限模型
采用 **空间级 6 级 RBAC**（`src/lib/permissions.ts`）叠加 **项目级成员角色**（`ProjectMember.role = PM | MEMBER`）的双层授权：

| 空间角色 | 等级值 | 关键权限边界 |
| :--- | :---: | :--- |
| `VIEWER` | 10 | 只读浏览所属工作空间内项目与报表 |
| `MEMBER` | 20 | 仅可在 `PERSONAL` 空间或已加入 `ProjectMember` 的项目内编辑任务、提交本人参与项目的工时与需求草稿（不可审批工时，即使被设为项目 owner；不可解绑/删关联任务交付物） |
| `PROJECT_MANAGER` | 30 | 可创建项目（受 `enforceDemandIntake` 约束）、管理自己负责或任 `PM` 的项目、审批所辖项目（含 `ProjectMember.role = PM`）分片工时、导出本人负责项目的财务与工时分片 |
| `PMO` | 40 | 组合/项目群/立项评审与转换、变更单批准/驳回、基线重设/停用/删除、预算锁解锁、止损终止（`CANCELLED`）、已完成重开（`COMPLETED → ACTIVE`）、删除空壳项目、冲红重开工时、资源确认、审计日志与敏感数据集导出、节假日/请假管理 |
| `ADMIN` | 50 | 工作空间设置（含立项门禁、财务关账日）、成员管理（不可动 `OWNER`）、Webhook 管理、工时冲红重开、删除空壳项目 |
| `OWNER` | 60 | 空间最高权限，唯一可授/撤/移除 `OWNER`（且禁止移除或降级空间最后一名 `OWNER`） |

> **企业三层治理心智映射（v1.3 / PR #34–#35 固化）**：  
> **投资人 / 经营决策层（`OWNER` / `ADMIN`）** 只管三件事：*投不投、投多少、是否接着投* → **PMO 总监（`PMO`）** 对上汇报经营真相，对下守住五条系统红线 → **项目经理（`PROJECT_MANAGER`）** 聚焦单项目全屏 WBS 编排、工时审批与客观周报。  
> 个人空间（`PERSONAL`）免除企业级立项门禁、项目成员隔离、变更审批人与基线重设锁定，保障个人轻量化使用体验。

---

## 2. 功能模块全景矩阵（v1.3 已上线 ✅ vs v1.4 规划候选 ⏸️）

| 模块 | 已实现基线能力（v1.1 + v1.2 + v1.3 已交付 ✅） | v1.4 规划候选（⏸️） |
| :--- | :--- | :--- |
| **M1 认证、会话、双空间与公开手册** | • `scryptSync` + 16 字节随机盐 + `timingSafeEqual` 密码校验<br/>• `Session` 持久化（SHA-256 `tokenHash` + 30 天 TTL + `orbit_session` HttpOnly Cookie，HTTPS 下自动 `Secure`）<br/>• **`GAP-09`（PR #25）**：登录（30 次/5m）、注册（15 次/10m）、改密（10 次/10m）全部切换为 Postgres 原子共享限流 `RateLimitBucket`<br/>• **`v1.2-0`（PR #22）**：`getAuthContext` 请求内 `React.cache()` 去重、`(app)/loading.tsx` 自适应骨架屏、`vercel.json` 固定 `sin1` 区域<br/>• **`v1.2.1` / `v1.3-4`（PR #30/#35）**：免登录公开推广指南 `/guide`（投资人/PMO/PM 三层心智、严格 4 档字号回归测试锁死、权限矩阵默认收起、A4 横竖向 PDF 全展开打印、分角色 `/login?demo=owner\|pmo\|pm\|dev` 预填）<br/>• **`GAP-03`（PR #12/#15/#16）**：自助改密、个人资料/语言偏好与活跃会话列表/吊销 | • 公开页（`/`、`/login`、`/register`）动态语言切换<br/>• 演示环境数据定时重置评估 |
| **M2 个人工作台与角色化导航/驾驶舱** | • **`v1.3-3`（PR #34）**：6 级角色分组降噪侧边栏（含实时待办角标 `pendingDemands`/`pendingChanges`/`pendingTimesheets`）；`/dashboard` 分化为**投资决策台 / PMO 治理中枢 / PM 交付视角 / 成员执行视角** 4 套默认视角并支持高权限视角切换；`app-shell` 与 `dashboard-overview` 模块化彻底拆分<br/>• **`v1.3-1a`（PR #31）**：`/dashboard` 里程碑与高危 RAID 排除 `CANCELLED`/`ARCHIVED` 并叠加节假日/休假<br/>• **`v1.3-2`（PR #33）**：`/my-tasks` 任务链接携带 `?taskId=` 直达抽屉；`formatUtcDateKey` 全局根治 14 组件负时区日期减 1 天脏写与 React `#418`<br/>• 今日待办（`/my-day`）、收件箱（`/inbox`）、周日程（`/schedule`）、**`GAP-08`** `PersonalTodo.linkedTaskId` 任务关联与 **`GAP-06`** `CommandPalette` 跨模块检索 | • 超大空间待办关联任务下拉按关键词异步检索<br/>• 角色分组标题与视角文案并入 `next-intl` |
| **M3 项目执行、WBS 与排期引擎** | • **`v1.3-2`（PR #33）**：WBS / 甘特 / 看板 **`F` 键全屏专注模式**（`z-40` 低于抽屉/弹窗、`Esc` 防误关）、超帽重激活 `409` 与表头健康度洗绿 `400` 统一弹窗、财务 Tab 属性保存即时刷新<br/>• **`v1.3-1a` / `v1.3-1b`（PR #31/#32）**：CPM 无前置根任务纯逻辑 `ES=0`（消除末尾独立短任务误标关键路径）；`ON_HOLD` 恢复顺延且 `!autoScheduleDates` 同步顺延项目 `endDate`；终态项目（`COMPLETED`/`CANCELLED`/`ARCHIVED`）锁定任务/依赖/交付物写操作（`403`）<br/>• **`v1.2-2`（PR #24）**：易趋风格 WBS 模板/跨项目复制导入（`apply-template`）、行内结构操作（`structure`）、里程碑不可含子节点、按任务串行乐观 PATCH 队列<br/>• **`v1.2-4` / `v1.2-5b`**：`estimatedHours` 默认可空（「待估算」行内补填）+ 工时偏差软预警 Toast<br/>• **`v1.2-1` / `v1.2-5b`**：显式状态机、结项硬门禁弹窗、重开理由、`DELETE` 7 类引用 `409` | • **P1-6**：任务 `BLOCKED` 状态、逾期自动扫描通知（`TASK_OVERDUE`）、`startedAt/completedAt` 实际周期偏差、看板/我的任务统一过滤父级任务<br/>• **P1-7**：项目章程与项目「概览」页签<br/>• **`AUDIT-P2-03`**：项目工作区 `en-US` 全面 i18n |
| **M4 企业项目治理** | • **`v1.3-1b`（PR #32）**：`PATCH /projects/[projectId]` 直改 `GREEN` 复用双口径反西瓜门禁（`400 ANTI_WATERMELON_OVERRIDE_REQUIRED`）；防 `MEMBER` 解绑/换绑/删已关联或 `SUBMITTED`/`APPROVED` 交付物（`403` + 空串归一 `null` + 审计）；禁删已提交/已批/已实施/已引用 `CHANGE` 变更单（`409` + 事务复检 + `RAID_DELETED` 审计）<br/>• **`v1.2-4` / `v1.2-5a` / `v1.2-5b`**：基线冻结预算 `BaselineBudgetSnapshot`/`bacSnapshot`、`isLeaf` 快照、`CHANGE` 四段审批与影响字段锁、双口径反西瓜周报（`POST`/`PATCH` 全覆盖）与快照展示 | • **P1-4**：反西瓜扩展至 `WATCH` 预警确认、周报同周期唯一约束与 PMO 审阅两段式<br/>• **P1-5**：风险敞口矩阵排序、`RISK→ISSUE` 转化、交付物独立验收人防自批、回退联动里程碑状态<br/>• 封堵 `MEMBER` 删叶子里程碑脱钩交付物旁路 |
| **M5 资源池与分片工时** | • **`v1.3-1a` / `v1.3-2`（PR #31/#33）**：统一 `computeUtilizationPct`（整周休假零产能有排期一致判 `999%` / `OVERLOADED` 并渲染「休假冲突」）；**工时财务关账锁统一按明细行 `workDate`**（跨期周冻结行解耦校验链原样回传、`buildTimesheetSaveEntries` 纯函数契约、矩阵按单元格冻结允许开放日期继续编辑保存）<br/>• **`v1.2-1`（PR #23）**：企业 `PLANNING` 项目禁报工、非成员 `403`、统一 `ProjectMember(role=PM)` 审批与严禁自审、费率快照冻结与冲红重开 | • **P1-2**：暂停/恢复同步顺延基线与资源分配、周 EVM 快照 Cron 定时固化<br/>• **P1-3**：资源冲突检测纳入 WBS 叶子任务需求与超载特批理由<br/>• 跨期混合分片拆行提交/流转 |
| **M6 PPM 组合、需求立项与财务 EVM** | • **`v1.3-1a`（PR #31）**：`autoLaborCosting = false` 真正生效（保留工时统计但不计入 `AC`/`acWithPending`/组合汇总）；**`PV`/`EV` 严格同取实时 `BAC`（`pvBacSource = "LIVE_BAC"`）消除 `SPI` 发散**并保留只读 `baselinePv`/`baselineEv`/`budgetDeltaFromBaseline` 对照；`EV = 0 ∧ AC > 0` 改用 PMBOK `EAC = AC + BAC` 如实暴露穿仓<br/>• **`v1.2-1` / `v1.2-4` / `v1.2-5a`**：三级防双计实时聚合、双口径止损熔断预警、需求双轨评分与转立项、终态预算永锁/企业仅 `ACTIVE` 写费用、关账期锁优先于 `409`、预算帽特批门禁全路径 | • **P1-1**：组合层拆分「在管组合」与「含已终止项目财务全口径」，排除已完工拉低平均进度<br/>• 统一 `evaluateKillCriteria` 与仪表盘 `killList` 对 `health === "CRITICAL"` 口径<br/>• **P2-1 / P2-2**：需求转立项多预算科目拆分 |
| **M7 治理审计、导入导出与生态集成** | • **`v1.3-1b`（PR #32）**：`/api/v1/exports` 企业空间全数据集 RBAC 收紧（`audit-logs`/`portfolios`/`demands`/`ppm-pack` 限 `PMO+`；`finance`/`project-pack` 限 `canManageProject`；`timesheets` 非 PMO 审批人逐行过滤且「周总工时」仅汇总可见行防侧信道）；财务导出按 `CAPEX`/`OPEX` 工时拆行<br/>• 补齐 `DELIVERABLE_UPDATED`、`DELIVERABLE_DELETED`、`RAID_DELETED` 等中文审计标签<br/>• RFC 4180 CSV（防公式注入）+ 10 类 `.xls` 多表导出、WBS CSV 两阶段导入、站内通知抽屉、HMAC-SHA256 Webhook（SSRF 防护、Dry-Run）、`(app)` 双语 284 键对称 | • **P2-9**：项目收尾证据包（`closure-pack`）与基线对比导出<br/>• **P2-10**：`projects`/`wbs`/`raid` 导出可见性分级评估与分页<br/>• 财务导出双 0 时独立输出「未计入自动核算」说明行 |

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

### 3.1 资深 PM 深度评审收敛台账

| 评审编号 | 主题 | 状态 |
| :--- | :--- | :--- |
| **`P0-1 ~ P0-5`** | 状态机与结项门禁、双口径 EVM 与反西瓜、冻结基线与 `CHANGE` 审批、`PLANNING`/终态财务锁与禁删、统一 `PM` 工时审批 | ✅ 已交付（PR #23, #26–#28） |
| **`P1-8` / `P2-3`** | `BaselineTaskSnapshot.isLeaf` 漂移检测、`WbsTask.estimatedHours` 默认留空 | ✅ 已交付（PR #26–#28） |
| **`P1-1 ~ P1-7`** | 组合全口径财务、暂停顺延资源/基线与 Cron 快照、资源需求冲突、周报两段审阅、风险敞口与交付物防自批、任务阻塞/逾期扫描、项目章程与概览页签 | ⏸️ v1.4 候选 |

### 3.2 深度自检报告与专家实测闭环台账（v1.3）

| 来源 / 编号 | 核心问题概要 | 对应 AC | 交付状态 / PR |
| :--- | :--- | :--- | :--- |
| **`AUDIT-P0-01`** | `autoLaborCosting = false` 失效导致人力成本双计 | `AC-63` | ✅ 已清零（PR #31） |
| **`AUDIT-P0-02`** | `PV`/`EV` 混用 `baselineBac`/`bac` 导致 `SPI` 发散至 `3.90` | `AC-63` | ✅ 已清零（PR #31, #33） |
| **`AUDIT-P0-03`** | 跨月/跨年关账锁 `quick-log` 与 `PUT`/`SUBMIT` 口径矛盾死锁 | `AC-64` | ✅ 已清零（PR #31, #33） |
| **`AUDIT-P1-01`** | 零进度已支出项目 `EAC=BAC / VAC=0` 掩盖穿仓 | `AC-63` | ✅ 已清零（PR #31） |
| **`AUDIT-P1-02`** | `PATCH /projects/[id]` 直改 `GREEN` 绕过反西瓜门禁 | `AC-66` | ✅ 已清零（PR #32, #33） |
| **`AUDIT-P1-03`** | `MEMBER` 解绑/删交付物绕过里程碑完成门禁 | `AC-67` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-04`** | 负责人可无审计删除已批且挂预算的 `CHANGE` 变更单 | `AC-67` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-05`** | `COMPLETED` 终态项目锁费用不锁任务导致进度归零 | `AC-67` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-06`** | 超预算帽重激活 `CANCELLED` 项目缺少特批理由弹窗 | `AC-66` | ✅ 已清零（PR #33） |
| **`AUDIT-P1-07`** | 休假周热力图 `0%` vs 冲突 `999%`；看板未滤终态项目 | `AC-65` | ✅ 已清零（PR #31, #33） |
| **`AUDIT-P1-08`** | `/api/v1/exports` 多数据集缺 RBAC、周总工时侧信道、CAPEX 标 OPEX | `AC-68` | ✅ 已清零（PR #32） |
| **`AUDIT-P1-09`** | 客户端 14 处 UTC 日期受负时区影响回退减 1 天及 React `#418` | `AC-70` | ✅ 已清零（PR #33） |
| **`AUDIT-P1-10`** | CPM 末尾无依赖短任务误标关键路径；暂停恢复不顺延项目 `endDate` | `AC-65` | ✅ 已清零（PR #31） |
| **`AUDIT-P2-01 / 02`** | 财务 Tab 保存属性不自动刷新；`/my-tasks` 缺 `?taskId=` | `AC-69` | ✅ 已清零（PR #33） |
| **`AUDIT-P2-03`** | 项目工作区内页 `en-US` 全面国际化 | — | ⏸️ v1.4 规划候选 |
| **专家意见 1–3 & 体验反馈** | WBS 全屏专注模式；投资人「投不投/投多少/是否接着投」三层心智；PMO 与 PM 导航及工作台分化；`/guide` 严格 4 档字号减负 | `AC-69`, `AC-71`, `AC-72` | ✅ 已清零（PR #30, #33, #34, #35） |

---

## 4. 非功能性需求（NFR）

- **NFR-01 安全与鉴权**：所有 `/api/v1/*`（除 `/auth/login`、`/auth/register`、`/auth/logout`）必须通过 `requireApiAuth()`；密码采用 `scrypt` 随机盐；Cookie 为 `HttpOnly` + `SameSite=Lax`（HTTPS 开启 `Secure` + HSTS）；认证接口使用 Postgres 原子共享限流 `RateLimitBucket`（计数封顶、过期桶清理、DB 异常/内存模式安全降级）；出站 Webhook 生产环境强制 HTTPS 并执行 SSRF 防护；CSV 导出中和公式注入前缀。
- **NFR-02 多租户与越权隔离**：所有读写查询必须限定 `workspaceId`；越权或跨空间 ID 统一返回 `404`（不泄露存在性）；`ENTERPRISE` 空间下普通 `MEMBER` 修改任务/RAID/交付物/依赖及填报工时均受 `ProjectMember` 校验约束。
- **NFR-03 数据一致性与事务**：WBS 层级/日期/工时/进度重算、模板/项目复制导入、基线冻结（任务 + 预算快照）、需求转立项、项目终止释放资源、WBS 子树拆分、分片工时审批与状态汇总均须在 Prisma `$transaction` 内原子完成。
- **NFR-04 性能与可观测性**：Vercel 计算区域固定为 `sin1`，与 Neon 生产库 `aws-ap-southeast-1` 同区（热查询延迟降至 ~3ms）；`getAuthContext` 请求内 `React.cache()` 去重，动态路由配套 `loading.tsx` 骨架屏；`/api/health` 返回 DB 连通状态、延迟 `latencyMs` 与 `uptimeSeconds`（`no-store`）；核心写操作均写入 `AuditLog`（含 `ipAddress`、`userAgent`、`metadata`）。
- **NFR-05 兼容性与可访问性**：兼容现代桌面浏览器（Chrome / Edge / Safari / Firefox 最新两版）；核心交互支持键盘快捷键与 3 套实时语义主题变量（兼容 Light/Dark）；`(app)` 支持 `zh-CN` / `en-US` 动态切换。
