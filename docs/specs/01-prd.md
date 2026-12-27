# OrbitPlan 单页 PRD（v1.1 交付基线 + v1.2 待办）

> 基线提交：`993eb37`（PR #10–#19 已合入 `main`，QA Phase B 签核 **GO**）  
> 文档定位：产品唯一事实源（SSOT），区分 **已上线基线（✅）** 与 **v1.2 待办增量（⏸️）**。

---

## 1. 产品定位与目标用户

**星轨 · OrbitPlan** 是面向 **个人日常管理 + 企业级项目管理（PM）+ 企业级项目组合管理（PPM）** 的一体化管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM。

### 1.1 目标角色与权限模型
采用 **空间级 6 级 RBAC**（`src/lib/permissions.ts`）叠加 **项目级成员角色**（`ProjectMember.role = PM | MEMBER`）的双层授权：

| 空间角色 | 等级值 | 关键权限边界 |
| :--- | :---: | :--- |
| `VIEWER` | 10 | 只读浏览所属工作空间内项目与报表 |
| `MEMBER` | 20 | 仅可在 `PERSONAL` 空间或已加入 `ProjectMember` 的项目内编辑任务、提交个人工时与需求草稿 |
| `PROJECT_MANAGER` | 30 | 可创建项目（受 `enforceDemandIntake` 约束）、管理自己负责或任 `PM` 的项目、审批所辖项目分片工时 |
| `PMO` | 40 | 组合/项目群/立项评审与转换、预算锁解锁、止损终止（`CANCELLED`）、冲红重开工时、资源确认、审计日志导出、节假日/请假管理 |
| `ADMIN` | 50 | 工作空间设置（含立项门禁、财务关账日）、成员管理（不可动 `OWNER`）、Webhook 管理、工时冲红重开 |
| `OWNER` | 60 | 空间最高权限，唯一可授/撤/移除 `OWNER`（且禁止移除或降级空间最后一名 `OWNER`） |

> 个人空间（`PERSONAL`）免除企业级立项门禁、项目成员隔离和 PMO 锁定，保障个人轻量化使用体验。

---

## 2. 功能模块全景矩阵（v1.1 已上线 ✅ vs v1.2 待办 ⏸️）

