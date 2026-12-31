import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const recordAuditLogMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const raidItemFindManyMock = vi.fn();
const raidItemFindFirstMock = vi.fn();
const raidItemCreateMock = vi.fn();
const budgetLineCountMock = vi.fn();
const projectBaselineCountMock = vi.fn();
const raidItemDeleteMock = vi.fn();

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
    raidItem: {
      findMany: (...args: unknown[]) => raidItemFindManyMock(...args),
      findFirst: (...args: unknown[]) => raidItemFindFirstMock(...args),
      create: (...args: unknown[]) => raidItemCreateMock(...args),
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

import { POST as createTask } from "@/app/api/v1/projects/[projectId]/tasks/route";
import {
  DELETE as deleteTask,
  PATCH as patchTask,
} from "@/app/api/v1/projects/[projectId]/tasks/[taskId]/route";
import { POST as importTasks } from "@/app/api/v1/projects/[projectId]/tasks/import/route";
import { POST as applyTemplate } from "@/app/api/v1/projects/[projectId]/tasks/apply-template/route";
import { POST as updateStructure } from "@/app/api/v1/projects/[projectId]/tasks/[taskId]/structure/route";
import { POST as splitTask } from "@/app/api/v1/projects/[projectId]/tasks/[taskId]/split/route";
import { POST as createDependency } from "@/app/api/v1/projects/[projectId]/dependencies/route";
import { DELETE as deleteDependency } from "@/app/api/v1/projects/[projectId]/dependencies/[dependencyId]/route";
import { POST as createDeliverable } from "@/app/api/v1/projects/[projectId]/deliverables/route";
import {
  DELETE as deleteDeliverable,
  PATCH as patchDeliverable,
} from "@/app/api/v1/projects/[projectId]/deliverables/[deliverableId]/route";
import { POST as createRaid } from "@/app/api/v1/projects/[projectId]/raid/route";
import { DELETE as deleteRaid } from "@/app/api/v1/projects/[projectId]/raid/[itemId]/route";

const pmoAuth: AuthContextDTO = {
  user: {
    id: "u-pmo",
    email: "pmo@orbitplan.local",
    name: "PMO 管理员",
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
    role: "PMO",
    memberCount: 5,
    projectCount: 3,
  },
  role: "PMO",
  permissions: {
    canManageWorkspace: true,
    canManagePortfolio: true,
    canCreateProject: true,
    canEditTask: true,
    canApproveTimesheet: true,
  },
  workspaces: [],
};

function jsonRequest(method: string, body: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/v1/projects/proj-1", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const TERMINAL_STATUSES = ["COMPLETED", "CANCELLED", "ARCHIVED"] as const;
const TERMINAL_ERROR = "项目处于终态（已完成/已终止/已归档）";

beforeEach(() => {
  vi.clearAllMocks();
  requireApiAuthMock.mockResolvedValue({ auth: pmoAuth, response: null });
  budgetLineCountMock.mockResolvedValue(0);
  projectBaselineCountMock.mockResolvedValue(0);
  raidItemDeleteMock.mockResolvedValue({});
});

describe("AUDIT-P1-05 终态项目任务/依赖/交付物写锁", () => {
  it.each(TERMINAL_STATUSES)(
    "项目 %s 下 10 个任务/依赖/交付物写路由全部返回 403",
    async (status) => {
      projectFindFirstMock.mockResolvedValue({
        id: "proj-1",
        code: "PRJ-001",
        name: "终态项目",
        ownerId: "u-pmo",
        status,
      });

      const calls: Array<[() => Promise<Response>, string]> = [
        [() => createTask(jsonRequest("POST"), { params: Promise.resolve({ projectId: "proj-1" }) }), "POST /tasks"],
        [() => patchTask(jsonRequest("PATCH"), { params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }) }), "PATCH /tasks/[taskId]"],
        [() => deleteTask(jsonRequest("DELETE"), { params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }) }), "DELETE /tasks/[taskId]"],
        [() => importTasks(jsonRequest("POST"), { params: Promise.resolve({ projectId: "proj-1" }) }), "POST /tasks/import"],
        [() => applyTemplate(jsonRequest("POST"), { params: Promise.resolve({ projectId: "proj-1" }) }), "POST /tasks/apply-template"],
        [() => updateStructure(jsonRequest("POST"), { params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }) }), "POST /tasks/[taskId]/structure"],
        [() => splitTask(jsonRequest("POST"), { params: Promise.resolve({ projectId: "proj-1", taskId: "t-1" }) }), "POST /tasks/[taskId]/split"],
        [() => createDependency(jsonRequest("POST"), { params: Promise.resolve({ projectId: "proj-1" }) }), "POST /dependencies"],
        [() => deleteDependency(jsonRequest("DELETE"), { params: Promise.resolve({ projectId: "proj-1", dependencyId: "dep-1" }) }), "DELETE /dependencies/[dependencyId]"],
        [() => createDeliverable(jsonRequest("POST"), { params: Promise.resolve({ projectId: "proj-1" }) }), "POST /deliverables"],
        [() => patchDeliverable(jsonRequest("PATCH"), { params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }) }), "PATCH /deliverables/[deliverableId]"],
        [() => deleteDeliverable(jsonRequest("DELETE"), { params: Promise.resolve({ projectId: "proj-1", deliverableId: "del-1" }) }), "DELETE /deliverables/[deliverableId]"],
      ];

      for (const [invoke, label] of calls) {
        const res = await invoke();
        expect(res.status, label).toBe(403);
        expect((await res.json()).error, label).toContain(TERMINAL_ERROR);
      }
    }
  );

  it("RAID 路由传入 allowTerminalStatus，终态项目下新增 RAID 正常放行", async () => {
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "终态项目",
      ownerId: "u-pmo",
      status: "COMPLETED",
    });
    raidItemFindManyMock.mockResolvedValue([]);
    raidItemCreateMock.mockResolvedValue({
      id: "raid-9",
      projectId: "proj-1",
      code: "RSK-001",
      type: "RISK",
      title: "结项后复盘补录风险",
      description: null,
      status: "OPEN",
      severity: "MEDIUM",
      probability: null,
      mitigationPlan: null,
      ownerId: "u-pmo",
      owner: { id: "u-pmo", name: "PMO 管理员", email: "pmo@orbitplan.local" },
      dueDate: null,
      changeApprovalStatus: null,
      impactScheduleDays: null,
      impactBudget: null,
      changeReviewedById: null,
      changeReviewedBy: null,
      changeReviewedAt: null,
      changeReviewNotes: null,
      createdAt: new Date("2026-12-31T00:00:00.000Z"),
      updatedAt: new Date("2026-12-31T00:00:00.000Z"),
    });

    const res = await createRaid(
      jsonRequest("POST", { type: "RISK", title: "结项后复盘补录风险", severity: "MEDIUM" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );

    expect(res.status).toBe(201);
    expect(raidItemCreateMock).toHaveBeenCalled();
  });

  it("RAID 删除在终态项目下同样放行（结项后清理普通 RAID）", async () => {
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "终态项目",
      ownerId: "u-pmo",
      status: "ARCHIVED",
    });
    raidItemFindFirstMock.mockResolvedValue({
      id: "raid-1",
      code: "RSK-001",
      type: "RISK",
      title: "已关闭风险",
      changeApprovalStatus: null,
      ownerId: "u-alice",
    });

    const res = await deleteRaid(
      new NextRequest("http://localhost/api/v1/projects/proj-1/raid/raid-1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ projectId: "proj-1", itemId: "raid-1" }) }
    );

    expect(res.status).toBe(200);
    expect(raidItemDeleteMock).toHaveBeenCalled();
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "RAID_DELETED" })
    );
  });

  it("ACTIVE 项目任务写入不受终态锁影响", async () => {
    projectFindFirstMock.mockResolvedValue({
      id: "proj-1",
      code: "PRJ-001",
      name: "执行中项目",
      ownerId: "u-pmo",
      status: "ACTIVE",
    });

    // 不断言下游业务结果，仅验证终态锁未误伤（不会返回终态 403）
    const res = await createTask(jsonRequest("POST"), {
      params: Promise.resolve({ projectId: "proj-1" }),
    });
    expect(res.status).not.toBe(403);
  });
});
