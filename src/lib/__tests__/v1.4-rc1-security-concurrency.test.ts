import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { AuthContextDTO } from "@/types/domain";

const state = vi.hoisted(() => {
  const f = () => vi.fn();
  const models = {
    webhookEndpoint: { findFirst: f(), findMany: f(), update: f(), deleteMany: f() },
    webhookDelivery: { create: f(), deleteMany: f() },
    workspaceMember: { findFirst: f(), findUnique: f(), findMany: f(), count: f(), update: f(), delete: f(), deleteMany: f() },
    project: { findFirst: f(), findUnique: f(), findMany: f(), deleteMany: f() },
    projectMember: { findUnique: f(), findMany: f(), upsert: f() },
    timesheet: { findFirst: f(), findUnique: f(), update: f(), deleteMany: f() },
    timesheetEntry: { findMany: f(), aggregate: f(), deleteMany: f() },
    timesheetProjectApproval: { findMany: f(), update: f(), updateMany: f(), upsert: f(), deleteMany: f() },
    wbsTask: { findFirst: f(), findMany: f(), count: f(), deleteMany: f() },
    deliverable: { findMany: f(), count: f(), create: f(), deleteMany: f() },
    raidItem: { findFirst: f(), findMany: f(), count: f(), create: f(), delete: f(), deleteMany: f() },
    projectBaseline: { findMany: f(), findFirst: f(), updateMany: f(), create: f(), count: f(), deleteMany: f() },
    budgetLine: { findMany: f(), count: f(), create: f(), deleteMany: f() },
    portfolio: { findMany: f(), findFirst: f(), create: f(), deleteMany: f() },
    program: { findMany: f(), create: f(), deleteMany: f() },
    demandRequest: { findFirst: f(), findMany: f(), updateMany: f(), deleteMany: f() },
    jobRole: { findMany: f(), findFirst: f(), deleteMany: f() },
    resourceProfile: { findMany: f(), deleteMany: f() },
    resourceAllocation: { findMany: f(), deleteMany: f() },
    department: { findMany: f(), deleteMany: f() },
    workspace: { findUnique: f(), findMany: f(), updateMany: f() },
    user: { findUnique: f() },
    session: { findFirst: f(), delete: f() },
    notification: { deleteMany: f() },
    auditLog: { deleteMany: f() },
    personalTodo: { deleteMany: f() },
    userTimeOff: { findFirst: f(), create: f(), delete: f(), deleteMany: f() },
    workspaceHoliday: { deleteMany: f() },
  };
  const locks: string[] = [];
  const executeRawMock = vi.fn();
  const txMock: Record<string, unknown> = { ...models, $executeRaw: executeRawMock };
  const prisma: Record<string, unknown> = { ...models, $transaction: vi.fn() };
  return {
    models,
    prisma,
    txMock,
    executeRawMock,
    locks,
    requireApiAuth: vi.fn(),
    clearSessionCookie: vi.fn(),
    checkRateLimitShared: vi.fn(),
    emitGovernanceEvent: vi.fn(),
    getWorkspaceManagerUserIds: vi.fn(),
    recordAuditLog: vi.fn(),
    loadProjectFinanceBundle: vi.fn(),
    loadWorkspaceRateMap: vi.fn(),
    computeBudgetCapWarnings: vi.fn(),
    validateProgramPortfolioHierarchy: vi.fn(),
    provisionProjectFromDemand: vi.fn(),
    seedDemoSandboxes: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({ prisma: state.prisma }));
vi.mock("@/lib/auth", () => ({
  requireApiAuth: state.requireApiAuth,
  clearSessionCookie: state.clearSessionCookie,
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitShared: state.checkRateLimitShared }));
vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: state.emitGovernanceEvent,
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
  getWorkspaceManagerUserIds: state.getWorkspaceManagerUserIds,
  recordAuditLog: state.recordAuditLog,
}));
vi.mock("@/lib/project-finance", () => ({
  loadProjectFinanceBundle: state.loadProjectFinanceBundle,
  loadWorkspaceRateMap: state.loadWorkspaceRateMap,
  computeBudgetCapWarnings: state.computeBudgetCapWarnings,
  validateProgramPortfolioHierarchy: state.validateProgramPortfolioHierarchy,
}));
vi.mock("@/lib/demand-convert-provision", () => ({
  provisionProjectFromDemand: state.provisionProjectFromDemand,
}));
vi.mock("@/lib/demo-seed-core", () => ({
  seedDemoSandboxes: state.seedDemoSandboxes,
}));

