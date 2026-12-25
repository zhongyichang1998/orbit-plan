import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Diamond,
  FolderKanban,
  Gauge,
  ListTodo,
  PieChart,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import { buildWeekBuckets, computeCapacityHeatmap } from "@/lib/resource-capacity";
import {
  serializeAllocation,
  serializeProject,
  serializeRaidItem,
  serializeResourceProfile,
  serializeWbsTask,
} from "@/lib/serializers";
import {
  IMPACT_LABELS,
  IMPACT_STYLES,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_STYLES,
  RAG_DOT_STYLES,
  RAG_LABELS,
  RAID_TYPE_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const workspaceId = auth.activeWorkspace.id;

  const [
    projectsRaw,
    allTasksCount,
    upcomingMilestonesRaw,
    myTasksRaw,
    highRaidRaw,
    pendingTimesheetCount,
    membersRaw,
    profilesRaw,
    allocationsRaw,
    ppmOverview,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { workspaceId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        tasks: { select: { type: true, status: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.wbsTask.count({
      where: { project: { workspaceId }, type: { not: "PHASE" } },
    }),
    prisma.wbsTask.findMany({
      where: {
        project: { workspaceId },
        type: "MILESTONE",
        status: { not: "DONE" },
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { endDate: "asc" },
      take: 6,
    }),
    prisma.wbsTask.findMany({
      where: {
        project: { workspaceId },
        assigneeId: auth.user.id,
        type: { not: "PHASE" },
        status: { not: "DONE" },
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { endDate: "asc" },
      take: 6,
    }),
    prisma.raidItem.findMany({
      where: {
        project: { workspaceId },
        status: { in: ["OPEN", "IN_PROGRESS"] },
        severity: { in: ["HIGH", "CRITICAL"] },
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ severity: "desc" }, { dueDate: "asc" }],
      take: 6,
    }),
    auth.permissions.canApproveTimesheet
      ? prisma.timesheetProjectApproval.count({
          where: {
            status: "SUBMITTED",
            timesheet: { workspaceId, userId: { not: auth.user.id } },
            ...(!auth.permissions.canManagePortfolio ? { project: { ownerId: auth.user.id } } : {}),
          },
        })
      : Promise.resolve(0),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    }),
    prisma.resourceProfile.findMany({
      where: { workspaceId },
      include: {
        department: { select: { id: true, name: true, code: true } },
        jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
      },
    }),
    prisma.resourceAllocation.findMany({
      where: {
        workspaceId,
        project: { status: { in: ["PLANNING", "ACTIVE"] } },
      },
      include: {
        project: { select: { id: true, code: true, name: true, status: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    }),
    loadWorkspacePpmOverview(workspaceId),
  ]);

  const projects = projectsRaw.map(serializeProject);
  const activeProjects = projects.filter((p) => p.status === "ACTIVE");
  const avgProgress =
    projects.length > 0
      ? Math.round(projects.reduce((acc, p) => acc + p.progress, 0) / projects.length)
      : 0;
  const upcomingMilestones = upcomingMilestonesRaw.map(serializeWbsTask);
  const myTasks = myTasksRaw.map(serializeWbsTask);
  const highRaidItems = highRaidRaw.map(serializeRaidItem);

  const profileMap = new Map(profilesRaw.map((p) => [p.userId, p]));
  const resourceProfiles = membersRaw.map((m) =>
    serializeResourceProfile(
      { workspaceId: m.workspaceId, userId: m.userId, user: m.user },
      profileMap.get(m.userId) ?? null
    )
  );
  const currentWeekHeatmap = computeCapacityHeatmap(
    resourceProfiles,
    allocationsRaw.map(serializeAllocation),
    buildWeekBuckets(new Date(), 1)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">
            {auth.activeWorkspace.name} · 工作台
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            实时汇总当前工作空间的项目健康度、整体进度、资源负载与待审批工时
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            href="/governance"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
          >
            <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
            治理与审计
          </Link>
          <Link
            href="/projects"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--primary-foreground)] shadow-sm transition-opacity hover:opacity-90"
          >
            进入项目管理
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="orbit-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card interactive>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">进行中项目</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                {activeProjects.length}
                <span className="ml-1.5 text-xs font-normal text-[var(--muted-foreground)]">
                  / 共 {projects.length}
                </span>
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--primary)]">
              <FolderKanban className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card interactive>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">WBS 任务总数</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">{allTasksCount}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <ListTodo className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card interactive>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">平均完成率</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">{avgProgress}%</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card interactive>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">待达成里程碑</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                {upcomingMilestones.length}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Diamond className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Resource, Timesheet & PPM Snapshot */}
      <div className="orbit-stagger grid gap-4 md:grid-cols-3">
        <Link
          href="/resources"
          className="surface-interactive group flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] backdrop-blur-sm hover:border-[var(--primary)]/30"
        >
          <div className="flex items-center gap-3.5">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105",
                currentWeekHeatmap.summary.overloadedResourceCount > 0
                  ? "bg-rose-50 text-rose-600"
                  : "bg-[var(--secondary)] text-[var(--primary)]"
              )}
            >
              <Gauge className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)]">
                本周资源池负载
              </div>
              <div className="mt-0.5 text-xs text-[var(--muted-foreground)] tabular-nums">
                平均负载率 {currentWeekHeatmap.summary.avgUtilizationPct}% ·{" "}
                {currentWeekHeatmap.summary.overloadedResourceCount > 0 ? (
                  <span className="font-medium text-rose-600">
                    {currentWeekHeatmap.summary.overloadedResourceCount} 人超载预警
                  </span>
                ) : (
                  <span>全员产能处于合理范围</span>
                )}
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[var(--muted-foreground)] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[var(--primary)]" />
        </Link>

        <Link
          href="/timesheets"
          className="surface-interactive group flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] backdrop-blur-sm hover:border-[var(--primary)]/30"
        >
          <div className="flex items-center gap-3.5">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105",
                pendingTimesheetCount > 0
                  ? "bg-amber-50 text-amber-600"
                  : "bg-emerald-50 text-emerald-600"
              )}
            >
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)]">
                {auth.permissions.canApproveTimesheet ? "工时填报与审批队列" : "我的本周工时填报"}
              </div>
              <div className="mt-0.5 text-xs text-[var(--muted-foreground)] tabular-nums">
                {auth.permissions.canApproveTimesheet ? (
                  pendingTimesheetCount > 0 ? (
                    <span className="font-medium text-amber-700">
                      {pendingTimesheetCount} 份周工时单待审批
                    </span>
                  ) : (
                    <span>暂无待审批工时单</span>
                  )
                ) : (
                  <span>按自然周录入项目与任务工时并提交审核</span>
                )}
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[var(--muted-foreground)] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[var(--primary)]" />
        </Link>

        <Link
          href="/portfolios"
          className="surface-interactive group flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] backdrop-blur-sm hover:border-[var(--primary)]/30"
        >
          <div className="flex items-center gap-3.5">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105",
                ppmOverview.summary.overallHealth === "CRITICAL"
                  ? "bg-rose-50 text-rose-600"
                  : ppmOverview.summary.overallHealth === "WATCH"
                    ? "bg-amber-50 text-amber-600"
                    : "bg-[var(--secondary)] text-[var(--primary)]"
              )}
            >
              <PieChart className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)]">
                项目组合与 EVM 概览
              </div>
              <div className="mt-0.5 text-xs tabular-nums text-[var(--muted-foreground)]">
                CPI {ppmOverview.summary.overallCpi.toFixed(2)} · SPI{" "}
                {ppmOverview.summary.overallSpi.toFixed(2)} ·{" "}
                {ppmOverview.summary.pendingDemandCount > 0 ? (
                  <span className="font-medium text-amber-700">
                    {ppmOverview.summary.pendingDemandCount} 项待评审需求
                  </span>
                ) : (
                  <span>{ppmOverview.summary.portfolioCount} 个活跃组合</span>
                )}
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[var(--muted-foreground)] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[var(--primary)]" />
        </Link>
      </div>

      {/* Active Projects Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">项目进度总览</CardTitle>
            <CardDescription>点击任一项目进入 WBS 树表、看板、甘特图与治理台账</CardDescription>
          </div>
          <Link href="/projects" className="text-xs font-medium text-[var(--primary)] hover:underline">
            查看全部
          </Link>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {projects.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--muted-foreground)]">
              当前空间暂无项目，前往「项目管理」创建第一个项目。
            </div>
          ) : (
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-y border-[var(--border)] bg-slate-50/70 text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-6 py-2.5 font-medium">项目</th>
                  <th className="px-4 py-2.5 font-medium">状态</th>
                  <th className="px-4 py-2.5 font-medium">健康度</th>
                  <th className="px-4 py-2.5 font-medium">负责人</th>
                  <th className="px-4 py-2.5 font-medium">整体进度</th>
                  <th className="px-6 py-2.5 text-right font-medium">完成任务</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {projects.map((project) => (
                  <tr key={project.id} className="transition-colors hover:bg-slate-50/80">
                    <td className="px-6 py-3.5">
                      <Link
                        href={`/projects/${project.id}`}
                        className="font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                      >
                        {project.name}
                      </Link>
                      <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                        {project.code}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium",
                          PROJECT_STATUS_STYLES[project.status]
                        )}
                      >
                        {PROJECT_STATUS_LABELS[project.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--foreground)]">
                        <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[project.ragStatus])} />
                        {RAG_LABELS[project.ragStatus]}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[var(--muted-foreground)]">
                      {project.owner?.name ?? "未指派"}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <Progress value={project.progress} className="w-24" />
                        <span className="w-9 text-xs font-medium tabular-nums text-[var(--foreground)]">
                          {project.progress}%
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-right text-xs tabular-nums text-[var(--muted-foreground)]">
                      {project.doneTaskCount} / {project.taskCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* High Priority RAID Warning Panel */}
      {highRaidItems.length > 0 ? (
        <Card className="border-rose-200/80 bg-rose-50/20">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              <CardTitle className="text-base text-rose-900">
                高优风险与问题预警（{highRaidItems.length}）
              </CardTitle>
            </div>
            <CardDescription>跨项目聚合待处理或跟进中的高/严重等级 RAID 记录</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5 md:grid-cols-2">
            {highRaidItems.map((item) => (
              <Link
                key={item.id}
                href={`/projects/${item.projectId}`}
                className="flex items-start justify-between gap-3 rounded-lg border border-rose-200/70 bg-white px-3.5 py-2.5 transition-colors hover:bg-rose-50/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                    <span className="font-mono font-medium text-rose-700">{item.code}</span>
                    <span>·</span>
                    <span>{RAID_TYPE_LABELS[item.type]}</span>
                    <span>·</span>
                    <span className="truncate">{item.project?.name}</span>
                  </div>
                  <div className="mt-1 truncate text-sm font-medium text-[var(--foreground)]">
                    {item.title}
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                    IMPACT_STYLES[item.severity]
                  )}
                >
                  {IMPACT_LABELS[item.severity]}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Milestones & My Tasks */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">近期关键里程碑</CardTitle>
            <CardDescription>按计划日期升序排列的未完成里程碑</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {upcomingMilestones.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                暂无待达成里程碑
              </div>
            ) : (
              upcomingMilestones.map((ms) => (
                <Link
                  key={ms.id}
                  href={`/projects/${ms.projectId}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] px-3.5 py-2.5 transition-colors hover:bg-[var(--muted)]/60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Diamond className="h-4 w-4 shrink-0 fill-amber-100 text-amber-600" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[var(--foreground)]">
                        {ms.title}
                      </div>
                      <div className="truncate text-xs text-[var(--muted-foreground)]">
                        {ms.project?.name} · {ms.wbsCode}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-[var(--muted-foreground)]">
                    {ms.endDate ? format(new Date(ms.endDate), "M月d日", { locale: zhCN }) : "待排期"}
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">指派给我的任务</CardTitle>
              <CardDescription>当前空间内待完成的个人责任任务</CardDescription>
            </div>
            <Link href="/my-tasks" className="text-xs font-medium text-[var(--primary)] hover:underline">
              全部任务
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {myTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 py-8 text-xs text-[var(--muted-foreground)]">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                当前没有待处理的指派任务
              </div>
            ) : (
              myTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/projects/${task.projectId}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] px-3.5 py-2.5 transition-colors hover:bg-[var(--muted)]/60"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--foreground)]">
                      {task.title}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--muted-foreground)]">
                      {task.project?.code} · {task.wbsCode} · 进度 {task.progress}%
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      TASK_STATUS_STYLES[task.status]
                    )}
                  >
                    {TASK_STATUS_LABELS[task.status]}
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
