import { format, getISOWeek, startOfWeek, addDays } from "date-fns";
import type { BaselineComparisonResult } from "@/lib/baseline";
import {
  EVM_HEALTH_LABELS, IMPACT_LABELS,
  type EvmMetricsDTO, type RagStatus, type RaidItemDTO, type WbsTaskDTO,
} from "@/types/domain";

export interface LocalStatusReportDraft {
  overallRag: RagStatus;
  scheduleRag: RagStatus;
  scopeRag: RagStatus;
  riskRag: RagStatus;
  summary: string;
  accomplishments: string;
  nextWeekPlan: string;
  blockers: string;
}

export function formatMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

export function defaultPeriodLabel(): string {
  const now = new Date();
  const mon = startOfWeek(now, { weekStartsOn: 1 });
  const sun = addDays(mon, 6);
  return `${now.getFullYear()}年第${getISOWeek(now)}周（${format(mon, "M/d")}–${format(sun, "M/d")}）`;
}

/**
 * 「快速客观草稿」本地秒出纯函数：口径与 AI 周报服务端事实完全一致，
 * 仅在浏览器内基于已加载的 EVM / 基线 / RAID 数据即时拼装，不发起网络请求。
 */
export function buildLocalStatusReportDraft(input: {
  projectProgress: number;
  tasks: WbsTaskDTO[];
  raidItems: RaidItemDTO[];
  evm: EvmMetricsDTO;
  baselineComparison: BaselineComparisonResult | null;
}): LocalStatusReportDraft {
  const { projectProgress, tasks, raidItems, evm, baselineComparison } = input;
  const criticalByApproved = evm.health === "CRITICAL";
  const criticalByPending = evm.healthWithPending === "CRITICAL";

  const sevenDaysAgoMs = Date.now() - 7 * 86400000;
  const newlyCompleted = tasks.filter(
    (t) => t.type !== "PHASE" && t.status === "DONE" && new Date(t.updatedAt).getTime() >= sevenDaysAgoMs
  );
  const activeOrNext = tasks.filter((t) => t.type !== "PHASE" && t.status !== "DONE").slice(0, 6);
  const delayedTasks = tasks
    .filter((t) => {
      const v = baselineComparison?.byTaskId[t.id];
      return t.type !== "PHASE" && v?.varianceStatus === "DELAYED";
    })
    .map((t) => {
      const v = baselineComparison?.byTaskId[t.id];
      return { task: t, endVarianceDays: v?.endVarianceDays ?? null, progressVariance: v?.progressVariance ?? 0 };
    })
    .sort((a, b) => (b.endVarianceDays ?? 0) - (a.endVarianceDays ?? 0) || a.progressVariance - b.progressVariance);
  const openHighRaid = raidItems.filter(
    (i) =>
      (i.status === "OPEN" || i.status === "IN_PROGRESS") &&
      (i.severity === "HIGH" || i.severity === "CRITICAL")
  );

  const accomplishments = (newlyCompleted.length > 0
    ? newlyCompleted.map((t) => `• [近7天完成] [${t.wbsCode}] ${t.title}`)
    : ["• 近 7 天暂无新标记完成的任务（请核实当前任务状态与排期）"]
  ).join("\n");
  const nextWeekPlan = activeOrNext.length > 0
    ? activeOrNext.map((t) => `• [${t.wbsCode}] ${t.title}（当前 ${t.progress}%）`).join("\n")
    : "• 跟进收尾与阶段评审";

  const blockerLines: string[] = [];
  for (const d of delayedTasks) {
    blockerLines.push(
      d.endVarianceDays !== null && d.endVarianceDays > 0
        ? `• [基线延期 +${d.endVarianceDays}天] [${d.task.wbsCode}] ${d.task.title}`
        : `• [基线进度落后 ${d.progressVariance}%] [${d.task.wbsCode}] ${d.task.title}`
    );
  }
  for (const r of openHighRaid) {
    blockerLines.push(`• [${IMPACT_LABELS[r.severity]}] ${r.code} ${r.title}`);
  }
  const blockers = blockerLines.length > 0 ? blockerLines.join("\n") : "• 暂无基线延期或高优阻塞项";

  const hasCriticalRaid = openHighRaid.some((r) => r.severity === "CRITICAL");
  const derivedScheduleRag: RagStatus =
    evm.spi < 0.85 || delayedTasks.some((d) => (d.endVarianceDays ?? 0) >= 5)
      ? "RED"
      : evm.spi < 0.95 || delayedTasks.length > 0
        ? "AMBER"
        : "GREEN";
  const derivedRiskRag: RagStatus = hasCriticalRaid ? "RED" : openHighRaid.length > 0 ? "AMBER" : "GREEN";
  const criticalHealth = criticalByApproved || criticalByPending;
  const watchHealth = evm.health === "WATCH" || evm.healthWithPending === "WATCH";
  const derivedOverallRag: RagStatus =
    criticalHealth || derivedScheduleRag === "RED" || derivedRiskRag === "RED"
      ? "RED"
      : watchHealth || derivedScheduleRag === "AMBER" || derivedRiskRag === "AMBER"
        ? "AMBER"
        : "GREEN";

  const baseSummary = `当前整体加权进度 ${projectProgress}%，本周 EVM：CPI ${evm.cpi.toFixed(2)} / SPI ${evm.spi.toFixed(2)} / 预算燃烧率 ${evm.budgetBurnPct}%（${EVM_HEALTH_LABELS[evm.health]}）；近 7 天新完成 ${newlyCompleted.length} 项任务，基线延期 ${delayedTasks.length} 项，高优/严重 RAID ${openHighRaid.length} 项。`;
  const qualityNotes: string[] = [];
  if (evm.pendingLaborCost > 0) {
    const pendingCpi = evm.cpiWithPending != null ? `，含待批工时 CPI ${evm.cpiWithPending.toFixed(2)}` : "";
    qualityNotes.push(`待批人工 ${formatMoney(evm.pendingLaborCost)} 未计入已批 AC${pendingCpi}`);
  }
  if ((evm.unestimatedLeafCount ?? 0) > 0) {
    qualityNotes.push(`尚有 ${evm.unestimatedLeafCount} 项叶子任务缺估算工时`);
  }
  const summary = qualityNotes.length > 0 ? `${baseSummary} 数据质量备注：${qualityNotes.join("；")}。` : baseSummary;

  return {
    overallRag: derivedOverallRag,
    scheduleRag: derivedScheduleRag,
    scopeRag: evm.cpi < 0.85 ? "RED" : evm.cpi < 0.95 ? "AMBER" : "GREEN",
    riskRag: derivedRiskRag,
    summary,
    accomplishments,
    nextWeekPlan,
    blockers,
  };
}
