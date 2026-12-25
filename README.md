# 星轨 · OrbitPlan

> 面向 **个人日常管理 + 企业级项目管理（PM）+ 项目组合管理（PPM）** 的一体化项目管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM，全程在 GitHub 上规范化研发与演进。

## 当前进度：Phase 1（MVP）已完成 ✅

- **账号认证与多租户双空间**：邮箱密码注册/登录（`scrypt` 加盐哈希 + 数据库 `Session` Cookie）、个人空间与多个企业空间一键切换、新建企业空间、成员邀请与 6 级 RBAC 权限管理。
- **个人日常工作台（PERSONAL）**：今日待办（My Day，含逾期提醒与回车极速新增）、收件箱筛选（优先级/标签/搜索）、7 日周日程视图（聚合个人待办与被指派的企业任务）、个人轻量项目。
- **企业级项目管理核心（ENTERPRISE）**：工作台总览（KPI、项目进度表、里程碑、我的任务）、项目管理目录（卡片/表格视图 + 空白/敏捷/瀑布模板向导）、跨项目「我的任务」。
- **三视图实时联动工作台（`/projects/[projectId]`）**：
  - **WBS 树表**：多级父子折叠展开、自动 `1.1.2` 编号、工期与加权进度自动向上汇总、行内快速新增子任务。
  - **拖拽看板**：基于 `@dnd-kit/core` 的四列流转看板，状态变更自动同步任务与父级进度。
  - **交互式甘特图**：左右分栏与 WBS 树等高联动、日/周/月缩放、今日参考线与「定位今天」、阶段汇总括号条与里程碑菱形、拖拽条形平移排期与拖拽端点伸缩工期。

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
| **Phase 2** | 任务依赖与关键路径（CPM）、计划基线、RAID 台账、交付物与健康度周报 | 🔜 下一阶段 |
| **Phase 3** | 企业资源池、角色费率、周工时审批流（Timesheet）与负载热力图 | 规划中 |
| **Phase 4** | 需求池与立项打分、Portfolio/Program/Project 汇总、预算核算、EVM 与高管驾驶舱 | 规划中 |
| **Phase 5** | 操作审计日志、Excel/CSV 导入导出、消息通知/Webhook、性能优化与正式上线 | 规划中 |

## 文档导航
- [架构设计说明](docs/architecture.md)
- [部署指南（Vercel + Neon/Supabase & VPS Docker）](docs/deployment.md)
