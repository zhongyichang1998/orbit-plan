import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  prisma: {
    timesheet: { findFirst: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
    workspace: { findUnique: vi.fn() },
    projectMember: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
  loadWorkspaceRateMap: vi.fn(),
  emitGovernanceEvent: vi.fn(),
  getRequestAuditMeta: vi.fn(),
  applyProjectScopedTimesheetActionTx: vi.fn(),
  buildProjectActionGovernanceEvent: vi.fn(),
  buildWholeWeekSubmitGovernanceEvent: vi.fn(),
  resolveProjectActionRecipients: vi.fn(),
  resolveWholeWeekSubmitRecipients: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireApiAuth: mocks.requireApiAuth }));
vi.mock("@/lib/db", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/project-finance", () => ({ loadWorkspaceRateMap: mocks.loadWorkspaceRateMap }));
vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: mocks.emitGovernanceEvent,
  getRequestAuditMeta: mocks.getRequestAuditMeta,
}));
vi.mock("@/lib/timesheets/actions", () => ({
  applyProjectScopedTimesheetActionTx: mocks.applyProjectScopedTimesheetActionTx,
  buildProjectActionGovernanceEvent: mocks.buildProjectActionGovernanceEvent,
  buildWholeWeekSubmitGovernanceEvent: mocks.buildWholeWeekSubmitGovernanceEvent,
  resolveProjectActionRecipients: mocks.resolveProjectActionRecipients,
  resolveWholeWeekSubmitRecipients: mocks.resolveWholeWeekSubmitRecipients,
}));

import { POST } from "@/app/api/v1/timesheets/[timesheetId]/action/route";

/**
 * AUDIT-P0-03（动作侧）：工时流转只校验本次实际涉及明细行的 workDate。
 * 关账截止 financialClosedThrough = 2026-12-31，跨年周 weekStart = 2026-12-28。
 */
const CLOSED_THROUGH = new Date("2026-12-31T00:00:00.000Z");

function makeAuth(userId: string) {
  return {
    auth: {
      user: { id: userId, name: userId === "u-1" ? "填报人" : "项目负责人", email: `${userId}@test.local` },
      activeWorkspace: { id: "ws-1", type: "ENTERPRISE" as const },
      permissions: { canManagePortfolio: true, canApproveTimesheet: true },
    },
    response: null,
  };
}

function makeExisting(entryWorkDates: string[], sliceStatus = "DRAFT") {
  return {
    id: "ts-1",
    workspaceId: "ws-1",
    userId: "u-1",
    weekStart: new Date("2026-12-28T00:00:00.000Z"),
    status: "DRAFT",
    totalHours: 8,
    submittedAt: null,
    reviewedById: null,
    reviewedAt: null,
    reviewComment: null,
    user: { id: "u-1", name: "填报人", email: "u1@test.local" },
    entries: entryWorkDates.map((day, i) => ({
      id: `e-${i}`,
      timesheetId: "ts-1",
      projectId: "p-1",
      taskId: null,
      workDate: new Date(`${day}T00:00:00.000Z`),
      hours: 8,
      billable: true,
      costType: "OPEX",
      unitRateSnapshot: null,
      notes: null,
      project: { id: "p-1", code: "PRJ-001", name: "项目A", ownerId: "u-pm", status: "ACTIVE" },
      task: null,
    })),
    projectApprovals: [
      {
        id: "pa-1",
        timesheetId: "ts-1",
        projectId: "p-1",
        status: sliceStatus,
        totalHours: 8,
        submittedAt: null,
        reviewedById: null,
        reviewedAt: null,
        reviewComment: null,
        project: { id: "p-1", code: "PRJ-001", name: "项目A", ownerId: "u-pm", status: "ACTIVE" },
        reviewedBy: null,
      },
    ],
  };
}

