import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const recordAuditLogMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const wbsTaskFindFirstMock = vi.fn();
const deliverableFindFirstMock = vi.fn();
const deliverableUpdateMock = vi.fn();
const deliverableDeleteMock = vi.fn();
const raidItemFindFirstMock = vi.fn();
const raidItemDeleteMock = vi.fn();
const budgetLineCountMock = vi.fn();
const projectBaselineCountMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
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
    wbsTask: {
      findFirst: (...args: unknown[]) => wbsTaskFindFirstMock(...args),
    },
    deliverable: {
      findFirst: (...args: unknown[]) => deliverableFindFirstMock(...args),
      update: (...args: unknown[]) => deliverableUpdateMock(...args),
      delete: (...args: unknown[]) => deliverableDeleteMock(...args),
    },
    raidItem: {
      findFirst: (...args: unknown[]) => raidItemFindFirstMock(...args),
      delete: (...args: unknown[]) => raidItemDeleteMock(...args),
    },
    budgetLine: {
      count: (...args: unknown[]) => budgetLineCountMock(...args),
    },
    projectBaseline: {
      count: (...args: unknown[]) => projectBaselineCountMock(...args),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        budgetLine: {
          count: (...args: unknown[]) => budgetLineCountMock(...args),
        },
        projectBaseline: {
          count: (...args: unknown[]) => projectBaselineCountMock(...args),
        },
        raidItem: {
          delete: (...args: unknown[]) => raidItemDeleteMock(...args),
        },
      }),
  },
}));

import {
  DELETE as deleteDeliverable,
  PATCH as patchDeliverable,
} from "@/app/api/v1/projects/[projectId]/deliverables/[deliverableId]/route";
import { DELETE as deleteRaid } from "@/app/api/v1/projects/[projectId]/raid/[itemId]/route";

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
    canManageWorkspace: true,
    canManagePortfolio: true,
    canCreateProject: true,
    canEditTask: true,
    canApproveTimesheet: true,
  },
});

function makeDeliverableRow(overrides?: Record<string, unknown>) {
  return {
    id: "del-1",
    projectId: "proj-1",
    taskId: "t-1",
    task: { id: "t-1", wbsCode: "1.1", title: "里程碑 A" },
    name: "验收报告",
    category: "文档",
    version: "v1",
    status: "IN_PROGRESS",
    ownerId: "u-alice",
    owner: { id: "u-alice", name: "爱丽丝", email: "alice@orbitplan.local" },
    dueDate: new Date("2026-12-31T00:00:00.000Z"),
    submittedAt: null,
    artifactUrl: null,
    notes: null,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    ...overrides,
  };
}

function jsonRequest(method: string, body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/v1/projects/proj-1", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  projectFindFirstMock.mockResolvedValue({
    id: "proj-1",
    code: "PRJ-001",
    name: "门禁测试项目",
    ownerId: "u-owner",
    status: "ACTIVE",
  });
  projectMemberFindUniqueMock.mockResolvedValue({ role: "MEMBER" });
  budgetLineCountMock.mockResolvedValue(0);
  projectBaselineCountMock.mockResolvedValue(0);
  deliverableDeleteMock.mockResolvedValue({});
  raidItemDeleteMock.mockResolvedValue({});
  wbsTaskFindFirstMock.mockResolvedValue({ id: "t-2" });
});

