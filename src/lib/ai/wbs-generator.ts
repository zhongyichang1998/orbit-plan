/**
 * AI WBS 生成引擎（v1.4-3a）：输入校验、prompt、树清洗器、导入节点转换器与降级编排。
 * LLM 输出一律经 sanitizeAiWbsTree 清洗后才对外；未配 Key / 超时 / 校验失败时由
 * `wbs-rules.ts` 的确定性规则引擎平滑兜底。本文件为服务端模块，禁止被客户端组件直接引用。
 */
import { z } from "zod";
import type { Priority, TaskType } from "@/types/domain";
import { diffUtcDays, formatUtcDayKey, toUtcDay } from "@/lib/work-calendar";
import type { WbsImportTreeNode } from "@/lib/wbs-template-import";
import { requestAiJson } from "@/lib/ai/client";
import {
  AI_WBS_LIMITS,
  AI_WBS_STYLE_OPTIONS,
  type AiWbsDraftNode,
  type AiWbsDraftResponse,
  type AiWbsDraftStats,
  type AiWbsStyle,
} from "@/lib/ai/types";
import { buildRuleBasedAiWbs, type AiWbsRuleInput } from "@/lib/ai/wbs-rules";

export const aiWbsDraftInputSchema = z.object({
  goal: z
    .string()
    .trim()
    .min(AI_WBS_LIMITS.MIN_GOAL_LENGTH, "请至少输入 4 个字的项目目标")
    .max(AI_WBS_LIMITS.MAX_GOAL_LENGTH, "项目目标最多 800 字"),
  style: z.enum(["STANDARD_5_PHASE", "AGILE", "WATERFALL", "LAUNCH_CAMPAIGN"]).default("STANDARD_5_PHASE"),
  baseStartDate: z.string().nullable().optional(),
  durationWeeks: z.coerce.number().int("周期必须为整数").min(1, "周期最少 1 周").max(52, "周期最多 52 周").default(8),
  teamSize: z.coerce.number().int("团队人数必须为整数").min(1, "团队人数最少 1 人").max(50, "团队人数最多 50 人").default(5),
});

export type AiWbsDraftInput = z.infer<typeof aiWbsDraftInputSchema>;

const TASK_TYPES: readonly TaskType[] = ["PHASE", "TASK", "MILESTONE"];
const PRIORITIES: readonly Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function clampText(value: unknown, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > max ? text.slice(0, max) : text;
}

/** 叶子工时兜底：缺失/非正数补 8h，其余收敛到 [1, 2000]，避免触发「缺估算工时」治理红线。 */
function normalizeHours(value: unknown): number {
  const num = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  if (!Number.isFinite(num) || num <= 0) return 8;
  return Math.min(2000, Math.max(1, Math.round(num * 10) / 10));
}

function resolveDay(value: unknown, fallback: Date): Date {
  if (typeof value === "string") {
    const day = toUtcDay(value);
    if (day) return day;
  }
  return fallback;
}

/**
 * 清洗大模型输出的树（兜底容错，不抛错）：丢空标题、截断超长文本、里程碑强制无子节点/零工时/单日、
 * 非里程碑叶子强制 TASK 且工时 > 0、深度 ≤ 3、总节点 ≤ 60、日期纯 UTC 且 endDate >= startDate，
 * 并自底向上聚合父节点工时与日期包络（与写入后 recalculateProjectRollups 口径一致）。
 */
