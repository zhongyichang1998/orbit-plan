import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const projectFindManyMock = vi.fn();
const taskFindManyMock = vi.fn();
const demandFindManyMock = vi.fn();
const raidFindManyMock = vi.fn();
const deliverableFindManyMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: { findMany: (...args: unknown[]) => projectFindManyMock(...args) },
    wbsTask: { findMany: (...args: unknown[]) => taskFindManyMock(...args) },
    demandRequest: { findMany: (...args: unknown[]) => demandFindManyMock(...args) },
    raidItem: { findMany: (...args: unknown[]) => raidFindManyMock(...args) },
    deliverable: { findMany: (...args: unknown[]) => deliverableFindManyMock(...args) },
  },
}));

import { GET } from "@/app/api/v1/search/route";

function makeAuth(workspaceId: string): AuthContextDTO {
  return {
    user: {
      id: "u-1",
      email: "user@orbitplan.local",
      name: "张明",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: workspaceId,
      name: workspaceId === "ws-a" ? "租户A" : "租户B",
      slug: workspaceId,
      type: "ENTERPRISE",
      description: null,
      enforceDemandIntake: true,
      financialClosedThrough: null,
      role: "MEMBER",
      memberCount: 3,
      projectCount: 2,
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
  };
}

describe("GAP-06 (AC-49): GET /api/v1/search tenant isolation & categorized retrieval", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth("ws-a"), response: null });
    projectFindManyMock.mockResolvedValue([]);
    taskFindManyMock.mockResolvedValue([]);
    demandFindManyMock.mockResolvedValue([]);
    raidFindManyMock.mockResolvedValue([]);
    deliverableFindManyMock.mockResolvedValue([]);
  });

  it("returns 401 when unauthenticated", async () => {
    requireApiAuthMock.mockResolvedValueOnce({
      auth: null,
      response: NextResponse.json({ error: "请先登录" }, { status: 401 }),
    });

    const res = await GET(new NextRequest("http://localhost/api/v1/search?q=星轨"));
    expect(res.status).toBe(401);
  });

  it("returns 400 on missing, blank, oversized q, invalid types, or invalid limit", async () => {
    for (const qs of [
      "",
      "q=   ",
      `q=${"a".repeat(81)}`,
      "q=ERP&types=project,secret",
      "q=ERP&limit=0",
      "q=ERP&limit=abc",
    ]) {
      const res = await GET(new NextRequest(`http://localhost/api/v1/search?${qs}`));
      expect(res.status).toBe(400);
    }
  });

  it("scopes all 5 entity queries strictly to activeWorkspace.id and interleaves results", async () => {
    projectFindManyMock.mockResolvedValueOnce([
      { id: "p-1", code: "ORBIT-01", name: "星轨门户", status: "ACTIVE", progress: 65 },
    ]);
    taskFindManyMock.mockResolvedValueOnce([
      {
        id: "t-1",
        projectId: "p-1",
        wbsCode: "1.1",
        title: "星轨鉴权联调",
        status: "IN_PROGRESS",
        project: { code: "ORBIT-01", name: "星轨门户" },
      },
    ]);
    demandFindManyMock.mockResolvedValueOnce([
      { id: "d-1", code: "DMD-01", title: "星轨移动版", status: "REVIEWING", weightedScore: 82 },
    ]);
    raidFindManyMock.mockResolvedValueOnce([
      {
        id: "r-1",
        projectId: "p-1",
        code: "RSK-01",
        title: "星轨上线风险",
        status: "OPEN",
        project: { code: "ORBIT-01", name: "星轨门户" },
      },
    ]);
    deliverableFindManyMock.mockResolvedValueOnce([
      {
        id: "dl-1",
        projectId: "p-1",
        name: "星轨架构设计",
        version: "v1.0",
        status: "SUBMITTED",
        project: { code: "ORBIT-01", name: "星轨门户" },
      },
    ]);

    const res = await GET(new NextRequest("http://localhost/api/v1/search?q=%20星轨%20&limit=5"));
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(payload.query).toBe("星轨");
    expect(payload.items).toHaveLength(5);
    expect(payload.items.map((i: { type: string }) => i.type)).toEqual([
      "project",
      "task",
      "demand",
      "raid",
      "deliverable",
    ]);
    expect(payload.items.map((i: { url: string }) => i.url)).toEqual([
      "/projects/p-1",
      "/projects/p-1?taskId=t-1",
      "/portfolios?demandId=d-1",
      "/projects/p-1?tab=raid",
      "/projects/p-1?tab=deliverables",
    ]);

    expect(projectFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: "ws-a" }),
        take: 5,
      })
    );
    expect(taskFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ project: { workspaceId: "ws-a" } }),
        take: 5,
      })
    );
    expect(demandFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: "ws-a" }),
        take: 5,
      })
    );
    expect(raidFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ project: { workspaceId: "ws-a" } }),
        take: 5,
      })
    );
    expect(deliverableFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ project: { workspaceId: "ws-a" } }),
        take: 5,
      })
    );
  });

  it("queries only requested categories when types filter is supplied", async () => {
    projectFindManyMock.mockResolvedValueOnce([
      { id: "p-2", code: "B-01", name: "ERP 升级", status: "PLANNING", progress: 0 },
    ]);
    requireApiAuthMock.mockResolvedValueOnce({ auth: makeAuth("ws-b"), response: null });

    const res = await GET(
      new NextRequest("http://localhost/api/v1/search?q=ERP&types=project,demand&limit=99")
    );
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(projectFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: "ws-b" }),
        take: 50,
      })
    );
    expect(demandFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: "ws-b" }),
        take: 50,
      })
    );
    expect(taskFindManyMock).not.toHaveBeenCalled();
    expect(raidFindManyMock).not.toHaveBeenCalled();
    expect(deliverableFindManyMock).not.toHaveBeenCalled();
    expect(payload.items).toHaveLength(1);
    expect(payload.items[0].id).toBe("p-2");
  });
});
