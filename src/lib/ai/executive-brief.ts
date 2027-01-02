/**
 * 总经理 / PMO AI 经营与治理简报引擎（v1.4-3b）。
 * 所有数字由服务端实时查库并复用驾驶舱同源领域函数计算，模型只做归纳与表达；
 * 固定三段视角结构 + 确定性规则兜底 + Markdown 导出（便于粘贴至飞书 / 企业微信 / 微信）。
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { AuthContextDTO } from "@/types/domain";
import { EVM_HEALTH_LABELS } from "@/types/domain";
import { prisma } from "@/lib/db";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import {
  isPendingDemandStatus, summarizeInvestorDecisions, summarizePmoRedlines,
  type InvestorDecisionSummary, type PmoRiskSummary,
} from "@/lib/dashboard-role";
import { buildApprovalsProjectFilter } from "@/lib/project-access";
import { buildWeekBuckets, computeCapacityHeatmap } from "@/lib/resource-capacity";
import { computeUtcOverdueDays, formatUtcDateKey } from "@/lib/date-key";
import { serializeAllocation, serializeResourceProfile } from "@/lib/serializers";
import { requestAiJson } from "@/lib/ai/client";
import type {
  AiBriefPerspective, AiBriefSection, AiEngineSource, AiExecutiveBriefFacts, AiExecutiveBriefResponse,
} from "@/lib/ai/types";

export const aiExecutiveBriefInputSchema = z.object({ perspective: z.enum(["investor", "pmo"], { message: "简报视角必须为 investor 或 pmo" }) });
export type AiExecutiveBriefInput = z.infer<typeof aiExecutiveBriefInputSchema>;

export interface ExecutiveBriefChangeItem { code: string; title: string; projectName: string; impactScheduleDays: number | null; impactBudget: number | null; }
export interface ExecutiveBriefRaidItem { code: string; title: string; severity: string; projectName: string; }
export interface ExecutiveBriefMilestoneItem { title: string; wbsCode: string; projectName: string; overdueDays: number; }
export interface ExecutiveBriefFactBundle {
  summary: AiExecutiveBriefFacts; killList: InvestorDecisionSummary["killList"];
  pendingDemands: Array<{ code: string; title: string; estimatedBudget: number }>;
  criticalProjects: PmoRiskSummary["criticalProjects"]; missingEstimateProjects: PmoRiskSummary["missingEstimateProjects"];
  missingBaselineProjects: PmoRiskSummary["missingBaselineProjects"]; overBudgetPortfolios: PmoRiskSummary["overBudgetPortfolios"];
  pendingChanges: ExecutiveBriefChangeItem[]; highRaidItems: ExecutiveBriefRaidItem[]; overdueMilestones: ExecutiveBriefMilestoneItem[];
}
export interface ExecutiveBriefContent { headline: string; sections: AiBriefSection[]; actionItems: string[]; }

const SECTION_SPECS: Record<AiBriefPerspective, Array<{ key: string; title: string }>> = {
  investor: [{ key: "invest_or_not", title: "决策一 · 投不投" }, { key: "how_much", title: "决策二 · 投多少" }, { key: "keep_investing", title: "决策三 · 是否接着投" }],
  pmo: [{ key: "approval_backlog", title: "治理一 · 审批堵点" }, { key: "governance_redlines", title: "治理二 · 制度红线" }, { key: "capacity_and_risks", title: "治理三 · 资源负载与高危风险" }],
};
const PERSPECTIVE_TITLES: Record<AiBriefPerspective, string> = {
  investor: "AI 经营简报（总经理 / 投资人视角）", pmo: "AI 治理简报（PMO 总监视角）",
};
const money = (amount: number): string => `¥${Math.round(amount).toLocaleString("zh-CN")}`;
const clampText = (value: unknown, max: number): string => {
  const text = typeof value === "string" ? value.trim() : ""; return text.length > max ? text.slice(0, max) : text;
};

/** 服务端实时查库构建企业 PPM 事实（与 /dashboard 驾驶舱卡片完全同源，零误差）。 */
export async function loadExecutiveBriefFacts(auth: AuthContextDTO): Promise<ExecutiveBriefFactBundle> {
  const workspaceId = auth.activeWorkspace.id;
  const todayUtcKey = formatUtcDateKey(new Date().toISOString());
  const activeProject: Prisma.ProjectWhereInput = { workspaceId, status: { notIn: ["CANCELLED", "ARCHIVED"] } };
  const changeWhere: Prisma.RaidItemWhereInput = { type: "CHANGE", changeApprovalStatus: "SUBMITTED", project: activeProject };
  const raidWhere: Prisma.RaidItemWhereInput = { project: activeProject, status: { in: ["OPEN", "IN_PROGRESS"] }, severity: { in: ["HIGH", "CRITICAL"] } };
  const timesheetWhere: Prisma.TimesheetProjectApprovalWhereInput = {
    status: "SUBMITTED", timesheet: { workspaceId, userId: { not: auth.user.id } },
    ...buildApprovalsProjectFilter({ workspaceType: auth.activeWorkspace.type, canApproveTimesheet: auth.permissions.canApproveTimesheet, isPmoPlus: auth.permissions.canManagePortfolio, userId: auth.user.id }),
  };
  const [ppmOverview, pendingChangeCount, pendingChangeRows, pendingTimesheetCount, membersRaw, profilesRaw, allocationsRaw, workspaceHolidaysRaw, userTimeOffsRaw, highRaidRows, highRaidCount, milestoneRows] = await Promise.all([
    loadWorkspacePpmOverview(workspaceId),
    prisma.raidItem.count({ where: changeWhere }),
    prisma.raidItem.findMany({ where: changeWhere, orderBy: { updatedAt: "desc" }, take: 6, select: { code: true, title: true, impactScheduleDays: true, impactBudget: true, project: { select: { name: true } } } }),
    auth.permissions.canApproveTimesheet ? prisma.timesheetProjectApproval.count({ where: timesheetWhere }) : Promise.resolve(0),
    prisma.workspaceMember.findMany({ where: { workspaceId }, include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } } }),
    prisma.resourceProfile.findMany({ where: { workspaceId }, include: { department: { select: { id: true, name: true, code: true } }, jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } } } }),
    prisma.resourceAllocation.findMany({ where: { workspaceId, project: { status: { in: ["PLANNING", "ACTIVE"] } } }, include: { project: { select: { id: true, code: true, name: true, status: true } }, user: { select: { id: true, name: true, email: true } } } }),
    prisma.workspaceHoliday.findMany({ where: { workspaceId }, select: { date: true, name: true, isWorkday: true } }),
    prisma.userTimeOff.findMany({ where: { workspaceId }, select: { userId: true, startDate: true, endDate: true, reason: true } }),
    prisma.raidItem.findMany({ where: raidWhere, orderBy: [{ severity: "desc" }, { dueDate: "asc" }], take: 6, select: { code: true, title: true, severity: true, project: { select: { name: true } } } }),
    prisma.raidItem.count({ where: raidWhere }),
    prisma.wbsTask.findMany({ where: { project: activeProject, type: "MILESTONE", status: { not: "DONE" } }, select: { title: true, wbsCode: true, endDate: true, project: { select: { name: true } } }, orderBy: { endDate: "asc" }, take: 200 }),
  ]);
  const pendingDemandsAll = ppmOverview.demands.filter((d) => isPendingDemandStatus(d.status));
  const pendingDemandBudgetTotal = pendingDemandsAll.reduce((sum, d) => sum + Math.max(0, d.estimatedBudget ?? 0), 0);
  const decision = summarizeInvestorDecisions({ pendingDemands: ppmOverview.demands, summary: ppmOverview.summary, projectFinancials: ppmOverview.projectFinancials, pendingDemandBudgetTotal });
  const redlines = summarizePmoRedlines({ pendingChangeCount, projectFinancials: ppmOverview.projectFinancials, portfolios: ppmOverview.summary.portfolios });
  const profileMap = new Map(profilesRaw.map((p) => [p.userId, p]));
  const resourceProfiles = membersRaw.map((m) => serializeResourceProfile({ workspaceId: m.workspaceId, userId: m.userId, user: m.user }, profileMap.get(m.userId) ?? null));
  const heatmap = computeCapacityHeatmap(resourceProfiles, allocationsRaw.map(serializeAllocation), buildWeekBuckets(new Date(), 1), { holidays: workspaceHolidaysRaw, timeOffs: userTimeOffsRaw });
  const overdueMilestones = milestoneRows.map((ms) => ({ title: ms.title, wbsCode: ms.wbsCode, projectName: ms.project.name, overdueDays: computeUtcOverdueDays(ms.endDate ? ms.endDate.toISOString() : null, todayUtcKey) })).filter((x) => x.overdueDays > 0).sort((a, b) => b.overdueDays - a.overdueDays);
  const summary: AiExecutiveBriefFacts = {
    workspaceName: auth.activeWorkspace.name, todayUtcKey, activeProjectCount: ppmOverview.summary.activeProjectCount,
    pendingDemandCount: decision.pendingDemandCount, pendingDemandBudget: decision.pendingDemandBudget, totalBac: decision.totalBac,
    totalAc: decision.totalAc, totalAcWithPending: decision.totalAcWithPending, pendingAcDelta: decision.pendingAcDelta,
    overallCpi: decision.overallCpi, overallHealth: decision.overallHealth, killListCount: decision.killList.length,
    severeDeviationCount: decision.severeDeviationCount, pendingChangeCount, pendingTimesheetCount,
    missingEstimateProjectCount: redlines.missingEstimateProjects.length, missingBaselineProjectCount: redlines.missingBaselineProjects.length,
    overBudgetPortfolioCount: redlines.overBudgetPortfolios.length, avgUtilizationPct: heatmap.summary.avgUtilizationPct,
    overloadedResourceCount: heatmap.summary.overloadedResourceCount, openHighRaidCount: highRaidCount, overdueMilestoneCount: overdueMilestones.length,
  };
  return {
    summary, killList: decision.killList,
    pendingDemands: pendingDemandsAll.slice(0, 4).map((d) => ({ code: d.code, title: d.title, estimatedBudget: d.estimatedBudget ?? 0 })),
    criticalProjects: redlines.criticalProjects, missingEstimateProjects: redlines.missingEstimateProjects,
    missingBaselineProjects: redlines.missingBaselineProjects, overBudgetPortfolios: redlines.overBudgetPortfolios,
    pendingChanges: pendingChangeRows.map((c) => ({ code: c.code, title: c.title, projectName: c.project.name, impactScheduleDays: c.impactScheduleDays ?? null, impactBudget: c.impactBudget ?? null })),
    highRaidItems: highRaidRows.map((r) => ({ code: r.code, title: r.title, severity: r.severity, projectName: r.project.name })),
    overdueMilestones: overdueMilestones.slice(0, 6),
  };
}

