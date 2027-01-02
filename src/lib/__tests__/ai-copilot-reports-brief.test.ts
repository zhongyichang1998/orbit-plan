import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO, WorkspaceRole, WorkspaceType } from "@/types/domain";
import type { AiExecutiveBriefFacts, AiReportFactsSummary } from "@/lib/ai/types";

const requireApiAuthMock = vi.fn();
const canManageProjectMock = vi.fn();
const buildApprovalsProjectFilterMock = vi.fn((...args: unknown[]) => {
  void args;
  return {};
});
const checkRateLimitSharedMock = vi.fn();
const requestAiJsonMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const loadWorkspacePpmOverviewMock = vi.fn();

const projectFindFirstMock = vi.fn();
const statusReportCreateMock = vi.fn();
const wbsTaskFindManyMock = vi.fn();
const projectBaselineFindFirstMock = vi.fn();
const raidItemFindManyMock = vi.fn();
const raidItemCountMock = vi.fn();
const timesheetProjectApprovalCountMock = vi.fn();
const workspaceMemberFindManyMock = vi.fn();
const resourceProfileFindManyMock = vi.fn();
const resourceAllocationFindManyMock = vi.fn();
const workspaceHolidayFindManyMock = vi.fn();
const userTimeOffFindManyMock = vi.fn();
const transactionMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-access", () => ({
  canManageProject: (...args: unknown[]) => canManageProjectMock(...args),
  buildApprovalsProjectFilter: (...args: unknown[]) => buildApprovalsProjectFilterMock(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimitShared: (...args: unknown[]) => checkRateLimitSharedMock(...args),
}));

vi.mock("@/lib/ai/client", () => ({
  requestAiJson: (...args: unknown[]) => requestAiJsonMock(...args),
}));

vi.mock("@/lib/project-finance", () => ({
  loadProjectFinanceBundle: (...args: unknown[]) => loadProjectFinanceBundleMock(...args),
  loadWorkspacePpmOverview: (...args: unknown[]) => loadWorkspacePpmOverviewMock(...args),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: { findFirst: (...args: unknown[]) => projectFindFirstMock(...args) },
    statusReport: { create: (...args: unknown[]) => statusReportCreateMock(...args) },
    wbsTask: { findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args) },
    projectBaseline: { findFirst: (...args: unknown[]) => projectBaselineFindFirstMock(...args) },
    raidItem: {
      findMany: (...args: unknown[]) => raidItemFindManyMock(...args),
      count: (...args: unknown[]) => raidItemCountMock(...args),
    },
    timesheetProjectApproval: { count: (...args: unknown[]) => timesheetProjectApprovalCountMock(...args) },
    workspaceMember: { findMany: (...args: unknown[]) => workspaceMemberFindManyMock(...args) },
    resourceProfile: { findMany: (...args: unknown[]) => resourceProfileFindManyMock(...args) },
    resourceAllocation: { findMany: (...args: unknown[]) => resourceAllocationFindManyMock(...args) },
    workspaceHoliday: { findMany: (...args: unknown[]) => workspaceHolidayFindManyMock(...args) },
    userTimeOff: { findMany: (...args: unknown[]) => userTimeOffFindManyMock(...args) },
    $transaction: (...args: unknown[]) => transactionMock(...args),
  },
}));

import {
  clampRecommendedRag,
  deriveObjectiveReportRag,
  generateAiStatusReportDraft,
  type ProjectReportFacts,
  type ReportRagRecommendation,
} from "@/lib/ai/report-drafter";
import {
  aiExecutiveBriefInputSchema,
  buildRuleBasedExecutiveBrief,
  formatExecutiveBriefMarkdown,
  generateExecutiveBrief,
  type ExecutiveBriefFactBundle,
} from "@/lib/ai/executive-brief";
import { POST as statusReportDraftRoute } from "@/app/api/v1/projects/[projectId]/ai/status-report-draft/route";
import { POST as executiveBriefRoute } from "@/app/api/v1/ai/executive-brief/route";

