import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const buildExportDatasetMock = vi.fn();
const recordAuditLogMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  recordAuditLog: (...args: unknown[]) => recordAuditLogMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
    },
    projectMember: {
      findUnique: (...args: unknown[]) => projectMemberFindUniqueMock(...args),
    },
  },
}));

vi.mock("@/lib/exports", async () => {
  const actual = await vi.importActual<typeof import("@/lib/exports")>("@/lib/exports");
  return {
    ...actual,
    buildExportDataset: (...args: unknown[]) => buildExportDatasetMock(...args),
  };
});

import { GET as exportGet } from "@/app/api/v1/exports/route";

function makeAuth(overrides?: Partial<AuthContextDTO>): AuthContextDTO {
  return {
    user: {
      id: "u-mem",
      email: "dev@orbitplan.local",
      name: "开发同学",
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
      role: "MEMBER",
      memberCount: 5,
      projectCount: 3,
    },
    role: "MEMBER",
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio: false,
      canCreateProject: false,
      canEditTask: true,
      canApproveTimesheet: false,
    },
    workspaces: [],
    ...overrides,
  };
}

const pmAuth = makeAuth({
  user: {
    id: "u-pm",
    email: "pm@orbitplan.local",
    name: "项目经理",
    avatarUrl: null,
    locale: "zh-CN",
    mustChangePassword: false,
  },
  role: "PROJECT_MANAGER",
  permissions: {
    canManageWorkspace: false,
    canManagePortfolio: false,
    canCreateProject: true,
    canEditTask: true,
    canApproveTimesheet: true,
  },
});

const pmoAuth = makeAuth({
  user: {
    id: "u-pmo",
    email: "pmo@orbitplan.local",
    name: "PMO 管理员",
    avatarUrl: null,
    locale: "zh-CN",
    mustChangePassword: false,
  },
  role: "PMO",
  permissions: {
    canManageWorkspace: false,
    canManagePortfolio: true,
    canCreateProject: true,
    canEditTask: true,
    canApproveTimesheet: true,
  },
});

function exportRequest(dataset: string, projectId?: string) {
  const params = new URLSearchParams({ dataset });
  if (projectId) params.set("projectId", projectId);
  return new NextRequest(`http://localhost/api/v1/exports?${params.toString()}`, {
    method: "GET",
  });
}

const okResult = {
  ok: true,
  body: "a,b\r\n1,2\r\n",
  filename: "test.csv",
  format: "csv" as const,
  auditLabel: "测试数据集",
  rowCount: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  buildExportDatasetMock.mockResolvedValue(okResult);
  projectFindFirstMock.mockResolvedValue({
    id: "proj-1",
    code: "PRJ-001",
    name: "导出测试项目",
    ownerId: "u-other",
    status: "ACTIVE",
  });
  projectMemberFindUniqueMock.mockResolvedValue(null);
});

describe("AUDIT-P1-08 /api/v1/exports 企业空间 RBAC 矩阵", () => {
  it.each(["portfolios", "demands", "ppm-pack"])(
    "MEMBER 导出 %s 返回 403 且不触发数据集构建",
    async (dataset) => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });

      const res = await exportGet(exportRequest(dataset));

      expect(res.status).toBe(403);
      expect(buildExportDatasetMock).not.toHaveBeenCalled();
    }
  );

  it("MEMBER 导出 finance 返回 403", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });

    const res = await exportGet(exportRequest("finance", "proj-1"));

    expect(res.status).toBe(403);
    expect(buildExportDatasetMock).not.toHaveBeenCalled();
  });

  it("MEMBER 导出 project-pack 返回 403", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });

    const res = await exportGet(exportRequest("project-pack", "proj-1"));

    expect(res.status).toBe(403);
    expect(buildExportDatasetMock).not.toHaveBeenCalled();
  });

  it("MEMBER 导出 audit-logs 返回 403（既有门禁保持）", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });

    const res = await exportGet(exportRequest("audit-logs"));

    expect(res.status).toBe(403);
    expect(buildExportDatasetMock).not.toHaveBeenCalled();
  });

  it("PM 导出非本人负责项目的 finance 返回 403", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmAuth, response: null });

    const res = await exportGet(exportRequest("finance", "proj-1"));

    expect(res.status).toBe(403);
    expect(buildExportDatasetMock).not.toHaveBeenCalled();
  });

  it("PM 导出非本人负责项目的 project-pack 返回 403", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmAuth, response: null });

    const res = await exportGet(exportRequest("project-pack", "proj-1"));

    expect(res.status).toBe(403);
    expect(buildExportDatasetMock).not.toHaveBeenCalled();
  });

  it("PM 导出本人负责项目的 finance 放行，并传入 canManagePortfolio/workspaceType 上下文", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmAuth, response: null });
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "导出测试项目",
      ownerId: "u-pm",
      status: "ACTIVE",
    });

    const res = await exportGet(exportRequest("finance", "proj-1"));

    expect(res.status).toBe(200);
    expect(buildExportDatasetMock).toHaveBeenCalledWith(
      "finance",
      expect.objectContaining({
        workspaceType: "ENTERPRISE",
        canManagePortfolio: false,
        canApproveTimesheet: true,
        userId: "u-pm",
        projectId: "proj-1",
      })
    );
  });

  it("ProjectMember(role=\"PM\") 导出本项目 finance 放行", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmAuth, response: null });
    projectMemberFindUniqueMock.mockResolvedValue({ role: "PM" });

    const res = await exportGet(exportRequest("finance", "proj-1"));

    expect(res.status).toBe(200);
    expect(buildExportDatasetMock).toHaveBeenCalledWith(
      "finance",
      expect.objectContaining({ projectId: "proj-1" })
    );
  });

  it("PMO 导出 portfolios / finance / timesheets 均放行", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });

    for (const [dataset, projectId] of [
      ["portfolios", undefined],
      ["finance", "proj-1"],
      ["timesheets", undefined],
    ] as const) {
      buildExportDatasetMock.mockClear();
      const res = await exportGet(exportRequest(dataset, projectId));
      expect(res.status, dataset).toBe(200);
      expect(buildExportDatasetMock, dataset).toHaveBeenCalledWith(
        dataset,
        expect.objectContaining({ canManagePortfolio: true, workspaceType: "ENTERPRISE" })
      );
    }
  });

  it("PERSONAL 空间保持本人可导：finance 走项目内数据集构建", async () => {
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

    const res = await exportGet(exportRequest("finance", "proj-1"));

    expect(res.status).toBe(200);
    expect(buildExportDatasetMock).toHaveBeenCalledWith(
      "finance",
      expect.objectContaining({ workspaceType: "PERSONAL" })
    );
  });
});
