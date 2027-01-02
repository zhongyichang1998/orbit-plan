import fs from "node:fs";
import path from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO, DemandRequestDTO, EvmMetricsDTO, ProjectDTO, StatusReportDTO } from "@/types/domain";

const state = vi.hoisted(() => ({
  projectMemberFindUnique: vi.fn(),
  projectFindFirst: vi.fn(),
  statusReportFindMany: vi.fn(),
  requireApiAuth: vi.fn(),
  emitGovernanceEvent: vi.fn(),
  getWorkspaceManagerUserIds: vi.fn(),
  loadProjectFinanceBundle: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    projectMember: { findUnique: state.projectMemberFindUnique },
    project: { findFirst: state.projectFindFirst },
    statusReport: { findMany: state.statusReportFindMany },
  },
}));
vi.mock("@/lib/auth", () => ({ requireApiAuth: state.requireApiAuth }));
vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: state.emitGovernanceEvent,
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
  getWorkspaceManagerUserIds: state.getWorkspaceManagerUserIds,
}));
vi.mock("@/lib/project-finance", () => ({
  loadProjectFinanceBundle: state.loadProjectFinanceBundle,
}));

import {
  createEmptyExecutiveSummary,
  redactBaselineBudgetForNonManager,
  redactDemandForNonPmo,
  redactStatusReportForNonManager,
} from "@/lib/ppm-redaction";
import { createProjectScopedValidator, type ActionSheet } from "@/lib/timesheets/action-guards";
import { GET as reportsGet } from "@/app/api/v1/projects/[projectId]/reports/route";
import { StatusReportsView } from "@/components/projects/status-reports-view";

function readSource(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");
}

function makeAuth(overrides?: Partial<AuthContextDTO["permissions"]>): AuthContextDTO {
  return {
    user: {
      id: "u-pm",
      email: "pm@orbitplan.local",
      name: "项目经理",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-self",
    activeWorkspace: {
      id: "ws-ent",
      name: "星轨科技",
      slug: "orbit-ent",
      type: "ENTERPRISE",
      description: null,
      enforceDemandIntake: false,
      financialClosedThrough: null,
      role: "PROJECT_MANAGER",
      memberCount: 5,
      projectCount: 2,
    },
    role: "PROJECT_MANAGER",
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio: false,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
      ...overrides,
    },
    workspaces: [],
  };
}

function makeReportRow() {
  return {
    id: "r-1",
    projectId: "proj-1",
    periodLabel: "2027-W01",
    reportDate: new Date("2027-01-01T00:00:00.000Z"),
    overallRag: "GREEN",
    scheduleRag: "GREEN",
    scopeRag: "GREEN",
    riskRag: "GREEN",
    progressSnapshot: 40,
    summary: "周报摘要",
    accomplishments: null,
    nextWeekPlan: null,
    blockers: null,
    evmHealthSnapshot: "HEALTHY",
    cpiSnapshot: 0.8,
    spiSnapshot: 0.9,
    approvedLaborCostSnapshot: 1200,
    pendingLaborCostSnapshot: 300,
    cpiWithPendingSnapshot: 0.75,
    unestimatedLeafCountSnapshot: 4,
    ragOverrideReason: null,
    authorId: "u-1",
    author: { id: "u-1", name: "作者", email: "a@orbitplan.local" },
    createdAt: new Date("2027-01-01T00:00:00.000Z"),
    updatedAt: new Date("2027-01-01T00:00:00.000Z"),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.projectMemberFindUnique.mockResolvedValue(null);
  state.projectFindFirst.mockResolvedValue(null);
  state.statusReportFindMany.mockResolvedValue([]);
  state.requireApiAuth.mockResolvedValue({ auth: makeAuth(), response: null });
  state.emitGovernanceEvent.mockResolvedValue(undefined);
  state.getWorkspaceManagerUserIds.mockResolvedValue([]);
  state.loadProjectFinanceBundle.mockResolvedValue(null);
});

