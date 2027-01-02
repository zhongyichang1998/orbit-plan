import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO, DemandRequestDTO } from "@/types/domain";

const state = vi.hoisted(() => ({
  projectMemberFindUnique: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: { projectMember: { findUnique: state.projectMemberFindUnique } },
}));

import {
  createEmptyExecutiveSummary,
  createRedactedFinanceBundle,
  redactBaselineBudgetForNonManager,
  redactDemandForNonPmo,
} from "@/lib/ppm-redaction";
import { createProjectScopedValidator, type ActionSheet } from "@/lib/timesheets/action-guards";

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

beforeEach(() => {
  vi.clearAllMocks();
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

  it("createRedactedFinanceBundle 与 createEmptyExecutiveSummary 返回零值占位", () => {
    const bundle = createRedactedFinanceBundle();
    expect(bundle.budgetLines).toEqual([]);
    expect(bundle.costEntries).toEqual([]);
    expect(bundle.evmSnapshots).toEqual([]);
    expect(bundle.evm.bac).toBe(0);
    expect(bundle.evm.pv).toBe(0);
    expect(bundle.evm.ev).toBe(0);
    expect(bundle.evm.ac).toBe(0);
    expect(bundle.evm.cpi).toBe(0);
    expect(bundle.evm.spi).toBe(0);
    expect(bundle.evm.tcpi).toBeNull();
    expect(bundle.evm.byCategory).toEqual([]);
    expect(createRedactedFinanceBundle()).not.toBe(bundle);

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
    expect(src).toContain("requesterId: auth.user.id");
    expect(src).toContain("redactDemandForNonPmo");
    expect(src).toContain("redactJobRoleRates");
    expect(src).toContain("redactProfileRates");
    expect(src).toContain("redactAllocationRates");
    expect(src).toContain("createEmptyExecutiveSummary");
    expect(src).toMatch(/initialPortfolios=\{overview \? overview\.portfolios : \[\]\}/);
    expect(src).toMatch(/initialPrograms=\{overview \? overview\.programs : \[\]\}/);
    expect(src).toMatch(/projectFinancials=\{overview \? overview\.projectFinancials : \[\]\}/);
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

  it("projects/[projectId]/page.tsx 非 canManageThisProject 不加载财务且对基线脱敏", () => {
    const src = readSource("src/app/(app)/projects/[projectId]/page.tsx");
    expect((src.match(/loadProjectFinanceBundle\(/g) ?? []).length).toBe(1);
    expect(src).toMatch(
      /canManageThisProject\s*\?\s*await loadProjectFinanceBundle\(workspaceId, projectId, \{ ensureWeeklySnapshot: true \}\)\s*:\s*null/
    );
    expect(src).toContain("createRedactedFinanceBundle()");
    expect(src).toContain("redactBaselineBudgetForNonManager");
    expect(src).toMatch(
      /canManageThisProject\s*\?\s*serializedBaselines\s*:\s*serializedBaselines\.map\(redactBaselineBudgetForNonManager\)/
    );
  });

  it("项目工作台隐藏财务 Tab 且非管理者跳过 finance 请求", () => {
    const header = readSource("src/components/projects/project-workspace-header.tsx");
    expect(header).toMatch(/canEditProject\s*\?\s*\[\{ value: "finance"/);
    const workspace = readSource("src/components/projects/project-workspace.tsx");
    expect(workspace).toMatch(/if \(!canEditProject\) return;/);
    expect(workspace).toContain('initialTab === "finance" && !canEditProject ? "wbs"');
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
