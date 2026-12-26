"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Download,
  FileCheck2,
  FileText,
  GanttChartSquare,
  KanbanSquare,
  ListTree,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  ShieldAlert,
  Trash2,
  Wallet,
} from "lucide-react";
import type { BaselineComparisonResult } from "@/lib/baseline";
import {
  PROJECT_STATUS_LABELS,
  RAG_DOT_STYLES,
  RAG_LABELS,
  type CrossProjectRiskDTO,
  type ProjectDTO,
  type ProjectStatus,
  type RagStatus,
  type TaskEffortSummaryDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { AnimatedTabs } from "@/components/ui/animated-tabs";

export type WorkspaceTab =
  | "wbs"
  | "kanban"
  | "gantt"
  | "raid"
  | "deliverables"
  | "reports"
  | "finance";

interface ProjectWorkspaceHeaderProps {
  project: ProjectDTO;
  taskCount: number;
  dependencyCount: number;
  effortSummary: TaskEffortSummaryDTO;
  baselineComparison: BaselineComparisonResult | null;
  actionableCrossRisks: CrossProjectRiskDTO[];
  openRaidCount: number;
  deliverablesCount: number;
  reportsCount: number;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  canEditTask: boolean;
  canEditProject: boolean;
  canManagePortfolio: boolean;
  canDeleteProject: boolean;
  enforceDemandIntake: boolean;
  isPersonal: boolean;
  feedback: { type: "ok" | "err"; text: string } | null;
  lastSplitProject: { id: string; code: string; name: string } | null;
  onClearFeedback: () => void;
  onUpdateProject: (payload: Record<string, unknown>) => void;
  onOpenEditDrawer: () => void;
  onOpenCreateTask: () => void;
  onDeleteProject: () => void;
}

export function ProjectWorkspaceHeader({
  project,
  taskCount,
  dependencyCount,
  effortSummary,
  baselineComparison,
  actionableCrossRisks,
  openRaidCount,
  deliverablesCount,
  reportsCount,
  activeTab,
  onTabChange,
  canEditTask,
  canEditProject,
  canManagePortfolio,
  canDeleteProject,
  enforceDemandIntake,
  isPersonal,
  lastSplitProject,
  onClearFeedback,
  onUpdateProject,
  onOpenEditDrawer,
  onOpenCreateTask,
  onDeleteProject,
}: ProjectWorkspaceHeaderProps) {
  return (
    <>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <Link
              href="/projects"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回项目列表
            </Link>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-md bg-[var(--muted)] px-2 py-0.5 font-mono text-xs text-[var(--muted-foreground)]">
                {project.code}
              </span>
              {project.portfolio || project.program ? (
                <Link
                  href="/portfolios"
                  className="inline-flex items-center rounded-md border border-[var(--primary)]/25 bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--secondary-foreground)] hover:bg-[var(--secondary)]"
                >
                  {project.portfolio?.name ?? "未归属组合"}
                  {project.program ? ` / ${project.program.name}` : ""}
                </Link>
              ) : null}
              <h1 className="text-xl font-bold tracking-tight text-[var(--foreground)] sm:text-2xl">
                {project.name}
              </h1>
            </div>

            {project.description ? (
              <p className="max-w-3xl text-sm text-[var(--muted-foreground)]">
                {project.description}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-1 text-xs text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Calendar className="h-3.5 w-3.5" />
                {project.startDate ? format(new Date(project.startDate), "yyyy-MM-dd") : "未设开始"}{" "}
                ~ {project.endDate ? format(new Date(project.endDate), "yyyy-MM-dd") : "未设结束"}
              </span>
              <span className="whitespace-nowrap">负责人：{project.owner?.name ?? "未指派"}</span>
              <span className="whitespace-nowrap">节点数：{taskCount}</span>
              <span className="whitespace-nowrap">依赖数：{dependencyCount}</span>
              {effortSummary.totalEstimatedHours > 0 || effortSummary.totalLoggedHours > 0 ? (
                <Link
                  href="/timesheets"
                  className={cn(
                    "whitespace-nowrap tabular-nums hover:underline",
                    effortSummary.totalEstimatedHours > 0 &&
                      effortSummary.totalLoggedHours > effortSummary.totalEstimatedHours
                      ? "font-medium text-[var(--status-danger)]"
                      : "text-[var(--muted-foreground)]"
                  )}
                >
                  工时：实 {effortSummary.totalLoggedHours}h / 计{" "}
                  {effortSummary.totalEstimatedHours}h
                </Link>
              ) : null}
              {baselineComparison && baselineComparison.summary.delayedCount > 0 ? (
                <span className="whitespace-nowrap rounded bg-[var(--status-danger-bg)] px-1.5 py-0.5 font-medium text-[var(--status-danger)]">
                  基线延期 {baselineComparison.summary.delayedCount} 项（最大 +
                  {baselineComparison.summary.maxDelayDays}天）
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canEditProject ? (
              <>
                <Select
                  aria-label="项目状态"
                  value={project.status}
                  onChange={(e) =>
                    onUpdateProject({ status: e.target.value as ProjectStatus })
                  }
                  className="h-9 w-28 text-xs"
                >
                  {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[])
                    .filter((s) => {
                      if (
                        s === "CANCELLED" &&
                        !isPersonal &&
                        !canManagePortfolio &&
                        project.status !== "CANCELLED"
                      )
                        return false;
                      if (
                        s === "ACTIVE" &&
                        !isPersonal &&
                        enforceDemandIntake &&
                        !canManagePortfolio &&
                        project.status !== "ACTIVE" &&
                        !project.sourceDemandId
                      )
                        return false;
                      if (
                        s === "PLANNING" &&
                        !isPersonal &&
                        !canManagePortfolio &&
                        project.status !== "PLANNING"
                      )
                        return false;
                      return true;
                    })
                    .map((s) => (
                      <option key={s} value={s}>
                        {PROJECT_STATUS_LABELS[s]}
                      </option>
                    ))}
                </Select>
                <Select
                  aria-label="项目健康度"
                  value={project.ragStatus}
                  onChange={(e) => onUpdateProject({ ragStatus: e.target.value as RagStatus })}
                  className="h-9 w-28 text-xs"
                >
                  {(Object.keys(RAG_LABELS) as RagStatus[]).map((r) => (
                    <option key={r} value={r}>
                      健康度：{RAG_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1 text-xs">
                <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[project.ragStatus])} />
                {RAG_LABELS[project.ragStatus]}
              </span>
            )}

            {canEditProject ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={onOpenEditDrawer}
              >
                <Pencil className="h-3.5 w-3.5" />
                编辑属性
              </Button>
            ) : null}

            {canEditTask ? (
              <Button type="button" size="sm" className="h-9" onClick={onOpenCreateTask}>
                <Plus className="h-4 w-4" />
                新建阶段 / 任务
              </Button>
            ) : null}

            <a
              href={`/api/v1/exports?dataset=project-pack&format=xls&projectId=${project.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
              title="导出项目四合一 Excel（WBS/RAID/交付物与周报/财务）"
            >
              <Download className="h-3.5 w-3.5" />
              导出 Excel
            </a>

            {canDeleteProject ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                onClick={onDeleteProject}
                title="删除项目"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-1 items-center gap-3">
            <span className="shrink-0 text-xs font-medium text-[var(--muted-foreground)]">
              整体加权进度
            </span>
            <Progress value={project.progress} className="max-w-xs flex-1" />
            <span className="text-sm font-bold tabular-nums text-[var(--foreground)]">
              {project.progress}%
            </span>
          </div>

          <AnimatedTabs<WorkspaceTab>
            variant="pill"
            ariaLabel="项目视图切换"
            value={activeTab}
            onChange={onTabChange}
            items={[
              { value: "wbs", label: "WBS 树表", icon: ListTree },
              { value: "kanban", label: "看板视图", icon: KanbanSquare },
              { value: "gantt", label: "甘特图", icon: GanttChartSquare },
              {
                value: "raid",
                label: "RAID 台账",
                icon: ShieldAlert,
                badge: openRaidCount,
                badgeTone: "danger",
              },
              { value: "deliverables", label: "交付物", icon: FileCheck2, badge: deliverablesCount },
              { value: "reports", label: "周报", icon: FileText, badge: reportsCount },
              { value: "finance", label: "财务与 EVM", icon: Wallet },
            ]}
          />
        </div>
      </div>

      {lastSplitProject ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-xs text-[var(--status-success)]">
          <div className="flex flex-wrap items-center gap-2">
            <span>已拆分生成独立项目</span>
            <Link
              href={`/projects/${lastSplitProject.id}`}
              className="font-semibold underline underline-offset-2"
            >
              前往新项目 {lastSplitProject.code} →
            </Link>
          </div>
          <button
            type="button"
            className="text-[11px] font-medium opacity-75 hover:opacity-100"
            onClick={onClearFeedback}
          >
            关闭
          </button>
        </div>
      ) : null}

      {project.status === "ON_HOLD" ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" />
            <div>
              <div className="font-semibold">项目当前已暂停（ON_HOLD）</div>
              <p className="mt-0.5 text-[11px] text-[var(--status-warning)]">
                {project.pausedAt ? `暂停时间：${project.pausedAt.slice(0, 10)}。` : ""}
                暂停期间冻结 PV 计提与工时填报；恢复为进行中时可一键批量顺延未完成任务排期。
              </p>
            </div>
          </div>
          {canEditProject ? (
            <Button
              type="button"
              size="sm"
              className="shrink-0 bg-[var(--status-warning)] text-[var(--primary-foreground)] hover:bg-[var(--status-warning)]"
              onClick={() => onUpdateProject({ status: "ACTIVE" })}
            >
              <PlayCircle className="h-3.5 w-3.5" />
              恢复并顺延排期
            </Button>
          ) : null}
        </div>
      ) : null}

      {actionableCrossRisks.length > 0 ? (
        <div className="space-y-1.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
            <span>检测到 {actionableCrossRisks.length} 项跨项目上游里程碑风险</span>
          </div>
          <ul className="space-y-1 pl-6 text-[11px] text-[var(--status-danger)]">
            {actionableCrossRisks.map((risk) => (
              <li key={risk.dependencyId} className="list-disc">
                <span className="font-medium">
                  {risk.severity === "BLOCKED" ? "【阻塞】" : "【预警】"}
                </span>
                本项任务{" "}
                <span className="font-mono font-semibold">{risk.successorWbsCode}</span>{" "}
                {risk.successorTitle} 依赖{" "}
                <Link
                  href={`/projects/${risk.predecessorTask.projectId}`}
                  className="font-mono font-semibold underline underline-offset-2 hover:text-[var(--status-danger)]"
                >
                  [{risk.predecessorTask.project.code}]
                </Link>{" "}
                {risk.predecessorTask.wbsCode} {risk.predecessorTask.title}：{risk.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