describe("V14-RC1 脱敏纯函数", () => {
  it("redactDemandForNonPmo 清空 5 项评审分且不修改原对象", () => {
    const demand = {
      id: "d-1",
      code: "DMD-001",
      title: "需求",
      reviewerStrategicScore: 5,
      reviewerValueScore: 4,
      reviewerUrgencyScore: 3,
      reviewerRiskScore: 2,
      reviewerWeightedScore: 88.5,
    } as unknown as DemandRequestDTO;
    const redacted = redactDemandForNonPmo(demand);
    expect(redacted.reviewerStrategicScore).toBeNull();
    expect(redacted.reviewerValueScore).toBeNull();
    expect(redacted.reviewerUrgencyScore).toBeNull();
    expect(redacted.reviewerRiskScore).toBeNull();
    expect(redacted.reviewerWeightedScore).toBeNull();
    expect(redacted.title).toBe("需求");
    expect(demand.reviewerStrategicScore).toBe(5);
  });

  it("redactBaselineBudgetForNonManager 隐藏冻结预算与预算快照", () => {
    const baseline = {
      id: "b-1",
      projectId: "proj-1",
      name: "基线一",
      description: null,
      isActive: true,
      bacSnapshot: 15000,
      createdById: "u-1",
      createdBy: null,
      createdAt: "2027-01-01T00:00:00.000Z",
      snapshots: [],
      budgetSnapshots: [
        {
          id: "bs-1",
          baselineId: "b-1",
          budgetLineId: null,
          name: "总预算",
          type: "OPEX" as const,
          category: "LABOR" as const,
          plannedAmount: 15000,
        },
      ],
    };
    const redacted = redactBaselineBudgetForNonManager(baseline);
    expect(redacted.bacSnapshot).toBeNull();
    expect(redacted.budgetSnapshots).toEqual([]);
    expect(redacted.id).toBe("b-1");
    expect(baseline.bacSnapshot).toBe(15000);
    expect(baseline.budgetSnapshots).toHaveLength(1);
  });

  it("redactStatusReportForNonManager 仅置空 3 项成本/CPI 快照且不修改原对象", () => {
    const report = {
      id: "r-1",
      summary: "周报摘要",
      overallRag: "GREEN" as const,
      progressSnapshot: 40,
      approvedLaborCostSnapshot: 1200,
      pendingLaborCostSnapshot: 300,
      cpiWithPendingSnapshot: 0.75,
      unestimatedLeafCountSnapshot: 4,
    };
    const redacted = redactStatusReportForNonManager(report);
    expect(redacted.approvedLaborCostSnapshot).toBeNull();
    expect(redacted.pendingLaborCostSnapshot).toBeNull();
    expect(redacted.cpiWithPendingSnapshot).toBeNull();
    expect(redacted.unestimatedLeafCountSnapshot).toBe(4);
    expect(redacted.progressSnapshot).toBe(40);
    expect(redacted.overallRag).toBe("GREEN");
    expect(redacted.summary).toBe("周报摘要");
    expect(report.approvedLaborCostSnapshot).toBe(1200);
  });

  it("createEmptyExecutiveSummary 返回零值摘要占位", () => {
    const summary = createEmptyExecutiveSummary();
    expect(summary.portfolioCount).toBe(0);
    expect(summary.projectCount).toBe(0);
    expect(summary.totalBac).toBe(0);
    expect(summary.ragCounts).toEqual({ GREEN: 0, AMBER: 0, RED: 0 });
    expect(summary.portfolios).toEqual([]);
    expect(summary.unassignedProjects).toEqual([]);
  });
});

