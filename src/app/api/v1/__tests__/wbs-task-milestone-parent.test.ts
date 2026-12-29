import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const canMutateProjectTasksMock = vi.fn();
const ensureProjectMemberMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const projectFindFirstMock = vi.fn();
const wbsTaskFindFirstMock = vi.fn();
const wbsTaskFindManyMock = vi.fn();
const wbsTaskCreateMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));
vi.mock("@/lib/project-access", () => ({
  canMutateProjectTasks: (...args: unknown[]) => canMutateProjectTasksMock(...args),
  ensureProjectMember: (...args: unknown[]) => ensureProjectMemberMock(...args),
}));
vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
}));
vi.mock("@/lib/wbs-rollup", () => ({
  recalculateProjectRollups: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    project: { findFirst: (...args: unknown[]) => projectFindFirstMock(...args) },
    wbsTask: {
      findFirst: (...args: unknown[]) => wbsTaskFindFirstMock(...args),
      findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
      create: (...args: unknown[]) => wbsTaskCreateMock(...args),
    },
    $transaction: vi.fn(),
  },
}));

import { POST as createTask } from "@/app/api/v1/projects/[projectId]/tasks/route";
import { PATCH as updateTask } from "@/app/api/v1/projects/[projectId]/tasks/[taskId]/route";

function makeAuth(): AuthContextDTO {
  return {
    user: {
      id: "u-pm",
      email: "pm@orbitplan.local",
      name: "项目经理",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: "ws-1",
      name: "星轨科技",
      slug: "orbit",
      type: "ENTERPRISE",
      description: null,
      enforceDemandIntake: true,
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
    },
    workspaces: [],
  };
}

describe("MILESTONE cannot be used as parentId in task routes", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    canMutateProjectTasksMock.mockResolvedValue({
      ok: true,
      isProjectManager: true,
      ownerId: "u-pm",
    });
    projectFindFirstMock.mockResolvedValue({ id: "proj-1", startDate: new Date() });
  });

  it("POST /tasks rejects creating under a MILESTONE parent with 400", async () => {
    wbsTaskFindFirstMock.mockResolvedValue({ id: "m-1", type: "MILESTONE" });
    const res = await createTask(
      new NextRequest("http://localhost/api/v1/projects/proj-1/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId: "m-1", title: "不应创建的子任务" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("里程碑节点不能包含子节点");
    expect(wbsTaskCreateMock).not.toHaveBeenCalled();
  });

  it("PATCH /tasks/[taskId] rejects moving under a MILESTONE parent with 400", async () => {
    wbsTaskFindFirstMock.mockResolvedValue({
      id: "t-1",
      projectId: "proj-1",
      type: "TASK",
    });
    wbsTaskFindManyMock.mockResolvedValue([
      { id: "t-1", parentId: null, type: "TASK" },
      { id: "m-1", parentId: null, type: "MILESTONE" },
    ]);
    const res = await updateTask(
      new NextRequest("http://localhost/api/v1/projects/proj-1/tasks/t-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId: "m-1" }),
      }),
      { params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("里程碑节点不能包含子节点");
  });
});