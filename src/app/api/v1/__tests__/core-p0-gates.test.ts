import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const loadWorkspaceRateMapMock = vi.fn();
const loadProjectFinanceBundleMock = vi.fn();
const computeBudgetCapWarningsMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const getWorkspaceManagerUserIdsMock = vi.fn();

const timesheetFindFirstMock = vi.fn();
const timesheetUpdateMock = vi.fn();
const timesheetEntryUpdateManyMock = vi.fn();
const timesheetProjectApprovalUpdateMock = vi.fn();
const timesheetProjectApprovalFindManyMock = vi.fn();

const workspaceFindUniqueMock = vi.fn();
const workspaceMemberFindUniqueMock = vi.fn();
const workspaceMemberFindFirstMock = vi.fn();
const workspaceMemberCountMock = vi.fn();
const workspaceMemberUpdateMock = vi.fn();
const workspaceMemberDeleteMock = vi.fn();

const projectFindFirstMock = vi.fn();
const projectMemberFindUniqueMock = vi.fn();
const projectMemberFindManyMock = vi.fn();
const wbsTaskFindFirstMock = vi.fn();
const wbsTaskCountMock = vi.fn();
const wbsTaskUpdateMock = vi.fn();
const deliverableFindManyMock = vi.fn();
const deliverableFindFirstMock = vi.fn();
const deliverableUpdateMock = vi.fn();
const budgetLineCreateMock = vi.fn();
const budgetLineFindFirstMock = vi.fn();
const budgetLineUpdateMock = vi.fn();
const budgetLineDeleteMock = vi.fn();

