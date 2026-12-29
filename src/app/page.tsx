import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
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

const SNAPSHOT_PROJECTS = [
  { name: "核心交易系统云原生重构", code: "PRJ-001", pct: 63, tone: "healthy" as const },
  { name: "集团数据中台二期建设", code: "PRJ-002", pct: 34, tone: "watch" as const },
  { name: "年度等保三级合规专项", code: "PRJ-003", pct: 78, tone: "healthy" as const },
];

export default async function HomePage() {
  const auth = await getAuthContext();
  if (auth) {
    redirect(auth.activeWorkspace.type === "PERSONAL" ? "/my-day" : "/dashboard");
  }

  const dbConnected = await checkDatabase();

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {/* Frosted Sticky Brand Bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--topbar-bg)] backdrop-blur-2xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)]">
              <Orbit className="h-4 w-4" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-[14px] font-bold tracking-tight text-[var(--foreground)]">
                星轨 · OrbitPlan
              </span>
              <span className="hidden text-xs text-[var(--subtle-foreground)] sm:inline">
                个人与企业全周期 PPM
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant={dbConnected ? "success" : "danger"}
              className="hidden lg:inline-flex"
            >
              <Database className="h-3 w-3" />
              {dbConnected ? "数据库已就绪" : "数据库未连接"}
            </Badge>
            <Link
              href="/guide"
              aria-label="使用手册"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden md:inline">使用手册</span>
            </Link>
            <ThemeSwitcher compact className="sm:hidden" />
            <ThemeSwitcher className="hidden sm:inline-flex" />
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3.5 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
            >
              登录
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center rounded-[10px] bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all hover:-translate-y-px hover:bg-[var(--primary-hover)]"
            >
              免费注册
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-14 px-5 py-14 sm:px-6 lg:py-20">
        {/* Asymmetric Editorial Hero */}
        <section className="grid items-center gap-10 lg:grid-cols-12">
          <div className="orbit-fade-up space-y-6 lg:col-span-7">
            <h1 className="text-3xl font-bold tracking-[-0.028em] text-[var(--foreground)] sm:text-[46px] sm:leading-[1.16]">
              从个人今日待办，到企业级项目与组合治理
            </h1>
            <p className="max-w-xl text-[15px] leading-[1.7] text-[var(--muted-foreground)] sm:text-base">
              以克制的分层材质、等宽数字秩序与温润的交互阻尼，承载从每日专注清单、WBS 三视图联调到资源工时审批、PPM 挣值驾驶舱与审计治理的完整闭环。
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
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)] px-6 text-sm font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--muted)]"
              >
                创建专属账号
              </Link>
              <Link
                href="/guide"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)] px-6 text-sm font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--muted)]"
              >
                <BookOpen className="h-4 w-4 text-[var(--primary)]" />
                阅读产品手册
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-8 border-t border-[var(--border)] pt-5">
              <div>
                <div className="font-mono text-xl font-bold tracking-tight text-[var(--foreground)]">
                  84%
                </div>
                <div className="mt-0.5 text-xs text-[var(--subtle-foreground)]">组合综合健康度</div>
              </div>
              <div>
                <div className="font-mono text-xl font-bold tracking-tight text-[var(--foreground)]">
                  1.18
                </div>
                <div className="mt-0.5 text-xs text-[var(--subtle-foreground)]">成本绩效指数 CPI</div>
              </div>
              <div>
                <div className="font-mono text-xl font-bold tracking-tight text-[var(--foreground)]">
                  92%
                </div>
                <div className="mt-0.5 text-xs text-[var(--subtle-foreground)]">里程碑按期率</div>
              </div>
            </div>

            <p className="text-xs text-[var(--subtle-foreground)]">
              演示账号：
              <code className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[var(--foreground)]">
                demo@orbitplan.local
              </code>{" "}
              · 密码：
              <code className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[var(--foreground)]">
                Orbit1234!
              </code>
            </p>
          </div>

          {/* Right Live Governance Snapshot Card */}
          <div className="orbit-float-slow lg:col-span-5">
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[var(--status-success)]" />
                  <span className="text-[13px] font-semibold text-[var(--foreground)]">
                    星轨科技 · 治理实时快照
                  </span>
                </div>
                <Badge variant="default" className="font-mono">
                  CPI 1.18
                </Badge>
              </div>

              <div className="mt-4 space-y-3">
                {SNAPSHOT_PROJECTS.map((row) => (
                  <div
                    key={row.code}
                    className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/45 p-3.5 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="truncate font-medium text-[var(--foreground)]">
                        {row.name}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-[var(--subtle-foreground)]">
                        {row.code}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border-strong)]/60">
                        <div
                          className="h-full rounded-full bg-[var(--primary)]"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono text-xs font-semibold text-[var(--foreground)]">
                        {row.pct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2.5 border-t border-[var(--border)] pt-4 text-center">
                <div>
                  <div className="text-xs text-[var(--subtle-foreground)]">平均进度</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[var(--foreground)]">
                    58%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--subtle-foreground)]">待审工时</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[var(--foreground)]">
                    1 份
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--subtle-foreground)]">双模外观</div>
                  <div className="mt-0.5 text-sm font-semibold text-[var(--status-success)]">
                    已就绪
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </section>

        {/* Dual Workspace Showcase */}
        <section className="orbit-stagger grid gap-5 md:grid-cols-2">
          <Card interactive>
            <CardHeader>
              <div className="mb-1.5 flex items-center justify-between">
                <Badge variant="neutral">个人静谧空间 · PERSONAL</Badge>
                <User className="h-4 w-4 text-[var(--subtle-foreground)]" />
              </div>
              <CardTitle>温润克制的个人日常工作台</CardTitle>
              <CardDescription>
                零审批干扰，聚焦今日待办、周日程时间块与轻量化个人目标管理。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-[13px] text-[var(--foreground)]">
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
              <div className="mb-1.5 flex items-center justify-between">
                <Badge variant="default">企业 PPM 引擎 · ENTERPRISE</Badge>
                <Building2 className="h-4 w-4 text-[var(--primary)]" />
              </div>
              <CardTitle>对标易趋的核心项目管理引擎</CardTitle>
              <CardDescription>
                多租户隔离与 6 级 RBAC 权限体系，覆盖组合治理与财务挣值分析。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-[13px] text-[var(--foreground)]">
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
        <Card className="p-6 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--primary)]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                  全周期能力已就绪（Phase 0 → Phase 5）
                </h2>
                <p className="text-[13px] text-[var(--muted-foreground)]">
                  内置全链路审计日志、多工作表 Excel/CSV 导入导出、HMAC-SHA256 Webhook，以及瓷白/曜石双模与三套品牌点缀色切换。
                </p>
              </div>
            </div>
            <Link
              href="/api/health"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-4 text-xs font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
            >
              <GanttChartSquare className="h-3.5 w-3.5 text-[var(--primary)]" />
              查看系统健康状态
            </Link>
          </div>
        </Card>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-5 py-6 text-center text-xs text-[var(--subtle-foreground)] sm:px-6">
          星轨 · OrbitPlan · Next.js 15 / Prisma 6 / PostgreSQL 16
        </div>
      </footer>
    </div>
  );
}