| 模块 | 已实现基线能力（v1.1 已交付 ✅） | v1.2 待办增量（⏸️） |
| :--- | :--- | :--- |
| **M1 认证、会话与双空间切换** | • `scryptSync` + 16 字节随机盐 + `timingSafeEqual` 密码校验<br/>• `Session` 持久化（SHA-256 `tokenHash` + 30 天 TTL + `orbit_session` HttpOnly Cookie，HTTPS 下自动 `Secure`）<br/>• 登录（30 次/5 分钟/IP+email）与注册（15 次/10 分钟/IP）固定窗口限流<br/>• `PERSONAL` / `ENTERPRISE` 双空间创建与实时切换<br/>• 空间成员管理（新增、改角色、移除）及末位 `OWNER` 保护<br/>• **`GAP-03`（PR #12/#15/#16）**：自助修改密码（含 `User.mustChangePassword`、拒绝纯空格 8 位以上密码、可选吊销其他会话、10 次/10m 限流）、个人资料/语言偏好（`name`/`locale`/`avatarUrl`）更新、以及本人活跃会话列表查看与强制吊销 | • **`GAP-09`（P2）**：限流为单机内存 `Map`，多实例部署需升级至 Redis/DB |
| **M2 个人工作台** | • 今日待办（`/my-day`）、收件箱（`/inbox`）、周日程（`/schedule`）<br/>• 跨项目任务汇总（`/my-tasks`）<br/>• `PersonalTodo` 支持优先级、截止日期、标签、今日聚焦与可选关联 `projectId`<br/>• **`GAP-06`（PR #12/#16）**：`CommandPalette` 已接入真实跨模块后端检索 `GET /api/v1/search`（项目/任务/需求/RAID/交付物）并支持深链直达 | • **`GAP-08`（P2）**：`PersonalTodo` 与具体 `WbsTask` 之间缺少轻量引用关联 |
| **M3 项目执行、WBS 与排期引擎** | • 空白 / 敏捷 / 瀑布三大项目模板（默认 `assigneeId: null`，避免盲目派人）<br/>• 多级 WBS 树递归汇总：自动重排 `wbsCode`、兄弟 `sortOrder`、工时累加、按工时加权进度、父状态收敛、父节点日期包络、`Project.autoScheduleDates`<br/>• 叶子任务 `status ↔ progress` 双向自动同步；行内回车新建<br/>• 拖拽看板（含负责人/阶段/关键路径/里程碑快捷筛选）<br/>• 交互式甘特图（日/周/月缩放）+ CPM 关键路径（独占 1 天 FS 约定、UTC 日期运算、可选工作日历感知）<br/>• 拖动任务条支持下游级联顺延（`cascadeDependents` / `respectCalendar`）<br/>• 同 `Program` 跨项目里程碑依赖（`isCrossProject`、环路检测、上游风险横幅/角标）<br/>• `ON_HOLD → ACTIVE` 恢复弹窗支持批量顺延未完成叶子任务（`shiftIncompleteTasks` / `resumeShiftDays`）<br/>• `CANCELLED` 止损终止（保留沉没成本/历史工时，释放未花预算 `releasedBudget` 与未来资源分配）<br/>• WBS 子树拆分为独立项目（保留原项目历史工时并置 `taskId: null`）<br/>• **`GAP-10`（PR #17）**：已补齐真实库 API 集成矩阵与 Playwright 多角色 E2E 回归用例 | —（v1.1 已闭环） |
| **M4 企业项目治理** | • 多版本计划基线（`ProjectBaseline` + `BaselineTaskSnapshot`）与起止/进度偏差分析<br/>• RAID 台账（`RISK`/`ASSUMPTION`/`ISSUE`/`DECISION`/`CHANGE`），支持 `CHANGE` 关联预算科目<br/>• 交付物清单与**里程碑完成门禁**（关联交付物须全部 `APPROVED` 方可将 `MILESTONE` 标为 `DONE` 或 `100%`）<br/>• **反西瓜健康度周报**：发布与编辑（`GAP-01`，PR #12/#15/#16）均快照 `progress`/`evmHealth`/`cpi`/`spi`，客观 EVM 为 `CRITICAL` 而主观 `overallRag === GREEN` 时强制填写 `ragOverrideReason`；支持 `syncProjectRag`、周报编辑弹窗及 `REPORT_UPDATED`/`REPORT_DELETED` 审计 | —（v1.1 已闭环） |
| **M5 资源池与分片工时** | • 部门、岗位标准费率（`JobRole.hourlyRate`）、成员产能档案（`weeklyCapacityHours`、`hourlyRateOverride`、`skills`）<br/>• 3 层负载热力图（分配 + WBS 叶子需求 + 实报工时）与 12 周岗位余量预测<br/>• 通用岗位占位（`userId: null`）与 `PROPOSED → CONFIRMED` 协商队列（仅 PMO+ 可确认锁定）<br/>• >100% 超载冲突实时检测、审计与站内告警<br/>• 空间节假日/补班（`WorkspaceHoliday`）与个人请假（`UserTimeOff`），自动扣减产能<br/>• 自然周工时矩阵（UTC 周一归一化）与快速报工（`/api/v1/timesheets/quick-log`）<br/>• **按项目分片审批**（`TimesheetProjectApproval`）：支持提交/撤回/批准/驳回/冲红重开（`REOPEN`）<br/>• **严禁自审**；批准时冻结 `unitRateSnapshot` 与 `costType`（CAPEX/OPEX）<br/>• **财务关账期锁**（`Workspace.financialClosedThrough`）拦截关账期及以前的工时流转<br/>• **`GAP-10`（PR #13/#17/#18）**：已完成分片审批与关账锁集成/E2E 验证，并将 `timesheets/route.ts` 拆至 `src/lib/timesheets/*` | —（v1.1 已闭环） |
| **M6 PPM 组合、需求立项与财务 EVM** | • `Portfolio → Program → Project` 三级防双计实时聚合（自动排除 `ARCHIVED`/`CANCELLED`，BAC/工时加权进度，子项最差 RAG + EVM 自动推导 `derivedRagStatus` 与覆盖说明 `ragOverrideReason`）<br/>• Kill Criteria 止损预警（`CPI < 0.75` 或 `SPI < 0.75` 或存在未关闭 `CRITICAL` RAID）<br/>• 需求池四维双轨打分（发起人自评 + PMO 独立校准，权重：战略 35% / 价值 30% / 紧迫 20% / 反向风险 15%）与 ROI%<br/>• 需求岗位人月预估（`roleEstimates`）对照 12 周岗位产能余量<br/>• 需求状态机 `DRAFT → SUBMITTED → REVIEWING → APPROVED / REJECTED → CONVERTED` 及一键转立项（必填 `endDate`、`ownerId`，自动套用模板与初始预算科目）<br/>• 企业立项门禁（`enforceDemandIntake` 拦截非 PMO 直建 `ACTIVE` 或回退 `PLANNING` 绕过预算锁）<br/>• 执行期预算锁（离开 `PLANNING` 后仅 PMO+ 可增删改 `BudgetLine`）与 `budgetCap` 预算帽门禁（`409 BUDGET_CAP_EXCEEDED` 需填 `budgetCapOverrideReason`）<br/>• **`GAP-02` / `GAP-04`（PR #12/#15/#16）**：手工费用 `POST`/`PATCH`/`DELETE` 全覆盖关账期锁（`403` 优先于 `autoLaborCosting` `409`），新增编辑接口与 `CostEditDialog` 弹窗<br/>• **`GAP-05`（PR #12/#15）**：项目从 `ARCHIVED`/`CANCELLED` 重激活且 `BAC > 0` 时重新触发 `budgetCap` 门禁，且从 `CANCELLED` 重激活时清空 `cancelledAt`/`cancelReason`/`releasedBudget=0` 并在 `AuditLog` 留存原止损快照<br/>• 实时 EVM（`BAC/PV/EV/AC/CV/SV/CPI/SPI/EAC/ETC/VAC/TCPI`），PV 优先级 `BASELINE → WBS → LINEAR`（`ON_HOLD` 冻结为 `FROZEN`），自动周快照回填（`EvmSnapshot.weekKey` + `isAuto`） | —（v1.1 已闭环） |
| **M7 治理审计、导入导出与生态集成** | • 全链路 `AuditLog`（多维筛选、元数据展开、分页与 CSV 导出）<br/>• RFC 4180 UTF-8 BOM CSV（含公式注入中和）+ 多工作表 Excel SpreadsheetML `.xls`（共 10 类 `dataset`）<br/>• WBS CSV 两阶段导入（`preview` / `commit`，上限 1MB，父级优先事务导入）<br/>• 站内通知抽屉（未读筛选、单条/批量已读、删除）<br/>• 出站 Webhook（HMAC-SHA256 签名、密钥脱敏与轮换、SSRF 拦截、13 类事件目录、Dry-Run 演练、投递日志）<br/>• 安全响应头（`nosniff`、`SAMEORIGIN`、`Referrer-Policy`、`Permissions-Policy`、HTTPS 下 HSTS）与增强版 `/api/health`<br/>• **`GAP-07`（PR #16/#19）**：登录后 `(app)` 布局按用户 `User.locale` 动态注入 `next-intl`（`zh-CN`/`en-US` 284 键完全对称），并清零外壳/主题切换器/仪表盘 `AC-50` P2 硬编码中文<br/>• **`GAP-10`（PR #13/#14/#17/#18）**：5 个超大客户端组件 + 2 个后端大路由模块化拆分，24 文件 / 141 单测与 API 门禁 + 16 个 Playwright E2E/真实库集成用例全部通过 | • 可选：公开页（`/`、`/login`、`/register`）动态语言切换（当前沿用 `DEFAULT_LOCALE`） |

