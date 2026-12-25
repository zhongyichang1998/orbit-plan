# 星轨 · OrbitPlan

> 面向 **个人日常管理 + 企业级项目管理（PM）+ 项目组合管理（PPM）** 的一体化项目管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM，全程在 GitHub 上规范化研发与演进。

## 当前进度：Phase 2（企业项目管理深化）已完成 ✅

- **Phase 1（MVP）**：账号认证（`scrypt` + 数据库 `Session`）、个人/企业双空间切换、6 级 RBAC、个人今日待办/收件箱/周日程、项目模板向导、WBS 树表/拖拽看板/交互式甘特图。
- **Phase 2（企业治理深化）**：
  - **任务依赖与关键路径（CPM）**：支持 `FS / SS / FF / SF` + 滞后天数（`lagDays`）与循环依赖防呆校验，甘特图实时绘制 SVG 依赖连线，三视图高亮关键路径。
  - **计划基线对比（Baseline）**：一键固化当前 WBS 排期快照，甘特图叠加基线对照条并展示延期/提前偏差标签（`+3d` / `-2d`）。
  - **RAID 台账**：覆盖风险（RISK）、假设（ASSUMPTION）、问题（ISSUE）、决策（DECISION）与变更（CHANGE），自动分配 `RSK-001` 编号，企业工作台汇总高优预警。
  - **交付物清单**：关联 WBS 节点，支持提交评审 → 批准 / 驳回审批闭环。
  - **项目健康度周报**：四维度 RAG 红黄绿灯（整体/进度/范围/风险）、进度快照、支持一键生成本周草稿并同步更新项目 RAG。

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
| 容器与部署 | Docker / Docker Compose、Vercel + Neon / Supabase |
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
| **Phase 3** | 企业资源池、角色费率、周工时审批流（Timesheet）与负载热力图 | 🔜 下一阶段 |
| **Phase 4** | 需求池与立项打分、Portfolio/Program/Project 汇总、预算核算、EVM 与高管驾驶舱 | 规划中 |
| **Phase 5** | 操作审计日志、Excel/CSV 导入导出、消息通知/Webhook、性能优化与正式上线 | 规划中 |

## 文档导航
- [架构设计说明](docs/architecture.md)
- [部署指南（Vercel + Neon/Supabase & VPS Docker）](docs/deployment.md)
