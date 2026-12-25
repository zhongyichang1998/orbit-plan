# 星轨 · OrbitPlan

> 面向 **个人日常管理 + 企业级项目管理（PM）+ 项目组合管理（PPM）** 的一体化项目管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM，全程在 GitHub 上规范化研发与演进。

## 当前进度：Phase 0–5 全阶段已完成（v1.0 生产就绪） ✅

- **Phase 1（MVP）**：账号认证（`scrypt` + 数据库 `Session`）、个人/企业双空间切换、6 级 RBAC、个人今日待办/收件箱/周日程、项目模板向导、WBS 树表/拖拽看板/交互式甘特图。
- **Phase 2（企业治理深化）**：任务依赖与关键路径（CPM）、计划基线对比、RAID 台账、交付物清单与健康度周报。
- **Phase 3（资源池与工时管理）**：部门架构、岗位标准费率、6 周产能负载热力图、自然周工时填报矩阵、PM 审批流与任务 `实/计` 工时对比。
- **Phase 4（项目组合管理 PPM 与财务成本 EVM）**：
  - **三级战略聚合**：`Portfolio → Program → Project` 层级治理与实时汇总（自动去重防双计），覆盖高优 RAID、平均进度与预算执行率。
  - **需求池与立项打分评审**：四维评分（战略/价值/紧迫/反向风险）自动计算加权优先级与 ROI%，支持 `草稿 → 待评审 → 评审中 → 已批准 / 已驳回 → 一键转立项` 完整闭环（自动生成项目、WBS 模板与初始预算）。
  - **财务预算（CAPEX/OPEX）与挣值分析（EVM）**：项目详情新增第 7 个标签页「财务与 EVM」，自动归集 Phase 3 已批准工时人力成本，实时核算 `BAC / PV / EV / AC / CPI / SPI / EAC / VAC / TCPI`，并提供纯 SVG EVM S 曲线、SPI × CPI 四象限气泡图与 CAPEX/OPEX 对比柱状图。
- **Phase 5（生产化加固与生态扩展）**：
  - **全链路审计日志**：覆盖项目、WBS、基线、RAID、周报、工时审批、需求立项、成员变更、Webhook 与导出操作，支持 `/governance` 筛选、展开元数据与导出 CSV（`PMO+`）。
  - **CSV / Excel 导入导出中心**：RFC 4180 UTF-8 BOM CSV（含防公式注入中和）、多工作表 Excel SpreadsheetML（`.xls`）综合包（项目四合一 / PPM 四合一），以及 WBS CSV 两阶段校验预览与父级优先事务导入。
  - **站内通知与 HMAC Webhook**：全局通知铃铛与抽屉；出站 Webhook 支持 HMAC-SHA256 签名、密钥脱敏与轮换、SSRF 防护、Dry-Run 演练与真实推送日志。
  - **安全与部署加固**：`next.config.ts` 安全响应头与条件 HSTS、登录/注册限流、`vercel.json`、`docker-compose.yml` 全栈 `full` profile、增强版 `/api/health`（含延迟与运行时长）。

## 演示账号

执行 `npm run db:seed` 后可直接使用以下预置账号登录（密码均为 `Orbit1234!`）：

| 邮箱 | 姓名 | 角色与空间 |
| :--- | :--- | :--- |
| `demo@orbitplan.local` | 张明 · 演示账号 | 个人空间 `OWNER` + 星轨科技企业空间 `OWNER` |
| `pmo@orbitplan.local` | 林悦 · PMO总监 | 星轨科技企业空间 `PMO` |
| `pm@orbitplan.local` | 陈浩 · 项目经理 | 星轨科技企业空间 `PROJECT_MANAGER` |
| `dev@orbitplan.local` | 苏然 · 研发工程师 | 星轨科技企业空间 `MEMBER` |

## 技术栈

| 层次 | 选型 |
| :--- | :--- |
| 全栈框架 | Next.js 15 (App Router + TypeScript) |
| UI 与交互 | Tailwind CSS v4 + CVA 组件原语 + Lucide Icons + `@dnd-kit/core` + `date-fns` |
| 数据库与 ORM | PostgreSQL 16 + Prisma 6 |
| 国际化 | `next-intl`（默认 `zh-CN`，已预留 `en-US` 字典） |
| 单元测试 | Vitest |
| 容器与部署 | Docker / Docker Compose（`--profile full`）、Vercel + Neon / Supabase |
| CI 流水线 | GitHub Actions（PostgreSQL 服务容器 + 校验/迁移/类型检查/Lint/测试/构建） |

## 本地快速启动

```bash
cp .env.example .env
docker compose up -d db
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

访问 `http://localhost:3000` 登录或点击「一键体验演示账号」。

## 分阶段路线图

| 阶段 | 目标 | 状态 |
| :--- | :--- | :--- |
| **Phase 0** | 仓库初始化、工程底座、PostgreSQL 迁移、CI 流水线与文档 | ✅ 已完成 |
| **Phase 1 (MVP)** | 双空间底座、账号认证、RBAC、个人工作台、项目与 WBS 树/看板/交互式甘特图 | ✅ 已完成 |
| **Phase 2** | 任务依赖与关键路径（CPM）、计划基线、RAID 台账、交付物与健康度周报 | ✅ 已完成 |
| **Phase 3** | 企业资源池、角色费率、周工时审批流（Timesheet）与负载热力图 | ✅ 已完成 |
| **Phase 4** | 需求池与立项打分、Portfolio/Program/Project 汇总、预算核算、EVM 与高管驾驶舱 | ✅ 已完成 |
| **Phase 5** | 操作审计日志、Excel/CSV 导入导出、消息通知/Webhook、安全与部署加固 | ✅ 已完成 |

## 文档导航
- [架构设计说明](docs/architecture.md)
- [部署指南（Vercel + Neon/Supabase & VPS Docker）](docs/deployment.md)
