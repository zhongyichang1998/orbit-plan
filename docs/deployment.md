# 星轨 · OrbitPlan 部署指南

本文档提供两种主流部署方案：**免费云托管（Vercel + Neon/Supabase）** 与 **自有服务器私有化部署（VPS + Docker Compose）**。

---

## 方案 A：Vercel + Neon / Supabase（推荐免费起步）

### 第一步：准备 PostgreSQL 16 数据库
推荐选择 **Neon**（Serverless Postgres，与 Vercel 集成极佳且提供免费额度）：
1. 注册并登录 [Neon](https://neon.tech/)，新建一个 PostgreSQL 16 项目（建议选择离主要访问区域最近的 Region）。
2. 在控制台获取两类连接串：
   - **Pooled connection string** → 用作 `DATABASE_URL`
   - **Direct connection string** → 用作 `DIRECT_URL`

> 若使用 **Supabase**：进入 Project Settings → Database，将 Transaction Pooler（端口 `6543`，追加 `?pgbouncer=true`）设为 `DATABASE_URL`，Direct Connection（端口 `5432`）设为 `DIRECT_URL`。

### 第二步：执行数据库迁移与演示数据初始化（可选）
在本地终端导出云端连接串后执行：

```bash
export DATABASE_URL="<你的 Pooled 连接串>"
export DIRECT_URL="<你的 Direct 连接串>"
npm run db:deploy
# 如需演示数据：
npm run db:seed
```

### 第三步：部署到 Vercel
1. 登录 [Vercel](https://vercel.com/)，点击 **Add New → Project**，导入 GitHub 私有仓库 `zhongyichang1998/orbit-plan`。
2. 在 **Environment Variables** 中填入：
   - `DATABASE_URL`
   - `DIRECT_URL`
   - `AUTH_SECRET`（可使用 `openssl rand -base64 32` 生成）
   - `NEXT_PUBLIC_APP_URL`（先填 Vercel 分配的域名，绑定自定义域名后更新）
   - `DEFAULT_LOCALE`（默认 `zh-CN`）
3. 保持默认构建命令（`package.json` 的 `build` 已包含 `prisma generate && next build`），点击 **Deploy**。
4. 部署完成后访问：
   - `https://<你的域名>/api/health` —— 应返回 HTTP 200 与 `"database": "connected"`。
   - `https://<你的域名>/` —— 应看到实时系统状态与数据库计数。

### 第四步（可选）：绑定自定义域名
在 Vercel 项目 **Settings → Domains** 中添加你的域名，按提示添加 CNAME/A 记录即可自动签发 HTTPS 证书。

---

## 方案 B：自有云服务器（VPS）+ Docker Compose

适合需要内网私有化部署或数据自主可控的企业场景：

### 1. 准备环境变量
```bash
cp .env.example .env
# 修改 .env 中的 POSTGRES 密码、AUTH_SECRET 与 NEXT_PUBLIC_APP_URL
```

### 2. 启动 PostgreSQL
```bash
docker compose up -d db
```

### 3. 构建并运行应用镜像
```bash
docker build -t orbit-plan:latest .
docker run -d \
  --name orbit-plan-app \
  --network orbit-plan_default \
  -p 3000:3000 \
  --env-file .env \
  -e DATABASE_URL="postgresql://orbit:orbit_dev_password@db:5432/orbit_plan?schema=public" \
  -e DIRECT_URL="postgresql://orbit:orbit_dev_password@db:5432/orbit_plan?schema=public" \
  orbit-plan:latest
```

### 4. 一键全栈模式（可选）
也可以使用内置的 `full` profile 同时拉起 PostgreSQL 与应用容器：

```bash
docker compose --profile full up -d --build
docker exec orbit-plan-app npx prisma migrate deploy
```

### 5. 反向代理与 HTTPS
生产环境建议前置 Nginx 或 Caddy 提供 HTTPS 终结与反向代理。若使用中国大陆境内服务器绑定域名对外公开访问，需提前完成 ICP 备案。

---

## 生产上线安全检查清单（Phase 5）

- [ ] `AUTH_SECRET` 已替换为 `openssl rand -base64 32` 生成的独立强随机密钥。
- [ ] `NEXT_PUBLIC_APP_URL` 已设置为正式 `https://` 域名（自动启用 `Secure` Cookie 与 HSTS 安全头）。
- [ ] `ALLOW_LOCAL_WEBHOOKS` 保持为 `0`（严防 SSRF 访问内网地址）。
- [ ] 所有外部 Webhook 接收端均已启用 `X-OrbitPlan-Signature` HMAC-SHA256 验签。
- [ ] 上线后访问 `/api/health` 确认 HTTP 200 且返回 `database: "connected"` 与低 `latencyMs`。
- [ ] 登录 `/governance` →「通知与上线体检」核对全部自检项为绿色通过状态。
