---
description: OrbitPlan 仓库级工程红线、跨工具协作契约与部署不变量（适用于 Antigravity、DeepSeek Harness 及所有编码代理）
---

# OrbitPlan Agent Rules (`AGENTS.md`)

## 1. 单一事实源（SSOT）与先规约后编码
- 修改任何功能前，先阅读 `docs/specs/` 对应文档（`00-collaboration-protocol.md`、`01-prd.md`、`02-db-schema.md`、`03-api-contract.md`、`04-acceptance-checklist.md`）。
- 涉及新增接口、表结构或核心业务规则的迭代，须先确定 1 份简短迭代清单（目标 / 非目标 / Delta / AC）再写业务代码，不在中途无边界插队。

## 2. Git、PR 与远端同步红线
- **禁止直接推送 `main`**；所有变更必须基于最新 `origin/main` 拉分支提 PR，并等待 `.github/workflows/ci.yml` 全绿。
- 每次开工前强制执行：
  ```bash
  git fetch origin && git checkout main && git rebase origin/main && npm ci && npx prisma generate
  ```
- 禁止未经用户明确确认执行任何 GitHub 写操作（push、创建/合并 PR、打 tag、发 Release）或外部云平台变更。
- 汇报 PR 可合并或已合入前，必须查验实时远端状态与最新 commit 对应的 CI 结果，禁止凭记忆推断。

## 3. 角色与目录边界
- **规约 / 总控（`docs/spec-*`）**：仅改 `docs/specs/**` 与 `AGENTS.md`，不改业务代码与依赖。
- **业务开发（`feat/*` / `fix/*`）**：后端变更限 `prisma/**`、`src/lib/**`、`src/app/api/**`、`src/types/domain.ts` 及对应单测；前端变更限 `src/components/**`、`src/app/(app)/**`、`src/app/{page,login/page,register/page,guide/page}.tsx`、`src/app/globals.css`、`messages/**`（公开页、全局样式、根元数据 `src/app/layout.tsx` 及 `vercel.json` 区域/Cron 配置仅在任务明确涉及时修改，避免无关越界）。同一批次禁止两个代理修改同一批文件。
- **QA 验收（`test/qa-*`）**：仅改 `e2e/**`、`src/**/__tests__/**`、`playwright.config.ts`、`docs/specs/qa-reports/**`，**严禁修改任何业务实现代码**；发现缺陷记录复现步骤与 AC 编号交开发修复。

## 4. 代码规模与锁文件红线（防 CI 炸裂）
- **单文件行数上限**：单个客户端组件或 API 路由文件超过 **350–400 行**时必须当场拆分内聚子模块，避免日后大规模重构。
- **锁文件隔离（npm 12 vs CI npm 10）**：本任务不新增依赖时，**严禁修改 `package.json` 或 `package-lock.json`**。若确需新增依赖，必须保证锁文件与 GitHub Actions（Node 22 / `npm 10`）兼容（保留 `@swc/helpers@0.5.24` 锁文件条目或用 `npx npm@10 install --package-lock-only` 对齐），并以 `npm ci` 验证通过。

## 5. 部署、性能与安全不变量
- **密钥零泄露**：严禁将 `.env` / `.env.local`、`DATABASE_URL`、`DIRECT_URL`、`AUTH_SECRET`、`NEON_API_KEY`、`CRON_SECRET`、`ORBIT_AI_API_KEY` 等敏感值打印到终端、日志、聊天或提交至 Git；不要向第三方工具暴露生产数据库连接串或密钥。
- **Vercel + Neon 运维要点**：
  - 计算节点须与 Neon 数据库同区（生产库在 `aws-ap-southeast-1` 新加坡，`vercel.json` 与 Vercel Function Region 保持 `sin1`）。
  - `vercel.json` 同时配置每日 `0 19 * * *`（北京时间 03:00）演示沙箱自动重置 Cron（`/api/v1/cron/reset-demo`）；生产环境须配置 `CRON_SECRET`（未配置时接口安全返回 `503`，防止无鉴权裸跑）。
  - AI 副驾驶仅在服务端读取可选环境变量 `ORBIT_AI_API_KEY` / `ORBIT_AI_BASE_URL` / `ORBIT_AI_MODEL`（默认对接 DeepSeek 兼容端点）；未配置、超时或校验不通过时自动平滑降级为内置确定性规则引擎。
  - `npm run build` 仅执行 `prisma generate && next build`，**不会**自动执行迁移；凡新增 `prisma/migrations/**`，须按零中断顺序**先对 Neon 执行 `npx prisma migrate deploy`（确认 `up to date`），再合并 PR**。
- **体感性能基线**：新增动态路由组须配套 `loading.tsx` 骨架屏（遵循语义 CSS 变量，兼容 Light/Dark）；服务端鉴权查询须保持单次请求内去重（避免 layout 与子页面重复查库）。