export function sanitizeAiWbsTree(rawNodes: unknown, baseStartDate: Date): AiWbsDraftNode[] {
  const anchor = toUtcDay(baseStartDate) ?? toUtcDay(new Date())!;
  const budget = { used: 0 };

  const walk = (items: unknown[], depth: number, inheritedStart: Date): AiWbsDraftNode[] => {
    const out: AiWbsDraftNode[] = [];
    for (const item of items) {
      if (budget.used >= AI_WBS_LIMITS.MAX_NODES) break;
      const rec = asRecord(item);
      if (!rec) continue;
      const title = clampText(rec.title, 120);
      if (!title) continue;
      budget.used += 1;

      const rawType = typeof rec.type === "string" && (TASK_TYPES as readonly string[]).includes(rec.type)
        ? (rec.type as TaskType)
        : null;
      const description = clampText(rec.description, 300) || null;
      const priority = typeof rec.priority === "string" && (PRIORITIES as readonly string[]).includes(rec.priority)
        ? (rec.priority as Priority)
        : "MEDIUM";
      const startDay = resolveDay(rec.startDate, resolveDay(rec.endDate, inheritedStart));
      let endDay = resolveDay(rec.endDate, startDay);
      if (endDay.getTime() < startDay.getTime()) endDay = startDay;
      // 里程碑先于子节点递归处理：即使模型误塞子节点，也不占用 60 节点总配额
      if (rawType === "MILESTONE") {
        out.push({
          title, description, type: "MILESTONE", priority, estimatedHours: 0,
          startDate: formatUtcDayKey(startDay), endDate: formatUtcDayKey(startDay), children: [],
        });
        continue;
      }
      const children = depth < AI_WBS_LIMITS.MAX_DEPTH ? walk(asArray(rec.children), depth + 1, startDay) : [];
      if (children.length === 0) {
        out.push({
          title, description, type: "TASK", priority, estimatedHours: normalizeHours(rec.estimatedHours),
          startDate: formatUtcDayKey(startDay), endDate: formatUtcDayKey(endDay), children: [],
        });
        continue;
      }
      const totalHours = children.reduce((sum, child) => sum + child.estimatedHours, 0);
      const startKey = children.reduce((min, c) => (c.startDate < min ? c.startDate : min), children[0].startDate);
      const endKey = children.reduce((max, c) => (c.endDate > max ? c.endDate : max), children[0].endDate);
      out.push({
        title, description, type: "PHASE", priority,
        estimatedHours: Math.round(totalHours * 10) / 10, startDate: startKey, endDate: endKey, children,
      });
    }
    return out;
  };

  return walk(asArray(rawNodes), 1, anchor);
}

/** 概览指标（总工时按叶子节点累加，与写入后 rollup 的项目级工时口径一致）。 */
export function summarizeAiWbsDraft(nodes: AiWbsDraftNode[]): AiWbsDraftStats {
  const acc = { totalNodes: 0, phaseCount: 0, taskCount: 0, milestoneCount: 0, leafHours: 0 };
  let minStart: string | null = null;
  let maxEnd: string | null = null;

  const walk = (items: AiWbsDraftNode[]) => {
    for (const node of items) {
      acc.totalNodes += 1;
      if (node.type === "PHASE") acc.phaseCount += 1;
      else if (node.type === "MILESTONE") acc.milestoneCount += 1;
      else acc.taskCount += 1;
      if (node.children.length === 0) acc.leafHours += node.estimatedHours;
      if (!minStart || node.startDate < minStart) minStart = node.startDate;
      if (!maxEnd || node.endDate > maxEnd) maxEnd = node.endDate;
      walk(node.children);
    }
  };
  walk(nodes);

  const spanDays = minStart && maxEnd ? diffUtcDays(toUtcDay(maxEnd)!, toUtcDay(minStart)!) + 1 : 0;
  return {
    totalNodes: acc.totalNodes, phaseCount: acc.phaseCount, taskCount: acc.taskCount,
    milestoneCount: acc.milestoneCount, totalEstimatedHours: Math.round(acc.leafHours * 10) / 10, spanDays,
  };
}

/** 草案节点 → 复用既有导入事务所需的节点结构（纯 UTC 零点 Date，里程碑零工时）。 */
export function convertAiDraftToImportNodes(nodes: AiWbsDraftNode[]): WbsImportTreeNode[] {
  return nodes.map((node) => ({
    title: node.title, description: node.description, type: node.type, priority: node.priority,
    estimatedHours: node.type === "MILESTONE" ? 0 : node.estimatedHours,
    startDate: new Date(`${node.startDate}T00:00:00.000Z`),
    endDate: new Date(`${node.endDate}T00:00:00.000Z`),
    children: convertAiDraftToImportNodes(node.children),
  }));
}

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日期必须为 YYYY-MM-DD 格式的纯 UTC 日期键")
  .refine((value) => {
    const day = toUtcDay(value);
    return Boolean(day) && formatUtcDayKey(day as Date) === value;
  }, "日期不是合法的纯 UTC 日期");

