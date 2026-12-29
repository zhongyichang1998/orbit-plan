import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {},
}));

import {
  buildApprovalsProjectFilter,
  canApproveProjectTimesheet,
} from "@/lib/project-access";
import { isProjectTimesheetLocked, LOCKED_PROJECT_STATUSES } from "@/lib/timesheets/schemas";
import { validateAndPrepareTimesheetEntries } from "@/lib/timesheets/save";

describe("v1.2-1 timesheet approval permissions unification", () => {
  it("LOCKED_PROJECT_STATUSES includes PLANNING", () => {
    expect(LOCKED_PROJECT_STATUSES.has("PLANNING")).toBe(true);
  });

  it("locks PLANNING only in ENTERPRISE; PERSONAL is exempt from the PLANNING lock", () => {
    expect(isProjectTimesheetLocked("PLANNING", "ENTERPRISE")).toBe(true);
    expect(isProjectTimesheetLocked("PLANNING", "PERSONAL")).toBe(false);
    expect(isProjectTimesheetLocked("ON_HOLD", "ENTERPRISE")).toBe(true);
    expect(isProjectTimesheetLocked("ACTIVE", "ENTERPRISE")).toBe(false);
  });

  it("validateAndPrepareTimesheetEntries blocks PLANNING in ENTERPRISE but allows it in PERSONAL", () => {
    const params = {
      entries: [
        {
          projectId: "p-1",
          workDate: "2026-12-22",
          hours: 8,
          billable: true,
          costType: "OPEX" as const,
        },
      ],
      lockedProjectIds: new Set<string>(),
      preservedEntries: [],
      projectMap: new Map([
        ["p-1", { id: "p-1", name: "规划项目", status: "PLANNING" }],
      ]),
      taskProjectMap: new Map<string, string>(),
      weekStartMs: Date.UTC(2026, 11, 21),
      weekEndMs: Date.UTC(2026, 11, 27),
      financialClosedThrough: null,
    };
    expect(
      validateAndPrepareTimesheetEntries({ ...params, workspaceType: "ENTERPRISE" })
    ).toMatchObject({ ok: false, status: 400 });
    expect(
      validateAndPrepareTimesheetEntries({ ...params, workspaceType: "PERSONAL" })
    ).toMatchObject({ ok: true });
  });

  it("allows ProjectMember PM and owner to approve in ENTERPRISE when they have canApproveTimesheet", () => {
    const base = {
      workspaceType: "ENTERPRISE" as const,
      canApproveTimesheet: true,
      isPmoPlus: false,
      userId: "u-approver",
      projectOwnerId: "u-other",
      isSelf: false,
    };
    expect(canApproveProjectTimesheet({ ...base, projectMemberRole: "PM" })).toBe(true);
    expect(canApproveProjectTimesheet({ ...base, projectOwnerId: "u-approver", projectMemberRole: null })).toBe(true);
    expect(canApproveProjectTimesheet({ ...base, isPmoPlus: true, projectMemberRole: null })).toBe(true);
    expect(canApproveProjectTimesheet({ ...base, projectMemberRole: "MEMBER" })).toBe(false);
  });

  it("does not let an ordinary MEMBER owner bypass the PROJECT_MANAGER+ permission gate", () => {
    expect(
      canApproveProjectTimesheet({
        workspaceType: "ENTERPRISE",
        canApproveTimesheet: false,
        isPmoPlus: false,
        userId: "u-member-owner",
        projectOwnerId: "u-member-owner",
        projectMemberRole: "PM",
        isSelf: false,
      })
    ).toBe(false);
  });

  it("never allows self-approval", () => {
    expect(
      canApproveProjectTimesheet({
        workspaceType: "ENTERPRISE",
        canApproveTimesheet: true,
        isPmoPlus: true,
        userId: "u-1",
        projectOwnerId: "u-1",
        projectMemberRole: "PM",
        isSelf: true,
      })
    ).toBe(false);
  });

  it("builds approval project filter: PMO sees all, non-PMO sees owner OR ProjectMember PM, no-permission deny-all", () => {
    expect(
      buildApprovalsProjectFilter({
        workspaceType: "ENTERPRISE",
        canApproveTimesheet: true,
        isPmoPlus: true,
        userId: "u-pmo",
      })
    ).toEqual({});

    expect(
      buildApprovalsProjectFilter({
        workspaceType: "ENTERPRISE",
        canApproveTimesheet: true,
        isPmoPlus: false,
        userId: "u-pm",
      })
    ).toEqual({
      project: {
        OR: [
          { ownerId: "u-pm" },
          { projectMembers: { some: { userId: "u-pm", role: "PM" } } },
        ],
      },
    });

    expect(
      buildApprovalsProjectFilter({
        workspaceType: "ENTERPRISE",
        canApproveTimesheet: false,
        isPmoPlus: false,
        userId: "u-member",
      })
    ).toEqual({ id: { in: [] } });
  });
});