function buildInvestorSections(b: ExecutiveBriefFactBundle): AiBriefSection[] {
  const f = b.summary;
  const investBullets = b.pendingDemands.length > 0
    ? b.pendingDemands.map((d) => `• ${d.code} ${d.title}：申请预算 ${money(d.estimatedBudget)}`)
    : ["• 当前没有待评审的立项需求"];
  if (f.pendingDemandCount > 0) investBullets.push(`• 待拍板需求合计 ${f.pendingDemandCount} 项、申请总预算 ${money(f.pendingDemandBudget)}，建议按战略主题与预算帽占用优先排序拍板`);
  const killBullets = b.killList.length > 0
    ? b.killList.slice(0, 6).map((k) => `• ${k.code} ${k.name}：含待批 CPI ${k.cpiWithPending.toFixed(2)}，${k.reasons.length > 0 ? k.reasons.join("；") : "触发止损复核红线"}`)
    : ["• 当前无触发止损红线（CPI / SPI < 0.75 或未关闭严重级 RAID）的在途项目"];
  killBullets.push(`• 逾期里程碑 ${f.overdueMilestoneCount} 项，未闭环高危 RAID ${f.openHighRaidCount} 项`);
  return [
    {
      key: "invest_or_not", title: "决策一 · 投不投", badge: `待拍板 ${f.pendingDemandCount} 项`,
      summary: `当前共 ${f.pendingDemandCount} 项待拍板需求，申请总预算 ${money(f.pendingDemandBudget)}；在途项目 ${f.activeProjectCount} 个，组合整体 CPI ${f.overallCpi.toFixed(2)}（${EVM_HEALTH_LABELS[f.overallHealth]}）。`,
      bullets: investBullets.slice(0, 6),
    },
    {
      key: "how_much", title: "决策二 · 投多少", badge: `CPI ${f.overallCpi.toFixed(2)}`,
      summary: `已批口径总投入 AC ${money(f.totalAc)}，含待批口径 AC′ ${money(f.totalAcWithPending)}（待批人工敞口 +${money(f.pendingAcDelta)}）；预算总额 BAC ${money(f.totalBac)}。`,
      bullets: [
        `• 预算总额 BAC：${money(f.totalBac)}`, `• 已批口径 AC：${money(f.totalAc)}`,
        `• 含待批口径 AC′：${money(f.totalAcWithPending)}（待批人工尚未入账 +${money(f.pendingAcDelta)}）`,
        `• 组合整体 CPI ${f.overallCpi.toFixed(2)}，健康度「${EVM_HEALTH_LABELS[f.overallHealth]}」`,
      ],
    },
    {
      key: "keep_investing", title: "决策三 · 是否接着投", badge: f.killListCount > 0 ? `止损复核 ${f.killListCount} 项` : "无止损红线",
      summary: f.killListCount > 0
        ? `${f.killListCount} 个在途项目触发止损复核红线，另有 ${f.severeDeviationCount} 个项目处于严重偏差预警，需逐项决定追加、整改或止损。`
        : `当前无触发止损红线的在途项目${f.severeDeviationCount > 0 ? `，另有 ${f.severeDeviationCount} 个项目存在严重偏差预警` : ""}。`,
      bullets: killBullets.slice(0, 8),
    },
  ];
}

