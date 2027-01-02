/**
 * 零幻觉 AI 项目周报引擎（v1.4-3b）。
 * 所有数字由服务端实时查库构建（EVM / 基线延期 / 高危 RAID），模型只负责管理层口吻润色；
 * 产出字段长度与 RAG 建议严格对齐 POST /reports 的 Zod 上限与反西瓜（防粉饰）门禁。
 */
import { z } from "zod";
import type { BaselineTaskVarianceDTO, RagStatus } from "@/types/domain";
import { EVM_HEALTH_LABELS, IMPACT_LABELS } from "@/types/domain";
import { prisma } from "@/lib/db";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { computeBaselineComparison } from "@/lib/baseline";
import { formatUtcMonthDay } from "@/lib/date-key";
import { MS_PER_DAY, formatUtcDayKey, toUtcDay } from "@/lib/work-calendar";
import { requestAiJson } from "@/lib/ai/client";
import type { AiReportFactsSummary, AiStatusReportDraftResponse } from "@/lib/ai/types";

const SUMMARY_MAX = 2000;
const SECTION_MAX = 4000;
const PERIOD_MAX = 80;
const RAG_RANK: Record<RagStatus, number> = { GREEN: 0, AMBER: 1, RED: 2 };
const RAG_VALUES = ["GREEN", "AMBER", "RED"] as const;

export const aiStatusReportInputSchema = z.object({
  periodLabel: z.string().trim().max(80, "报告周期最多 80 字").optional(),
  focusNote: z.string().trim().max(300, "补充关注点最多 300 字").optional(),
});
export type AiStatusReportInput = z.infer<typeof aiStatusReportInputSchema>;
export type ReportRagRecommendation = { overall: RagStatus; schedule: RagStatus; scope: RagStatus; risk: RagStatus };
export interface ReportTaskBrief { wbsCode: string; title: string; progress: number; status: string; endDate: string | null; endVarianceDays: number | null; progressVariance: number | null; }
export interface ReportRaidBrief { code: string; title: string; type: string; severity: string; status: string; dueDate: string | null; }
export interface ProjectReportFacts {
  projectName: string; projectCode: string; facts: AiReportFactsSummary; hasBaseline: boolean;
  newlyCompleted: ReportTaskBrief[]; activeOrNext: ReportTaskBrief[]; delayedTasks: ReportTaskBrief[]; openHighRaid: ReportRaidBrief[];
}

const clampText = (value: unknown, max: number): string => {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > max ? text.slice(0, max) : text;
};
const money = (amount: number): string => `¥${Math.round(amount).toLocaleString("zh-CN")}`;
const TASK_STATUS_LABELS: Record<string, string> = { TODO: "待开始", IN_PROGRESS: "进行中", IN_REVIEW: "评审中", DONE: "已完成" };
const severityLabel = (value: string): string => (IMPACT_LABELS as Record<string, string>)[value] ?? "高";

/** 当前 UTC 周默认周期标签（纯 UTC 计算，不依赖服务器时区）。 */
export function buildDefaultPeriodLabel(now: Date = new Date()): string {
  const day = toUtcDay(now) ?? new Date();
  const dow = day.getUTCDay() || 7;
  const monday = new Date(day.getTime() - (dow - 1) * MS_PER_DAY);
  const sunday = new Date(monday.getTime() + 6 * MS_PER_DAY);
  const thursday = new Date(day.getTime() + (4 - dow) * MS_PER_DAY);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7);
  return `${thursday.getUTCFullYear()}年第${week}周（${formatUtcMonthDay(monday.toISOString())}–${formatUtcMonthDay(sunday.toISOString())}）`;
}

function resolvePeriodLabel(raw: string | undefined, now: Date): string {
  const base = (typeof raw === "string" ? raw.trim() : "") || buildDefaultPeriodLabel(now);
  return base.length > PERIOD_MAX ? base.slice(0, PERIOD_MAX) : base;
}

function toTaskBrief(
  task: { wbsCode: string; title: string; progress: number; status: string; endDate: Date | null },
  variance: BaselineTaskVarianceDTO | null
): ReportTaskBrief {
  return {
    wbsCode: task.wbsCode, title: task.title, progress: task.progress, status: task.status,
    endDate: task.endDate ? formatUtcDayKey(task.endDate) : null,
    endVarianceDays: variance?.endVarianceDays ?? null, progressVariance: variance ? variance.progressVariance : null,
  };
}

