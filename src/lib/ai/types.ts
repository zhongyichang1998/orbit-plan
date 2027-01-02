/**
 * AI 能力对「客户端安全」的纯类型与常量（v1.4-3a）。
 * 本文件严禁引入 Prisma、node:crypto、服务端 SDK 或任何密钥读取逻辑，
 * 以便客户端弹窗与服务端引擎共享同一套类型与枚举。
 */
import type { EvmHealth, Priority, RagStatus, TaskType } from "@/types/domain";

/** AI 引擎来源：大模型增强 / 内置确定性规则引擎。 */
export type AiEngineSource = "llm" | "rules";

/** WBS 交付风格（与内置模板口径解耦，仅用于生成 prompt 与规则引擎分支）。 */
export type AiWbsStyle = "STANDARD_5_PHASE" | "AGILE" | "WATERFALL" | "LAUNCH_CAMPAIGN";

export interface AiWbsStyleOption {
  value: AiWbsStyle;
  label: string;
  hint: string;
}

export const AI_WBS_STYLE_OPTIONS: readonly AiWbsStyleOption[] = [
  {
    value: "STANDARD_5_PHASE",
    label: "标准五阶段",
    hint: "需求 → 设计 → 开发 → 测试 → 上线，适合大多数企业交付项目",
  },
  { value: "AGILE", label: "敏捷迭代", hint: "按迭代拆分，突出每次评审与增量发布" },
  { value: "WATERFALL", label: "工程瀑布", hint: "串行推进，强调需求规格、设计文档与验收交付" },
  { value: "LAUNCH_CAMPAIGN", label: "市场 / 上线发布", hint: "调研定位 → 内容素材 → 渠道预热 → 发布 → 复盘" },
];

export const AI_WBS_LIMITS = {
  MIN_NODES: 1,
  MAX_NODES: 60,
  MAX_DEPTH: 3,
  MIN_GOAL_LENGTH: 4,
  MAX_GOAL_LENGTH: 800,
} as const;

/** 前端预览与服务端产出一致的节点结构（日期为纯 UTC "YYYY-MM-DD" 日期键）。 */
export interface AiWbsDraftNode {
  title: string;
  description: string | null;
  type: TaskType;
  priority: Priority;
  estimatedHours: number;
  startDate: string;
  endDate: string;
  children: AiWbsDraftNode[];
}

export interface AiWbsDraftStats {
  totalNodes: number;
  phaseCount: number;
  taskCount: number;
  milestoneCount: number;
  totalEstimatedHours: number;
  spanDays: number;
}

export interface AiWbsDraftResponse {
  ok: true;
  engine: AiEngineSource;
  model: string | null;
  fallbackReason: string | null;
  rationale: string;
  baseStartDate: string;
  stats: AiWbsDraftStats;
  nodes: AiWbsDraftNode[];
}

/** 引擎徽标文案（前端透明展示来源，不夸张、不隐藏降级）。 */
export const AI_ENGINE_LABELS: Record<AiEngineSource, string> = {
  llm: "AI 模型增强",
  rules: "内置规则引擎",
};

/** 经营 / 治理简报视角（v1.4-3b）。 */
export type AiBriefPerspective = "investor" | "pmo";

/** 周报实时事实锚点（全部由服务端查库计算，模型不可篡改）。 */
export interface AiReportFactsSummary {
  progress: number;
  cpi: number;
  spi: number;
  cpiWithPending: number | null;
  budgetBurnPct: number;
  evmHealth: EvmHealth;
  evmHealthWithPending: EvmHealth | null;
  pendingLaborCost: number;
  unestimatedLeafCount: number;
  newlyCompletedCount: number;
  delayedTaskCount: number;
  maxDelayDays: number;
  openHighRaidCount: number;
  criticalRaidCount: number;
}

export interface AiStatusReportDraftResponse {
  ok: true;
  engine: AiEngineSource;
  model: string | null;
  fallbackReason: string | null;
  periodLabel: string;
  recommendedRag: { overall: RagStatus; schedule: RagStatus; scope: RagStatus; risk: RagStatus };
  summary: string;
  accomplishments: string;
  nextWeekPlan: string;
  blockers: string;
  facts: AiReportFactsSummary;
}

export interface AiBriefSection {
  key: string;
  title: string;
  badge: string;
  summary: string;
  bullets: string[];
}

/** 企业 PPM 实时事实锚点（与驾驶舱卡片同源口径）。 */
export interface AiExecutiveBriefFacts {
  workspaceName: string;
  todayUtcKey: string;
  activeProjectCount: number;
  pendingDemandCount: number;
  pendingDemandBudget: number;
  totalBac: number;
  totalAc: number;
  totalAcWithPending: number;
  pendingAcDelta: number;
  overallCpi: number;
  overallHealth: EvmHealth;
  killListCount: number;
  severeDeviationCount: number;
  pendingChangeCount: number;
  pendingTimesheetCount: number;
  missingEstimateProjectCount: number;
  missingBaselineProjectCount: number;
  overBudgetPortfolioCount: number;
  avgUtilizationPct: number;
  overloadedResourceCount: number;
  openHighRaidCount: number;
  overdueMilestoneCount: number;
}

export interface AiExecutiveBriefResponse {
  ok: true;
  perspective: AiBriefPerspective;
  engine: AiEngineSource;
  model: string | null;
  fallbackReason: string | null;
  generatedAt: string;
  headline: string;
  sections: AiBriefSection[];
  actionItems: string[];
  facts: AiExecutiveBriefFacts;
  markdown: string;
}