function buildPmoSections(b: ExecutiveBriefFactBundle): AiBriefSection[] {
  const f = b.summary;
  const approvalBullets = b.pendingChanges.length > 0
    ? b.pendingChanges.map((c) => {
        const days = c.impactScheduleDays != null ? `${c.impactScheduleDays > 0 ? "+" : ""}${c.impactScheduleDays} 天` : "未评估";
        return `• [变更] ${c.code} ${c.title}（${c.projectName}）：影响工期 ${days}、影响预算 ${c.impactBudget != null ? money(c.impactBudget) : "未评估"}`;
      })
    : ["• 当前没有待审批的变更单"];
  approvalBullets.push(`• 待审立项需求 ${f.pendingDemandCount} 项（申请预算 ${money(f.pendingDemandBudget)}）`, `• 待审工时单 ${f.pendingTimesheetCount} 项`);
  const redlineBullets = [
    ...b.missingEstimateProjects.slice(0, 3).map((p) => `• 缺估算：${p.name}（${p.unestimatedLeafCount} 项叶子任务缺估算工时）`),
    ...b.missingBaselineProjects.slice(0, 3).map((p) => `• 未设生效基线：${p.name}`),
    ...b.overBudgetPortfolios.slice(0, 3).map((p) => `• 超预算帽：组合「${p.name}」${p.budgetCapUsagePct != null ? `（占用 ${Math.round(p.budgetCapUsagePct)}%）` : ""}`),
  ];
  if (redlineBullets.length === 0) redlineBullets.push("• 当前无缺估算、缺基线或超预算帽提醒");
  const riskBullets = [
    ...b.highRaidItems.slice(0, 4).map((r) => `• [${r.severity === "CRITICAL" ? "严重" : "高危"}] ${r.code} ${r.title}（${r.projectName}）`),
    ...b.overdueMilestones.slice(0, 3).map((ms) => `• 逾期 ${ms.overdueDays} 天里程碑：${ms.title}（${ms.projectName} · ${ms.wbsCode}）`),
  ];
  if (riskBullets.length === 0) riskBullets.push("• 当前无未闭环高危 RAID 或逾期里程碑");
  riskBullets.push(`• 本周资源池平均负载 ${f.avgUtilizationPct}%，超载 ${f.overloadedResourceCount} 人`);
  const redlineTotal = f.missingEstimateProjectCount + f.missingBaselineProjectCount + f.overBudgetPortfolioCount;
  return [
    {
      key: "approval_backlog", title: "治理一 · 审批堵点",
      badge: `堵点 ${f.pendingChangeCount + f.pendingDemandCount + f.pendingTimesheetCount} 项`,
      summary: `待批变更 ${f.pendingChangeCount} 项、待审立项需求 ${f.pendingDemandCount} 项、待审工时单 ${f.pendingTimesheetCount} 项，构成当前主要审批堵点。`,
      bullets: approvalBullets.slice(0, 8),
    },
    {
      key: "governance_redlines", title: "治理二 · 制度红线", badge: `红线提醒 ${redlineTotal} 项`,
      summary: `缺估算项目 ${f.missingEstimateProjectCount} 个、未设生效基线项目 ${f.missingBaselineProjectCount} 个、超预算帽组合 ${f.overBudgetPortfolioCount} 个。`,
      bullets: redlineBullets.slice(0, 8),
    },
    {
      key: "capacity_and_risks", title: "治理三 · 资源负载与高危风险", badge: `超载 ${f.overloadedResourceCount} 人`,
      summary: `本周资源池平均负载 ${f.avgUtilizationPct}%、超载 ${f.overloadedResourceCount} 人；未闭环高危 RAID ${f.openHighRaidCount} 项，逾期里程碑 ${f.overdueMilestoneCount} 项。`,
      bullets: riskBullets.slice(0, 8),
    },
  ];
}