---

## 3. Backlog 总表（`GAP-01 ~ GAP-10`）

| 编号 | 优先级 | 问题描述 | 影响范围 | 主责对话 | 验收编号 | 交付状态 / PR |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **`GAP-01`** | **P0** | 周报编辑 `PATCH .../reports/[reportId]` 绕过反西瓜校验且缺 `AuditLog` | 企业治理可信度、合规审计 | `02-Core` + `03-UX` | `AC-25` | ✅ 已交付（PR #12, #15, #16） |
| **`GAP-02`** | **P0** | 手工费用登记/删除未校验 `Workspace.financialClosedThrough` 关账锁 | 历史财务期间 AC / CPI 准确性 | `02-Core` | `AC-35`, `AC-42` | ✅ 已交付（PR #12, #15） |
| **`GAP-03`** | **P0** | 缺失自助改密、个人资料/语言偏好修改及多端会话查看/吊销能力 | 账号安全闭环（含初始密码风险） | `02-Core` + `03-UX` | `AC-05`, `AC-06` | ✅ 已交付（PR #12, #15, #16） |
| **`GAP-04`** | **P1** | 费用记录 `CostEntry` 缺少 `PATCH` 编辑接口与 UI 弹窗 | 财务日常纠错体验（避免删增丢关联） | `02-Core` + `03-UX` | `AC-43` | ✅ 已交付（PR #12, #16） |
| **`GAP-05`** | **P1** | 从 `ARCHIVED`/`CANCELLED` 恢复项目未触发 `budgetCap` 校验 | 组合/项目群预算帽约束完整性 | `02-Core` | `AC-40` | ✅ 已交付（PR #12, #15） |
| **`GAP-06`** | **P1** | `CommandPalette` 缺乏后端真实跨模块搜索 API（`/api/v1/search`） | 跨项目/需求/WBS/RAID 导航效率 | `02-Core` + `03-UX` | `AC-49` | ✅ 已交付（PR #12, #16） |
| **`GAP-07`** | **P2** | `next-intl` 未接通用户级 `locale` 动态切换与组件翻译 | 国际化可用性 | `03-UX` | `AC-50` | ✅ 已交付（PR #16, #19；公开页沿用 `DEFAULT_LOCALE`） |
| **`GAP-08`** | **P2** | `PersonalTodo` 与 `WbsTask` 缺乏轻量引用联动 | 个人待办与项目执行衔接 | `02-Core` + `03-UX` | 后续扩展 | ⏸️ 延后至 v1.2 |
| **`GAP-09`** | **P2** | 单机内存限流器在多实例 Serverless/容器环境下不共享计数 | 认证接口防爆破稳定性 | `05-Arch` / `02-Core` | NFR-01 | ⏸️ 延后至 v1.2 |
| **`GAP-10`** | **P1** | 拆分超大组件/路由，补齐 API 集成测试与 Playwright 多角色 E2E | 可维护性与上线回归质量 | `05-Arch` + `04-QA` | `AC-01 ~ AC-50` | ✅ 已交付（PR #13, #14, #17, #18） |