type LoadedTaskRow = { id: string; wbsCode: string; title: string; type: string; status: string; progress: number; startDate: Date | null; endDate: Date | null; updatedAt: Date };

/** 服务端实时查库构建不可篡改周报事实（归类口径与周报弹窗本地草稿一致）；项目缺失返回 null。 */
export async function loadProjectReportFacts(
  workspaceId: string,
  projectId: string,
  now: Date = new Date()
): Promise<ProjectReportFacts | null> {
  const [project, financeBundle, tasks, activeBaseline, raidRaw] = await Promise.all([
    prisma.project.findFirst({ where: { id: projectId, workspaceId }, select: { id: true, code: true, name: true, progress: true } }),
    loadProjectFinanceBundle(workspaceId, projectId),
    prisma.wbsTask.findMany({
      where: { projectId },
      select: { id: true, wbsCode: true, title: true, type: true, status: true, progress: true, startDate: true, endDate: true, updatedAt: true },
      orderBy: [{ sortOrder: "asc" }],
    }),
    prisma.projectBaseline.findFirst({ where: { projectId, isActive: true }, include: { snapshots: true } }),
    prisma.raidItem.findMany({
      where: { projectId, status: { in: ["OPEN", "IN_PROGRESS"] }, severity: { in: ["HIGH", "CRITICAL"] } },
      select: { code: true, title: true, type: true, severity: true, status: true, dueDate: true },
      orderBy: [{ severity: "desc" }, { dueDate: "asc" }],
      take: 8,
    }),
  ]);
  if (!project || !financeBundle) return null;

  const taskRows = tasks as LoadedTaskRow[];
  const comparison = activeBaseline
    ? computeBaselineComparison(
        taskRows.map((t) => ({ id: t.id, startDate: t.startDate, endDate: t.endDate, progress: t.progress })),
        activeBaseline.snapshots.map((s) => ({
          id: s.id, baselineId: s.baselineId, taskId: s.taskId, wbsCode: s.wbsCode, title: s.title, progress: s.progress,
          startDate: s.startDate ? s.startDate.toISOString() : null, endDate: s.endDate ? s.endDate.toISOString() : null,
          estimatedHours: s.estimatedHours, isLeaf: s.isLeaf,
        }))
      )
    : null;

  const nonPhase = taskRows.filter((t) => t.type !== "PHASE");
  const completed = nonPhase.filter((t) => t.status === "DONE" && t.updatedAt.getTime() >= now.getTime() - 7 * MS_PER_DAY);
  const activeOrNextRows = nonPhase
    .filter((t) => t.status !== "DONE")
    .sort((a, b) => (a.endDate?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.endDate?.getTime() ?? Number.MAX_SAFE_INTEGER))
    .slice(0, 6);
  const delayedAll = nonPhase
    .map((task) => ({ task, variance: comparison?.byTaskId[task.id] ?? null }))
    .filter((x) => x.variance?.varianceStatus === "DELAYED")
    .sort((a, b) => (b.variance?.endVarianceDays ?? 0) - (a.variance?.endVarianceDays ?? 0) || (a.variance?.progressVariance ?? 0) - (b.variance?.progressVariance ?? 0));
  const maxDelayDays = delayedAll.reduce((max, x) => Math.max(max, x.variance?.endVarianceDays ?? 0), 0);
  const evm = financeBundle.evm;
  const facts: AiReportFactsSummary = {
    progress: project.progress, cpi: evm.cpi, spi: evm.spi, cpiWithPending: evm.cpiWithPending ?? null, budgetBurnPct: evm.budgetBurnPct,
    evmHealth: evm.health, evmHealthWithPending: evm.healthWithPending ?? null, pendingLaborCost: evm.pendingLaborCost ?? 0,
    unestimatedLeafCount: evm.unestimatedLeafCount ?? 0, newlyCompletedCount: completed.length, delayedTaskCount: delayedAll.length,
    maxDelayDays, openHighRaidCount: raidRaw.length, criticalRaidCount: raidRaw.filter((r) => r.severity === "CRITICAL").length,
  };

  return {
    projectName: project.name, projectCode: project.code, facts,
    newlyCompleted: completed.slice(0, 8).map((t) => toTaskBrief(t, null)),
    activeOrNext: activeOrNextRows.map((t) => toTaskBrief(t, comparison?.byTaskId[t.id] ?? null)),
    delayedTasks: delayedAll.slice(0, 8).map((x) => toTaskBrief(x.task, x.variance)),
    openHighRaid: raidRaw.map((r) => ({ code: r.code, title: r.title, type: r.type, severity: r.severity, status: r.status, dueDate: r.dueDate ? formatUtcDayKey(r.dueDate) : null })),
    hasBaseline: Boolean(activeBaseline),
  };
}