import {
  validateWebhookUrl,
  validateWebhookUrlWithDns,
} from "@/lib/webhook";
import { deliverWebhookTest } from "@/lib/webhook-delivery";
import { assertWorkspaceMember } from "@/lib/workspace-member";
import { saveWeeklyTimesheet } from "@/lib/timesheets/save";
import { resetDemoSandboxes } from "@/lib/demo-reset";
import { POST as webhookTestPost } from "@/app/api/v1/webhooks/[endpointId]/test/route";
import { DELETE as raidDelete } from "@/app/api/v1/projects/[projectId]/raid/[itemId]/route";
import { POST as raidCreatePost } from "@/app/api/v1/projects/[projectId]/raid/route";
import { POST as deliverablePost } from "@/app/api/v1/projects/[projectId]/deliverables/route";
import { GET as portfoliosGet, POST as portfolioPost } from "@/app/api/v1/ppm/portfolios/route";
import { GET as programsGet } from "@/app/api/v1/ppm/programs/route";
import { GET as financeGet } from "@/app/api/v1/projects/[projectId]/finance/route";
import { GET as budgetsGet } from "@/app/api/v1/projects/[projectId]/finance/budgets/route";
import { GET as baselinesGet, POST as baselinesPost } from "@/app/api/v1/projects/[projectId]/baselines/route";
import { GET as demandsGet } from "@/app/api/v1/ppm/demands/route";
import { POST as demandActionPost } from "@/app/api/v1/ppm/demands/[demandId]/action/route";
import { GET as searchGet } from "@/app/api/v1/search/route";
import { GET as rolesGet } from "@/app/api/v1/resources/roles/route";
import { GET as profilesGet } from "@/app/api/v1/resources/profiles/route";
import { GET as allocationsGet } from "@/app/api/v1/resources/allocations/route";
import { POST as passwordPost } from "@/app/api/v1/auth/password/route";
import { DELETE as sessionDelete } from "@/app/api/v1/auth/sessions/[sessionId]/route";
import { POST as resetDemoPost } from "@/app/api/v1/workspaces/[workspaceId]/reset-demo/route";
import { POST as quickLogPost } from "@/app/api/v1/timesheets/quick-log/route";
import { POST as timesheetActionPost } from "@/app/api/v1/timesheets/[timesheetId]/action/route";
import { DELETE as memberDelete } from "@/app/api/v1/workspaces/[workspaceId]/members/[memberId]/route";
import { PATCH as taskPatch } from "@/app/api/v1/projects/[projectId]/tasks/[taskId]/route";
import { POST as timeOffPost } from "@/app/api/v1/resources/time-off/route";
import { DELETE as timeOffDelete } from "@/app/api/v1/resources/time-off/[timeOffId]/route";

function makeAuth(options?: {
  role?: AuthContextDTO["role"];
  userId?: string;
  email?: string;
  workspaceType?: "ENTERPRISE" | "PERSONAL";
  workspaceId?: string;
  sessionId?: string;
}): AuthContextDTO {
  const role = options?.role ?? "PMO";
  const workspaceType = options?.workspaceType ?? "ENTERPRISE";
  const workspaceId = options?.workspaceId ?? (workspaceType === "PERSONAL" ? "ws-personal" : "ws-ent");
  const canManagePortfolio = role === "OWNER" || role === "ADMIN" || role === "PMO";
  const canManageWorkspace = role === "OWNER" || role === "ADMIN";
  return {
    user: {
      id: options?.userId ?? "u-1",
      email: options?.email ?? "u1@orbitplan.local",
      name: "测试用户",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: options?.sessionId ?? "s-self",
    activeWorkspace: {
      id: workspaceId,
      name: "星轨科技",
      slug: workspaceType === "PERSONAL" ? "demo-personal" : "orbit-ent",
      type: workspaceType,
      description: null,
      enforceDemandIntake: false,
      financialClosedThrough: null,
      role,
      memberCount: 5,
      projectCount: 2,
    },
    role,
    permissions: {
      canManageWorkspace,
      canManagePortfolio,
      canCreateProject: role !== "VIEWER" && role !== "MEMBER",
      canEditTask: role !== "VIEWER",
      canApproveTimesheet: role !== "VIEWER" && role !== "MEMBER",
    },
    workspaces: [],
  };
}

function authed(auth: AuthContextDTO) {
  state.requireApiAuth.mockResolvedValue({ auth, response: null });
}

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.locks.length = 0;
  state.executeRawMock.mockImplementation((_strings: TemplateStringsArray, ...values: unknown[]) => {
    state.locks.push(String(values[0]));
    return Promise.resolve(1);
  });
  (state.prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementation(
    async (arg: unknown) => {
      if (typeof arg === "function") return (arg as (tx: unknown) => unknown)(state.txMock);
      return Promise.all(arg as Promise<unknown>[]);
    }
  );
  state.checkRateLimitShared.mockResolvedValue({ allowed: true, remaining: 5, retryAfterSeconds: 0 });
  state.getWorkspaceManagerUserIds.mockResolvedValue([]);
  state.emitGovernanceEvent.mockResolvedValue(undefined);
  state.recordAuditLog.mockResolvedValue(undefined);
  state.loadProjectFinanceBundle.mockResolvedValue(null);
  state.loadWorkspaceRateMap.mockResolvedValue(new Map());
  state.computeBudgetCapWarnings.mockResolvedValue([]);
  state.validateProgramPortfolioHierarchy.mockResolvedValue({ ok: true, portfolioId: null, programId: null });
  state.seedDemoSandboxes.mockResolvedValue({ users: [], workspaces: [], projects: 0 });
  state.clearSessionCookie.mockResolvedValue(undefined);

  for (const model of Object.values(state.models)) {
    for (const fn of Object.values(model as Record<string, ReturnType<typeof vi.fn>>)) {
      fn.mockReset();
    }
  }
  state.models.workspaceMember.findFirst.mockResolvedValue(null);
  state.models.project.findFirst.mockResolvedValue({ id: "proj-1", ownerId: "u-owner", status: "ACTIVE" });
  state.models.projectMember.findUnique.mockResolvedValue({ role: "MEMBER" });
  state.models.projectMember.findMany.mockResolvedValue([]);
  state.models.projectMember.upsert.mockResolvedValue({});
  state.models.raidItem.findMany.mockResolvedValue([]);
  state.models.deliverable.findMany.mockResolvedValue([]);
  state.models.timesheetEntry.aggregate.mockResolvedValue({ _sum: { hours: 0 } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("V14-P0-01 Webhook SSRF 封堵与限流", () => {
  it("validateWebhookUrl 拦截 CGNAT、IPv6 链路本地、多播与唯一本地地址", () => {
    for (const url of [
      "https://100.64.0.1/hook",
      "https://[fe81::1]/hook",
      "https://[ff02::1]/hook",
      "https://[fc00::1]/hook",
      "https://[::ffff:10.0.0.1]/hook",
    ]) {
      expect(validateWebhookUrl(url).ok, url).toBe(false);
    }
  });

  it("validateWebhookUrlWithDns 解析到私网/回环/元数据地址一律拦截，公网地址放行", async () => {
    for (const address of ["127.0.0.1", "169.254.169.254", "10.0.0.1", "::1"]) {
      const lookupImpl = vi.fn().mockResolvedValue([{ address, family: 4 }]);
      const res = await validateWebhookUrlWithDns("https://hooks.example.com/hook", { lookupImpl });
      expect(res).toEqual({ ok: false, error: "出于安全限制，目标域名解析到了本地或私有网络地址" });
    }

    const publicLookup = vi.fn().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const allowed = await validateWebhookUrlWithDns("https://hooks.example.com/hook", {
      lookupImpl: publicLookup,
    });
    expect(allowed.ok).toBe(true);
    expect(publicLookup).toHaveBeenCalledWith("hooks.example.com", { all: true });

    const failedLookup = vi.fn().mockRejectedValue(new Error("ENOTFOUND"));
    const failed = await validateWebhookUrlWithDns("https://hooks.example.com/hook", {
      lookupImpl: failedLookup,
    });
    expect(failed).toEqual({ ok: false, error: "目标域名无法解析，已拦截推送" });
  });

  it("deliverWebhookTest 强制 redirect:error，非 2xx 不回显响应体", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "INTERNAL_SECRET_BODY_SHOULD_NOT_LEAK",
    });
    vi.stubGlobal("fetch", fetchMock);

    state.models.webhookDelivery.create.mockImplementation(async (args: { data: Record<string, unknown> }) => ({
      id: "wd-1",
      ...args.data,
      createdAt: new Date("2027-01-02T00:00:00.000Z"),
      endpoint: { id: "ep-1", name: "测试端点", url: "https://93.184.216.34/hook" },
    }));
    state.models.webhookEndpoint.update.mockResolvedValue({});

    const result = await deliverWebhookTest(
      { id: "ep-1", name: "测试端点", url: "https://93.184.216.34/hook", secret: "whsec_test" },
      "ws-ent",
      { id: "u-1", name: "管理员", email: "admin@orbitplan.local" },
      { dryRun: false }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const fetchOptions = fetchMock.mock.calls[0][1] as RequestInit;
    expect(fetchOptions.redirect).toBe("error");

    const createArg = state.models.webhookDelivery.create.mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(createArg.data.responseSnippet).toBeNull();
    expect(createArg.data.errorMessage).toBe("目标服务返回 HTTP 500");
    expect(createArg.data.statusCode).toBe(500);
    expect(result.delivery.responseSnippet).toBeNull();
    expect(result.delivery.errorMessage).toBe("目标服务返回 HTTP 500");
    expect(JSON.stringify(result)).not.toContain("INTERNAL_SECRET_BODY_SHOULD_NOT_LEAK");
  });

  it("Webhook 测试接口超限返回 429 + Retry-After + no-store", async () => {
    authed(makeAuth({ role: "ADMIN", userId: "u-admin" }));
    state.checkRateLimitShared.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 300 });

    const res = await webhookTestPost(
      jsonRequest("http://localhost/api/v1/webhooks/ep-1/test", "POST", { dryRun: true }),
      { params: Promise.resolve({ endpointId: "ep-1" }) }
    );

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("300");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(state.checkRateLimitShared).toHaveBeenCalledWith(
      "webhook_test:ws-ent:u-admin",
      expect.objectContaining({ limit: 10, windowMs: 5 * 60 * 1000 })
    );
    expect(state.models.webhookEndpoint.findFirst).not.toHaveBeenCalled();
  });
});

