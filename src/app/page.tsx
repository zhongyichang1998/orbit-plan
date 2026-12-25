import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Database,
  GanttChartSquare,
  KanbanSquare,
  ListTree,
  Orbit,
  PieChart,
  ShieldCheck,
  User,
} from "lucide-react";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";

export const dynamic = "force-dynamic";

async function checkDatabase() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export default async function HomePage() {
  const auth = await getAuthContext();
  if (auth) {
    redirect(auth.activeWorkspace.type === "PERSONAL" ? "/my-day" : "/dashboard");
  }

  const dbConnected = await checkDatabase();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--topbar-bg)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)]">
              <Orbit className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                星轨 · OrbitPlan
              </div>
              <div className="text-[11px] text-[var(--muted-foreground)]">
                v1.0 · 个人 & 企业全周期 PPM
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeSwitcher compact className="md:hidden" />
            <ThemeSwitcher className="hidden md:inline-flex" />
            <Badge variant={dbConnected ? "success" : "danger"} className="hidden lg:inline-flex">
              <Database className="h-3 w-3" />
              {dbConnected ? "数据库已连接" : "数据库未连接"}
            </Badge>
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)]/85 px-3.5 text-sm font-medium text-[var(--foreground)] transition-all duration-200 hover:bg-[var(--muted)]"
            >
              登录
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center rounded-xl bg-[var(--primary)] px-4 text-sm font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all duration-200 hover:-translate-y-px hover:bg-[var(--primary-hover)]"
            >
              免费注册
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-16 px-6 py-16 lg:py-20">
        {/* Editorial Hero + Floating Soft Preview */}
        <section className="grid items-center gap-10 lg:grid-cols-12">
          <div className="orbit-fade-up space-y-6 lg:col-span-7">
            <h1 className="text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-5xl sm:leading-[1.16]">
              从个人今日待办，到企业级项目与组合治理
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-[var(--muted-foreground)] sm:text-lg">
              以清爽克制的空间质感，承载从每日清单、WBS 三视图联调到资源工时审批、PPM 挣值驾驶舱与审计治理的完整闭环。
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/login?demo=1"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-6 text-sm font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--primary-hover)] active:scale-[0.98]"
              >
                一键体验演示账号
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/register"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)]/90 px-6 text-sm font-medium text-[var(--foreground)] shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--muted)]/80"
              >
                创建专属账号
              </Link>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">
              演示账号：<code className="rounded-md bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[var(--foreground)]">demo@orbitplan.local</code>{" "}
              · 密码：<code className="rounded-md bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[var(--foreground)]">Orbit1234!</code>
            </p>
          </div>

          {/* Floating Soft Workspace Preview */}
          <div className="orbit-float-slow lg:col-span-5">
            <div className="glass-panel rounded-3xl border border-[var(--border-strong)] p-5">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  <span className="text-xs font-semibold text-[var(--foreground)]">
                    星轨科技 · 治理概览
                  </span>
                </div>
                <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[10px] font-medium text-[var(--secondary-foreground)]">
                  CPI 1.18
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {[
                  { name: "核心交易系统云原生重构", code: "PRJ-001", pct: 63, tone: "健康" },
                  { name: "集团数据中台二期建设", code: "PRJ-002", pct: 30, tone: "关注" },
                  { name: "年度等保三级合规专项", code: "PRJ-003", pct: 40, tone: "可控" },
                ].map((row) => (
                  <div
                    key={row.code}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--card-solid)]/80 p-3 transition-colors hover:border-[var(--primary)]/25"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-[var(--foreground)]">{row.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)]">
                        {row.code}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--muted)]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[var(--primary)] to-[var(--ring)]"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right text-[11px] font-semibold tabular-nums text-[var(--foreground)]">
                        {row.pct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-[var(--secondary)]/65 px-2 py-2">
                  <div className="text-[10px] text-[var(--muted-foreground)]">平均进度</div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums text-[var(--secondary-foreground)]">44%</div>
                </div>
                <div className="rounded-xl bg-[var(--muted)]/80 px-2 py-2">
                  <div className="text-[10px] text-[var(--muted-foreground)]">待审工时</div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums text-[var(--foreground)]">1 份</div>
                </div>
                <div className="rounded-xl bg-emerald-50/90 px-2 py-2">
                  <div className="text-[10px] text-emerald-700/80">安全体检</div>
                  <div className="mt-0.5 text-sm font-bold text-emerald-700">通过</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Dual Workspace Cards */}
        <section className="orbit-stagger grid gap-6 md:grid-cols-2">
          <Card interactive>
            <CardHeader>
              <div className="mb-2 flex items-center justify-between">
                <Badge variant="neutral">个人空间 · PERSONAL</Badge>
                <User className="h-5 w-5 text-[var(--muted-foreground)]" />
              </div>
              <CardTitle>清爽无负担的个人日常工作台</CardTitle>
              <CardDescription>
                零审批干扰，聚焦今天最重要的事情、周计划与轻量化个人项目。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-[var(--foreground)]">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>今日待办（My Day）与逾期提醒，回车极速新增</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>收件箱支持按优先级、标签、完成状态与关键字筛选</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>周日程视图聚合个人待办与被指派的企业项目任务</span>
              </div>
            </CardContent>
          </Card>

          <Card interactive>
            <CardHeader>
              <div className="mb-2 flex items-center justify-between">
                <Badge variant="default">企业空间 · ENTERPRISE</Badge>
                <Building2 className="h-5 w-5 text-[var(--primary)]" />
              </div>
              <CardTitle>对标易趋的核心项目管理引擎</CardTitle>
              <CardDescription>
                多租户隔离与 6 级 RBAC 权限体系，覆盖组合治理与财务挣值分析。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-[var(--foreground)]">
              <div className="flex items-start gap-2.5">
                <ListTree className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>多级 WBS 树自动编号，关键路径与基线偏差实时对比</span>
              </div>
              <div className="flex items-start gap-2.5">
                <KanbanSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>拖拽看板与自研交互式甘特图，三视图丝滑联动</span>
              </div>
              <div className="flex items-start gap-2.5">
                <PieChart className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>资源热力图、工时审批、PPM 驾驶舱与 EVM S 曲线</span>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Governance & Ecosystem Strip */}
        <section className="glass-panel rounded-2xl border border-[var(--border)] p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--primary)]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--foreground)]">
                  全周期能力已就绪（Phase 0 → Phase 5）
                </h2>
                <p className="text-sm text-[var(--muted-foreground)]">
                  内置全链路审计日志、多工作表 Excel/CSV 导入导出、HMAC-SHA256 Webhook 与三套清新主题实时切换。
                </p>
              </div>
            </div>
            <Link
              href="/api/health"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)]/85 px-4 text-xs font-medium text-[var(--foreground)] transition-all duration-200 hover:bg-[var(--muted)]"
            >
              <GanttChartSquare className="h-3.5 w-3.5 text-[var(--primary)]" />
              查看系统健康状态
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--card)]/70 backdrop-blur-sm">
        <div className="mx-auto max-w-6xl px-6 py-6 text-center text-xs text-[var(--muted-foreground)]">
          星轨 · OrbitPlan（v1.0 · Phase 0–5 全量交付）· Next.js 15 / Prisma 6 / PostgreSQL 16
        </div>
      </footer>
    </div>
  );
}