/** 客观 RAG 推导（与周报弹窗本地规则完全一致，绝不因模型润色而放水）。 */
export function deriveObjectiveReportRag(facts: AiReportFactsSummary): ReportRagRecommendation {
  const schedule: RagStatus = facts.spi < 0.85 || facts.maxDelayDays >= 5 ? "RED" : facts.spi < 0.95 || facts.delayedTaskCount > 0 ? "AMBER" : "GREEN";
  const scope: RagStatus = facts.cpi < 0.85 ? "RED" : facts.cpi < 0.95 ? "AMBER" : "GREEN";
  const risk: RagStatus = facts.criticalRaidCount > 0 ? "RED" : facts.openHighRaidCount > 0 ? "AMBER" : "GREEN";
  const critical = facts.evmHealth === "CRITICAL" || facts.evmHealthWithPending === "CRITICAL";
  const watch = facts.evmHealth === "WATCH" || facts.evmHealthWithPending === "WATCH";
  const anyRed = schedule === "RED" || scope === "RED" || risk === "RED";
  const anyAmber = schedule === "AMBER" || scope === "AMBER" || risk === "AMBER";
  const overall: RagStatus = critical || anyRed ? "RED" : watch || anyAmber ? "AMBER" : "GREEN";
  return { overall, schedule, scope, risk };
}

/**
 * 反西瓜单调钳制：每一维取候选与客观值中更严者（GREEN < AMBER < RED），模型无法洗绿；
 * 双口径任一 CRITICAL 时 overall 强制 RED，绝不产出会被 POST /reports 拦截的 GREEN。
 */
export function clampRecommendedRag(
  candidate: Partial<ReportRagRecommendation> | null | undefined,
  objective: ReportRagRecommendation,
  facts: Pick<AiReportFactsSummary, "evmHealth" | "evmHealthWithPending">
): ReportRagRecommendation {
  const pick = (key: keyof ReportRagRecommendation): RagStatus => {
    const raw = candidate?.[key];
    const valid = (RAG_VALUES as readonly string[]).includes(raw as string) ? (raw as RagStatus) : objective[key];
    return RAG_RANK[valid] >= RAG_RANK[objective[key]] ? valid : objective[key];
  };
  const merged: ReportRagRecommendation = { overall: pick("overall"), schedule: pick("schedule"), scope: pick("scope"), risk: pick("risk") };
  if (facts.evmHealth === "CRITICAL" || facts.evmHealthWithPending === "CRITICAL") merged.overall = "RED";
  return merged;
}

