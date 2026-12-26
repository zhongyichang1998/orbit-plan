"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Pencil,
  Rocket,
  Send,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import { computeDemandRoiPct } from "@/lib/ppm";
import {
  DEMAND_STATUS_LABELS,
  DEMAND_STATUS_STYLES,
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  type DemandAction,
  type DemandRequestDTO,
  type DemandStatus,
  type JobRoleDTO,
  type RoleCapacityForecastDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { fmtWan } from "@/components/ppm/ppm-formatters";

export type DemandFilter = "ALL" | DemandStatus;

interface DemandIntakeTabProps {
  demands: DemandRequestDTO[];
  demandFilter: DemandFilter;
  onDemandFilterChange: (filter: DemandFilter) => void;
  currentUserId: string;
  canManagePortfolio: boolean;
  roleById: Map<string, JobRoleDTO>;
  forecastByRoleId: Map<string, RoleCapacityForecastDTO>;
  busyDemandId: string | null;
  onEditDemand: (demand: DemandRequestDTO) => void;
  onCalibrateDemand: (demand: DemandRequestDTO) => void;
  onDemandAction: (demand: DemandRequestDTO, action: DemandAction) => void;
  onRejectDemand: (demand: DemandRequestDTO) => void;
  onConvertDemand: (demand: DemandRequestDTO) => void;
}

const FILTER_OPTIONS: readonly DemandFilter[] = [
  "ALL",
  "DRAFT",
  "SUBMITTED",
  "REVIEWING",
  "APPROVED",
  "REJECTED",
  "CONVERTED",
];

export function DemandIntakeTab({
  demands,
  demandFilter,
  onDemandFilterChange,
  currentUserId,
  canManagePortfolio,
  roleById,
  forecastByRoleId,
  busyDemandId,
  onEditDemand,
  onCalibrateDemand,
  onDemandAction,
  onRejectDemand,
  onConvertDemand,
}: DemandIntakeTabProps) {
  const filteredDemands = React.useMemo(() => {
    if (demandFilter === "ALL") return demands;
    return demands.filter((d) => d.status === demandFilter);
  }, [demands, demandFilter]);

  return (
    <div key="demands" className="orbit-panel-in space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="需求状态筛选"
          className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--muted)] p-[3px]"
        >
          {FILTER_OPTIONS.map((st) => {
            const active = demandFilter === st;
            return (
              <button
                key={st}
                type="button"
                aria-pressed={active}
                onClick={() => onDemandFilterChange(st)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-all",
                  active
                    ? "bg-[var(--pill-active-bg)] font-semibold text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                {st === "ALL" ? `全部 (${demands.length})` : DEMAND_STATUS_LABELS[st]}
              </button>
            );
          })}
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)]/60 text-[var(--subtle-foreground)]">
              <tr>
                <th className="min-w-[260px] px-4 py-3 font-medium">需求 / 归属组合</th>
                <th className="w-28 whitespace-nowrap px-3 py-3 text-right font-medium">
                  预算 / 收益
                </th>
                <th className="w-16 whitespace-nowrap px-2 py-3 text-right font-medium">ROI</th>
                <th className="w-40 whitespace-nowrap px-3 py-3 font-medium">
                  四维评分 (战/价/急/险)
                </th>
                <th className="w-32 whitespace-nowrap px-3 py-3 font-medium">加权得分</th>
                <th className="w-20 whitespace-nowrap px-3 py-3 font-medium">状态</th>
                <th className="min-w-[240px] whitespace-nowrap px-4 py-3 text-right font-medium">
                  操作
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredDemands.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6">
                    <EmptyState compact title="当前筛选下暂无立项需求" />
                  </td>
                </tr>
              ) : (
                filteredDemands.map((dm) => {
                  const roi = computeDemandRoiPct(dm.estimatedBudget, dm.expectedBenefit);
                  const isRequester = dm.requesterId === currentUserId;
                  const hasCalibrated = dm.reviewerWeightedScore != null;
                  return (
                    <tr
                      key={dm.id}
                      className="h-[var(--density-row-h)] transition-colors hover:bg-[var(--muted)]/45"
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-[var(--secondary-foreground)]">
                            {dm.code}
                          </span>
                          <span className="text-[13px] font-medium text-[var(--foreground)]">
                            {dm.title}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0.5 text-[10px]",
                              PRIORITY_STYLES[dm.priority]
                            )}
                          >
                            {PRIORITY_LABELS[dm.priority]}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                          {dm.portfolio?.name ?? "未指定组合"}
                          {dm.program ? ` / ${dm.program.name}` : ""} · 发起：
                          {dm.requester?.name ?? "—"}
                        </div>
                        {dm.roleEstimates && dm.roleEstimates.length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {dm.roleEstimates.map((est) => {
                              const role = roleById.get(est.jobRoleId);
                              const fc = forecastByRoleId.get(est.jobRoleId);
                              const isShort = fc ? est.personMonths > fc.surplusPersonMonths : false;
                              return (
                                <span
                                  key={est.jobRoleId}
                                  title={
                                    fc
                                      ? `未来12周可用余量 ${fc.surplusPersonMonths} 人月（供给 ${fc.totalSupplyHours}h）`
                                      : undefined
                                  }
                                  className={cn(
                                    "rounded border px-1.5 py-0.5 font-mono text-[10px]",
                                    isShort
                                      ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] font-medium text-[var(--status-danger)]"
                                      : "border-[var(--border)] bg-[var(--muted)]/60 text-[var(--muted-foreground)]"
                                  )}
                                >
                                  {role?.name ?? "岗位"} {est.personMonths}人月
                                  {fc ? ` / 余${fc.surplusPersonMonths}` : ""}
                                  {isShort ? " 缺口" : ""}
                                </span>
                              );
                            })}
                          </div>
                        ) : null}
                        {dm.reviewNotes ? (
                          <div className="mt-1 rounded-md bg-[var(--muted)]/60 px-2 py-1 text-[11px] text-[var(--muted-foreground)]">
                            评审意见：{dm.reviewNotes}
                          </div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono">
                        <div className="font-medium text-[var(--foreground)]">
                          {fmtWan(dm.estimatedBudget)}
                        </div>
                        <div className="text-[11px] text-[var(--status-success)]">
                          +{fmtWan(dm.expectedBenefit)}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-right font-mono font-semibold">
                        {roi === null ? (
                          <span className="text-[var(--subtle-foreground)]">—</span>
                        ) : (
                          <span
                            className={
                              roi >= 0
                                ? "text-[var(--status-success)]"
                                : "text-[var(--status-danger)]"
                            }
                          >
                            {roi >= 0 ? `+${roi}%` : `${roi}%`}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">
                        <div>
                          自评 {dm.strategicScore}/{dm.valueScore}/{dm.urgencyScore}/{dm.riskScore}
                        </div>
                        {hasCalibrated ? (
                          <div className="mt-0.5 text-[10px] font-semibold text-[var(--primary)]">
                            评审 {dm.reviewerStrategicScore}/{dm.reviewerValueScore}/
                            {dm.reviewerUrgencyScore}/{dm.reviewerRiskScore}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <Progress value={dm.weightedScore} className="w-14" />
                          <span className="font-mono font-semibold text-[var(--foreground)]">
                            {dm.weightedScore}
                          </span>
                        </div>
                        {hasCalibrated ? (
                          <div className="mt-0.5 text-[10px] text-[var(--primary)]">
                            PMO 校准生效
                          </div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                            DEMAND_STATUS_STYLES[dm.status]
                          )}
                        >
                          {DEMAND_STATUS_LABELS[dm.status]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {(dm.status === "DRAFT" || dm.status === "REJECTED") &&
                          (isRequester || canManagePortfolio) ? (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                onClick={() => onEditDemand(dm)}
                              >
                                <Pencil className="h-3 w-3" />
                                编辑
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                disabled={busyDemandId === dm.id}
                                onClick={() => onDemandAction(dm, "SUBMIT")}
                              >
                                <Send className="h-3 w-3" />
                                提交
                              </Button>
                            </>
                          ) : null}
                          {dm.status === "SUBMITTED" && canManagePortfolio ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              disabled={busyDemandId === dm.id}
                              onClick={() => onDemandAction(dm, "START_REVIEW")}
                            >
                              开始评审
                            </Button>
                          ) : null}
                          {(dm.status === "SUBMITTED" || dm.status === "REVIEWING") &&
                          canManagePortfolio ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={() => onCalibrateDemand(dm)}
                              >
                                <SlidersHorizontal className="h-3 w-3" />
                                评审打分
                              </Button>
                              <Button
                                size="sm"
                                className="h-7 px-2 text-xs"
                                disabled={busyDemandId === dm.id}
                                onClick={() => onDemandAction(dm, "APPROVE")}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                批准
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 px-2 text-xs"
                                disabled={busyDemandId === dm.id}
                                onClick={() => onRejectDemand(dm)}
                              >
                                <XCircle className="h-3 w-3" />
                                驳回
                              </Button>
                            </>
                          ) : null}
                          {dm.status === "APPROVED" && canManagePortfolio ? (
                            <Button
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => onConvertDemand(dm)}
                            >
                              <Rocket className="h-3 w-3" />
                              一键转立项
                            </Button>
                          ) : null}
                          {dm.status === "CONVERTED" && dm.convertedProject ? (
                            <Link
                              href={`/projects/${dm.convertedProject.id}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--primary)]/25 bg-[var(--secondary)] px-2 py-1 text-xs font-medium text-[var(--secondary-foreground)] hover:brightness-95"
                            >
                              查看项目 {dm.convertedProject.code}
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