describe("AUDIT-P1-03 交付物解绑/换绑/删除门禁", () => {
  it("MEMBER 解绑 taskId（置 null）被 403 拦截", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    deliverableFindFirstMock.mockResolvedValue(makeDeliverableRow());

    const res = await patchDeliverable(jsonRequest("PATCH", { taskId: null }), {
      params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }),
    });

    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("解绑/换绑");
    expect(deliverableUpdateMock).not.toHaveBeenCalled();
    expect(recordAuditLogMock).not.toHaveBeenCalled();
  });

  it("MEMBER 换绑 taskId 被 403 拦截", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    deliverableFindFirstMock.mockResolvedValue(makeDeliverableRow());

    const res = await patchDeliverable(jsonRequest("PATCH", { taskId: "t-2" }), {
      params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }),
    });

    expect(res.status).toBe(403);
    expect(deliverableUpdateMock).not.toHaveBeenCalled();
  });

  it("MEMBER 修改已 APPROVED 交付物被 403 拦截", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    deliverableFindFirstMock.mockResolvedValue(
      makeDeliverableRow({ status: "APPROVED" })
    );

    const res = await patchDeliverable(jsonRequest("PATCH", { name: "偷偷改名" }), {
      params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }),
    });

    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("APPROVED");
    expect(deliverableUpdateMock).not.toHaveBeenCalled();
  });

  it("MEMBER 删除已关联任务的交付物被 403 拦截", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    deliverableFindFirstMock.mockResolvedValue(makeDeliverableRow());

    const res = await deleteDeliverable(
      new NextRequest("http://localhost/api/v1/projects/proj-1/deliverables/del-1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }) }
    );

    expect(res.status).toBe(403);
    expect(deliverableDeleteMock).not.toHaveBeenCalled();
  });

  it("MEMBER 删除 SUBMITTED 状态交付物被 403 拦截", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    deliverableFindFirstMock.mockResolvedValue(
      makeDeliverableRow({ taskId: null, task: null, status: "SUBMITTED" })
    );

    const res = await deleteDeliverable(
      new NextRequest("http://localhost/api/v1/projects/proj-1/deliverables/del-1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }) }
    );

    expect(res.status).toBe(403);
    expect(deliverableDeleteMock).not.toHaveBeenCalled();
  });

  it("PM 解绑成功并写 DELIVERABLE_UPDATED 审计", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    projectMemberFindUniqueMock.mockResolvedValue({ role: "PM" });
    deliverableFindFirstMock.mockResolvedValue(makeDeliverableRow());
    deliverableUpdateMock.mockResolvedValue(
      makeDeliverableRow({ taskId: null, task: null })
    );

    const res = await patchDeliverable(jsonRequest("PATCH", { taskId: null }), {
      params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }),
    });

    expect(res.status).toBe(200);
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "DELIVERABLE_UPDATED",
        entityType: "DELIVERABLE",
        entityId: "del-1",
        metadata: expect.objectContaining({ fromTaskId: "t-1", toTaskId: null }),
      })
    );
  });

  it("PM 将 taskId 空串/纯空白归一为 null 解绑成功，不触发外键 500", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    projectMemberFindUniqueMock.mockResolvedValue({ role: "PM" });

    for (const rawTaskId of ["", "   "]) {
      vi.clearAllMocks();
      projectFindFirstMock.mockResolvedValue({
        id: "proj-1",
        code: "PRJ-001",
        name: "门禁测试项目",
        ownerId: "u-owner",
        status: "ACTIVE",
      });
      projectMemberFindUniqueMock.mockResolvedValue({ role: "PM" });
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
      deliverableFindFirstMock.mockResolvedValue(makeDeliverableRow());
      deliverableUpdateMock.mockResolvedValue(makeDeliverableRow({ taskId: null, task: null }));

      const res = await patchDeliverable(jsonRequest("PATCH", { taskId: rawTaskId }), {
        params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }),
      });

      expect(res.status).toBe(200);
      expect(deliverableUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ taskId: null }) })
      );
    }
  });

  it("PMO 审批 SUBMITTED → APPROVED 落 DELIVERABLE_UPDATED 审计（含 from/to status）", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
    deliverableFindFirstMock.mockResolvedValue(
      makeDeliverableRow({ status: "SUBMITTED" })
    );
    deliverableUpdateMock.mockResolvedValue(
      makeDeliverableRow({ status: "APPROVED" })
    );

    const res = await patchDeliverable(jsonRequest("PATCH", { status: "APPROVED" }), {
      params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }),
    });

    expect(res.status).toBe(200);
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "DELIVERABLE_UPDATED",
        entityType: "DELIVERABLE",
        metadata: expect.objectContaining({ fromStatus: "SUBMITTED", toStatus: "APPROVED" }),
      })
    );
  });

  it("PMO 删除已关联任务的交付物成功并写 DELIVERABLE_DELETED 审计", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
    deliverableFindFirstMock.mockResolvedValue(makeDeliverableRow());

    const res = await deleteDeliverable(
      new NextRequest("http://localhost/api/v1/projects/proj-1/deliverables/del-1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }) }
    );

    expect(res.status).toBe(200);
    expect(deliverableDeleteMock).toHaveBeenCalled();
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "DELIVERABLE_DELETED",
        entityType: "DELIVERABLE",
        entityId: "del-1",
      })
    );
  });
});