function buildRuleBasedStatusReportDraft(
  data: ProjectReportFacts,
  input: AiStatusReportInput
): { summary: string; accomplishments: string; nextWeekPlan: string; blockers: string } {
  const f = data.facts;
  const parts: string[] = [
    `本周整体加权进度 ${f.progress}%。客观已批口径：CPI ${f.cpi.toFixed(2)} / SPI ${f.spi.toFixed(2)} / 预算燃烧率 ${f.budgetBurnPct}%（${EVM_HEALTH_LABELS[f.evmHealth]}）。`,
  ];
  if (f.pendingLaborCost > 0) {
    const pendingHealth = f.evmHealthWithPending ? `（${EVM_HEALTH_LABELS[f.evmHealthWithPending]}）` : "";
    parts.push(`含待批工时敞口：待批人工 ${money(f.pendingLaborCost)} 尚未计入已批 AC，含待批口径 CPI ${f.cpiWithPending != null ? f.cpiWithPending.toFixed(2) : "--"}${pendingHealth}。`);
  }
  if (f.unestimatedLeafCount > 0) parts.push(`数据质量备注：尚有 ${f.unestimatedLeafCount} 项叶子任务缺估算工时，CPI / SPI 仅反映已估算部分。`);
  parts.push(`近 7 天新完成 ${f.newlyCompletedCount} 项任务，基线延期 ${f.delayedTaskCount} 项（最大延期 ${f.maxDelayDays} 天），未闭环高优 / 严重 RAID ${f.openHighRaidCount} 项（其中严重 ${f.criticalRaidCount} 项）。`);
  const focus = clampText(input.focusNote, 300);
  if (focus) parts.push(`补充关注点（项目经理提供）：${focus}。`);
  const objective = deriveObjectiveReportRag(f);
  const actions: string[] = [];
  if (objective.overall === "RED" || objective.schedule === "RED" || objective.scope === "RED") actions.push("建议本周立即召开纠偏专题会，锁定关键路径资源并复核止损 / 变更方案。");
  else if (objective.overall === "AMBER") actions.push("建议持续跟踪偏差项与基线延期任务，在下一里程碑评审前完成纠偏。");
  if (f.pendingLaborCost > 0) actions.push("推动待批工时及时审批入账，避免含待批口径 CPI 进一步恶化。");
  if (f.unestimatedLeafCount > 0) actions.push("补齐缺估算叶子任务的工时估算，提升 EVM 可信度。");
  if (actions.length > 0) parts.push(`管理建议：${actions.join(" ")}`);

  const accomplishments = (data.newlyCompleted.length > 0
    ? data.newlyCompleted.map((t) => `• [近7天完成] [${t.wbsCode}] ${t.title}`)
    : ["• 近 7 天暂无新标记完成的任务，请核实当前任务状态与排期更新是否及时"]
  ).join("\n");
  const nextWeekPlan = (data.activeOrNext.length > 0
    ? data.activeOrNext.map((t) => `• [${t.wbsCode}] ${t.title}（当前 ${t.progress}%，${TASK_STATUS_LABELS[t.status] ?? "推进中"}${t.endDate ? `，计划 ${t.endDate}` : ""}）`)
    : ["• 跟进收尾与阶段评审，确认下一阶段交付计划"]
  ).join("\n");
  const blockerLines: string[] = [];
  for (const d of data.delayedTasks) {
    blockerLines.push(d.endVarianceDays !== null && d.endVarianceDays > 0
      ? `• [基线延期 +${d.endVarianceDays}天] [${d.wbsCode}] ${d.title}`
      : `• [基线进度落后 ${Math.abs(d.progressVariance ?? 0)}%] [${d.wbsCode}] ${d.title}`);
  }
  for (const r of data.openHighRaid) blockerLines.push(`• [${severityLabel(r.severity)}] ${r.code} ${r.title}`);
  return {
    summary: clampText(parts.join(""), SUMMARY_MAX),
    accomplishments: clampText(accomplishments, SECTION_MAX),
    nextWeekPlan: clampText(nextWeekPlan, SECTION_MAX),
    blockers: clampText(blockerLines.length > 0 ? blockerLines.join("\n") : "• 暂无基线延期或高优阻塞项。", SECTION_MAX),
  };
}

const REPORT_SYSTEM_PROMPT = [
  "你是资深项目管理办公室（PMO）报告专家，负责把给定的项目实时事实整理为管理层项目周报。",
  "只输出一个 JSON 对象，不要输出解释性文字或代码围栏。",
  '字段：{"summary":"总体概述(不超过800字)","accomplishments":"本周完成重点(每行以•开头)",',
  '"nextWeekPlan":"下周计划(每行以•开头)","blockers":"阻塞与需协调事项(每行以•开头)",',
  '"recommendedRag":{"overall":"GREEN|AMBER|RED","schedule":"GREEN|AMBER|RED","scope":"GREEN|AMBER|RED","risk":"GREEN|AMBER|RED"}}',
  "硬性约束：只能引用事实 JSON 中出现的数字、任务编号、RAID 编号与日期，严禁编造任何未出现的数字、任务、人名或承诺；",
  "严禁把红灯或黄灯洗绿：若客观指标处于预警或严重偏差，对应 RAG 不得优于客观口径；全部中文表述，禁止英文状态枚举。",
].join("\n");