function buildRuleBasedActionItems(perspective: AiBriefPerspective, b: ExecutiveBriefFactBundle): string[] {
  const f = b.summary;
  const items: string[] = [];
  if (perspective === "investor") {
    if (f.pendingDemandCount > 0) items.push(`优先完成 ${f.pendingDemandCount} 项待拍板需求评审（申请预算 ${money(f.pendingDemandBudget)}），明确投 / 不投结论`);
    items.push(`持续监控已批口径 AC ${money(f.totalAc)} 与含待批口径 AC′ ${money(f.totalAcWithPending)} 的敞口，推动待批工时及时审批入账`);
    items.push(f.killListCount > 0 ? `对 ${f.killListCount} 个止损复核项目逐项决策（整改、追加变更或止损退出）` : "继续按周复核在途项目 CPI / SPI 与严重偏差预警");
    if (f.overBudgetPortfolioCount > 0) items.push(`复核 ${f.overBudgetPortfolioCount} 个超预算帽组合的追加预算特批申请`);
  } else {
    if (f.pendingChangeCount > 0) items.push(`优先清理 ${f.pendingChangeCount} 项待批变更单，避免工期与预算影响悬而未决`);
    if (f.pendingTimesheetCount > 0) items.push(`推动 ${f.pendingTimesheetCount} 项待审工时单完成审批，减少含待批口径失真`);
    if (f.missingEstimateProjectCount + f.missingBaselineProjectCount > 0) items.push(`补齐治理底线：${f.missingEstimateProjectCount} 个项目缺估算、${f.missingBaselineProjectCount} 个项目未设生效基线`);
    if (f.overloadedResourceCount > 0) items.push(`协调 ${f.overloadedResourceCount} 名超载成员的项目排期或资源替换`);
    if (f.openHighRaidCount > 0 || f.overdueMilestoneCount > 0) items.push(`督办 ${f.openHighRaidCount} 项未闭环高危 RAID 与 ${f.overdueMilestoneCount} 项逾期里程碑闭环`);
  }
  for (const text of ["保持周度经营 / 治理数据回写，确保驾驶舱事实与项目台账一致", "关注下周待审需求与变更单变动，提前准备决策材料"]) {
    if (items.length >= 3) break;
    items.push(text);
  }
  return items.slice(0, 5);
}