function makeUpdated(status: string) {
  return {
    id: "ts-1",
    workspaceId: "ws-1",
    userId: "u-1",
    weekStart: new Date("2026-12-28T00:00:00.000Z"),
    status,
    totalHours: 8,
    submittedAt: new Date(),
    reviewedById: null,
    reviewedBy: null,
    reviewedAt: null,
    reviewComment: null,
    user: { id: "u-1", name: "填报人", email: "u1@test.local" },
    entries: [],
    projectApprovals: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function actionRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const txMock = {
  timesheetProjectApproval: { update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
  timesheet: { update: vi.fn() },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.workspace.findUnique.mockResolvedValue({ financialClosedThrough: CLOSED_THROUGH });
  mocks.loadWorkspaceRateMap.mockResolvedValue(new Map());
  mocks.emitGovernanceEvent.mockResolvedValue(undefined);
  mocks.getRequestAuditMeta.mockReturnValue({});
  mocks.buildProjectActionGovernanceEvent.mockReturnValue({});
  mocks.buildWholeWeekSubmitGovernanceEvent.mockReturnValue({});
  mocks.resolveProjectActionRecipients.mockResolvedValue([]);
  mocks.resolveWholeWeekSubmitRecipients.mockResolvedValue([]);
  txMock.timesheetProjectApproval.update.mockResolvedValue({});
  txMock.timesheetProjectApproval.updateMany.mockResolvedValue({ count: 1 });
  txMock.timesheetProjectApproval.findMany.mockResolvedValue([{ status: "SUBMITTED" }]);
  txMock.timesheet.update.mockImplementation(async () => makeUpdated("SUBMITTED"));
  mocks.prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(txMock)
  );
});

describe("工时流转关账锁按明细行 workDate 校验（AUDIT-P0-03）", () => {
  it("单项目 APPROVE：分片仅含 2027-01-02 明细时放行（200）", async () => {
    mocks.requireApiAuth.mockResolvedValue(makeAuth("u-pm"));
    mocks.prisma.timesheet.findFirst.mockResolvedValue(makeExisting(["2027-01-02"], "SUBMITTED"));
    mocks.applyProjectScopedTimesheetActionTx.mockResolvedValue(makeUpdated("APPROVED"));

    const res = await POST(actionRequest({ action: "APPROVE", projectId: "p-1" }), {
      params: Promise.resolve({ timesheetId: "ts-1" }),
    });

    expect(res.status).toBe(200);
    expect(mocks.applyProjectScopedTimesheetActionTx).toHaveBeenCalledTimes(1);
  });

  it("单项目 APPROVE：分片含 2026-12-30 明细严格返回 403", async () => {
    mocks.requireApiAuth.mockResolvedValue(makeAuth("u-pm"));
    mocks.prisma.timesheet.findFirst.mockResolvedValue(makeExisting(["2026-12-30"], "SUBMITTED"));

    const res = await POST(actionRequest({ action: "APPROVE", projectId: "p-1" }), {
      params: Promise.resolve({ timesheetId: "ts-1" }),
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain("已财务关账期间");
    expect(mocks.applyProjectScopedTimesheetActionTx).not.toHaveBeenCalled();
  });

  it("单项目 REOPEN：分片含 2026-12-30 明细严格返回 403", async () => {
    mocks.requireApiAuth.mockResolvedValue(makeAuth("u-pm"));
    mocks.prisma.timesheet.findFirst.mockResolvedValue(makeExisting(["2026-12-30"], "APPROVED"));

    const res = await POST(actionRequest({ action: "REOPEN", projectId: "p-1" }), {
      params: Promise.resolve({ timesheetId: "ts-1" }),
    });

    expect(res.status).toBe(403);
    expect(mocks.applyProjectScopedTimesheetActionTx).not.toHaveBeenCalled();
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("整周 SUBMIT：待提交分片仅含 2027-01-02 明细时放行（200）", async () => {
    mocks.requireApiAuth.mockResolvedValue(makeAuth("u-1"));
    mocks.prisma.timesheet.findFirst.mockResolvedValue(makeExisting(["2027-01-02"], "DRAFT"));

    const res = await POST(actionRequest({ action: "SUBMIT" }), {
      params: Promise.resolve({ timesheetId: "ts-1" }),
    });

    expect(res.status).toBe(200);
    expect(txMock.timesheetProjectApproval.update).toHaveBeenCalledTimes(1);
  });

  it("整周 SUBMIT：待提交分片含 2026-12-30 明细严格返回 403", async () => {
    mocks.requireApiAuth.mockResolvedValue(makeAuth("u-1"));
    mocks.prisma.timesheet.findFirst.mockResolvedValue(makeExisting(["2026-12-30"], "DRAFT"));

    const res = await POST(actionRequest({ action: "SUBMIT" }), {
      params: Promise.resolve({ timesheetId: "ts-1" }),
    });

    expect(res.status).toBe(403);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("整周 RECALL：待撤回分片含 2026-12-30 明细严格返回 403", async () => {
    mocks.requireApiAuth.mockResolvedValue(makeAuth("u-1"));
    mocks.prisma.timesheet.findFirst.mockResolvedValue(makeExisting(["2026-12-30"], "SUBMITTED"));

    const res = await POST(actionRequest({ action: "RECALL" }), {
      params: Promise.resolve({ timesheetId: "ts-1" }),
    });

    expect(res.status).toBe(403);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });
});