const llmReportSchema = z.object({
  summary: z.string().optional().default(""),
  accomplishments: z.string().optional().default(""),
  nextWeekPlan: z.string().optional().default(""),
  blockers: z.string().optional().default(""),
  recommendedRag: z.object({
    overall: z.enum(RAG_VALUES).optional(), schedule: z.enum(RAG_VALUES).optional(),
    scope: z.enum(RAG_VALUES).optional(), risk: z.enum(RAG_VALUES).optional(),
  }).optional(),
});

const REPORT_FALLBACK_REASONS: Record<string, string> = {
  unconfigured: "未配置模型密钥，已使用内置规则引擎生成",
  invalid_url: "模型服务地址配置无效，已使用内置规则引擎生成",
  timeout: "模型响应超时，已自动切换内置规则引擎",
  network_error: "模型服务网络异常，已自动切换内置规则引擎",
  invalid_json: "模型输出无法解析为 JSON，已自动切换内置规则引擎",
  schema_mismatch: "模型输出结构不符合约定，已自动切换内置规则引擎",
};

export interface GenerateAiStatusReportParams {
  facts: ProjectReportFacts; input: AiStatusReportInput; now?: Date;
  env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; timeoutMs?: number;
}

function buildReportUserPrompt(data: ProjectReportFacts, input: AiStatusReportInput, periodLabel: string): string {
  return [
    `报告周期：${periodLabel}`,
    `项目：${data.projectCode} ${data.projectName}`,
    `实时事实 JSON：${JSON.stringify({ facts: data.facts, newlyCompleted: data.newlyCompleted, activeOrNext: data.activeOrNext, delayedTasks: data.delayedTasks, openHighRaid: data.openHighRaid })}`,
    input.focusNote ? `项目经理补充关注点（需结合事实核实，不得夸大）：${input.focusNote}` : "",
    "请严格基于上述事实输出 JSON 周报草稿。",
  ].filter(Boolean).join("\n");
}

/** 主入口：先尝试大模型润色，失败或未配置时无缝降级到确定性规则引擎（始终返回合规可用的草稿）。 */
export async function generateAiStatusReportDraft(params: GenerateAiStatusReportParams): Promise<AiStatusReportDraftResponse> {
  const { facts: data, input } = params;
  const now = params.now ?? new Date();
  const periodLabel = resolvePeriodLabel(input.periodLabel, now);
  const objective = deriveObjectiveReportRag(data.facts);
  const rules = buildRuleBasedStatusReportDraft(data, input);
  const llm = await requestAiJson({
    systemPrompt: REPORT_SYSTEM_PROMPT, userPrompt: buildReportUserPrompt(data, input, periodLabel),
    schema: llmReportSchema, temperature: 0.2, maxTokens: 3000,
    env: params.env, fetchImpl: params.fetchImpl, timeoutMs: params.timeoutMs,
  });

  if (llm.ok) {
    const out = llm.data;
    return {
      ok: true, engine: "llm", model: llm.model, fallbackReason: null, periodLabel,
      recommendedRag: clampRecommendedRag(out.recommendedRag, objective, data.facts),
      summary: clampText(out.summary, SUMMARY_MAX) || rules.summary,
      accomplishments: clampText(out.accomplishments, SECTION_MAX) || rules.accomplishments,
      nextWeekPlan: clampText(out.nextWeekPlan, SECTION_MAX) || rules.nextWeekPlan,
      blockers: clampText(out.blockers, SECTION_MAX) || rules.blockers,
      facts: data.facts,
    };
  }

  const fallbackReason = llm.reason === "http_error"
    ? `模型服务返回异常状态 ${llm.status ?? 0}，已自动切换内置规则引擎`
    : (REPORT_FALLBACK_REASONS[llm.reason] ?? "模型调用失败，已自动切换内置规则引擎");
  return {
    ok: true, engine: "rules", model: null, fallbackReason, periodLabel,
    recommendedRag: objective, ...rules, facts: data.facts,
  };
}