---

## 4. 非功能性需求（NFR）

- **NFR-01 安全与鉴权**：所有 `/api/v1/*`（除 `/auth/login`、`/auth/register`、`/auth/logout`）必须通过 `requireApiAuth()`；密码采用 `scrypt` 随机盐；Cookie 为 `HttpOnly` + `SameSite=Lax`（HTTPS 开启 `Secure` + HSTS）；出站 Webhook 生产环境强制 HTTPS 并拦截 `localhost`、`*.local`、`*.internal` 及私网/回环/链路本地 IPv4/IPv6；CSV 导出须中和公式注入前缀（`=`, `+`, `-`, `@`, `\t`, `\r`）。多实例部署前应将 `rate-limit.ts` 切换为共享存储（`GAP-09`）。
- **NFR-02 多租户与越权隔离**：所有读写查询必须限定 `workspaceId`；越权或跨空间 ID 统一返回 `404`（不泄露存在性）；`ENTERPRISE` 空间下普通 `MEMBER` 修改任务/RAID/交付物/依赖受 `ProjectMember` 校验约束。
- **NFR-03 数据一致性与事务**：WBS 层级/日期/工时/进度重算、需求转立项（项目 + 成员 + 模板任务 + 初始预算 + 需求状态更新）、项目终止释放资源、WBS 子树拆分、分片工时审批与状态汇总均须在 Prisma `$transaction` 内原子完成。
- **NFR-04 性能与可观测性**：`/api/health` 返回 DB 连通状态、延迟 `latencyMs` 与 `uptimeSeconds`（`no-store`）；核心写操作均写入 `AuditLog`（含 `ipAddress`、`userAgent`、`metadata`）；WBS 树、甘特图、热力图与 PPM 聚合应避免 N+1 查询。
- **NFR-05 兼容性与可访问性**：兼容现代桌面浏览器（Chrome / Edge / Safari / Firefox 最新两版）；核心交互支持键盘快捷键（如 `CommandPalette`、WBS 行内回车新建）与 3 套实时主题变量；默认中文 `zh-CN`，预留 `en-US`。
