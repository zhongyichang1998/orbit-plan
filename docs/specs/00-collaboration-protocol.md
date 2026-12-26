# 多对话协同与运行配合规约（OrbitPlan）

> 基线提交：`2fe38d3`（PR #9 `refactor: PPM audit P0/P1/P2 phased overhaul`）  
> 文档状态：v1.1（SSOT 唯一事实源）  
> 适用对象：`01-Spec 需求与数据规约`、`02-Core PPM核心开发`、`03-UX 界面与交互打磨`、`04-QA 特性测试与验收`、`05-Arch 架构与债清理`

---

## 1. 现状诊断

### 1.1 运行环境与同步机制约束
- 当前 5 个并行对话（`01-Spec` ~ `05-Arch`）分别运行在**相互隔离的远程 Linux VM** 中，不共享磁盘、进程、本地分支或对话上下文。
- **GitHub 仓库 `zhongyichang1998/orbit-plan` 与项目资源是唯一跨对话同步通道**。截至本基线，远端仅存在 `main` 分支，0 个 Open PR、0 个 Issue。
- 当前快照：`03-UX 界面与交互打磨` 处于**运行中**，`02-Core`、`04-QA`、`05-Arch` 处于空闲待命状态。

### 1.2 识别出的 4 大协同风险
1. **缺少 `docs/specs/` 唯一事实源（SSOT）**：若无统一 PRD / DB Schema / API 契约 / 验收清单，`02-Core` 与 `03-UX` 并行修改易产生入参字段、状态码、治理门禁与文案口径漂移。
2. **超大 UI 组件高概率冲突**：`03-UX` 与 `05-Arch` 若同时触碰以下单文件超过 1,300 行的客户端组件，合并冲突几乎不可避免：
   - `src/components/ppm/portfolios-client.tsx`（2,438 行）
   - `src/components/resources/resources-client.tsx`（2,168 行）
   - `src/components/governance/governance-client.tsx`（1,621 行）
   - `src/components/timesheets/timesheets-client.tsx`（1,525 行）
   - `src/components/projects/project-workspace.tsx`（1,375 行）
   - `src/components/projects/project-finance-view.tsx`（994 行）
   - `src/components/projects/gantt-chart-view.tsx`（895 行）
3. **旧 VM 基线过期**：各对话启动时挂载的 `main` 会在他方 PR 合并后立刻过时；开工前未执行 `git fetch && git rebase origin/main` 会导致覆盖他人已合并修复或引入回归。
4. **缺少波次（Wave）编排与目录所有权边界**：无明确互斥调度时，重构（`05-Arch`）、界面打磨（`03-UX`）、核心修复（`02-Core`）与测试补齐（`04-QA`）会出现相互踩踏和返工。

---

## 2. 结论：运行配合状态需不需要修改？

**需要调整。** 不建议强行中断正在运行的 `03-UX` 本轮工作，但应立即从“自由并行”切换为 **「角色目录所有权 + 分支前缀 + 波次（Wave）调度 + SSOT 规约驱动」** 模式：

- **允许继续**：`03-UX` 完成本轮界面与交互打磨，通过 `feat/ux-*` 分支提 PR 合入 `main`；`01-Spec` 产出并合入 `docs/specs/`（与 UI 目录零冲突）。
- **立即暂停**：在 `03-UX` 本轮 PR 合入之前，**不要向 `05-Arch` 派发修改 `src/components/` 超大组件的任务**。
- **分区并行**：`02-Core` 可在后端目录先行修补 `GAP-01 ~ GAP-05`（不触碰 UI 文件）。

---

## 3. 角色 → 分支前缀 → 文件所有权矩阵