/** 确定性规则引擎：固定三段结构 + 中文事实描述 + 3–5 条行动清单。 */
export function buildRuleBasedExecutiveBrief(perspective: AiBriefPerspective, b: ExecutiveBriefFactBundle): ExecutiveBriefContent {
  const f = b.summary;
  const sections = perspective === "investor" ? buildInvestorSections(b) : buildPmoSections(b);
  const totalBacklog = f.pendingChangeCount + f.pendingDemandCount + f.pendingTimesheetCount;
  const redlineTotal = f.missingEstimateProjectCount + f.missingBaselineProjectCount + f.overBudgetPortfolioCount;
  let headline: string;
  if (perspective === "investor") {
    if (f.killListCount > 0) headline = `组合整体 CPI ${f.overallCpi.toFixed(2)}，${f.killListCount} 个在途项目触发止损复核，需优先守住投入底线`;
    else if (f.overallHealth === "CRITICAL") headline = `组合整体 CPI ${f.overallCpi.toFixed(2)} 处于${EVM_HEALTH_LABELS[f.overallHealth]}，应收紧新增投入并复核在途项目`;
    else if (f.pendingDemandCount > 0) headline = `组合整体 CPI ${f.overallCpi.toFixed(2)}，本周有 ${f.pendingDemandCount} 项需求（申请预算 ${money(f.pendingDemandBudget)}）待拍板`;
    else headline = `组合整体 CPI ${f.overallCpi.toFixed(2)}，整体运行「${EVM_HEALTH_LABELS[f.overallHealth]}」，暂无待拍板需求`;
  } else {
    headline = `本周审批堵点 ${totalBacklog} 项（变更 ${f.pendingChangeCount} / 需求 ${f.pendingDemandCount} / 工时 ${f.pendingTimesheetCount}），红线提醒 ${redlineTotal} 项，${f.overloadedResourceCount} 人超载`;
  }
  return { headline, sections, actionItems: buildRuleBasedActionItems(perspective, b) };
}