describe("V14-P0-02 写路由 ownerId/managerId 工作空间归属校验", () => {
  it("assertWorkspaceMember：他空间返回 400，空串归一 null，同空间成员放行", async () => {
    expect(await assertWorkspaceMember("ws-ent", "")).toEqual({ ok: true, userId: null });
    expect(state.models.workspaceMember.findFirst).not.toHaveBeenCalled();

    state.models.workspaceMember.findFirst.mockResolvedValue(null);
    expect(await assertWorkspaceMember("ws-ent", "u-other")).toEqual({
      ok: false,
      status: 400,
      error: "所选负责人不属于当前工作空间",
    });
    expect(state.models.workspaceMember.findFirst).toHaveBeenCalledWith({
      where: { workspaceId: "ws-ent", userId: "u-other" },
      select: { userId: true },
    });

    state.models.workspaceMember.findFirst.mockResolvedValue({ userId: "u-2" });
    expect(await assertWorkspaceMember("ws-ent", "  u-2  ", "项目经理")).toEqual({
      ok: true,
      userId: "u-2",
    });
  });

  it("RAID / Deliverable / Portfolio 写路由跨空间 ownerId 返回 400", async () => {
    authed(makeAuth({ role: "PMO", userId: "u-1" }));

    const raidRes = await raidCreatePost(
      jsonRequest("http://localhost/api/v1/projects/proj-1/raid", "POST", {
        type: "RISK",
        title: "跨空间负责人风险",
        ownerId: "u-other",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(raidRes.status).toBe(400);
    expect((await raidRes.json()).error).toBe("所选负责人不属于当前工作空间");
    expect(state.models.raidItem.create).not.toHaveBeenCalled();

    const deliverableRes = await deliverablePost(
      jsonRequest("http://localhost/api/v1/projects/proj-1/deliverables", "POST", {
        name: "跨空间负责人交付物",
        ownerId: "u-other",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(deliverableRes.status).toBe(400);
    expect((await deliverableRes.json()).error).toBe("所选负责人不属于当前工作空间");
    expect(state.models.deliverable.create).not.toHaveBeenCalled();

    const portfolioRes = await portfolioPost(
      jsonRequest("http://localhost/api/v1/ppm/portfolios", "POST", {
        code: "PF-01",
        name: "跨空间负责人组合",
        ownerId: "u-other",
      })
    );
    expect(portfolioRes.status).toBe(400);
    expect((await portfolioRes.json()).error).toBe("所选负责人不属于当前工作空间");
    expect(state.models.portfolio.create).not.toHaveBeenCalled();
  });
});

describe("V14-P0-03 敏感 GET RBAC 收口与脱敏", () => {
  it("MEMBER / VIEWER 调 GET finance 与 budgets 返回 403，且不触发快照写库", async () => {
    state.models.project.findFirst.mockResolvedValue({ id: "proj-1", ownerId: "u-owner" });
    state.models.projectMember.findUnique.mockResolvedValue({ role: "MEMBER" });

    for (const role of ["MEMBER", "VIEWER"] as const) {
      authed(makeAuth({ role, userId: "u-1" }));
      state.loadProjectFinanceBundle.mockClear();

      const financeRes = await financeGet(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance"),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(financeRes.status).toBe(403);

      const budgetRes = await budgetsGet(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets"),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(budgetRes.status).toBe(403);
      expect(state.loadProjectFinanceBundle).not.toHaveBeenCalled();
    }
  });

  it("GET baselines 非管理者隐藏冻结预算（bacSnapshot=null, budgetSnapshots=[]）", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    state.models.project.findFirst.mockResolvedValue({ id: "proj-1", ownerId: "u-owner" });
    state.models.projectMember.findUnique.mockResolvedValue({ role: "MEMBER" });
    state.models.projectBaseline.findMany.mockResolvedValue([
      {
        id: "b-1",
        projectId: "proj-1",
        name: "基线一",
        description: null,
        isActive: true,
        bacSnapshot: 15000,
        createdById: "u-1",
        createdAt: new Date("2027-01-01T00:00:00.000Z"),
        snapshots: [],
        budgetSnapshots: [
          {
            id: "bs-1",
            baselineId: "b-1",
            budgetLineId: null,
            name: "总预算",
            type: "OPEX",
            category: "LABOR",
            plannedAmount: 15000,
          },
        ],
      },
    ]);

    const res = await baselinesGet(
      new NextRequest("http://localhost/api/v1/projects/proj-1/baselines"),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.baselines[0].bacSnapshot).toBeNull();
    expect(body.baselines[0].budgetSnapshots).toEqual([]);
  });

  it("GET ppm/portfolios 与 ppm/programs 企业空间非 PMO 返回 403", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));

    const portfoliosRes = await portfoliosGet();
    expect(portfoliosRes.status).toBe(403);
    expect((await portfoliosRes.json()).error).toBe("仅 PMO 及以上角色可查看组合与项目群财务总览");
    expect(state.models.portfolio.findMany).not.toHaveBeenCalled();

    const programsRes = await programsGet();
    expect(programsRes.status).toBe(403);
    expect(state.models.program.findMany).not.toHaveBeenCalled();
  });

  it("GET ppm/demands 非 PMO 仅含本人需求并清除评审校准分", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    state.models.demandRequest.findMany.mockResolvedValue([
      {
        id: "d-1",
        workspaceId: "ws-ent",
        code: "DMD-001",
        title: "内部需求",
        description: null,
        businessCase: null,
        status: "SUBMITTED",
        priority: "HIGH",
        requesterId: "u-1",
        requester: null,
        reviewerId: null,
        reviewer: null,
        portfolioId: null,
        portfolio: null,
        programId: null,
        program: null,
        estimatedBudget: 1000,
        expectedBenefit: 2000,
        strategicScore: 3,
        valueScore: 3,
        urgencyScore: 3,
        riskScore: 3,
        weightedScore: 3.1,
        reviewerStrategicScore: 5,
        reviewerValueScore: 4,
        reviewerUrgencyScore: 4,
        reviewerRiskScore: 2,
        reviewerWeightedScore: 4.2,
        reviewNotes: "内部评审备注",
        roleEstimates: [],
        convertedProjectId: null,
        convertedProject: null,
        createdAt: new Date("2027-01-01T00:00:00.000Z"),
        updatedAt: new Date("2027-01-01T00:00:00.000Z"),
      },
    ]);

    const res = await demandsGet(new NextRequest("http://localhost/api/v1/ppm/demands"));
    expect(res.status).toBe(200);
    const listCall = state.models.demandRequest.findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
    };
    expect(listCall.where.requesterId).toBe("u-1");
    const body = await res.json();
    expect(body.demands[0].reviewerStrategicScore).toBeNull();
    expect(body.demands[0].reviewerValueScore).toBeNull();
    expect(body.demands[0].reviewerUrgencyScore).toBeNull();
    expect(body.demands[0].reviewerRiskScore).toBeNull();
    expect(body.demands[0].reviewerWeightedScore).toBeNull();
  });

  it("GET search demand 分支非 PMO 追加 requesterId 过滤", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    state.models.demandRequest.findMany.mockResolvedValue([]);

    const res = await searchGet(new NextRequest("http://localhost/api/v1/search?q=预算&types=demand"));
    expect(res.status).toBe(200);
    const call = state.models.demandRequest.findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
    };
    expect(call.where.requesterId).toBe("u-1");
  });

  it("GET resources/roles 与 profiles 非 PMO 费率归零、不按费率排序", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    const roleRow = {
      id: "role-1",
      workspaceId: "ws-ent",
      name: "高级工程师",
      hourlyRate: 600,
      currency: "CNY",
      description: null,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2027-01-01T00:00:00.000Z"),
      _count: { resourceProfiles: 2 },
    };
    state.models.jobRole.findMany.mockResolvedValue([roleRow]);

    const rolesRes = await rolesGet();
    expect(rolesRes.status).toBe(200);
    const rolesBody = await rolesRes.json();
    expect(rolesBody.ratesRedacted).toBe(true);
    expect(rolesBody.roles[0].hourlyRate).toBe(0);
    expect(state.models.jobRole.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ name: "asc" }] })
    );

    state.models.jobRole.findMany.mockClear();
    state.models.workspaceMember.findMany.mockResolvedValue([
      {
        workspaceId: "ws-ent",
        userId: "u-1",
        user: { id: "u-1", name: "张三", email: "z@orbitplan.local", avatarUrl: null },
      },
    ]);
    state.models.resourceProfile.findMany.mockResolvedValue([
      {
        id: "rp-1",
        userId: "u-1",
        departmentId: null,
        department: null,
        jobRoleId: "role-1",
        jobRole: { id: "role-1", name: "高级工程师", hourlyRate: 600, currency: "CNY" },
        title: "开发",
        weeklyCapacityHours: 40,
        hourlyRateOverride: 800,
        skills: [],
        active: true,
      },
    ]);
    state.models.department.findMany.mockResolvedValue([]);
    state.models.jobRole.findMany.mockResolvedValue([roleRow]);

    const profilesRes = await profilesGet();
    expect(profilesRes.status).toBe(200);
    const profilesBody = await profilesRes.json();
    expect(profilesBody.ratesRedacted).toBe(true);
    expect(profilesBody.profiles[0].effectiveHourlyRate).toBe(0);
    expect(profilesBody.profiles[0].hourlyRateOverride).toBeNull();
    expect(profilesBody.profiles[0].jobRole.hourlyRate).toBe(0);
    expect(state.models.jobRole.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ name: "asc" }] })
    );
  });

  it("GET resources/allocations 非 PMO 隐藏岗位费率", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    state.models.resourceAllocation.findMany.mockResolvedValue([
      {
        id: "alloc-1",
        workspaceId: "ws-ent",
        projectId: "proj-1",
        userId: "u-1",
        jobRoleId: "role-1",
        status: "CONFIRMED",
        startDate: new Date("2027-01-01T00:00:00.000Z"),
        endDate: new Date("2027-01-31T00:00:00.000Z"),
        allocatedHoursPerWeek: 40,
        roleLabel: null,
        notes: null,
        project: { id: "proj-1", code: "PRJ-1", name: "项目一", status: "ACTIVE" },
        user: null,
        jobRole: { id: "role-1", name: "高级工程师", hourlyRate: 600, currency: "CNY" },
        createdAt: new Date("2027-01-01T00:00:00.000Z"),
        updatedAt: new Date("2027-01-01T00:00:00.000Z"),
      },
    ]);

    const res = await allocationsGet(
      new NextRequest("http://localhost/api/v1/resources/allocations")
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ratesRedacted).toBe(true);
    expect(body.allocations[0].jobRole.hourlyRate).toBe(0);
  });
});