| 对话角色 | 分支前缀 | 主责目录 / 文件范围 | 禁止直接修改 | 协同规则 |
| :--- | :--- | :--- | :--- | :--- |
| **01-Spec 需求与数据规约** | `docs/spec-*` | `docs/specs/**`（及文档索引链接） | `src/**`、`prisma/**`、`messages/**`、`package.json` | 仅输出 PRD / DB Schema / API 契约 / 验收清单与协同规约 |
| **02-Core PPM核心开发** | `feat/core-*` / `fix/core-*` | `prisma/**`、`src/lib/**`、`src/app/api/**`、`src/types/domain.ts` | `src/components/**`、`src/app/(app)/**`（除必要的服务端 Props 透传协调） | Schema/API 变更须同步对照 `02-db-schema.md` 与 `03-api-contract.md` |
| **03-UX 界面与交互打磨** | `feat/ux-*` | `src/components/**`、`src/app/(app)/**`、`messages/**`、样式与动效 | `prisma/**`、`src/app/api/**`、`src/lib/**`（算法/鉴权层） | **与 `05-Arch` 互斥调度**，同一批次不得共改同一个 UI 大文件 |
| **04-QA 特性测试与验收** | `test/qa-*` | `src/**/__tests__/**`、`e2e/**`、`docs/specs/qa-reports/**` | 业务实现代码（`src/app/api/**`、`src/components/**`、`src/lib/*.ts`） | 发现缺陷通过 PR 评论或清单回报 `02-Core` / `03-UX` 修复 |
| **05-Arch 架构与债清理** | `refactor/arch-*` | 超大组件结构拆分、公共 API 校验/序列化抽离、性能与技术债清理 | 不得在重构 PR 中夹带产品语义或交互变更 | 拆分 UI 组件时须等待 `03-UX` 当轮 PR 合入 `main` |

---

## 4. 推荐执行波次（Wave 0 → Wave 3）

```mermaid
flowchart LR
    W0A["Wave 0: 01-Spec<br/>合入 docs/specs/ (SSOT)"] --> W1A["Wave 1: 02-Core<br/>后端修补 GAP-01/02/04/05 + 03/06 接口"]
    W0B["Wave 0: 03-UX (进行中)<br/>完成本轮并提 feat/ux-* PR"] --> W1B["Wave 1: 05-Arch<br/>拆分 1,300+ 行超大组件骨架"]
    W1A --> W2["Wave 2: 03-UX<br/>接入 GAP-03/04/06/07 新界面与精修"]
    W1B --> W2
    W2 --> W3["Wave 3: 04-QA<br/>执行 AC-01 ~ AC-50 与 E2E 签核"]
    W1A --> W3
```

| 波次 | 参与角色 | 目标与交付物 | 退出条件 |
| :--- | :--- | :--- | :--- |
| **Wave 0（立即）** | `01-Spec` + `03-UX`（收尾） | 1. 合入 `docs/spec-baseline` 确立 SSOT。<br/>2. `03-UX` 完成当前运行中的打磨任务并提 PR。<br/>3. `05-Arch` **暂不触碰** `src/components/`。 | `docs/specs/` 与 `03-UX` 本轮 PR 合入 `main`，CI 全绿 |
| **Wave 1（分区并行）** | `02-Core` + `05-Arch` | 1. `02-Core` 完成 `GAP-01`、`GAP-02`、`GAP-04`、`GAP-05` 及 `GAP-03`/`GAP-06` 后端 API 与测试。<br/>2. `05-Arch` 拆分 `portfolios-client.tsx`、`resources-client.tsx`、`governance-client.tsx`、`timesheets-client.tsx`、`project-workspace.tsx` 及 `exports/route.ts`（仅结构拆分，不改交互）。 | 双方 PR 合并，无冲突，单文件行数下降且 `tsc/lint/test/build` 全过 |
| **Wave 2（UX 接入）** | `03-UX` | 基于最新 `main` 拆分后的模块完成 `GAP-03`（个人设置/改密/会话）、`GAP-04`（费用编辑弹窗）、`GAP-06`（真实全局搜索 `CommandPalette`）与 `GAP-07`（多语言切换）前端接入。 | UI 交互与 `03-api-contract.md` 完全一致 |
| **Wave 3（QA 验收）** | `04-QA` | 基于最新 `main` 执行 `04-acceptance-checklist.md`（`AC-01 ~ AC-50`），补充 API 集成测试与 Playwright 多角色 E2E，输出验收签核报告。 | 全部 P0 AC 通过，P0 缺陷清零 |