const BRIEF_SYSTEM_PROMPT = [
  "你是企业总经理 / PMO 总监的经营管理参谋，负责基于给定的实时经营事实写结构化简报。",
  "只输出一个 JSON 对象，不要输出解释性文字或代码围栏。",
  '字段：{"headline":"一句话核心结论","sections":[{"key":"板块key","badge":"短标签","summary":"板块结论","bullets":["• 要点"]}],"actionItems":["行动项"]}',
  "硬性约束：只能引用事实 JSON 中出现的数字、项目编号与人名，严禁编造任何未出现的数字、项目或承诺；全部中文表述，禁止英文状态枚举；",
  "sections 必须严格使用给定视角的固定 key 且三项齐全，每项 bullets 至少 1 条、至多 6 条；actionItems 3–5 条。",
].join("\n");

const llmBriefSectionSchema = z.object({ key: z.string(), badge: z.string().optional().default(""), summary: z.string().optional().default(""), bullets: z.array(z.string()).optional().default([]) });
const llmBriefSchema = z.object({ headline: z.string().optional().default(""), sections: z.array(llmBriefSectionSchema).optional().default([]), actionItems: z.array(z.string()).optional().default([]) });

type LlmBriefSection = { key: string; badge?: string; summary?: string; bullets?: string[] };
function mergeLlmSections(perspective: AiBriefPerspective, llmSections: LlmBriefSection[], ruleSections: AiBriefSection[]): AiBriefSection[] {
  return SECTION_SPECS[perspective].map((spec, index) => {
    const fallback = ruleSections[index];
    const hit = llmSections.find((s) => s.key === spec.key);
    const bullets = (hit?.bullets ?? []).map((x) => clampText(x, 300)).filter(Boolean).slice(0, 6);
    const summary = clampText(hit?.summary, 600);
    return {
      key: spec.key, title: spec.title, badge: clampText(hit?.badge, 30) || fallback.badge,
      summary: summary || fallback.summary, bullets: bullets.length > 0 ? bullets : fallback.bullets,
    };
  });
}

/** 导出整洁 Markdown（直接适配飞书 / 企业微信 / 微信粘贴）。 */
export function formatExecutiveBriefMarkdown(brief: AiExecutiveBriefResponse): string {
  const f = brief.facts;
  const engineText = brief.engine === "llm" ? `AI 模型增强${brief.model ? `（${brief.model}）` : ""}` : "内置规则引擎";
  const lines: string[] = [
    `# ${PERSPECTIVE_TITLES[brief.perspective]} · ${f.workspaceName}`, "",
    `> 生成时间：${brief.generatedAt} ｜ 数据日期：${f.todayUtcKey} ｜ 引擎：${engineText}`, "",
    `**核心结论：** ${brief.headline}`, "", "## 核心数据锚点",
    `- 在途项目 ${f.activeProjectCount} 个 ｜ 待拍板需求 ${f.pendingDemandCount} 项（申请预算 ${money(f.pendingDemandBudget)}）`,
    `- 预算总额 BAC ${money(f.totalBac)} ｜ 已批口径 AC ${money(f.totalAc)} ｜ 含待批口径 AC′ ${money(f.totalAcWithPending)}（待批敞口 +${money(f.pendingAcDelta)}）`,
    `- 组合整体 CPI ${f.overallCpi.toFixed(2)}（${EVM_HEALTH_LABELS[f.overallHealth]}）｜ 止损复核 ${f.killListCount} 项 ｜ 严重偏差预警 ${f.severeDeviationCount} 项`,
    `- 待批变更 ${f.pendingChangeCount} 项 ｜ 待审工时 ${f.pendingTimesheetCount} 项 ｜ 平均负载 ${f.avgUtilizationPct}% ｜ 超载 ${f.overloadedResourceCount} 人`,
    `- 缺估算项目 ${f.missingEstimateProjectCount} 个 ｜ 缺基线项目 ${f.missingBaselineProjectCount} 个 ｜ 超预算帽组合 ${f.overBudgetPortfolioCount} 个`,
    `- 未闭环高危 RAID ${f.openHighRaidCount} 项 ｜ 逾期里程碑 ${f.overdueMilestoneCount} 项`, "",
  ];
  for (const section of brief.sections) {
    lines.push(`## ${section.title}（${section.badge}）`, section.summary, "");
    if (section.bullets.length > 0) lines.push(...section.bullets, "");
  }
  lines.push("## 行动清单");
  brief.actionItems.forEach((item, index) => lines.push(`${index + 1}. ${item}`));
  lines.push("", "---", "本简报由 OrbitPlan 基于服务端实时查库事实自动生成，所有数字均以企业驾驶舱口径为准。");
  return lines.join("\n");
}

