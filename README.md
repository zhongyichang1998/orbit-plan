# 星轨 · OrbitPlan

> 面向 **个人日常管理 + 企业级项目管理（PM）+ 项目组合管理（PPM）** 的一体化项目管理系统，功能对标易趋（EasyTrack）与主流企业级 PPM，全程在 GitHub 上规范化研发与演进。

## 核心定位

- **双空间融合，一套账号无缝切换**：
  - **个人空间（PERSONAL）**：零审批负担，聚焦今日待办（My Day）、收件箱、优先级/截止日期与个人轻量项目。
  - **企业空间（ENTERPRISE）**：多组织/多租户严格隔离，配备 6 级 RBAC 权限角色（`OWNER` / `ADMIN` / `PMO` / `PROJECT_MANAGER` / `MEMBER` / `VIEWER`）。
- **对标易趋的完整 PPM 演进路径**：
  - WBS 树形分解、看板、自研高精度 SVG 甘特图三视图实时联动
  - 任务依赖关系（FS/SS/FF/SF）、关键路径（CPM）、计划基线（Baseline）、RAID 台账与周报
  - 资源池、岗位费率、周工时填报与审批流（Timesheet）、人员产能负载热力图
  - 需求池与立项评审、`Portfolio → Program → Project` 三级聚合、CAPEX/OPEX 预算核算、挣值分析（EVM）与高管驾驶舱

## 技术栈

| 层次 | 选型 |
| :--- | :--- |
| 全栈框架 | Next.js 15 (App Router + TypeScript) |
| UI 与样式 | Tailwind CSS v4 + CVA 组件原语 + Lucide Icons |
| 数据库与 ORM | PostgreSQL 16 + Prisma 6 |
| 国际化 | `next-intl`（默认 `zh-CN`，已预留 `en-US` 字典） |
| 单元测试 | Vitest |
| 容器与部署 | Docker / Docker Compose、Vercel + Neon / Supabase |
| CI 流水线 | GitHub Actions（PostgreSQL 服务容器 + 校验/迁移/类型检查/Lint/测试/构建） |

## 本地快速启动

### 1. 环境要求
- Node.js 22+
- npm 10+
- Docker 与 Docker Compose（用于启动本地 PostgreSQL 16）

### 2. 安装与初始化

```bash
# 复制环境变量文件
cp .env.example .env

# 启动本地 PostgreSQL 16 数据库
docker compose up -d db

# 安装依赖（postinstall 会自动生成 Prisma Client）
npm install

# 执行数据库迁移与演示数据初始化
npm run db:migrate
npm run db:seed

# 启动开发服务器
npm run dev
```

访问 `http://localhost:3000` 查看系统状态与架构看板，访问 `http://localhost:3000/api/health` 查看实时数据库健康检查。

## 常用脚本

| 命令 | 说明 |
| :--- | :--- |
| `npm run dev` | 启动 Next.js Turbopack 开发服务器 |
| `npm run build` | 生成 Prisma Client 并执行生产构建 |
| `npm run typecheck` | TypeScript 严格类型检查 (`tsc --noEmit`) |
| `npm run lint` | ESLint 代码规范检查 |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run db:migrate` | 创建并应用开发环境 Prisma 迁移 |
| `npm run db:deploy` | 应用生产环境 Prisma 迁移 |
| `npm run db:seed` | 执行幂等演示数据填充 |

## 分阶段路线图

| 阶段 | 目标 | 状态 |
| :--- | :--- | :--- |
| **Phase 0** | 仓库初始化、工程底座、PostgreSQL 迁移、CI 流水线与文档 | ✅ 当前阶段 |
| **Phase 1 (MVP)** | 双空间底座、账号认证、RBAC、个人工作台、项目与 WBS 树、看板与甘特图初版 | 🔜 下一阶段 |
| **Phase 2** | 任务依赖与关键路径（CPM）、计划基线、RAID 台账、交付物与健康度周报 | 规划中 |
| **Phase 3** | 企业资源池、角色费率、周工时审批流（Timesheet）与负载热力图 | 规划中 |
| **Phase 4** | 需求池与立项打分、Portfolio/Program/Project 汇总、预算核算、EVM 与高管驾驶舱 | 规划中 |
| **Phase 5** | 操作审计日志、Excel/CSV 导入导出、消息通知/Webhook、性能优化与正式上线 | 规划中 |

## 目录结构

```text
orbit-plan/
├── .github/workflows/ci.yml   # GitHub Actions CI 流水线
├── docs/                      # 架构与部署文档
│   ├── architecture.md
│   └── deployment.md
├── messages/                  # 国际化词条（zh-CN / en-US）
├── prisma/
│   ├── schema.prisma          # 数据模型定义
│   ├── migrations/            # 数据库迁移脚本
│   └── seed.ts                # 幂等演示数据脚本
├── src/
│   ├── app/                   # Next.js App Router 页面与 API
│   │   ├── api/health/route.ts
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/ui/         # 基础 UI 组件原语
│   ├── i18n/request.ts        # next-intl 配置
│   └── lib/                   # 数据库、环境变量、RBAC 权限与 WBS 领域工具
├── Dockerfile
└── docker-compose.yml
```

## 文档导航
- [架构设计说明](docs/architecture.md)
- [部署指南（Vercel + Neon/Supabase & VPS Docker）](docs/deployment.md)