const strictNodeSchema = z.lazy(() =>
  z
    .object({
      title: z.string().trim().min(1, "节点标题不能为空").max(120, "节点标题最多 120 字"),
      description: z.union([z.string().max(300, "节点描述最多 300 字"), z.null()]),
      type: z.enum(["PHASE", "TASK", "MILESTONE"]),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
      estimatedHours: z
        .number()
        .finite("估算工时必须为有限数值")
        .min(0, "估算工时不能为负数")
        .max(120000, "节点估算工时超出允许范围"),
      startDate: dateKeySchema,
      endDate: dateKeySchema,
      children: z.array(strictNodeSchema),
    })
    .superRefine((node, ctx) => {
      const fail = (message: string, path: string[]) =>
        ctx.addIssue({ code: z.ZodIssueCode.custom, message, path });
      if (node.endDate < node.startDate) fail("节点结束日期不能早于开始日期", ["endDate"]);
      // 叶子任务按单任务上限精确卡口，父节点允许子节点之和（最大 60 × 2000）
      const isLeafTask = node.children.length === 0 && node.type !== "MILESTONE";
      if (isLeafTask && node.estimatedHours > 2000) fail("叶子任务估算工时最多 2000 小时", ["estimatedHours"]);
      if (node.type !== "MILESTONE") return;
      if (node.children.length > 0) fail("里程碑节点不能包含子节点", ["children"]);
      if (node.endDate !== node.startDate) fail("里程碑节点的开始与结束日期必须一致", ["endDate"]);
    })
) as z.ZodType<AiWbsDraftNode>;

export type ValidateCustomWbsResult =
  | { ok: true; nodes: AiWbsDraftNode[] }
  | { ok: false; error: string };

/** 严格校验 customNodes（不静默吞错，任何结构违例都返回明确中文错误交给路由返 400）。 */
export function validateCustomWbsNodesStrict(rawNodes: unknown): ValidateCustomWbsResult {
  const parsed = z.array(strictNodeSchema).safeParse(rawNodes);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "自定义 WBS 结构不合法" };
  }
  const nodes = parsed.data;
  let count = 0;
  let tooDeep = false;
  const walk = (items: AiWbsDraftNode[], depth: number) => {
    for (const node of items) {
      count += 1;
      if (depth > AI_WBS_LIMITS.MAX_DEPTH) tooDeep = true;
      walk(node.children, depth + 1);
    }
  };
  walk(nodes, 1);
  if (count < AI_WBS_LIMITS.MIN_NODES) return { ok: false, error: "自定义 WBS 至少需要 1 个节点" };
  if (count > AI_WBS_LIMITS.MAX_NODES) {
    return { ok: false, error: `自定义 WBS 最多支持 ${AI_WBS_LIMITS.MAX_NODES} 个节点，当前 ${count} 个` };
  }
  if (tooDeep) return { ok: false, error: `自定义 WBS 最多支持 ${AI_WBS_LIMITS.MAX_DEPTH} 层结构` };
  return { ok: true, nodes };
}

const SYSTEM_PROMPT = [
  "你是资深项目管理专家，负责把中文项目目标拆解为可直接落库的 WBS 计划。",
  '只输出一个 JSON 对象，形如 {"rationale":"中文拆解说明","nodes":[节点]}，不要输出解释性文字或代码围栏。',
  "节点字段：title(中文，≤60字)、description(中文说明或 null)、type(PHASE|TASK|MILESTONE)、",
  "priority(LOW|MEDIUM|HIGH|URGENT)、estimatedHours(数字，叶子任务必须 >0)、",
  "startDate/endDate(纯 UTC 的 YYYY-MM-DD)、children(子节点数组)。",
  "硬性约束：总节点 10-28 个；层级最多 3 层；MILESTONE 必须 children 为空、estimatedHours 为 0 且起止同一天；",
  "PHASE 是含子节点的阶段汇总；日期必须落在给定周期内且 endDate 不早于 startDate；严禁输出英文标题。",
].join("\n");

