import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const computeBudgetCapWarningsMock = vi.fn();
const validateProgramPortfolioHierarchyMock = vi.fn();
const emitGovernanceEventMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const projectUpdateMock = vi.fn();
const projectFindUniqueOrThrowMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-finance", () => ({
  loadProjectFinanceBundle: (...args: unknown[]) => loadProjectFinanceBundleMock(...args),
  computeBudgetCapWarnings: (...args: unknown[]) => computeBudgetCapWarningsMock(...args),
  validateProgramPortfolioHierarchy: (...args: unknown[]) =>
    validateProgramPortfolioHierarchyMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
      update: (...args: unknown[]) => projectUpdateMock(...args),
      findUniqueOrThrow: (...args: unknown[]) => projectFindUniqueOrThrowMock(...args),
    },
    projectMember: {
      findUnique: (...args: unknown[]) => projectMemberFindUniqueMock(...args),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        project: {
          update: (...args: unknown[]) => projectUpdateMock(...args),
          findUniqueOrThrow: (...args: unknown[]) => projectFindUniqueOrThrowMock(...args),
        },
      }),
  },
}));

import { PATCH } from "@/app/api/v1/projects/[projectId]/route";

function makeAuth(overrides?: Partial<AuthContextDTO>): AuthContextDTO {
  return {
    user: {
      id: "u-pm",
      email: "pm@orbitplan.local",
      name: "陈浩",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: "ws-ent",
      name: "星轨科技",
      slug: "orbit-ent",
      type: "ENTERPRISE",
      description: null,
      enforceDemandIntake: true,
      financialClosedThrough: null,
      role: "PROJECT_MANAGER",
      memberCount: 5,
      projectCount: 3,
    },
    role: "PROJECT_MANAGER",
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio: false,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
    },
    workspaces: [],
    ...overrides,
  };
}

const projectRow = {
  id: "proj-1",
  workspaceId: "ws-ent",
  portfolioId: null,
  programId: null,
  portfolio: null,
  program: null,
  code: "PRJ-001",
  name: "反西瓜测试项目",
  description: null,
  status: "ACTIVE",
  ragStatus: "RED",
  priority: "HIGH",
  ownerId: "u-pm",
  owner: { id: "u-pm", name: "陈浩", email: "pm@orbitplan.local" },
  startDate: new Date("2026-12-01T00:00:00.000Z"),
  endDate: new Date("2027-03-01T00:00:00.000Z"),
  progress: 0,
  autoScheduleDates: false,
  autoLaborCosting: true,
  pausedAt: null,
  cancelledAt: null,
  cancelReason: null,
  releasedBudget: 0,
  sourceDemand: null,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-25T00:00:00.000Z"),
  tasks: [],
};

const criticalEvm = {
  health: "CRITICAL",
  healthWithPending: "CRITICAL",
  cpi: 0.42,
  spi: 0.55,
  cpiWithPending: 0.31,
};

function patchRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/v1/projects/proj-1", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  projectFindFirstMock.mockResolvedValue(projectRow);
  projectFindUniqueOrThrowMock.mockResolvedValue(projectRow);
  projectUpdateMock.mockResolvedValue(projectRow);
  loadProjectFinanceBundleMock.mockResolvedValue({ evm: criticalEvm });
});

describe("AUDIT-P1-02 PATCH /projects/[projectId] 直改 ragStatus=GREEN 反西瓜门禁", () => {
  it("ENTERPRISE 下客观指标严重偏差且无理由时返回 400 ANTI_WATERMELON_OVERRIDE_REQUIRED", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });

    const res = await PATCH(patchRequest({ ragStatus: "GREEN" }), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });

    expect(res.status).toBe(400);
    const payload = await res.json();
    expect(payload.code).toBe("ANTI_WATERMELON_OVERRIDE_REQUIRED");
    expect(payload.error).toContain("反西瓜");
    expect(projectUpdateMock).not.toHaveBeenCalled();
  });

  it("带合规 ragOverrideReason 放行，并在审计 metadata 与 summary 记录理由及双口径 CPI/SPI", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });

    const res = await PATCH(
      patchRequest({
        ragStatus: "GREEN",
        ragOverrideReason: "客户验收窗口整体顺延，偏差已登记 RAID 并纳入周报跟踪",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );

    expect(res.status).toBe(200);
    expect(emitGovernanceEventMock).toHaveBeenCalledTimes(1);
    const event = emitGovernanceEventMock.mock.calls[0][0] as {
      audit: { summary: string; metadata: Record<string, unknown> };
    };
    expect(event.audit.metadata.ragOverrideReason).toBe(
      "客户验收窗口整体顺延，偏差已登记 RAID 并纳入周报跟踪"
    );
    expect(event.audit.metadata.ragOverrideCpi).toBe(0.42);
    expect(event.audit.metadata.ragOverrideSpi).toBe(0.55);
    expect(event.audit.metadata.ragOverrideCpiWithPending).toBe(0.31);
    expect(event.audit.summary).toContain("健康度洗绿偏差解释");
    expect(event.audit.summary).toContain("0.42");
    expect(event.audit.summary).toContain("0.31");
  });

  it("PERSONAL 空间豁免：不读取 EVM、不校验理由即可改 GREEN", async () => {
    requireApiAuthMock.mockResolvedValue({
      auth: makeAuth({
        activeWorkspace: {
          id: "ws-per",
          name: "个人空间",
          slug: "orbit-per",
          type: "PERSONAL",
          description: null,
          enforceDemandIntake: false,
          financialClosedThrough: null,
          role: "OWNER",
          memberCount: 1,
          projectCount: 1,
        },
      }),
      response: null,
    });

    const res = await PATCH(patchRequest({ ragStatus: "GREEN" }), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });

    expect(res.status).toBe(200);
    expect(loadProjectFinanceBundleMock).not.toHaveBeenCalled();
  });

  it("同值 GREEN → GREEN 重放不误拦（即使客观指标已转 CRITICAL）", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    projectFindFirstMock.mockResolvedValue({ ...projectRow, ragStatus: "GREEN" });

    const res = await PATCH(patchRequest({ ragStatus: "GREEN" }), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });

    expect(res.status).toBe(200);
    expect(loadProjectFinanceBundleMock).not.toHaveBeenCalled();
  });

  it("仅 healthWithPending = CRITICAL（含待批口径）也触发 400", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    loadProjectFinanceBundleMock.mockResolvedValue({
      evm: {
        health: "HEALTHY",
        healthWithPending: "CRITICAL",
        cpi: 1.02,
        spi: 0.98,
        cpiWithPending: 0.4,
      },
    });

    const res = await PATCH(patchRequest({ ragStatus: "GREEN" }), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("ANTI_WATERMELON_OVERRIDE_REQUIRED");
    expect(projectUpdateMock).not.toHaveBeenCalled();
  });

  it("客观指标健康时即便附带理由也不误记「洗绿偏差」审计", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    loadProjectFinanceBundleMock.mockResolvedValue({
      evm: { health: "HEALTHY", healthWithPending: "HEALTHY", cpi: 1.02, spi: 0.98, cpiWithPending: 1.0 },
    });

    const res = await PATCH(
      patchRequest({ ragStatus: "GREEN", ragOverrideReason: "指标正常但留了说明" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );

    expect(res.status).toBe(200);
    const event = emitGovernanceEventMock.mock.calls[0][0] as {
      audit: { summary: string; metadata: Record<string, unknown> };
    };
    expect(event.audit.metadata.ragOverrideReason).toBeUndefined();
    expect(event.audit.summary).not.toContain("健康度洗绿偏差解释");
  });
});