describe("V14-RC1 SSR 首屏与 API 同源脱敏契约", () => {
  it("portfolios/page.tsx 非 canManagePortfolio 路径不调用 loadWorkspacePpmOverview 且复用脱敏 helper", () => {
    const src = readSource("src/app/(app)/portfolios/page.tsx");
    expect(src).toMatch(
      /if \(!canManagePortfolio && !auth\.permissions\.canEditTask\)\s*\{\s*redirect\("\/dashboard"\)/
    );
    expect((src.match(/loadWorkspacePpmOverview\(/g) ?? []).length).toBe(1);
    expect(src).toMatch(
      /canManagePortfolio\s*\?\s*loadWorkspacePpmOverview\(workspaceId\)\s*:\s*Promise\.resolve\(null\)/
    );
    expect(src).toMatch(/restrictToOwnDemands\s*=\s*auth\.activeWorkspace\.type === "ENTERPRISE" && !canManagePortfolio/);
    expect(src).toContain("restrictToOwnDemands ? { requesterId: auth.user.id } : {}");
    expect(src).toContain("redactDemandForNonPmo");
    expect(src).toContain("redactJobRoleRates");
    expect(src).toContain("redactProfileRates");
    expect(src).toContain("redactAllocationRates");
    expect(src).toContain("createEmptyExecutiveSummary");
    expect(src).toMatch(/initialPortfolios=\{overview \? overview\.portfolios : \[\]\}/);
    expect(src).toMatch(/initialPrograms=\{overview \? overview\.programs : \[\]\}/);
    expect(src).toMatch(/projectFinancials=\{overview \? overview\.projectFinancials : \[\]\}/);
  });

  it("portfolios/page.tsx 仅用 id/name 轻量选项提供需求表单，且不泄露 budgetCap", () => {
    const src = readSource("src/app/(app)/portfolios/page.tsx");
    expect(src).toContain("select: { id: true, name: true }");
    expect(src).toContain("select: { id: true, name: true, portfolioId: true }");
    expect(src).not.toContain("budgetCap");
    expect(src).toContain("demandPortfolioOptions={demandPortfolioOptions}");
    expect(src).toContain("demandProgramOptions={demandProgramOptions}");
    const client = readSource("src/components/ppm/portfolios-client.tsx");
    expect(client).toContain("canManagePortfolio ? portfolios : (demandPortfolioOptions ?? [])");
    expect(client).toContain("canManagePortfolio ? programs : (demandProgramOptions ?? [])");
  });

  it("resources/page.tsx 调用 shouldRedactResourceRates 与 redact*Rates 并透传 ratesRedacted", () => {
    const src = readSource("src/app/(app)/resources/page.tsx");
    expect(src).toContain("shouldRedactResourceRates(auth)");
    expect(src).toMatch(
      /orderBy: redactRates \? \[\{ name: "asc" \}\] : \[\{ hourlyRate: "desc" \}, \{ name: "asc" \}\]/
    );
    expect(src).toContain("redactProfileRates");
    expect(src).toContain("redactJobRoleRates");
    expect(src).toContain("redactAllocationRates");
    expect(src).toContain("ratesRedacted={redactRates}");
  });

  it("projects/[projectId]/page.tsx 非 canManageThisProject 不加载财务（传 null）并脱敏基线与周报", () => {
    const src = readSource("src/app/(app)/projects/[projectId]/page.tsx");
    expect((src.match(/loadProjectFinanceBundle\(/g) ?? []).length).toBe(1);
    expect(src).toMatch(
      /const financeBundle = canManageThisProject\s*\?\s*await loadProjectFinanceBundle\(workspaceId, projectId, \{ ensureWeeklySnapshot: true \}\)\s*:\s*null/
    );
    expect(src).not.toContain("createRedactedFinanceBundle");
    expect(src).toMatch(
      /canManageThisProject\s*\?\s*serializedBaselines\s*:\s*serializedBaselines\.map\(redactBaselineBudgetForNonManager\)/
    );
    expect(src).toContain("redactStatusReportForNonManager");
    expect(src).toMatch(
      /canManageThisProject\s*\?\s*serializedReports\s*:\s*serializedReports\.map\(redactStatusReportForNonManager\)/
    );
  });

  it("StatusReportsView 在 !canViewFinance 时展示中性提示且不渲染假零值 EVM", () => {
    const report = makeReportRow();
    const baseProps = {
      project: { id: "proj-1", code: "PRJ-1", name: "项目一" } as unknown as ProjectDTO,
      tasks: [],
      raidItems: [],
      reports: [report as unknown as StatusReportDTO],
      baselineComparison: null,
      canCreate: false,
      onReportsChange: () => {},
    };
    const nonManagerHtml = renderToStaticMarkup(
      React.createElement(StatusReportsView, {
        ...baseProps,
        evm: null,
        canViewFinance: false,
      })
    );
    expect(nonManagerHtml).toContain("财务指标仅项目管理者可见");
    expect(nonManagerHtml).not.toContain("CPI 0.00");
    expect(nonManagerHtml).not.toContain("已批人工");
    expect(nonManagerHtml).not.toContain("待批人工");
    expect(nonManagerHtml).toContain("缺估算叶子任务数");
    expect(nonManagerHtml).toContain("4 项");

    const noQualitySnapshotHtml = renderToStaticMarkup(
      React.createElement(StatusReportsView, {
        ...baseProps,
        reports: [{ ...report, unestimatedLeafCountSnapshot: null } as unknown as StatusReportDTO],
        evm: null,
        canViewFinance: false,
      })
    );
    expect(noQualitySnapshotHtml).not.toContain("缺估算叶子任务数");
    expect(noQualitySnapshotHtml).not.toContain("已批人工");

    const managerHtml = renderToStaticMarkup(
      React.createElement(StatusReportsView, {
        ...baseProps,
        evm: {
          health: "HEALTHY",
          healthWithPending: "WATCH",
          cpi: 1.25,
          spi: 0.9,
          budgetBurnPct: 33,
          pendingLaborCost: 300,
          cpiWithPending: 1.1,
        } as unknown as EvmMetricsDTO,
        canViewFinance: true,
      })
    );
    expect(managerHtml).toContain("CPI 1.25 · SPI 0.90");
    expect(managerHtml).toContain("已批人工");
    expect(managerHtml).not.toContain("财务指标仅项目管理者可见");
  });

  it("项目工作台隐藏财务 Tab、financeBundle 可空且非管理者跳过 finance 请求", () => {
    const header = readSource("src/components/projects/project-workspace-header.tsx");
    expect(header).toMatch(/canEditProject\s*\?\s*\[\{ value: "finance"/);
    const workspace = readSource("src/components/projects/project-workspace.tsx");
    expect(workspace).toMatch(/if \(!canEditProject\) return;/);
    expect(workspace).toContain('initialTab === "finance" && !canEditProject ? "wbs"');
    expect(workspace).toContain("financeBundle: ProjectFinanceBundle | null");
    expect(workspace).toContain("currentBac={financeBundle?.evm.bac ?? 0}");
    const tabs = readSource("src/components/projects/project-workspace-tabs.tsx");
    expect(tabs).toContain('activeTab === "finance" && canEditProject && financeBundle');
    expect(tabs).toContain("evm={canEditProject ? (financeBundle?.evm ?? null) : null}");
    expect(tabs).toContain("canViewFinance={canEditProject}");
  });
});

describe("V14-RC1 周报 GET API 成本脱敏", () => {
  it("企业非项目管理者：隐藏 3 项成本/CPI 快照、保留数据质量快照", async () => {
    state.projectFindFirst.mockResolvedValue({ id: "proj-1", ownerId: "u-owner" });
    state.projectMemberFindUnique.mockResolvedValue({ role: "MEMBER" });
    state.statusReportFindMany.mockResolvedValue([makeReportRow()]);

    const res = await reportsGet(
      new NextRequest("http://localhost/api/v1/projects/proj-1/reports"),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const report = body.reports[0];
    expect(report.approvedLaborCostSnapshot).toBeNull();
    expect(report.pendingLaborCostSnapshot).toBeNull();
    expect(report.cpiWithPendingSnapshot).toBeNull();
    expect(report.unestimatedLeafCountSnapshot).toBe(4);
    expect(report.progressSnapshot).toBe(40);
    expect(report.overallRag).toBe("GREEN");
    expect(report.evmHealthSnapshot).toBe("HEALTHY");
  });

  it("项目管理者：返回完整成本与待批 CPI 快照", async () => {
    const auth = makeAuth({ canManagePortfolio: true });
    state.requireApiAuth.mockResolvedValue({ auth, response: null });
    state.projectFindFirst.mockResolvedValue({ id: "proj-1", ownerId: "u-owner" });
    state.statusReportFindMany.mockResolvedValue([makeReportRow()]);

    const res = await reportsGet(
      new NextRequest("http://localhost/api/v1/projects/proj-1/reports"),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reports[0].approvedLaborCostSnapshot).toBe(1200);
    expect(body.reports[0].pendingLaborCostSnapshot).toBe(300);
    expect(body.reports[0].cpiWithPendingSnapshot).toBe(0.75);
  });

  it("项目不在当前空间时返回 404 且不查询周报", async () => {
    state.projectFindFirst.mockResolvedValue(null);
    const res = await reportsGet(
      new NextRequest("http://localhost/api/v1/projects/proj-x/reports"),
      { params: Promise.resolve({ projectId: "proj-x" }) }
    );
    expect(res.status).toBe(404);
    expect(state.statusReportFindMany).not.toHaveBeenCalled();
  });
});

describe("V14-RC1 事务健壮性收口", () => {
  it("action-guards 校验器在事务内复用 tx.projectMember.findUnique，缺失时回退 prisma", async () => {
    const auth = makeAuth();
    const validator = createProjectScopedValidator({
      auth,
      action: "APPROVE",
      comment: null,
      projectId: "proj-1",
      financialClosedThrough: null,
    });
    const sheet = {
      id: "ts-1",
      workspaceId: "ws-ent",
      userId: "u-submitter",
      weekStart: new Date("2027-01-04T00:00:00.000Z"),
      status: "SUBMITTED",
      totalHours: 8,
      entries: [],
      projectApprovals: [
        {
          id: "pa-1",
          projectId: "proj-1",
          status: "SUBMITTED",
          totalHours: 8,
          project: { id: "proj-1", code: "PRJ-1", name: "项目一", ownerId: "u-owner", status: "ACTIVE" },
        },
      ],
    } as unknown as ActionSheet;

    const txFindUnique = vi.fn().mockResolvedValue({ role: "PM" });
    const tx = { projectMember: { findUnique: txFindUnique } };
    const inTx = await validator(sheet, tx);
    expect(inTx.ok).toBe(true);
    expect(txFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId_userId: { projectId: "proj-1", userId: "u-pm" } },
      })
    );
    expect(state.projectMemberFindUnique).not.toHaveBeenCalled();

    state.projectMemberFindUnique.mockResolvedValue({ role: "PM" });
    const fallback = await validator(sheet);
    expect(fallback.ok).toBe(true);
    expect(state.projectMemberFindUnique).toHaveBeenCalledTimes(1);

    const route = readSource("src/app/api/v1/timesheets/[timesheetId]/action/route.ts");
    expect(route).toContain("validateProjectScoped(fresh, tx)");
  });
});