const txMock = {
  timesheetEntry: {
    updateMany: (...args: unknown[]) => timesheetEntryUpdateManyMock(...args),
  },
  timesheetProjectApproval: {
    update: (...args: unknown[]) => timesheetProjectApprovalUpdateMock(...args),
    findMany: (...args: unknown[]) => timesheetProjectApprovalFindManyMock(...args),
  },
  timesheet: {
    update: (...args: unknown[]) => timesheetUpdateMock(...args),
  },
  wbsTask: {
    update: (...args: unknown[]) => wbsTaskUpdateMock(...args),
    findMany: vi.fn().mockResolvedValue([]),
  },
  project: {
    findUnique: vi.fn().mockResolvedValue({ autoScheduleDates: false }),
    update: vi.fn().mockResolvedValue({}),
  },
  workspaceMember: {
    count: (...args: unknown[]) => workspaceMemberCountMock(...args),
    update: (...args: unknown[]) => workspaceMemberUpdateMock(...args),
    delete: (...args: unknown[]) => workspaceMemberDeleteMock(...args),
  },
};

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-finance", () => ({
  loadWorkspaceRateMap: (...args: unknown[]) => loadWorkspaceRateMapMock(...args),
  loadProjectFinanceBundle: (...args: unknown[]) => loadProjectFinanceBundleMock(...args),
  computeBudgetCapWarnings: (...args: unknown[]) => computeBudgetCapWarningsMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
  getWorkspaceManagerUserIds: (...args: unknown[]) => getWorkspaceManagerUserIdsMock(...args),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    timesheet: {
      findFirst: (...args: unknown[]) => timesheetFindFirstMock(...args),
    },
    workspace: {
      findUnique: (...args: unknown[]) => workspaceFindUniqueMock(...args),
    },
    workspaceMember: {
      findUnique: (...args: unknown[]) => workspaceMemberFindUniqueMock(...args),
      findFirst: (...args: unknown[]) => workspaceMemberFindFirstMock(...args),
      count: (...args: unknown[]) => workspaceMemberCountMock(...args),
      update: (...args: unknown[]) => workspaceMemberUpdateMock(...args),
      delete: (...args: unknown[]) => workspaceMemberDeleteMock(...args),
    },
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
    },
    projectMember: {
      findUnique: (...args: unknown[]) => projectMemberFindUniqueMock(...args),
      findMany: (...args: unknown[]) => projectMemberFindManyMock(...args),
    },
    wbsTask: {
      findFirst: (...args: unknown[]) => wbsTaskFindFirstMock(...args),
      count: (...args: unknown[]) => wbsTaskCountMock(...args),
    },
    deliverable: {
      findMany: (...args: unknown[]) => deliverableFindManyMock(...args),
      findFirst: (...args: unknown[]) => deliverableFindFirstMock(...args),
      update: (...args: unknown[]) => deliverableUpdateMock(...args),
    },
    budgetLine: {
      create: (...args: unknown[]) => budgetLineCreateMock(...args),
      findFirst: (...args: unknown[]) => budgetLineFindFirstMock(...args),
      update: (...args: unknown[]) => budgetLineUpdateMock(...args),
      delete: (...args: unknown[]) => budgetLineDeleteMock(...args),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import { POST as timesheetAction } from "@/app/api/v1/timesheets/[timesheetId]/action/route";
import { PATCH as patchTask } from "@/app/api/v1/projects/[projectId]/tasks/[taskId]/route";
import { PATCH as patchDeliverable } from "@/app/api/v1/projects/[projectId]/deliverables/[deliverableId]/route";
import { POST as createBudget } from "@/app/api/v1/projects/[projectId]/finance/budgets/route";
import {
  DELETE as deleteBudget,
  PATCH as patchBudget,
} from "@/app/api/v1/projects/[projectId]/finance/budgets/[budgetId]/route";
import {
  DELETE as deleteMember,
  PATCH as patchMember,
} from "@/app/api/v1/workspaces/[workspaceId]/members/[memberId]/route";

function makeAuth(
  role: AuthContextDTO["role"],
  userId = "u-actor"
): AuthContextDTO {
  const rank: Record<AuthContextDTO["role"], number> = {
    VIEWER: 10,
    MEMBER: 20,
    PROJECT_MANAGER: 30,
    PMO: 40,
    ADMIN: 50,
    OWNER: 60,
  };
  return {
    user: {
      id: userId,
      email: `${userId}@orbitplan.local`,
      name: userId,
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
      role,
      memberCount: 5,
      projectCount: 3,
    },
    role,
    permissions: {
      canManageWorkspace: rank[role] >= 50,
      canManagePortfolio: rank[role] >= 40,
      canCreateProject: rank[role] >= 30,
      canEditTask: rank[role] >= 20,
      canApproveTimesheet: rank[role] >= 30,
    },
    workspaces: [],
  };
}

function makeTimesheet(ownerId = "u-dev", status = "SUBMITTED") {
  return {
    id: "ts-1",
    workspaceId: "ws-ent",
    userId: ownerId,
    weekStart: new Date("2026-12-21T00:00:00.000Z"),
    status,
    totalHours: 16,
    submittedAt: new Date("2026-12-25T00:00:00.000Z"),
    reviewedById: null,
    reviewedAt: null,
    reviewComment: null,
    user: { id: ownerId, name: "苏然", email: "dev@orbitplan.local" },
    reviewedBy: null,
    entries: [
      {
        id: "te-1",
        timesheetId: "ts-1",
        projectId: "proj-a",
        taskId: "t-1",
        workDate: new Date("2026-12-21T00:00:00.000Z"),
        hours: 8,
        billable: true,
        costType: "OPEX",
        unitRateSnapshot: null,
        notes: null,
        project: { id: "proj-a", code: "PRJ-A", name: "项目A", ownerId: "u-pm-a", status: "ACTIVE" },
        task: { id: "t-1", wbsCode: "1.1", title: "开发" },
      },
      {
        id: "te-2",
        timesheetId: "ts-1",
        projectId: "proj-b",
        taskId: "t-2",
        workDate: new Date("2026-12-22T00:00:00.000Z"),
        hours: 8,
        billable: true,
        costType: "OPEX",
        unitRateSnapshot: null,
        notes: null,
        project: { id: "proj-b", code: "PRJ-B", name: "项目B", ownerId: "u-pm-b", status: "ACTIVE" },
        task: { id: "t-2", wbsCode: "1.1", title: "联调" },
      },
    ],
    projectApprovals: [
      {
        id: "pa-a",
        timesheetId: "ts-1",
        projectId: "proj-a",
        status,
        totalHours: 8,
        submittedAt: new Date("2026-12-25T00:00:00.000Z"),
        reviewedById: null,
        reviewedAt: null,
        reviewComment: null,
        project: { id: "proj-a", code: "PRJ-A", name: "项目A", ownerId: "u-pm-a", status: "ACTIVE" },
        reviewedBy: null,
      },
      {
        id: "pa-b",
        timesheetId: "ts-1",
        projectId: "proj-b",
        status,
        totalHours: 8,
        submittedAt: new Date("2026-12-25T00:00:00.000Z"),
        reviewedById: null,
        reviewedAt: null,
        reviewComment: null,
        project: { id: "proj-b", code: "PRJ-B", name: "项目B", ownerId: "u-pm-b", status: "ACTIVE" },
        reviewedBy: null,
      },
    ],
    createdAt: new Date("2026-12-21T00:00:00.000Z"),
    updatedAt: new Date("2026-12-25T00:00:00.000Z"),
  };
}

describe("Core P0 API Governance Gates (AC-04, AC-24, AC-31~35, AC-41)", () => {
  beforeEach(() => {
    workspaceFindUniqueMock.mockResolvedValue({ financialClosedThrough: null });
    getWorkspaceManagerUserIdsMock.mockResolvedValue(["u-pmo"]);
    loadWorkspaceRateMapMock.mockResolvedValue(new Map([["u-dev", 450]]));
    loadProjectFinanceBundleMock.mockResolvedValue({ evm: { bac: 500000, ac: 100000 } });
    computeBudgetCapWarningsMock.mockResolvedValue([]);
  });

  describe("Timesheet split approval, anti-self-approval, REOPEN & close-period lock (AC-31~35)", () => {
    it("blocks self-approval even for OWNER/PMO (403)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("OWNER", "u-owner"), response: null });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-owner", "SUBMITTED"));

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "APPROVE", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(403);
      expect(timesheetProjectApprovalUpdateMock).not.toHaveBeenCalled();
    });

    it("blocks Project A's PM from approving Project B's slice (403)", async () => {
      requireApiAuthMock.mockResolvedValue({
        auth: makeAuth("PROJECT_MANAGER", "u-pm-a"),
        response: null,
      });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-dev", "SUBMITTED"));

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "APPROVE", projectId: "proj-b" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(403);
      expect(timesheetProjectApprovalUpdateMock).not.toHaveBeenCalled();
    });

    it("allows a ProjectMember with role PM to approve another owner's project slice (200)", async () => {
      requireApiAuthMock.mockResolvedValue({
        auth: makeAuth("PROJECT_MANAGER", "u-pm-b2"),
        response: null,
      });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-dev", "SUBMITTED"));
      projectMemberFindUniqueMock.mockResolvedValue({ role: "PM" });
      timesheetProjectApprovalFindManyMock.mockResolvedValueOnce([
        { status: "APPROVED" },
        { status: "SUBMITTED" },
      ]);
      timesheetUpdateMock.mockResolvedValueOnce(makeTimesheet("u-dev", "SUBMITTED"));

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "APPROVE", projectId: "proj-b" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(200);
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({ action: "TIMESHEET_APPROVED" }),
        })
      );
    });

    it("blocks an ordinary MEMBER who is project owner from approving timesheets (403)", async () => {
      requireApiAuthMock.mockResolvedValue({
        auth: makeAuth("MEMBER", "u-pm-a"),
        response: null,
      });
      const ts = makeTimesheet("u-dev", "SUBMITTED");
      ts.projectApprovals[0].project.ownerId = "u-pm-a";
      timesheetFindFirstMock.mockResolvedValue(ts);

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "APPROVE", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(403);
      expect(timesheetProjectApprovalUpdateMock).not.toHaveBeenCalled();
    });

    it("blocks SUBMIT/APPROVE on PLANNING projects in ENTERPRISE (400)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
      const tsApprove = makeTimesheet("u-dev", "SUBMITTED");
      tsApprove.projectApprovals[0].project.status = "PLANNING";
      timesheetFindFirstMock.mockResolvedValue(tsApprove);
      const approveRes = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "APPROVE", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(approveRes.status).toBe(400);

      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("MEMBER", "u-dev"), response: null });
      const tsSubmit = makeTimesheet("u-dev", "DRAFT");
      tsSubmit.projectApprovals[0].project.status = "PLANNING";
      timesheetFindFirstMock.mockResolvedValue(tsSubmit);
      const submitRes = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "SUBMIT", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(submitRes.status).toBe(400);
    });

    it("includes ProjectMember role=PM in SUBMIT notification recipients", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("MEMBER", "u-dev"), response: null });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-dev", "DRAFT"));
      projectMemberFindManyMock.mockResolvedValueOnce([{ userId: "u-pm-member" }]);
      timesheetProjectApprovalFindManyMock.mockResolvedValueOnce([{ status: "SUBMITTED" }]);
      timesheetUpdateMock.mockResolvedValueOnce(makeTimesheet("u-dev", "SUBMITTED"));

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "SUBMIT", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(200);
      const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
      expect(event.notification.recipientIds).toEqual(
        expect.arrayContaining(["u-pm-a", "u-pm-member"])
      );
    });

  });

  describe("Whole-week submit parallel PM lookup & per-slice PMO fallback", () => {
    beforeEach(() => {
      projectMemberFindManyMock.mockReset();
      projectMemberFindManyMock.mockResolvedValue([]);
      getWorkspaceManagerUserIdsMock.mockResolvedValue(["u-pmo"]);
      timesheetProjectApprovalUpdateMock.mockResolvedValue({});
    });

    it("queries project PMs in parallel and applies PMO fallback per slice", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("MEMBER", "u-dev"), response: null });
      const ts = makeTimesheet("u-dev", "DRAFT");
      ts.projectApprovals[0].project.ownerId = "u-pm-a";
      ts.projectApprovals[1].project.ownerId = "";
      timesheetFindFirstMock.mockResolvedValue(ts);
      timesheetUpdateMock.mockResolvedValueOnce({ ...ts, status: "SUBMITTED" });

      let inFlight = 0;
      let maxInFlight = 0;
      projectMemberFindManyMock.mockImplementation(async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 20));
        inFlight -= 1;
        return [];
      });

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "SUBMIT" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(200);
      expect(maxInFlight).toBeGreaterThanOrEqual(2);
      const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
      expect(event.notification.recipientIds).toEqual(
        expect.arrayContaining(["u-pm-a", "u-pmo"])
      );
    });
  });

  describe("Project-scoped submit notifications", () => {
    beforeEach(() => {
      projectMemberFindManyMock.mockReset();
    });

    it("notifies ProjectMember role=PM as well as owner on project SUBMIT", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("MEMBER", "u-dev"), response: null });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-dev", "DRAFT"));
      projectMemberFindManyMock.mockResolvedValueOnce([{ userId: "u-pm-member" }]);
      timesheetProjectApprovalFindManyMock.mockResolvedValueOnce([{ status: "SUBMITTED" }]);
      timesheetUpdateMock.mockResolvedValueOnce(makeTimesheet("u-dev", "SUBMITTED"));

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "SUBMIT", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(200);
      const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
      expect(event.notification.recipientIds).toEqual(
        expect.arrayContaining(["u-pm-a", "u-pm-member"])
      );
    });
  });

  describe("Second project review", () => {
    it("allows Project A's PM to approve Project A's slice and freezes unitRateSnapshot (200)", async () => {
      requireApiAuthMock.mockResolvedValue({
        auth: makeAuth("PROJECT_MANAGER", "u-pm-a"),
        response: null,
      });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-dev", "SUBMITTED"));
      timesheetProjectApprovalFindManyMock.mockResolvedValueOnce([
        { status: "APPROVED" },
        { status: "SUBMITTED" },
      ]);
      timesheetUpdateMock.mockResolvedValueOnce(makeTimesheet("u-dev", "SUBMITTED"));

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "APPROVE", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(200);
      expect(timesheetEntryUpdateManyMock).toHaveBeenCalledWith({
        where: { timesheetId: "ts-1", projectId: "proj-a" },
        data: { unitRateSnapshot: 450 },
      });
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({ action: "TIMESHEET_APPROVED" }),
        })
      );
    });

    it("allows only PMO+ to REOPEN an APPROVED slice and clears unitRateSnapshot (403/400/200)", async () => {
      // PM denied
      requireApiAuthMock.mockResolvedValue({
        auth: makeAuth("PROJECT_MANAGER", "u-pm-a"),
        response: null,
      });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-dev", "APPROVED"));
      const pmRes = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "REOPEN", projectId: "proj-a", comment: "冲红" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(pmRes.status).toBe(403);

      // PMO missing reason
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
      const noReasonRes = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "REOPEN", projectId: "proj-a", comment: "  " }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(noReasonRes.status).toBe(400);

      // PMO valid reopen
      timesheetProjectApprovalFindManyMock.mockResolvedValueOnce([
        { status: "DRAFT" },
        { status: "APPROVED" },
      ]);
      timesheetUpdateMock.mockResolvedValueOnce(makeTimesheet("u-dev", "DRAFT"));
      const okRes = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "REOPEN", projectId: "proj-a", comment: "归属冲红重算" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(okRes.status).toBe(200);
      expect(timesheetEntryUpdateManyMock).toHaveBeenCalledWith({
        where: { timesheetId: "ts-1", projectId: "proj-a" },
        data: { unitRateSnapshot: null },
      });
    });

    it("blocks timesheet actions on or before financialClosedThrough (403)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
      timesheetFindFirstMock.mockResolvedValue(makeTimesheet("u-dev", "SUBMITTED"));
      workspaceFindUniqueMock.mockResolvedValueOnce({
        financialClosedThrough: new Date("2026-12-21T00:00:00.000Z"),
      });

      const res = await timesheetAction(
        new NextRequest("http://localhost/api/v1/timesheets/ts-1/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "APPROVE", projectId: "proj-a" }),
        }),
        { params: Promise.resolve({ timesheetId: "ts-1" }) }
      );
      expect(res.status).toBe(403);
    });
  });

  describe("Milestone deliverable approval gate (AC-24)", () => {
    it("blocks marking MILESTONE as DONE or progress=100 when deliverables are unapproved (400)", async () => {
      requireApiAuthMock.mockResolvedValue({
        auth: makeAuth("PROJECT_MANAGER", "u-pm"),
        response: null,
      });
      projectFindFirstMock.mockResolvedValue({ id: "proj-1", ownerId: "u-pm" });
      wbsTaskFindFirstMock.mockResolvedValue({
        id: "ms-1",
        projectId: "proj-1",
        type: "MILESTONE",
        status: "IN_PROGRESS",
        progress: 50,
        startDate: new Date("2026-12-25T00:00:00.000Z"),
        endDate: new Date("2026-12-25T00:00:00.000Z"),
        assigneeId: "u-pm",
      });
      wbsTaskCountMock.mockResolvedValue(0);
      deliverableFindManyMock.mockResolvedValue([
        { name: "架构评审报告", status: "SUBMITTED" },
      ]);

      const doneRes = await patchTask(
        new NextRequest("http://localhost/api/v1/projects/proj-1/tasks/ms-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "DONE" }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", taskId: "ms-1" }) }
      );
      expect(doneRes.status).toBe(400);
      expect(wbsTaskUpdateMock).not.toHaveBeenCalled();

      const progressRes = await patchTask(
        new NextRequest("http://localhost/api/v1/projects/proj-1/tasks/ms-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progress: 100 }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", taskId: "ms-1" }) }
      );
      expect(progressRes.status).toBe(400);
      expect(wbsTaskUpdateMock).not.toHaveBeenCalled();
    });

    it("blocks ordinary MEMBER from approving or rejecting deliverables (403)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("MEMBER", "u-dev"), response: null });
      projectFindFirstMock.mockResolvedValue({ id: "proj-1", ownerId: "u-pm" });
      projectMemberFindUniqueMock.mockResolvedValue({ role: "MEMBER" });
      deliverableFindFirstMock.mockResolvedValue({ id: "dl-1", projectId: "proj-1" });

      const res = await patchDeliverable(
        new NextRequest("http://localhost/api/v1/projects/proj-1/deliverables/dl-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "APPROVED" }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", deliverableId: "dl-1" }) }
      );
      expect(res.status).toBe(403);
      expect(deliverableUpdateMock).not.toHaveBeenCalled();
    });
  });

  describe("Execution-phase budget lock (AC-41)", () => {
    it("blocks non-PMO from POST/PATCH/DELETE BudgetLine once project is ACTIVE (403)", async () => {
      requireApiAuthMock.mockResolvedValue({
        auth: makeAuth("PROJECT_MANAGER", "u-pm"),
        response: null,
      });
      projectFindFirstMock.mockResolvedValue({
        id: "proj-1",
        code: "PRJ-001",
        name: "执行中项目",
        ownerId: "u-pm",
        status: "ACTIVE",
        portfolioId: "pf-1",
        programId: "pg-1",
      });

      const postRes = await createBudget(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "追加预算", plannedAmount: 100000 }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(postRes.status).toBe(403);

      const patchRes = await patchBudget(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets/b-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plannedAmount: 999999 }),
        }),
        { params: Promise.resolve({ projectId: "proj-1", budgetId: "b-1" }) }
      );
      expect(patchRes.status).toBe(403);

      const delRes = await deleteBudget(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets/b-1", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ projectId: "proj-1", budgetId: "b-1" }) }
      );
      expect(delRes.status).toBe(403);
      expect(budgetLineCreateMock).not.toHaveBeenCalled();
      expect(budgetLineUpdateMock).not.toHaveBeenCalled();
      expect(budgetLineDeleteMock).not.toHaveBeenCalled();
    });

    it("allows PMO to add budget line to ACTIVE project when within cap (201)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
      projectFindFirstMock.mockResolvedValue({
        id: "proj-1",
        code: "PRJ-001",
        name: "执行中项目",
        ownerId: "u-pm",
        status: "ACTIVE",
        portfolioId: "pf-1",
        programId: "pg-1",
      });
      budgetLineCreateMock.mockResolvedValueOnce({
        id: "b-new",
        projectId: "proj-1",
        name: "二期扩容",
        type: "OPEX",
        category: "VENDOR",
        plannedAmount: 50000,
        changeRaidItemId: null,
        changeRaidItem: null,
        notes: null,
        createdAt: new Date("2026-12-25T00:00:00.000Z"),
        updatedAt: new Date("2026-12-25T00:00:00.000Z"),
      });

      const res = await createBudget(
        new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "二期扩容",
            type: "OPEX",
            category: "VENDOR",
            plannedAmount: 50000,
          }),
        }),
        { params: Promise.resolve({ projectId: "proj-1" }) }
      );
      expect(res.status).toBe(201);
      expect(emitGovernanceEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({ action: "BUDGET_CREATED" }),
        })
      );
    });

    it("rejects POST/PATCH/DELETE BudgetLine in terminal states for PMO+ (403)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("PMO", "u-pmo"), response: null });
      for (const status of ["COMPLETED", "ARCHIVED", "CANCELLED"]) {
        projectFindFirstMock.mockResolvedValue({
          id: "proj-1",
          code: "PRJ-001",
          name: "终态项目",
          ownerId: "u-pm",
          status,
          portfolioId: "pf-1",
          programId: "pg-1",
        });
        budgetLineFindFirstMock.mockResolvedValue({
          id: "b-1",
          projectId: "proj-1",
          name: "已有预算",
          plannedAmount: 10000,
        });

        const postRes = await createBudget(
          new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "终态追加预算", plannedAmount: 1000 }),
          }),
          { params: Promise.resolve({ projectId: "proj-1" }) }
        );
        expect(postRes.status).toBe(403);

        const patchRes = await patchBudget(
          new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets/b-1", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ plannedAmount: 20000 }),
          }),
          { params: Promise.resolve({ projectId: "proj-1", budgetId: "b-1" }) }
        );
        expect(patchRes.status).toBe(403);

        const delRes = await deleteBudget(
          new NextRequest("http://localhost/api/v1/projects/proj-1/finance/budgets/b-1", {
            method: "DELETE",
          }),
          { params: Promise.resolve({ projectId: "proj-1", budgetId: "b-1" }) }
        );
        expect(delRes.status).toBe(403);
      }
      expect(budgetLineCreateMock).not.toHaveBeenCalled();
      expect(budgetLineUpdateMock).not.toHaveBeenCalled();
      expect(budgetLineDeleteMock).not.toHaveBeenCalled();
    });
  });

  describe("Last OWNER protection & ADMIN role boundary (AC-04)", () => {
    it("blocks ADMIN from modifying, promoting to, or removing OWNER (403)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("ADMIN", "u-admin"), response: null });
      workspaceMemberFindUniqueMock.mockResolvedValue({
        workspaceId: "ws-ent",
        userId: "u-admin",
        role: "ADMIN",
      });

      workspaceMemberFindFirstMock.mockResolvedValueOnce({
        id: "m-owner",
        workspaceId: "ws-ent",
        userId: "u-owner",
        role: "OWNER",
      });
      const demoteRes = await patchMember(
        new NextRequest("http://localhost/api/v1/workspaces/ws-ent/members/m-owner", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "ADMIN" }),
        }),
        { params: Promise.resolve({ workspaceId: "ws-ent", memberId: "m-owner" }) }
      );
      expect(demoteRes.status).toBe(403);

      workspaceMemberFindFirstMock.mockResolvedValueOnce({
        id: "m-dev",
        workspaceId: "ws-ent",
        userId: "u-dev",
        role: "MEMBER",
      });
      const promoteRes = await patchMember(
        new NextRequest("http://localhost/api/v1/workspaces/ws-ent/members/m-dev", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "OWNER" }),
        }),
        { params: Promise.resolve({ workspaceId: "ws-ent", memberId: "m-dev" }) }
      );
      expect(promoteRes.status).toBe(403);

      workspaceMemberFindFirstMock.mockResolvedValueOnce({
        id: "m-owner",
        workspaceId: "ws-ent",
        userId: "u-owner",
        role: "OWNER",
        user: { email: "owner@orbitplan.local", name: "张明" },
      });
      const deleteRes = await deleteMember(
        new NextRequest("http://localhost/api/v1/workspaces/ws-ent/members/m-owner", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ workspaceId: "ws-ent", memberId: "m-owner" }) }
      );
      expect(deleteRes.status).toBe(403);
    });

    it("blocks sole OWNER from self-demotion or removal (400)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("OWNER", "u-owner"), response: null });
      workspaceMemberFindUniqueMock.mockResolvedValue({
        workspaceId: "ws-ent",
        userId: "u-owner",
        role: "OWNER",
      });
      workspaceMemberFindFirstMock.mockResolvedValue({
        id: "m-owner",
        workspaceId: "ws-ent",
        userId: "u-owner",
        role: "OWNER",
        user: { email: "owner@orbitplan.local", name: "张明" },
      });
      workspaceMemberCountMock.mockResolvedValue(1);

      const demoteRes = await patchMember(
        new NextRequest("http://localhost/api/v1/workspaces/ws-ent/members/m-owner", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "ADMIN" }),
        }),
        { params: Promise.resolve({ workspaceId: "ws-ent", memberId: "m-owner" }) }
      );
      expect(demoteRes.status).toBe(400);

      const deleteRes = await deleteMember(
        new NextRequest("http://localhost/api/v1/workspaces/ws-ent/members/m-owner", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ workspaceId: "ws-ent", memberId: "m-owner" }) }
      );
      expect(deleteRes.status).toBe(400);
      expect(workspaceMemberUpdateMock).not.toHaveBeenCalled();
      expect(workspaceMemberDeleteMock).not.toHaveBeenCalled();
    });

    it("allows OWNER to remove another OWNER when at least two exist (200)", async () => {
      requireApiAuthMock.mockResolvedValue({ auth: makeAuth("OWNER", "u-owner-1"), response: null });
      workspaceMemberFindUniqueMock.mockResolvedValueOnce({
        workspaceId: "ws-ent",
        userId: "u-owner-1",
        role: "OWNER",
      });
      workspaceMemberFindFirstMock.mockResolvedValueOnce({
        id: "m-owner-2",
        workspaceId: "ws-ent",
        userId: "u-owner-2",
        role: "OWNER",
        user: { email: "owner2@orbitplan.local", name: "联合所有者" },
      });
      workspaceMemberCountMock.mockResolvedValueOnce(2);
      workspaceMemberDeleteMock.mockResolvedValueOnce({ id: "m-owner-2" });

      const res = await deleteMember(
        new NextRequest("http://localhost/api/v1/workspaces/ws-ent/members/m-owner-2", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ workspaceId: "ws-ent", memberId: "m-owner-2" }) }
      );
      expect(res.status).toBe(200);
      expect(workspaceMemberDeleteMock).toHaveBeenCalledWith({ where: { id: "m-owner-2" } });
    });
  });
});
