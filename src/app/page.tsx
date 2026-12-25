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
  User,
} from "lucide-react";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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
    <div className="min-h-screen bg-[var(--background)]">
      <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm">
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

          <div className="flex items-center gap-3">
            <Badge variant={dbConnected ? "success" : "danger"} className="hidden sm:inline-flex">
              <Database className="h-3 w-3" />
              {dbConnected ? "数据库已连接" : "数据库未连接"}
            </Badge>
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
            >
              登录
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--primary-foreground)] shadow-sm transition-opacity hover:opacity-90"
            >
              免费注册
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-16 px-6 py-16">
        <section className="mx-auto max-w-3xl space-y-6 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-5xl sm:leading-[1.15]">
            从个人今日待办，到企业级项目与组合治理
          </h1>
          <p className="mx-auto max-w-2xl text-base leading-relaxed text-[var(--muted-foreground)] sm:text-lg">
            一套账号在「个人日常工作台」与「企业项目管理 / PPM 空间」之间无缝切换。内置多级 WBS 树、拖拽看板与交互式甘特图，三视图实时联动。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/login?demo=1"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-6 text-sm font-medium text-[var(--primary-foreground)] shadow-sm transition-opacity hover:opacity-90"
            >
              一键体验演示账号
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/register"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-6 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
            >
              创建专属账号
            </Link>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            演示账号：<code className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono">demo@orbitplan.local</code>{" "}
            · 密码：<code className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono">Orbit1234!</code>
          </p>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="mb-2 flex items-center justify-between">
                <Badge variant="neutral">个人空间 · PERSONAL</Badge>
                <User className="h-5 w-5 text-slate-500" />
              </div>
              <CardTitle>清爽无负担的个人日常工作台</CardTitle>
              <CardDescription>
                零审批干扰，聚焦今天最重要的事情、周计划与轻量化个人项目。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-[var(--foreground)]">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>今日待办（My Day）与逾期提醒，回车极速新增</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>收件箱支持按优先级、标签、完成状态与关键字筛选</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>周日程视图聚合个人待办与被指派的企业项目任务</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="mb-2 flex items-center justify-between">
                <Badge variant="default">企业空间 · ENTERPRISE</Badge>
                <Building2 className="h-5 w-5 text-[var(--primary)]" />
              </div>
              <CardTitle>对标易趋的核心项目管理引擎</CardTitle>
              <CardDescription>
                多租户隔离与 6 级 RBAC 权限体系，支持敏捷研发与瀑布实施模板。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-[var(--foreground)]">
              <div className="flex items-start gap-2.5">
                <ListTree className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>多级 WBS 树自动编号（1.1.2），工期与加权进度自动向上汇总</span>
              </div>
              <div className="flex items-start gap-2.5">
                <KanbanSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>四列拖拽看板，状态流转自动同步完成百分比</span>
              </div>
              <div className="flex items-start gap-2.5">
                <GanttChartSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>自研交互式甘特图：日/周/月缩放、条形拖拽改期与端点缩放</span>
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                全周期能力已就绪（Phase 0 → Phase 5）
              </h2>
              <p className="text-sm text-[var(--muted-foreground)]">
                已完成双空间底座、WBS/看板/甘特图、关键路径/基线/RAID/周报、资源池与工时审批、PPM 组合与 EVM 财务核算，以及审计日志、Excel/CSV 导入导出与 Webhook 集成。
              </p>
            </div>
            <Link
              href="/api/health"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] px-4 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
            >
              查看系统健康状态
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--card)]">
        <div className="mx-auto max-w-6xl px-6 py-6 text-center text-xs text-[var(--muted-foreground)]">
          星轨 · OrbitPlan（v1.0 · Phase 0–5 全量交付）· Next.js 15 / Prisma 6 / PostgreSQL 16
        </div>
      </footer>
    </div>
  );
}