describe("AUDIT-P1-04 变更单/被引用 RAID 禁止物理删除 + 删除审计", () => {
  function raidDeleteRequest() {
    return new NextRequest("http://localhost/api/v1/projects/proj-1/raid/raid-1", {
      method: "DELETE",
    });
  }

  it.each(["SUBMITTED", "APPROVED", "IMPLEMENTED"])(
    "CHANGE 变更单状态为 %s 时删除返回 409",
    async (status) => {
      requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
      raidItemFindFirstMock.mockResolvedValue({
        id: "raid-1",
        code: "CHG-001",
        type: "CHANGE",
        title: "扩容变更",
        changeApprovalStatus: status,
        ownerId: "u-alice",
      });

      const res = await deleteRaid(raidDeleteRequest(), {
        params: Promise.resolve({ projectId: "proj-1", itemId: "raid-1" }),
      });

      expect(res.status).toBe(409);
      expect((await res.json()).error).toContain("禁止物理删除");
      expect(raidItemDeleteMock).not.toHaveBeenCalled();
    }
  );

  it("被预算行引用的 RAID 删除返回 409", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
    raidItemFindFirstMock.mockResolvedValue({
      id: "raid-1",
      code: "RSK-001",
      type: "RISK",
      title: "供应商风险",
      changeApprovalStatus: null,
      ownerId: "u-alice",
    });
    budgetLineCountMock.mockResolvedValue(2);

    const res = await deleteRaid(raidDeleteRequest(), {
      params: Promise.resolve({ projectId: "proj-1", itemId: "raid-1" }),
    });

    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("预算行");
    expect(raidItemDeleteMock).not.toHaveBeenCalled();
  });

  it("被计划基线引用的 RAID 删除返回 409", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
    raidItemFindFirstMock.mockResolvedValue({
      id: "raid-1",
      code: "RSK-002",
      type: "RISK",
      title: "进度风险",
      changeApprovalStatus: null,
      ownerId: "u-alice",
    });
    projectBaselineCountMock.mockResolvedValue(1);

    const res = await deleteRaid(raidDeleteRequest(), {
      params: Promise.resolve({ projectId: "proj-1", itemId: "raid-1" }),
    });

    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("基线");
    expect(raidItemDeleteMock).not.toHaveBeenCalled();
  });

  it("REJECTED 变更单可删除并写 RAID_DELETED 审计", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
    raidItemFindFirstMock.mockResolvedValue({
      id: "raid-1",
      code: "CHG-003",
      type: "CHANGE",
      title: "被驳回变更",
      changeApprovalStatus: "REJECTED",
      ownerId: "u-alice",
    });

    const res = await deleteRaid(raidDeleteRequest(), {
      params: Promise.resolve({ projectId: "proj-1", itemId: "raid-1" }),
    });

    expect(res.status).toBe(200);
    expect(raidItemDeleteMock).toHaveBeenCalled();
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "RAID_DELETED" })
    );
  });

  it("无引用的 DRAFT 变更单删除成功并写 RAID_DELETED 审计", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
    raidItemFindFirstMock.mockResolvedValue({
      id: "raid-1",
      code: "CHG-002",
      type: "CHANGE",
      title: "草稿变更",
      changeApprovalStatus: "DRAFT",
      ownerId: "u-alice",
    });

    const res = await deleteRaid(raidDeleteRequest(), {
      params: Promise.resolve({ projectId: "proj-1", itemId: "raid-1" }),
    });

    expect(res.status).toBe(200);
    expect(raidItemDeleteMock).toHaveBeenCalled();
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "RAID_DELETED",
        entityType: "RAID",
        entityId: "raid-1",
      })
    );
  });

  it("普通无引用 RAID 删除成功并写 RAID_DELETED 审计", async () => {
    requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
    raidItemFindFirstMock.mockResolvedValue({
      id: "raid-1",
      code: "RSK-003",
      type: "RISK",
      title: "普通风险",
      changeApprovalStatus: null,
      ownerId: "u-alice",
    });

    const res = await deleteRaid(raidDeleteRequest(), {
      params: Promise.resolve({ projectId: "proj-1", itemId: "raid-1" }),
    });

    expect(res.status).toBe(200);
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "RAID_DELETED" })
    );
  });
});