> 注意：`05-Arch` 如需拆分 `src/app/api/v1/exports/route.ts`（765 行）或 `src/app/api/v1/timesheets/route.ts`（550 行），应避免与 `02-Core` 同批修改同一文件。

---

## 5. 每次开工 3 步同步协议

所有对话在开始任何新任务前必须依次执行：

1. **同步远端基线**：
   ```bash
   git fetch origin && git status -s && git rebase origin/main
   ```
   若工作区有未提交改动，先提交或暂存；严禁基于过期 `main` 直接开发。
2. **核对 SSOT 规约**：先阅读 `docs/specs/` 下相关文档（PRD / DB Schema / API 契约 / 验收清单），确认字段名、状态码、RBAC 门禁和审计事件名。
3. **分支 + PR + CI 合入**：只在角色对应前缀分支上提交，推送后开启 PR 到 `main`；必须等待 `.github/workflows/ci.yml` 全量通过（`prisma validate` → `prisma generate` → `prisma migrate deploy` → `typecheck` → `lint` → `test` → `build`），禁止直接推送 `main`。

---

## 6. 跨对话缺口移交总表（`GAP-01 ~ GAP-10`）

| 编号 | 优先级 | 缺口概要 | 主责对话 | 依赖/协作对话 | 对应 AC |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `GAP-01` | **P0** | `PATCH /api/v1/projects/[projectId]/reports/[reportId]` 绕过反西瓜校验且缺 `AuditLog` | `02-Core` | `03-UX`（编辑表单补 `ragOverrideReason`）、`04-QA` | `AC-25` |
| `GAP-02` | **P0** | 手工费用登记/删除（`POST`/`DELETE .../finance/costs`）未拦截财务关账期锁 `financialClosedThrough` | `02-Core` | `04-QA` | `AC-35`, `AC-42` |
| `GAP-03` | **P0** | 缺少自助改密、个人资料/语言偏好修改及多端会话管理/吊销 API 与页面 | `02-Core` | `03-UX`（个人设置页）、`04-QA` | `AC-05`, `AC-06` |
| `GAP-04` | **P1** | 费用记录 `CostEntry` 缺少 `PATCH` 编辑接口与弹窗 | `02-Core` | `03-UX`（Wave 2 接入）、`04-QA` | `AC-43` |
| `GAP-05` | **P1** | 项目从 `ARCHIVED`/`CANCELLED` 重激活至活跃/规划态未触发 `budgetCap` 预算帽校验 | `02-Core` | `04-QA` | `AC-40` |
| `GAP-06` | **P1** | 缺少跨模块真实全局搜索 API（`/api/v1/search`），`CommandPalette` 待升级 | `02-Core` | `03-UX`（Wave 2 接入）、`04-QA` | `AC-49` |
| `GAP-07` | **P2** | `next-intl` 已预留 `zh-CN`/`en-US` 字典但未在前端全量接通与动态切换 | `03-UX` | 依赖 `GAP-03`（`PATCH /api/v1/auth/me` `locale`） | `AC-50` |
| `GAP-08` | **P2** | `PersonalTodo` 与 `WbsTask` 之间缺少轻量引用关联 | `02-Core` | `03-UX`（待办抽屉联动） | 后续扩展 |
| `GAP-09` | **P2** | 登录/注册限流（`src/lib/rate-limit.ts`）当前为单机内存 `Map`，多实例部署需演进至 Redis/DB | `05-Arch` / `02-Core` | 部署架构决策 | 非功能规约 |
| `GAP-10` | **P1** | 1,300+ 行超大组件拆分、API 集成测试与 Playwright 多角色 E2E 补齐 | `05-Arch` + `04-QA` | `03-UX` 本轮 PR 先合入 | `AC-01 ~ AC-50` |
