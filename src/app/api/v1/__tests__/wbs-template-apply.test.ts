import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const canMutateProjectTasksMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const recalculateProjectRollupsMock = vi.fn();

const projectFindFirstMock = vi.fn();
const wbsTaskFindFirstMock = vi.fn();
const wbsTaskFindManyMock = vi.fn();
const txCountMock = vi.fn();
const txFindFirstMock = vi.fn();
const txCreateMock = vi.fn();
const txFindManyMock = vi.fn();

const txMock = {
  wbsTask: {
    count: (...args: unknown[]) => txCountMock(...args),
    findFirst: (...args: unknown[]) => txFindFirstMock(...args),
    create: (...args: unknown[]) => txCreateMock(...args),
    findMany: (...args: unknown[]) => txFindManyMock(...args),
  },
};

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-access", () => ({
  canMutateProjectTasks: (...args: unknown[]) => canMutateProjectTasksMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
}));

vi.mock("@/lib/wbs-rollup", () => ({
  recalculateProjectRollups: (...args: unknown[]) => recalculateProjectRollupsMock(...args),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
    },
    wbsTask: {
      findFirst: (...args: unknown[]) => wbsTaskFindFirstMock(...args),
      findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import { POST as applyTemplate } from "@/app/api/v1/projects/[projectId]/tasks/apply-template/route";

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

function postReq(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/v1/projects/proj-1/tasks/apply-template", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const targetProject = {
  id: "proj-1",
  code: "PRJ-1",
  name: "目标项目",
  startDate: new Date("2027-01-04T00:00:00.000Z"),
};

describe("POST /api/v1/projects/[projectId]/tasks/apply-template", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    canMutateProjectTasksMock.mockResolvedValue({
      ok: true,
      isProjectManager: true,
      ownerId: "u-pm",
    });
    recalculateProjectRollupsMock.mockResolvedValue(42);
    txFindManyMock.mockResolvedValue([]);
    txCountMock.mockResolvedValue(0);
    let createSeq = 0;
    txCreateMock.mockImplementation(async (args: { data: { wbsCode: string } }) => {
      createSeq += 1;
      return { id: `new-${createSeq}`, wbsCode: args.data.wbsCode };
    });
  });

  it("imports STANDARD_5_PHASE builtin template with all nodes TODO/0% and writes audit metadata", async () => {
    projectFindFirstMock.mockImplementation(async (args: { where: { id: string } }) =>
      args.where.id === "proj-1" ? targetProject : null
    );
    const res = await applyTemplate(
      postReq({
        mode: "builtin",
        templateKey: "STANDARD_5_PHASE",
        baseStartDate: "2027-02-01T00:00:00.000Z",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(201);
    const payload = await res.json();
    expect(payload.createdCount).toBe(20);
    expect(payload.mode).toBe("builtin");
    expect(txCreateMock).toHaveBeenCalledTimes(20);
    expect(recalculateProjectRollupsMock).toHaveBeenCalledWith(txMock, "proj-1");

    const createdData = txCreateMock.mock.calls.map(
      (call) => (call[0] as { data: Record<string, unknown> }).data
    );
    expect(createdData.filter((d) => d.type === "PHASE").length).toBe(5);
    expect(createdData.filter((d) => d.type === "MILESTONE").length).toBeGreaterThanOrEqual(4);
    for (const data of createdData) {
      expect(data.status).toBe("TODO");
      expect(data.progress).toBe(0);
      expect(data.assigneeId).toBeNull();
    }
    const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
    expect(event.audit).toMatchObject({
      action: "TASK_IMPORTED",
      metadata: expect.objectContaining({
        mode: "builtin",
        templateKey: "STANDARD_5_PHASE",
        createdCount: 20,
      }),
    });
  });

  it("copies only WBS structure and relative dates from source project, without progress/assignee", async () => {
    projectFindFirstMock.mockImplementation(async (args: { where: { id: string } }) => {
      if (args.where.id === "proj-1") return targetProject;
      if (args.where.id === "src-proj") {
        return { id: "src-proj", startDate: new Date("2027-02-01T00:00:00.000Z") };
      }
      return null;
    });
    wbsTaskFindManyMock.mockResolvedValue([
      {
        id: "phase-1",
        parentId: null,
        wbsCode: "1",
        title: "源阶段",
        type: "PHASE",
        priority: "HIGH",
        estimatedHours: 0,
        startDate: new Date("2027-02-01T00:00:00.000Z"),
        endDate: new Date("2027-02-10T00:00:00.000Z"),
        status: "DONE",
        progress: 100,
        assigneeId: "u-old-owner",
      },
      {
        id: "t-1",
        parentId: "phase-1",
        wbsCode: "1.1",
        title: "源任务",
        type: "TASK",
        priority: "LOW",
        estimatedHours: 12,
        startDate: new Date("2027-02-02T00:00:00.000Z"),
        endDate: new Date("2027-02-03T00:00:00.000Z"),
        status: "DONE",
        progress: 100,
        assigneeId: "u-old-owner",
      },
      {
        id: "m-1",
        parentId: "phase-1",
        wbsCode: "1.2",
        title: "源里程碑",
        type: "MILESTONE",
        priority: "URGENT",
        estimatedHours: 4,
        startDate: new Date("2027-02-10T00:00:00.000Z"),
        endDate: new Date("2027-02-10T00:00:00.000Z"),
        status: "DONE",
        progress: 100,
        assigneeId: "u-old-owner",
      },
    ]);

    const res = await applyTemplate(
      postReq({
        mode: "project",
        sourceProjectId: "src-proj",
        baseStartDate: "2027-03-01T00:00:00.000Z",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(201);
    const payload = await res.json();
    expect(payload.createdCount).toBe(3);
    expect(payload.mode).toBe("project");
    expect(payload.sourceProjectId).toBe("src-proj");

    const created = txCreateMock.mock.calls.map(
      (call) => (call[0] as { data: Record<string, unknown> }).data
    );
    expect(created).toHaveLength(3);
    for (const data of created) {
      expect(data.status).toBe("TODO");
      expect(data.progress).toBe(0);
      expect(data.assigneeId).toBeNull();
    }
    const phase = created.find((d) => d.title === "源阶段");
    const task = created.find((d) => d.title === "源任务");
    const milestone = created.find((d) => d.title === "源里程碑");
    expect(task?.priority).toBe("LOW");
    expect(task?.estimatedHours).toBe(12);
    expect(task?.description).toBeNull();
    // Relative offsets: source phase started 02-01, base is 03-01 -> +28 days
    expect((phase?.startDate as Date).toISOString().slice(0, 10)).toBe("2027-03-01");
    expect((task?.startDate as Date).toISOString().slice(0, 10)).toBe("2027-03-02");
    expect((task?.endDate as Date).toISOString().slice(0, 10)).toBe("2027-03-03");
    expect((milestone?.startDate as Date).toISOString().slice(0, 10)).toBe("2027-03-10");
    expect((milestone?.endDate as Date).toISOString().slice(0, 10)).toBe("2027-03-10");

    const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
    expect(event.audit.metadata).toMatchObject({
      mode: "project",
      sourceProjectId: "src-proj",
      createdCount: 3,
    });
  });

  it("returns 404 when sourceProjectId belongs to another workspace", async () => {
    projectFindFirstMock.mockImplementation(async (args: { where: { id: string } }) =>
      args.where.id === "proj-1" ? targetProject : null
    );
    const res = await applyTemplate(
      postReq({ mode: "project", sourceProjectId: "foreign-proj" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(404);
    const payload = await res.json();
    expect(payload.error).toContain("源项目不存在或无权访问");
    expect(txCreateMock).not.toHaveBeenCalled();
  });

  it("appends under a specified parentId after existing siblings", async () => {
    projectFindFirstMock.mockResolvedValue(targetProject);
    wbsTaskFindFirstMock.mockResolvedValue({ id: "parent-1" });
    txFindFirstMock.mockResolvedValue({ wbsCode: "2" });
    txCountMock.mockResolvedValue(2);

    const res = await applyTemplate(
      postReq({
        mode: "builtin",
        templateKey: "AGILE",
        appendMode: "child",
        parentId: "parent-1",
        baseStartDate: "2027-04-01T00:00:00.000Z",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(201);
    const firstCreate = txCreateMock.mock.calls[0]?.[0] as {
      data: { parentId: string | null; sortOrder: number; wbsCode: string };
    };
    expect(firstCreate.data.parentId).toBe("parent-1");
    expect(firstCreate.data.sortOrder).toBe(3);
    expect(firstCreate.data.wbsCode).toBe("2.3");
  });

  it("returns 403 when user lacks mutate permission on the project", async () => {
    canMutateProjectTasksMock.mockResolvedValue({
      ok: false,
      error: "您不是该项目成员，无权跨项目修改或删除任务",
      status: 403,
    });
    const res = await applyTemplate(postReq({ mode: "builtin", templateKey: "AGILE" }), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(res.status).toBe(403);
    expect(projectFindFirstMock).not.toHaveBeenCalled();
  });

  it("rejects MILESTONE as parentId with 400", async () => {
    projectFindFirstMock.mockResolvedValue(targetProject);
    wbsTaskFindFirstMock.mockResolvedValue({ id: "m-1", type: "MILESTONE" });
    const res = await applyTemplate(
      postReq({
        mode: "builtin",
        templateKey: "AGILE",
        appendMode: "child",
        parentId: "m-1",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("里程碑节点不能包含子节点");
    expect(txCreateMock).not.toHaveBeenCalled();
  });

  it("rejects appendMode=append combined with non-empty parentId with 400", async () => {
    projectFindFirstMock.mockResolvedValue(targetProject);
    const res = await applyTemplate(
      postReq({
        mode: "builtin",
        templateKey: "AGILE",
        appendMode: "append",
        parentId: "parent-1",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("不能同时指定 parentId");
    expect(wbsTaskFindFirstMock).not.toHaveBeenCalled();
    expect(txCreateMock).not.toHaveBeenCalled();
  });
});