function makeAuth(overrides: { role?: WorkspaceRole; workspaceType?: WorkspaceType; canManagePortfolio?: boolean } = {}): AuthContextDTO {
  const role = overrides.role ?? "OWNER";
  return {
    user: {
      id: "u-owner", email: "owner@orbitplan.local", name: "总经理",
      avatarUrl: null, locale: "zh-CN", mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: "ws-1", name: "星轨科技", slug: "orbit", type: overrides.workspaceType ?? "ENTERPRISE",
      description: null, enforceDemandIntake: true, financialClosedThrough: null,
      role, memberCount: 8, projectCount: 4,
    },
    role,
    permissions: {
      canManageWorkspace: role === "OWNER",
      canManagePortfolio: overrides.canManagePortfolio ?? (role === "OWNER" || role === "ADMIN" || role === "PMO"),
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: role !== "VIEWER" && role !== "MEMBER",
    },
    workspaces: [],
  };
}

function postReq(path: string, body?: unknown) {
  return body === undefined
    ? new NextRequest(`http://localhost${path}`, { method: "POST" })
    : new NextRequest(`http://localhost${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
}

function makeReportFacts(overrides: Partial<AiReportFactsSummary> = {}): AiReportFactsSummary {
  return {
    progress: 62, cpi: 0.82, spi: 0.8, cpiWithPending: 0.78, budgetBurnPct: 71,
    evmHealth: "CRITICAL", evmHealthWithPending: "CRITICAL", pendingLaborCost: 12000,
    unestimatedLeafCount: 2, newlyCompletedCount: 1, delayedTaskCount: 1, maxDelayDays: 6,
    openHighRaidCount: 1, criticalRaidCount: 1, ...overrides,
  };
}

function makeReportFactData(overrides: Partial<ProjectReportFacts> = {}): ProjectReportFacts {
  return {
    projectName: "企业官网改版", projectCode: "PRJ-1", hasBaseline: true, facts: makeReportFacts(),
    newlyCompleted: [{ wbsCode: "1.1", title: "首页视觉定稿", progress: 100, status: "DONE", endDate: "2027-01-02", endVarianceDays: null, progressVariance: null }],
    activeOrNext: [{ wbsCode: "1.2", title: "多语言内容迁移", progress: 45, status: "IN_PROGRESS", endDate: "2027-01-15", endVarianceDays: null, progressVariance: null }],
    delayedTasks: [{ wbsCode: "2.1", title: "CMS 接口联调", progress: 30, status: "IN_PROGRESS", endDate: "2027-01-08", endVarianceDays: 6, progressVariance: -20 }],
    openHighRaid: [{ code: "RAID-001", title: "第三方支付资质未获批", type: "RISK", severity: "CRITICAL", status: "OPEN", dueDate: "2027-01-10" }],
    ...overrides,
  };
}

function makeBriefFacts(overrides: Partial<AiExecutiveBriefFacts> = {}): AiExecutiveBriefFacts {
  return {
    workspaceName: "星轨科技", todayUtcKey: "2027-01-02", activeProjectCount: 4,
    pendingDemandCount: 2, pendingDemandBudget: 150000, totalBac: 1200000, totalAc: 480000,
    totalAcWithPending: 512000, pendingAcDelta: 32000, overallCpi: 0.86, overallHealth: "WATCH",
    killListCount: 1, severeDeviationCount: 2, pendingChangeCount: 3, pendingTimesheetCount: 5,
    missingEstimateProjectCount: 1, missingBaselineProjectCount: 2, overBudgetPortfolioCount: 1,
    avgUtilizationPct: 96, overloadedResourceCount: 3, openHighRaidCount: 4, overdueMilestoneCount: 2,
    ...overrides,
  };
}

function makeBriefBundle(overrides: Partial<ExecutiveBriefFactBundle> = {}): ExecutiveBriefFactBundle {
  return {
    summary: makeBriefFacts(),
    killList: [{ projectId: "p-kill", code: "PRJ-K", name: "海外站点迁移", cpiWithPending: 0.68, health: "CRITICAL", reasons: ["含待批工时 CPI 低于 0.75"] }],
    pendingDemands: [{ code: "DEM-1", title: "CRM 升级", estimatedBudget: 100000 }, { code: "DEM-2", title: "数据中台二期", estimatedBudget: 50000 }],
    criticalProjects: [{ projectId: "p-kill", code: "PRJ-K", name: "海外站点迁移", cpiWithPending: 0.68, health: "CRITICAL" }],
    missingEstimateProjects: [{ projectId: "p-2", code: "PRJ-2", name: "供应链看板", unestimatedLeafCount: 7 }],
    missingBaselineProjects: [{ projectId: "p-3", code: "PRJ-3", name: "官网改版" }, { projectId: "p-4", code: "PRJ-4", name: "移动端重构" }],
    overBudgetPortfolios: [{ portfolioId: "pf-1", code: "PF-1", name: "增长组合", budgetCapUsagePct: 108 }],
    pendingChanges: [{ code: "CHG-1", title: "新增多语言范围", projectName: "官网改版", impactScheduleDays: 5, impactBudget: 20000 }],
    highRaidItems: [{ code: "RAID-1", title: "第三方资质审批逾期", severity: "CRITICAL", projectName: "海外站点迁移" }],
    overdueMilestones: [{ title: "支付网关联调完成", wbsCode: "3.2", projectName: "海外站点迁移", overdueDays: 4 }],
    ...overrides,
  };
}

const reportTaskRows = [
  {
    id: "t-1", wbsCode: "1.1", title: "首页视觉定稿", type: "TASK", status: "DONE", progress: 100,
    startDate: new Date("2026-12-20T00:00:00.000Z"), endDate: new Date("2026-12-31T00:00:00.000Z"),
    updatedAt: new Date(Date.now() - 86400000),
  },
  {
    id: "t-2", wbsCode: "1.2", title: "多语言内容迁移", type: "TASK", status: "IN_PROGRESS", progress: 45,
    startDate: new Date("2027-01-01T00:00:00.000Z"), endDate: new Date("2027-01-20T00:00:00.000Z"),
    updatedAt: new Date(Date.now() - 2 * 86400000),
  },
];

const reportEvmFixture = {
  cpi: 0.82, spi: 0.8, cpiWithPending: 0.78, budgetBurnPct: 71,
  health: "CRITICAL", healthWithPending: "CRITICAL", pendingLaborCost: 12000, unestimatedLeafCount: 2,
};

const reportRaidFixture = [
  {
    code: "RAID-001", title: "第三方支付资质未获批", type: "RISK", severity: "CRITICAL",
    status: "OPEN", dueDate: new Date("2027-01-10T00:00:00.000Z"),
  },
];

describe("周报反西瓜与长度红线", () => {
  it("双口径任一 CRITICAL 时即使模型全绿也强制 overall 为 RED", () => {
    const facts = makeReportFacts({
      evmHealth: "HEALTHY", evmHealthWithPending: "CRITICAL", cpi: 1.02, spi: 1.0,
      delayedTaskCount: 0, maxDelayDays: 0, openHighRaidCount: 0, criticalRaidCount: 0,
    });
    const objective = deriveObjectiveReportRag(facts);
    expect(objective.overall).toBe("RED");
    const candidate: ReportRagRecommendation = { overall: "GREEN", schedule: "GREEN", scope: "GREEN", risk: "GREEN" };
    const clamped = clampRecommendedRag(candidate, objective, facts);
    expect(clamped.overall).toBe("RED");
    expect(clamped.schedule).toBe("GREEN");
    expect(clamped.scope).toBe("GREEN");
    expect(clamped.risk).toBe("GREEN");
  });

  it("单调钳制绝不降级任何客观分项严厉度，允许模型更保守", () => {
    const objective: ReportRagRecommendation = { overall: "RED", schedule: "RED", scope: "AMBER", risk: "AMBER" };
    const clamped = clampRecommendedRag(
      { overall: "GREEN", schedule: "AMBER", scope: "GREEN", risk: "RED" },
      objective,
      { evmHealth: "WATCH", evmHealthWithPending: "WATCH" }
    );
    expect(clamped).toEqual({ overall: "RED", schedule: "RED", scope: "AMBER", risk: "RED" });
  });

  it("无 Key 时降级为规则引擎且所有字段满足 POST /reports 长度上限", async () => {
    requestAiJsonMock.mockResolvedValue({ ok: false, reason: "unconfigured", status: null });
    const draft = await generateAiStatusReportDraft({ facts: makeReportFactData(), input: {} });
    expect(draft.engine).toBe("rules");
    expect(draft.model).toBeNull();
    expect(draft.fallbackReason).toContain("未配置");
    expect(draft.summary.length).toBeGreaterThan(0);
    expect(draft.summary.length).toBeLessThanOrEqual(2000);
    expect(draft.accomplishments.length).toBeLessThanOrEqual(4000);
    expect(draft.nextWeekPlan.length).toBeLessThanOrEqual(4000);
    expect(draft.blockers.length).toBeLessThanOrEqual(4000);
    expect(draft.periodLabel.length).toBeGreaterThan(0);
    expect(draft.periodLabel.length).toBeLessThanOrEqual(80);
    expect(draft.recommendedRag).toEqual(deriveObjectiveReportRag(draft.facts));
    expect(draft.blockers).toContain("RAID-001");
    expect(draft.summary).toContain("待批人工");
    expect(draft.summary).toContain("缺估算");
  });

  it("LLM 返回超长文本与洗绿 overall=GREEN 时自动截断并锁定 RED", async () => {
    requestAiJsonMock.mockResolvedValue({
      ok: true,
      engine: "llm",
      model: "deepseek-chat",
      data: {
        summary: "甲".repeat(2500),
        accomplishments: "乙".repeat(4500),
        nextWeekPlan: "丙".repeat(4500),
        blockers: "丁".repeat(4500),
        recommendedRag: { overall: "GREEN", schedule: "GREEN", scope: "GREEN", risk: "GREEN" },
      },
    });
    const draft = await generateAiStatusReportDraft({ facts: makeReportFactData(), input: { periodLabel: "2027年第1周" } });
    expect(draft.engine).toBe("llm");
    expect(draft.model).toBe("deepseek-chat");
    expect(draft.fallbackReason).toBeNull();
    expect(draft.periodLabel).toBe("2027年第1周");
    expect(draft.summary).toHaveLength(2000);
    expect(draft.accomplishments).toHaveLength(4000);
    expect(draft.nextWeekPlan).toHaveLength(4000);
    expect(draft.blockers).toHaveLength(4000);
    expect(draft.recommendedRag.overall).toBe("RED");
    expect(draft.recommendedRag.schedule).toBe("RED");
  });

  it("LLM 返回空串段落时自动回填规则引擎内容", async () => {
    requestAiJsonMock.mockResolvedValue({
      ok: true,
      engine: "llm",
      model: "deepseek-chat",
      data: { summary: "", accomplishments: "", nextWeekPlan: "", blockers: "", recommendedRag: { overall: "AMBER" } },
    });
    const draft = await generateAiStatusReportDraft({ facts: makeReportFactData(), input: {} });
    expect(draft.engine).toBe("llm");
    expect(draft.summary.length).toBeGreaterThan(0);
    expect(draft.accomplishments.length).toBeGreaterThan(0);
    expect(draft.nextWeekPlan.length).toBeGreaterThan(0);
    expect(draft.blockers).toContain("RAID-001");
    // 客观 overall 为 RED，模型只给 AMBER 也必须被抬升为 RED
    expect(draft.recommendedRag.overall).toBe("RED");
  });
});

describe("经营 / 治理简报结构与 Markdown 导出", () => {
  it("investor 视角规则引擎产出固定三板块，含待拍板预算、AC/AC′ 敞口与止损清单", () => {
    const content = buildRuleBasedExecutiveBrief("investor", makeBriefBundle());
    expect(content.sections.map((s) => s.key)).toEqual(["invest_or_not", "how_much", "keep_investing"]);
    expect(content.sections.map((s) => s.title)).toEqual(["决策一 · 投不投", "决策二 · 投多少", "决策三 · 是否接着投"]);

    const investBullets = content.sections[0].bullets.join("\n");
    expect(content.sections[0].summary).toContain("¥150,000");
    expect(investBullets).toContain("CRM 升级");
    expect(investBullets).toContain("¥100,000");

    const howMuch = content.sections[1];
    expect(howMuch.summary).toContain("AC ¥480,000");
    expect(howMuch.summary).toContain("AC′ ¥512,000");
    expect(howMuch.summary).toContain("BAC ¥1,200,000");

    const keep = content.sections[2];
    expect(keep.summary).toContain("1 个在途项目");
    expect(keep.bullets.join("\n")).toContain("海外站点迁移");
    expect(keep.bullets.join("\n")).toContain("0.68");
    expect(content.actionItems.length).toBeGreaterThanOrEqual(3);
    expect(content.actionItems.length).toBeLessThanOrEqual(5);
  });

  it("pmo 视角规则引擎产出固定三板块，准确反映待批变更、制度红线与超载人数", () => {
    const content = buildRuleBasedExecutiveBrief("pmo", makeBriefBundle());
    expect(content.sections.map((s) => s.key)).toEqual(["approval_backlog", "governance_redlines", "capacity_and_risks"]);

    const approval = content.sections[0];
    expect(approval.summary).toContain("待批变更 3 项");
    expect(approval.summary).toContain("待审立项需求 2 项");
    expect(approval.summary).toContain("待审工时单 5 项");
    expect(approval.bullets.join("\n")).toContain("CHG-1");

    const redline = content.sections[1];
    expect(redline.summary).toContain("缺估算项目 1 个");
    expect(redline.summary).toContain("未设生效基线项目 2 个");
    expect(redline.summary).toContain("超预算帽组合 1 个");
    expect(redline.bullets.join("\n")).toContain("供应链看板");

    const capacity = content.sections[2].summary;
    expect(capacity).toContain("平均负载 96%");
    expect(capacity).toContain("超载 3 人");
    expect(capacity).toContain("未闭环高危 RAID 4 项");
    expect(capacity).toContain("逾期里程碑 2 项");
  });

  it("LLM 路径返回 engine=llm 与 model，缺项自动补规则兜底且 Markdown 含标题、锚点与三大板块", async () => {
    requestAiJsonMock.mockResolvedValue({
      ok: true,
      engine: "llm",
      model: "deepseek-chat",
      data: {
        headline: "模型结论：先拍板 CRM 升级，再处置海外站点止损",
        sections: [
          { key: "invest_or_not", badge: "待拍板 2 项", summary: "模型投不投结论", bullets: ["• 优先评审 CRM 升级"] },
          { key: "how_much", badge: "CPI 0.86", summary: "模型投多少结论", bullets: ["• 已批口径 AC ¥480,000"] },
        ],
        actionItems: ["行动一", "行动二", "行动三"],
      },
    });
    const brief = await generateExecutiveBrief("investor", makeBriefBundle(), { now: new Date("2027-01-02T03:00:00.000Z") });
    expect(brief.engine).toBe("llm");
    expect(brief.model).toBe("deepseek-chat");
    expect(brief.fallbackReason).toBeNull();
    expect(brief.headline).toBe("模型结论：先拍板 CRM 升级，再处置海外站点止损");
    expect(brief.sections.map((s) => s.key)).toEqual(["invest_or_not", "how_much", "keep_investing"]);
    expect(brief.sections[0].summary).toBe("模型投不投结论");
    // 模型缺失的第三个板块自动回填规则引擎内容，禁止空列表
    expect(brief.sections[2].summary.length).toBeGreaterThan(0);
    expect(brief.sections[2].bullets.length).toBeGreaterThan(0);
    expect(brief.actionItems).toEqual(["行动一", "行动二", "行动三"]);
    expect(brief.facts).toEqual(makeBriefFacts());

    const markdown = formatExecutiveBriefMarkdown(brief);
    expect(markdown).toContain("# AI 经营简报（总经理 / 投资人视角） · 星轨科技");
    expect(markdown).toContain("## 核心数据锚点");
    expect(markdown).toContain("预算总额 BAC ¥1,200,000");
    expect(markdown).toContain("AI 模型增强（deepseek-chat）");
    expect(markdown).toContain("## 决策一 · 投不投");
    expect(markdown).toContain("## 决策二 · 投多少");
    expect(markdown).toContain("## 决策三 · 是否接着投");
    expect(markdown).toContain("## 行动清单");
  });

  it("无 Key 时降级规则引擎并输出带引擎标注的 Markdown；非法视角返回中文校验文案", async () => {
    requestAiJsonMock.mockResolvedValue({ ok: false, reason: "unconfigured", status: null });
    const brief = await generateExecutiveBrief("pmo", makeBriefBundle());
    expect(brief.engine).toBe("rules");
    expect(brief.model).toBeNull();
    expect(brief.fallbackReason).toContain("未配置");
    expect(brief.markdown).toContain("# AI 治理简报（PMO 总监视角） · 星轨科技");
    expect(brief.markdown).toContain("内置规则引擎");
    expect(brief.markdown).toContain("## 治理一 · 审批堵点");

    const invalid = aiExecutiveBriefInputSchema.safeParse({ perspective: "cfo" });
    expect(invalid.success).toBe(false);
    if (!invalid.success) expect(invalid.error.issues[0]?.message).toBe("简报视角必须为 investor 或 pmo");
  });
});

describe("POST /api/v1/projects/[projectId]/ai/status-report-draft", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth({ role: "PROJECT_MANAGER" }), response: null });
    canManageProjectMock.mockResolvedValue({ ok: true, isProjectManager: true, ownerId: "u-owner" });
    checkRateLimitSharedMock.mockResolvedValue({ allowed: true, remaining: 9, retryAfterSeconds: 0 });
    projectFindFirstMock.mockResolvedValue({ id: "proj-1", code: "PRJ-1", name: "企业官网改版", progress: 62 });
    loadProjectFinanceBundleMock.mockResolvedValue({ evm: reportEvmFixture });
    wbsTaskFindManyMock.mockImplementation(async (args: { where?: { type?: string } }) =>
      args?.where?.type === "MILESTONE" ? [] : reportTaskRows
    );
    projectBaselineFindFirstMock.mockResolvedValue(null);
    raidItemFindManyMock.mockImplementation(async (args: { where?: { projectId?: string } }) =>
      args?.where?.projectId ? reportRaidFixture : []
    );
    requestAiJsonMock.mockResolvedValue({ ok: false, reason: "unconfigured", status: null });
  });

  it("未登录返回 401", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: null, response: Response.json({ error: "未登录" }, { status: 401 }) });
    const res = await statusReportDraftRoute(postReq("/api/v1/projects/proj-1/ai/status-report-draft", {}), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(res.status).toBe(401);
  });

  it("普通成员无管理权限返回 403", async () => {
    canManageProjectMock.mockResolvedValue({ ok: false, error: "仅项目经理或 PMO 可管理项目周报", status: 403 });
    const res = await statusReportDraftRoute(postReq("/api/v1/projects/proj-1/ai/status-report-draft", {}), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("跨空间访问返回 404", async () => {
    projectFindFirstMock.mockResolvedValue(null);
    const res = await statusReportDraftRoute(postReq("/api/v1/projects/other/ai/status-report-draft", {}), {
      params: Promise.resolve({ projectId: "other" }),
    });
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("共享限流触发返回 429 + Retry-After + no-store", async () => {
    checkRateLimitSharedMock.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 120 });
    const res = await statusReportDraftRoute(postReq("/api/v1/projects/proj-1/ai/status-report-draft", {}), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("120");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(checkRateLimitSharedMock).toHaveBeenCalledWith("ai:report:u-owner", { limit: 10, windowMs: 300000 });
  });

  it("正常调用返回 200 + no-store 且零写库（容忍空请求体）", async () => {
    const res = await statusReportDraftRoute(postReq("/api/v1/projects/proj-1/ai/status-report-draft"), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const payload = await res.json();
    expect(payload.ok).toBe(true);
    expect(payload.engine).toBe("rules");
    expect(payload.facts.cpi).toBe(0.82);
    expect(payload.facts.evmHealth).toBe("CRITICAL");
    expect(payload.facts.newlyCompletedCount).toBe(1);
    expect(payload.facts.openHighRaidCount).toBe(1);
    expect(payload.recommendedRag.overall).toBe("RED");
    expect(payload.summary).toContain("CPI 0.82");
    expect(payload.blockers).toContain("RAID-001");
    expect(statusReportCreateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/ai/executive-brief", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    checkRateLimitSharedMock.mockResolvedValue({ allowed: true, remaining: 9, retryAfterSeconds: 0 });
    loadWorkspacePpmOverviewMock.mockResolvedValue({
      summary: { totalBac: 1200000, totalAc: 480000, overallCpi: 0.86, overallHealth: "WATCH", activeProjectCount: 4, portfolios: [] },
      demands: [{ status: "SUBMITTED", estimatedBudget: 150000 }, { status: "REVIEWING", estimatedBudget: 50000 }],
      projectFinancials: [],
      portfolios: [],
      programs: [],
    });
    raidItemCountMock.mockImplementation(async (args: { where?: { type?: string } }) => (args?.where?.type === "CHANGE" ? 3 : 4));
    raidItemFindManyMock.mockImplementation(async (args: { where?: { projectId?: string; type?: string; severity?: unknown } }) => {
      if (args?.where?.projectId) return reportRaidFixture;
      if (args?.where?.type === "CHANGE") return [{ code: "CHG-1", title: "新增多语言范围", impactScheduleDays: 5, impactBudget: 20000, project: { name: "官网改版" } }];
      if (args?.where?.severity) return [{ code: "RAID-1", title: "资质审批逾期", severity: "CRITICAL", project: { name: "海外站点迁移" } }];
      return [];
    });
    timesheetProjectApprovalCountMock.mockResolvedValue(5);
    workspaceMemberFindManyMock.mockResolvedValue([]);
    resourceProfileFindManyMock.mockResolvedValue([]);
    resourceAllocationFindManyMock.mockResolvedValue([]);
    workspaceHolidayFindManyMock.mockResolvedValue([]);
    userTimeOffFindManyMock.mockResolvedValue([]);
    wbsTaskFindManyMock.mockImplementation(async (args: { where?: { type?: string } }) =>
      args?.where?.type === "MILESTONE"
        ? [{ title: "支付网关联调完成", wbsCode: "3.2", endDate: new Date("2020-01-01T00:00:00.000Z"), project: { name: "海外站点迁移" } }]
        : reportTaskRows
    );
    requestAiJsonMock.mockResolvedValue({ ok: false, reason: "unconfigured", status: null });
  });

  it("未登录返回 401", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: null, response: Response.json({ error: "未登录" }, { status: 401 }) });
    const res = await executiveBriefRoute(postReq("/api/v1/ai/executive-brief", { perspective: "investor" }));
    expect(res.status).toBe(401);
  });

  it("个人空间返回 400", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth({ workspaceType: "PERSONAL" }), response: null });
    const res = await executiveBriefRoute(postReq("/api/v1/ai/executive-brief", { perspective: "investor" }));
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await res.json()).error).toBe("AI 经营/治理简报仅支持企业工作空间");
  });

  it("PROJECT_MANAGER / MEMBER / VIEWER 均返回 403", async () => {
    for (const role of ["PROJECT_MANAGER", "MEMBER", "VIEWER"] as const) {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth({ role, canManagePortfolio: false }), response: null });
      const res = await executiveBriefRoute(postReq("/api/v1/ai/executive-brief", { perspective: "investor" }));
      expect(res.status).toBe(403);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect((await res.json()).error).toBe("仅总经理、管理员或 PMO 可生成经营/治理简报");
    }
  });

  it("非法 perspective 返回 400 中文文案", async () => {
    const res = await executiveBriefRoute(postReq("/api/v1/ai/executive-brief", { perspective: "cfo" }));
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await res.json()).error).toBe("简报视角必须为 investor 或 pmo");
  });

  it("共享限流触发返回 429 + Retry-After + no-store", async () => {
    checkRateLimitSharedMock.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 90 });
    const res = await executiveBriefRoute(postReq("/api/v1/ai/executive-brief", { perspective: "pmo" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("90");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(checkRateLimitSharedMock).toHaveBeenCalledWith("ai:brief:u-owner", { limit: 10, windowMs: 300000 });
  });

  it("OWNER 请求 investor 视角返回 200 + no-store，事实与服务端实时查库一致", async () => {
    const res = await executiveBriefRoute(postReq("/api/v1/ai/executive-brief", { perspective: "investor" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const payload = await res.json();
    expect(payload.ok).toBe(true);
    expect(payload.perspective).toBe("investor");
    expect(payload.engine).toBe("rules");
    expect(payload.sections.map((s: { key: string }) => s.key)).toEqual(["invest_or_not", "how_much", "keep_investing"]);
    expect(payload.facts.pendingDemandCount).toBe(2);
    expect(payload.facts.pendingDemandBudget).toBe(200000);
    expect(payload.facts.pendingChangeCount).toBe(3);
    expect(payload.facts.pendingTimesheetCount).toBe(5);
    expect(payload.facts.openHighRaidCount).toBe(4);
    expect(payload.facts.overdueMilestoneCount).toBe(1);
    expect(payload.markdown).toContain("# AI 经营简报（总经理 / 投资人视角） · 星轨科技");
  });

  it("PMO 请求 pmo 视角返回 200 + no-store，输出治理三板块", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth({ role: "PMO" }), response: null });
    const res = await executiveBriefRoute(postReq("/api/v1/ai/executive-brief", { perspective: "pmo" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const payload = await res.json();
    expect(payload.perspective).toBe("pmo");
    expect(payload.sections.map((s: { key: string }) => s.key)).toEqual(["approval_backlog", "governance_redlines", "capacity_and_risks"]);
    expect(payload.markdown).toContain("# AI 治理简报（PMO 总监视角） · 星轨科技");
  });
});
