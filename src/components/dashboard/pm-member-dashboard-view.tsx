"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, ArrowRight, Clock, Diamond, FolderKanban, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";
import { computeUtcOverdueDays, formatUtcMonthDayLocalized } from "@/lib/date-key";
import {
  IMPACT_STYLES, PROJECT_STATUS_STYLES, RAG_DOT_STYLES, TASK_STATUS_STYLES,
} from "@/types/domain";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import type { DashboardViewProps } from "@/components/dashboard/dashboard-types";

interface PmMemberProps extends DashboardViewProps {
  perspective: "pm" | "member";
}

function useMine(props: DashboardViewProps) {
  const mine = React.useMemo(() => new Set(props.myProjectIds), [props.myProjectIds]);
  const myProjects = React.useMemo(
    () => props.projects.filter((p) => mine.has(p.id)),
    [props.projects, mine]
  );
  return { mine, myProjects };
}

export function PmMemberDashboardView(props: PmMemberProps) {
  return props.perspective === "pm" ? <PmView {...props} /> : <MemberView {...props} />;
}

function PmView(props: PmMemberProps) {
  const { mine, myProjects } = useMine(props);
  const t = useTranslations("dashboard");
  const tDomain = useTranslations("domain");
  const locale = useLocale();
  const myMilestones = props.upcomingMilestones.filter((m) => mine.has(m.projectId));
  const myRaid = props.highRaidItems.filter((r) => mine.has(r.projectId));
  const activeMine = myProjects.filter((p) => p.status === "ACTIVE").length;

  return (
    <div className="space-y-[var(--density-gap)]">
      <div className="orbit-stagger grid gap-[var(--density-gap)] sm:grid-cols-3">
        <Card interactive className="p-[var(--density-pad)]">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--muted-foreground)]">
            我负责 / 参与的项目
            <FolderKanban className="h-4 w-4 text-[var(--primary)]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-[26px] font-bold leading-none text-[var(--foreground)]">{myProjects.length}</span>
            <span className="font-mono text-xs text-[var(--subtle-foreground)]">进行中 {activeMine}</span>
          </div>
          <Link href="/projects" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline">
            进入项目管理 <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>
        <Card interactive className="p-[var(--density-pad)]">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--muted-foreground)]">
            {props.canApproveTimesheet ? t("pulseTimesheetApprovalTitle") : t("pulseMyTimesheetTitle")}
            <Clock className="h-4 w-4 text-[var(--status-warning)]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={cn("font-mono text-[26px] font-bold leading-none", props.pendingTimesheetCount > 0 ? "text-[var(--status-warning)]" : "text-[var(--foreground)]")}>
              {props.pendingTimesheetCount}
            </span>
            <span className="text-xs text-[var(--subtle-foreground)]">份待批周工时单</span>
          </div>
          <Link href="/timesheets" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline">
            工时填报与审批 <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>
        <Card interactive className="p-[var(--density-pad)]">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--muted-foreground)]">
            我项目的近期里程碑
            <Diamond className="h-4 w-4 text-[var(--status-warning)]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-[26px] font-bold leading-none text-[var(--foreground)]">{myMilestones.length}</span>
            <span className="text-xs text-[var(--subtle-foreground)]">个待达成节点</span>
          </div>
          <div className="mt-3 text-xs text-[var(--subtle-foreground)]">按计划日期升序排列</div>
        </Card>
      </div>

      <div className="grid gap-[var(--density-gap)] lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-7">
          <CardHeader className="p-[var(--density-pad)] pb-3">
            <CardTitle>我的项目交付进度</CardTitle>
            <CardDescription>仅展示本人负责或作为项目成员参与的项目</CardDescription>
          </CardHeader>
          {myProjects.length === 0 ? (
            <div className="p-5 pt-2">
              <EmptyState compact title="尚未负责或参与项目" description="联系 PMO 或管理员将您加入项目成员后即可在此查看交付进度。" />
            </div>
          ) : (
            <div className="space-y-2 p-[var(--density-pad)] pt-0">
              {myProjects.map((project) => (
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className="block rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3.5 py-2.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-[var(--foreground)]">{project.name}</span>
                    <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", PROJECT_STATUS_STYLES[project.status])}>
                      {tDomain(`projectStatus.${project.status}`)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <Progress value={project.progress} className="flex-1" />
                    <span className="w-9 font-mono text-xs text-[var(--foreground)]">{project.progress}%</span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                      <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[project.ragStatus])} />
                      {tDomain(`rag.${project.ragStatus}`)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--subtle-foreground)]">
                    <span>{project.code} · {project.taskCount > 0 ? `${project.doneTaskCount}/${project.taskCount} 任务完成` : "暂无任务"}</span>
                    <span>{project.owner?.name ?? t("unassigned")}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-[var(--density-gap)] lg:col-span-5">
          <Card className="p-[var(--density-pad)]">
            <CardHeader className="p-0 pb-3">
              <CardTitle>{t("milestonesTitle")}</CardTitle>
              <CardDescription>我负责 / 参与项目的即将到期与逾期未达成里程碑</CardDescription>
            </CardHeader>
            {myMilestones.length === 0 ? (
              <EmptyState compact title="我的项目暂无待达成里程碑" />
            ) : (
              <div className="space-y-2">
                {myMilestones.slice(0, 5).map((ms) => {
                  const overdueDays = ms.status !== "DONE" ? computeUtcOverdueDays(ms.endDate, props.todayUtcKey) : 0;
                  return (
                    <Link
                      key={ms.id}
                      href={`/projects/${ms.projectId}?taskId=${ms.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium text-[var(--foreground)]">{ms.title}</div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--subtle-foreground)]">
                          {ms.project?.name} · {ms.wbsCode}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {overdueDays > 0 ? (
                          <span className="rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]">
                            已逾期 {overdueDays} 天
                          </span>
                        ) : null}
                        <span className="font-mono text-xs text-[var(--muted-foreground)]">
                          {ms.endDate ? formatUtcMonthDayLocalized(ms.endDate, locale, "short") : t("tbd")}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-[var(--density-pad)]">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[var(--status-danger)]" />
              <CardTitle>我的项目高优 RAID</CardTitle>
            </div>
            {myRaid.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-3 text-xs text-[var(--muted-foreground)]">
                我的项目暂无高风险或严重等级 RAID
              </p>
            ) : (
              <div className="space-y-2">
                {myRaid.slice(0, 4).map((item) => (
                  <Link
                    key={item.id}
                    href={`/projects/${item.projectId}?tab=raid`}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2 transition-colors hover:border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-[var(--foreground)]">{item.title}</div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--subtle-foreground)]">
                        {item.code} · {item.project?.name}
                      </div>
                    </div>
                    <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", IMPACT_STYLES[item.severity])}>
                      {tDomain(`impactLevels.${item.severity}`)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function MemberView(props: PmMemberProps) {
  const { myProjects } = useMine(props);
  const t = useTranslations("dashboard");
  const tDomain = useTranslations("domain");
  const locale = useLocale();

  return (
    <div className="grid gap-[var(--density-gap)] lg:grid-cols-12">
      <Card className="p-[var(--density-pad)] lg:col-span-7">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <CardTitle>{t("myTasksTitle")}</CardTitle>
            <CardDescription className="mt-1">{t("myTasksDesc")}</CardDescription>
          </div>
          <Link href="/my-tasks" className="shrink-0 text-xs font-medium text-[var(--primary)] hover:underline">
            {t("allTasks")}
          </Link>
        </div>
        {props.myTasks.length === 0 ? (
          <EmptyState compact title={t("emptyMyTasksTitle")} />
        ) : (
          <div className="space-y-2">
            {props.myTasks.map((task) => (
              <Link
                key={task.id}
                href={`/projects/${task.projectId}?taskId=${task.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3.5 py-2.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-[var(--foreground)]">{task.title}</div>
                  <div className="mt-0.5 truncate font-mono text-xs text-[var(--subtle-foreground)]">
                    {task.project?.code} · {task.wbsCode} · {t("taskProgress", { progress: task.progress })}
                    {task.endDate ? ` · ${formatUtcMonthDayLocalized(task.endDate, locale, "short")}` : ""}
                  </div>
                </div>
                <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", TASK_STATUS_STYLES[task.status])}>
                  {tDomain(`taskStatus.${task.status}`)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <div className="space-y-[var(--density-gap)] lg:col-span-5">
        <Card interactive className="p-[var(--density-pad)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--primary)]" />
              <CardTitle>本周工时填报</CardTitle>
            </div>
            <Link href="/timesheets" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline">
              去填报 <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <p className="mt-2 text-xs text-[var(--muted-foreground)]">{t("pulseTimesheetHint")}</p>
          {props.canApproveTimesheet && props.pendingTimesheetCount > 0 ? (
            <p className="mt-2 font-mono text-xs font-medium text-[var(--status-warning)]">
              {t("pulsePendingTimesheets", { count: props.pendingTimesheetCount })}
            </p>
          ) : null}
        </Card>

        <Card className="p-[var(--density-pad)]">
          <div className="mb-3 flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-[var(--primary)]" />
            <CardTitle>我参与的项目 ({myProjects.length})</CardTitle>
          </div>
          {myProjects.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-3 text-xs text-[var(--muted-foreground)]">
              暂未加入任何项目，联系项目经理将您加入项目成员。
            </p>
          ) : (
            <div className="space-y-2">
              {myProjects.slice(0, 6).map((project) => (
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 px-3 py-2 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/75"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-[var(--foreground)]">{project.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-[var(--subtle-foreground)]">
                      {project.code} · {t("taskProgress", { progress: project.progress })}
                    </div>
                  </div>
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", RAG_DOT_STYLES[project.ragStatus])} />
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