const BRIEF_FALLBACK_REASONS: Record<string, string> = {
  unconfigured: "未配置模型密钥，已使用内置规则引擎生成", invalid_url: "模型服务地址配置无效，已使用内置规则引擎生成",
  timeout: "模型响应超时，已自动切换内置规则引擎", network_error: "模型服务网络异常，已自动切换内置规则引擎",
  invalid_json: "模型输出无法解析为 JSON，已自动切换内置规则引擎", schema_mismatch: "模型输出结构不符合约定，已自动切换内置规则引擎",
};

export interface GenerateExecutiveBriefParams {
  now?: Date; env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; timeoutMs?: number;
}

function buildBriefUserPrompt(perspective: AiBriefPerspective, b: ExecutiveBriefFactBundle): string {
  return [
    `简报视角：${perspective === "investor" ? "investor（总经理 / 投资人）" : "pmo（PMO 总监）"}`,
    `固定板块（key 与标题，必须齐全）：${JSON.stringify(SECTION_SPECS[perspective])}`,
    `实时事实 JSON：${JSON.stringify(b)}`,
    "请严格基于上述事实输出 JSON 简报。",
  ].join("\n");
}

/** 主入口：先尝试大模型归纳，失败或未配置时无缝降级到确定性规则引擎。 */
export async function generateExecutiveBrief(
  perspective: AiBriefPerspective,
  bundle: ExecutiveBriefFactBundle,
  params: GenerateExecutiveBriefParams = {}
): Promise<AiExecutiveBriefResponse> {
  const now = params.now ?? new Date();
  const generatedAt = now.toISOString();
  const rules = buildRuleBasedExecutiveBrief(perspective, bundle);
  const llm = await requestAiJson({
    systemPrompt: BRIEF_SYSTEM_PROMPT, userPrompt: buildBriefUserPrompt(perspective, bundle),
    schema: llmBriefSchema, temperature: 0.2, maxTokens: 3000,
    env: params.env, fetchImpl: params.fetchImpl, timeoutMs: params.timeoutMs,
  });

  let engine: AiEngineSource = "rules";
  let model: string | null = null;
  let fallbackReason: string | null = null;
  let content: ExecutiveBriefContent = rules;
  if (llm.ok) {
    engine = "llm";
    model = llm.model;
    const llmHeadline = clampText(llm.data.headline, 200);
    const llmActions = (llm.data.actionItems ?? []).map((x) => clampText(x, 200)).filter(Boolean).slice(0, 5);
    content = {
      headline: llmHeadline || rules.headline,
      sections: mergeLlmSections(perspective, llm.data.sections ?? [], rules.sections),
      actionItems: llmActions.length > 0 ? llmActions : rules.actionItems,
    };
  } else {
    fallbackReason = llm.reason === "http_error"
      ? `模型服务返回异常状态 ${llm.status ?? 0}，已自动切换内置规则引擎`
      : (BRIEF_FALLBACK_REASONS[llm.reason] ?? "模型调用失败，已自动切换内置规则引擎");
  }

  const response: AiExecutiveBriefResponse = {
    ok: true, perspective, engine, model, fallbackReason, generatedAt,
    headline: content.headline, sections: content.sections, actionItems: content.actionItems,
    facts: bundle.summary, markdown: "",
  };
  response.markdown = formatExecutiveBriefMarkdown(response);
  return response;
}