describe("V14-P0-04 / P0-05 / P1-06 并发事务建议锁", () => {
  it("工时 saveWeeklyTimesheet 事务内先获取咨询锁", async () => {
    state.models.workspace.findUnique.mockResolvedValue({ financialClosedThrough: null, type: "ENTERPRISE" });
    state.models.timesheet.findUnique.mockResolvedValue(null);
    state.models.project.findMany.mockResolvedValue([
      { id: "proj-1", name: "项目A", status: "ACTIVE", ownerId: "u-other" },
    ]);
    state.models.workspaceMember.findUnique.mockResolvedValue({ role: "MEMBER" });
    state.models.projectMember.findMany.mockResolvedValue([]);

    const res = await saveWeeklyTimesheet({
      workspaceId: "ws-ent",
      userId: "u-1",
      input: {
        weekStart: "2026-12-21",
        entries: [{ projectId: "proj-1", workDate: "2026-12-22", hours: 8, billable: true, costType: "OPEX" }],
      },
    });
    expect(res.ok).toBe(false);
    expect(state.locks).toContain("timesheet:ws-ent:u-1:2026-12-21");
  });

  it("quick-log 事务内加锁重读后拒绝覆盖已提交分片（409）", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    state.models.workspace.findUnique.mockResolvedValue({ financialClosedThrough: null });
    state.models.project.findFirst.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-1",
      name: "项目一",
      status: "ACTIVE",
      ownerId: "u-1",
    });
    state.models.timesheet.findUnique.mockResolvedValue({
      id: "ts-1",
      entries: [],
      projectApprovals: [{ projectId: "proj-1", status: "SUBMITTED" }],
    });

    const res = await quickLogPost(
      jsonRequest("http://localhost/api/v1/timesheets/quick-log", "POST", {
        projectId: "proj-1",
        hours: 2,
        workDate: "2026-12-22",
      })
    );
    expect(res.status).toBe(409);
    expect(state.locks).toContain("timesheet:ws-ent:u-1:2026-12-21");
    expect(state.models.timesheet.update).not.toHaveBeenCalled();
  });

  it("工时审批 action 事务内加锁并基于最新工时单复跑校验（防止 RECALL ↔ APPROVE 竞态）", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    const baseSheet = {
      id: "ts-1",
      workspaceId: "ws-ent",
      userId: "u-1",
      weekStart: new Date("2026-12-21T00:00:00.000Z"),
      status: "DRAFT",
      totalHours: 8,
      user: { id: "u-1", name: "成员", email: "u1@orbitplan.local" },
      entries: [],
      projectApprovals: [
        {
          id: "pa-1",
          projectId: "proj-1",
          status: "DRAFT",
          totalHours: 8,
          project: { id: "proj-1", code: "PRJ-1", name: "项目一", ownerId: "u-pm", status: "ACTIVE" },
        },
      ],
    };
    state.models.timesheet.findFirst.mockResolvedValue(baseSheet);
    state.models.workspace.findUnique.mockResolvedValue({ financialClosedThrough: null });
    state.models.timesheet.findFirst.mockResolvedValueOnce(baseSheet);
    // 事务内重读到已被并发提交的分片
    (state.prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (arg: (tx: unknown) => Promise<unknown>) =>
        arg({
          ...state.txMock,
          timesheet: {
            findFirst: vi.fn().mockResolvedValue({
              ...baseSheet,
              projectApprovals: [
                { ...baseSheet.projectApprovals[0], status: "SUBMITTED" },
              ],
            }),
          },
        })
    );

    const res = await timesheetActionPost(
      jsonRequest("http://localhost/api/v1/timesheets/ts-1/action", "POST", { action: "SUBMIT" }),
      { params: Promise.resolve({ timesheetId: "ts-1" }) }
    );
    expect(res.status).toBe(400);
    expect(state.locks).toContain("timesheet:ws-ent:u-1:2026-12-21");
    expect(state.models.timesheetProjectApproval.update).not.toHaveBeenCalled();
  });

  it("需求 CONVERT 事务内加锁重读，updateMany.count===0 回滚并返回 409", async () => {
    authed(makeAuth({ role: "PMO", userId: "u-pmo" }));
    const existingDemand = {
      id: "d-1",
      workspaceId: "ws-ent",
      code: "DMD-001",
      title: "待立项需求",
      description: "需求说明",
      businessCase: null,
      status: "APPROVED",
      priority: "HIGH",
      requesterId: "u-2",
      reviewerId: null,
      portfolioId: null,
      programId: null,
      estimatedBudget: 5000,
      expectedBenefit: 0,
      strategicScore: 3,
      valueScore: 3,
      urgencyScore: 3,
      riskScore: 3,
      weightedScore: 3,
      reviewNotes: null,
      roleEstimates: [],
      convertedProjectId: null,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2027-01-01T00:00:00.000Z"),
    };
    state.models.demandRequest.findFirst.mockResolvedValue(existingDemand);
    state.models.workspaceMember.findUnique.mockResolvedValue({ userId: "u-owner" });
    state.models.project.findMany.mockResolvedValue([]);
    state.models.project.findUnique.mockResolvedValue(null);
    state.provisionProjectFromDemand.mockResolvedValue({ id: "proj-new" });
    state.models.demandRequest.updateMany.mockResolvedValue({ count: 0 });

    const res = await demandActionPost(
      jsonRequest("http://localhost/api/v1/ppm/demands/d-1/action", "POST", {
        action: "CONVERT",
        ownerId: "u-owner",
        endDate: "2027-06-30",
        template: "WATERFALL",
        projectName: "新项目",
      }),
      { params: Promise.resolve({ demandId: "d-1" }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("该需求已转立项或状态已变更，请刷新后重试");
    expect(state.locks).toContain("demand_convert:ws-ent:d-1");
    expect(state.provisionProjectFromDemand).toHaveBeenCalledTimes(1);
    const capCalls = state.computeBudgetCapWarnings.mock.calls;
    expect(capCalls).toHaveLength(2);
    expect(capCalls[0][2]).toBeUndefined();
    expect(capCalls[1][2]).toBe(state.txMock);
    expect(state.models.demandRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "d-1", status: "APPROVED", convertedProjectId: null },
      })
    );
  });

  it("需求 CONVERT 遇项目编号唯一冲突 P2002 映射为 409", async () => {
    authed(makeAuth({ role: "PMO", userId: "u-pmo" }));
    state.models.demandRequest.findFirst.mockResolvedValue({
      id: "d-2",
      workspaceId: "ws-ent",
      code: "DMD-002",
      title: "并发立项需求",
      description: null,
      businessCase: null,
      status: "APPROVED",
      priority: "HIGH",
      requesterId: "u-2",
      reviewerId: null,
      portfolioId: null,
      programId: null,
      estimatedBudget: 5000,
      expectedBenefit: 0,
      strategicScore: 3,
      valueScore: 3,
      urgencyScore: 3,
      riskScore: 3,
      weightedScore: 3,
      reviewNotes: null,
      roleEstimates: [],
      convertedProjectId: null,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2027-01-01T00:00:00.000Z"),
    });
    state.models.workspaceMember.findUnique.mockResolvedValue({ userId: "u-owner" });
    state.models.project.findMany.mockResolvedValue([]);
    state.models.project.findUnique.mockResolvedValue(null);
    state.provisionProjectFromDemand.mockRejectedValue(
      Object.assign(new Error("Unique constraint failed on the fields: (`code`)"), {
        code: "P2002",
      })
    );

    const res = await demandActionPost(
      jsonRequest("http://localhost/api/v1/ppm/demands/d-2/action", "POST", {
        action: "CONVERT",
        ownerId: "u-owner",
        endDate: "2027-06-30",
        template: "WATERFALL",
        projectName: "并发冲突项目",
      }),
      { params: Promise.resolve({ demandId: "d-2" }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("项目编号已存在，请刷新或更换编号后重试");
    expect(state.models.demandRequest.updateMany).not.toHaveBeenCalled();
  });

  it("末位 OWNER 移除在事务内加锁后统计数量并拒绝（400）", async () => {
    authed(makeAuth({ role: "OWNER", userId: "u-owner" }));
    state.models.workspaceMember.findUnique.mockResolvedValue({
      workspaceId: "ws-ent",
      userId: "u-owner",
      role: "OWNER",
    });
    state.models.workspaceMember.findFirst.mockResolvedValue({
      id: "m-owner",
      workspaceId: "ws-ent",
      userId: "u-owner",
      role: "OWNER",
      user: { email: "owner@orbitplan.local", name: "所有者" },
    });
    state.models.workspaceMember.count.mockResolvedValue(1);

    const res = await memberDelete(
      new NextRequest("http://localhost/api/v1/workspaces/ws-ent/members/m-owner", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ workspaceId: "ws-ent", memberId: "m-owner" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("无法移除工作空间最后一名所有者");
    expect(state.locks).toContain("ws_owners:ws-ent");
    expect(state.models.workspaceMember.delete).not.toHaveBeenCalled();
  });

  it("基线重设 POST 事务内先获取 project_baseline 锁", async () => {
    authed(makeAuth({ role: "PMO", userId: "u-pmo" }));
    state.models.project.findFirst.mockResolvedValue({ id: "proj-1", ownerId: "u-owner" });
    state.models.projectBaseline.findFirst.mockResolvedValue({ id: "b-old" });
    state.models.projectBaseline.updateMany.mockResolvedValue({ count: 1 });
    state.models.wbsTask.findMany.mockResolvedValue([]);
    state.models.budgetLine.findMany.mockResolvedValue([]);
    const createdBaseline = {
      id: "b-new",
      projectId: "proj-1",
      name: "重设基线",
      description: null,
      isActive: true,
      bacSnapshot: 0,
      createdById: "u-pmo",
      createdAt: new Date("2027-01-02T00:00:00.000Z"),
      snapshots: [],
      budgetSnapshots: [],
    };
    state.models.projectBaseline.create.mockResolvedValue(createdBaseline);
    state.models.projectBaseline.findMany.mockResolvedValue([createdBaseline]);

    const res = await baselinesPost(
      jsonRequest("http://localhost/api/v1/projects/proj-1/baselines", "POST", {
        name: "重设基线",
        setActive: true,
        rebaselineReason: "年度预算重设说明",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(201);
    expect(state.locks).toContain("project_baseline:proj-1");
    expect(state.models.projectBaseline.updateMany).toHaveBeenCalled();
  });

  it("任务 PATCH 里程碑完成在事务内加锁并复核关联交付物（400）", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    state.models.project.findFirst.mockResolvedValue({
      id: "proj-1",
      ownerId: "u-1",
      status: "ACTIVE",
    });
    state.models.wbsTask.findFirst.mockResolvedValue({
      id: "t-1",
      projectId: "proj-1",
      parentId: null,
      wbsCode: "1",
      title: "验收里程碑",
      description: null,
      type: "MILESTONE",
      status: "IN_PROGRESS",
      priority: "MEDIUM",
      assigneeId: null,
      startDate: new Date("2027-01-01T00:00:00.000Z"),
      endDate: new Date("2027-01-05T00:00:00.000Z"),
      estimatedHours: 8,
      progress: 0,
      sortOrder: 1,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2027-01-01T00:00:00.000Z"),
    });
    state.models.wbsTask.count.mockResolvedValue(0);
    state.models.wbsTask.findMany.mockResolvedValue([]);
    state.models.deliverable.findMany.mockResolvedValue([]);
    (state.prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (arg: (tx: unknown) => Promise<unknown>) =>
        arg({
          ...state.txMock,
          deliverable: {
            findMany: vi.fn().mockResolvedValue([{ name: "验收报告", status: "SUBMITTED" }]),
          },
        })
    );

    const res = await taskPatch(
      jsonRequest("http://localhost/api/v1/projects/proj-1/tasks/t-1", "PATCH", {
        status: "DONE",
      }),
      { params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("里程碑存在未批准的关联交付物");
    expect(state.locks).toContain("project_wbs:proj-1");
  });

  it("RAID DELETE 事务内加锁并重读引用计数后拒绝（409）", async () => {
    authed(makeAuth({ role: "PMO", userId: "u-pmo" }));
    state.models.project.findFirst.mockResolvedValue({
      id: "proj-1",
      ownerId: "u-owner",
      status: "ACTIVE",
    });
    const existingRaid = {
      id: "r-1",
      code: "CHG-001",
      type: "CHANGE",
      title: "范围变更",
      changeApprovalStatus: "APPROVED",
      ownerId: "u-1",
    };
    state.models.raidItem.findFirst.mockResolvedValue(existingRaid);
    state.models.budgetLine.count.mockResolvedValue(1);
    state.models.projectBaseline.count.mockResolvedValue(0);

    const res = await raidDelete(
      new Request("http://localhost/api/v1/projects/proj-1/raid/r-1", { method: "DELETE" }) as unknown as NextRequest,
      { params: Promise.resolve({ projectId: "proj-1", itemId: "r-1" }) }
    );
    expect(res.status).toBe(409);
    expect(state.locks).toContain("project_raid:proj-1");
    expect(state.models.raidItem.delete).not.toHaveBeenCalled();
  });

  it("demo-reset 先获取 pg_advisory_xact_lock 再查询演示空间", async () => {
    const order: string[] = [];
    state.executeRawMock.mockImplementationOnce((_strings: TemplateStringsArray, ...values: unknown[]) => {
      order.push(`lock:${String(values[0])}`);
      return Promise.resolve(1);
    });
    state.models.workspace.findMany.mockImplementationOnce(async () => {
      order.push("findMany");
      return [];
    });

    const res = await resetDemoSandboxes();
    expect(res.ok).toBe(true);
    expect(order).toEqual(["lock:orbitplan:demo_sandbox_reset", "findMany"]);
  });
});

describe("V14-P1-02 / P2-03 公开演示账号保护与全局限流键", () => {
  const envKeys = ["ALLOW_DEMO_PASSWORD_CHANGE"] as const;
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = {};
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it("公开演示账号修改密码返回 403；ALLOW_DEMO_PASSWORD_CHANGE=1 时放行至密码校验", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-demo", email: "demo@orbitplan.local" }));
    const body = { currentPassword: "Orbit1234!", newPassword: "NewPass1234!" };

    const blocked = await passwordPost(
      jsonRequest("http://localhost/api/v1/auth/password", "POST", body)
    );
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error).toBe("公开演示账号不支持修改密码");
    expect(state.models.user.findUnique).not.toHaveBeenCalled();

    process.env.ALLOW_DEMO_PASSWORD_CHANGE = "1";
    state.models.user.findUnique.mockResolvedValue(null);
    const allowed = await passwordPost(
      jsonRequest("http://localhost/api/v1/auth/password", "POST", body)
    );
    expect(allowed.status).toBe(401);
    expect(state.models.user.findUnique).toHaveBeenCalled();
  });

  it("公开演示账号踢其他访客会话返回 403；允许踢当前会话与显式放行", async () => {
    authed(
      makeAuth({
        role: "MEMBER",
        userId: "u-demo",
        email: "demo@orbitplan.local",
        sessionId: "s-self",
      })
    );
    state.models.session.findFirst.mockResolvedValue({ id: "s-other" });

    const blocked = await sessionDelete(
      new NextRequest("http://localhost/api/v1/auth/sessions/s-other", { method: "DELETE" }),
      { params: Promise.resolve({ sessionId: "s-other" }) }
    );
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error).toBe("公开演示账号不支持注销其他访客会话");
    expect(state.models.session.delete).not.toHaveBeenCalled();

    // 允许注销当前本人会话
    state.models.session.findFirst.mockResolvedValue({ id: "s-self" });
    state.models.session.delete.mockResolvedValue({ id: "s-self" });
    const selfRes = await sessionDelete(
      new NextRequest("http://localhost/api/v1/auth/sessions/s-self", { method: "DELETE" }),
      { params: Promise.resolve({ sessionId: "s-self" }) }
    );
    expect(selfRes.status).toBe(200);
    expect(state.clearSessionCookie).toHaveBeenCalled();

    // 显式放行后可注销其他访客会话
    process.env.ALLOW_DEMO_PASSWORD_CHANGE = "1";
    state.models.session.findFirst.mockResolvedValue({ id: "s-other" });
    state.models.session.delete.mockResolvedValue({ id: "s-other" });
    const allowed = await sessionDelete(
      new NextRequest("http://localhost/api/v1/auth/sessions/s-other", { method: "DELETE" }),
      { params: Promise.resolve({ sessionId: "s-other" }) }
    );
    expect(allowed.status).toBe(200);
    expect(state.models.session.delete).toHaveBeenCalledWith({ where: { id: "s-other" } });
  });

  it("reset-demo 全局限流键为 demo_reset:global（跨双沙箱共享）", async () => {
    authed(makeAuth({ role: "OWNER", userId: "u-demo", email: "demo@orbitplan.local", workspaceType: "PERSONAL", workspaceId: "ws-personal" }));
    state.models.workspace.findUnique.mockResolvedValue({ slug: "demo-personal" });
    state.checkRateLimitShared.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 120 });

    const res = await resetDemoPost(
      new NextRequest("http://localhost/api/v1/workspaces/ws-personal/reset-demo", { method: "POST" }),
      { params: Promise.resolve({ workspaceId: "ws-personal" }) }
    );
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("120");
    expect(state.checkRateLimitShared).toHaveBeenCalledWith(
      "demo_reset:global",
      expect.objectContaining({ limit: 2, windowMs: 5 * 60 * 1000 })
    );
  });
});

describe("V14-P1-07 artifactUrl 协议白名单与 time-off 只读角色拦截", () => {
  it("交付物 artifactUrl 为 javascript: 协议返回 400", async () => {
    authed(makeAuth({ role: "MEMBER", userId: "u-1" }));
    state.models.project.findFirst.mockResolvedValue({
      id: "proj-1",
      ownerId: "u-1",
      status: "ACTIVE",
    });

    const res = await deliverablePost(
      jsonRequest("http://localhost/api/v1/projects/proj-1/deliverables", "POST", {
        name: "设计稿",
        artifactUrl: "javascript:alert(1)",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("交付物链接仅支持 http:// 或 https:// 协议");
    expect(state.models.deliverable.create).not.toHaveBeenCalled();
  });

  it("VIEWER 调 POST / DELETE /resources/time-off 返回 403", async () => {
    authed(makeAuth({ role: "VIEWER", userId: "u-viewer" }));

    const postRes = await timeOffPost(
      jsonRequest("http://localhost/api/v1/resources/time-off", "POST", {
        startDate: "2027-01-05",
        endDate: "2027-01-06",
      })
    );
    expect(postRes.status).toBe(403);
    expect(state.models.userTimeOff.create).not.toHaveBeenCalled();

    const deleteRes = await timeOffDelete(
      new NextRequest("http://localhost/api/v1/resources/time-off/to-1", { method: "DELETE" }),
      { params: Promise.resolve({ timeOffId: "to-1" }) }
    );
    expect(deleteRes.status).toBe(403);
    expect(state.models.userTimeOff.findFirst).not.toHaveBeenCalled();
    expect(state.models.userTimeOff.delete).not.toHaveBeenCalled();
  });
});