export interface GenerateAiWbsDraftParams extends AiWbsRuleInput {
  projectName: string;
  projectDescription?: string | null;
  existingTopLevelTitles?: string[];
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function buildUserPrompt(params: GenerateAiWbsDraftParams, anchorKey: string): string {
  const styleLabel = AI_WBS_STYLE_OPTIONS.find((o) => o.value === params.style)?.label ?? "标准五阶段";
  const existing = params.existingTopLevelTitles?.length
    ? `已有顶层节点（请避免重复）：${params.existingTopLevelTitles.join("、")}`
    : "当前项目尚无顶层节点。";
  return [
    `项目名称：${params.projectName}`,
    params.projectDescription ? `项目背景：${params.projectDescription}` : "",
    `项目目标：${params.goal}`,
    `交付风格：${styleLabel}；基准开始日期：${anchorKey}；周期：${params.durationWeeks} 周；团队规模：${params.teamSize} 人。`,
    existing,
    "请按上述约束输出 JSON。",
  ].filter(Boolean).join("\n");
}

const llmWbsSchema = z.object({
  rationale: z.string().optional(),
  nodes: z.array(z.unknown()).min(1),
});

const FALLBACK_REASONS: Record<string, string> = {
  unconfigured: "未配置模型密钥，已使用内置规则引擎生成",
  invalid_url: "模型服务地址配置无效，已使用内置规则引擎生成",
  timeout: "模型响应超时，已自动切换内置规则引擎",
  network_error: "模型服务网络异常，已自动切换内置规则引擎",
  invalid_json: "模型输出无法解析为 JSON，已自动切换内置规则引擎",
  schema_mismatch: "模型输出结构不符合约定，已自动切换内置规则引擎",
};

/** 主入口：先尝试大模型，失败或产出过少时无缝降级到规则引擎（前端始终拿到可用草案）。 */
export async function generateAiWbsDraft(
  params: GenerateAiWbsDraftParams
): Promise<AiWbsDraftResponse> {
  const baseStartDate = toUtcDay(params.baseStartDate) ?? toUtcDay(new Date())!;
  const anchorKey = formatUtcDayKey(baseStartDate);
  const llm = await requestAiJson({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: buildUserPrompt(params, anchorKey),
    schema: llmWbsSchema,
    temperature: 0.2,
    maxTokens: 4000,
    env: params.env,
    fetchImpl: params.fetchImpl,
    timeoutMs: params.timeoutMs,
  });

  let fallbackReason: string;
  if (llm.ok) {
    const nodes = sanitizeAiWbsTree(llm.data.nodes, baseStartDate);
    if (nodes.length >= 3) {
      return {
        ok: true, engine: "llm", model: llm.model, fallbackReason: null,
        rationale: clampText(llm.data.rationale, 600) ||
          `模型已按 ${params.durationWeeks} 周周期与 ${params.teamSize} 人团队规模生成 WBS 草案。`,
        baseStartDate: anchorKey, stats: summarizeAiWbsDraft(nodes), nodes,
      };
    }
    fallbackReason = "模型返回节点过少，已自动切换内置规则引擎";
  } else {
    fallbackReason = llm.reason === "http_error"
      ? `模型服务返回异常状态 ${llm.status ?? 0}，已自动切换内置规则引擎`
      : (FALLBACK_REASONS[llm.reason] ?? "模型调用失败，已自动切换内置规则引擎");
  }

  const rules = buildRuleBasedAiWbs({ ...params, baseStartDate });
  const nodes = sanitizeAiWbsTree(rules.rawNodes, baseStartDate);
  return {
    ok: true, engine: "rules", model: null, fallbackReason, rationale: rules.rationale,
    baseStartDate: anchorKey, stats: summarizeAiWbsDraft(nodes), nodes,
  };
}

export type { AiWbsStyle };
