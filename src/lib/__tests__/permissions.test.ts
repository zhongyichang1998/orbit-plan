import { describe, expect, it } from "vitest";
import {
  ROLE_RANK,
  canApproveTimesheet,
  canCreateProject,
  canEditTask,
  canManagePortfolio,
  canManageWorkspace,
  getWorkspacePermissions,
  hasMinimumRole,
  type WorkspaceRole,
} from "@/lib/permissions";

describe("permissions", () => {
  it("orders workspace roles strictly from VIEWER to OWNER", () => {
    const ordered: WorkspaceRole[] = [
      "VIEWER",
      "MEMBER",
      "PROJECT_MANAGER",
      "PMO",
      "ADMIN",
      "OWNER",
    ];
    for (let i = 1; i < ordered.length; i += 1) {
      expect(ROLE_RANK[ordered[i]]).toBeGreaterThan(ROLE_RANK[ordered[i - 1]]);
      expect(hasMinimumRole(ordered[i], ordered[i - 1])).toBe(true);
      expect(hasMinimumRole(ordered[i - 1], ordered[i])).toBe(false);
    }
  });

  it("enforces minimum role thresholds for each capability", () => {
    expect(canManageWorkspace("OWNER")).toBe(true);
    expect(canManageWorkspace("ADMIN")).toBe(true);
    expect(canManageWorkspace("PMO")).toBe(false);

    expect(canManagePortfolio("PMO")).toBe(true);
    expect(canManagePortfolio("PROJECT_MANAGER")).toBe(false);

    expect(canCreateProject("PROJECT_MANAGER")).toBe(true);
    expect(canCreateProject("MEMBER")).toBe(false);

    expect(canApproveTimesheet("PROJECT_MANAGER")).toBe(true);
    expect(canApproveTimesheet("MEMBER")).toBe(false);

    expect(canEditTask("MEMBER")).toBe(true);
    expect(canEditTask("VIEWER")).toBe(false);
  });

  it("returns the full permission set consistently", () => {
    expect(getWorkspacePermissions("VIEWER")).toEqual({
      canManageWorkspace: false,
      canManagePortfolio: false,
      canCreateProject: false,
      canEditTask: false,
      canApproveTimesheet: false,
    });

    expect(getWorkspacePermissions("OWNER")).toEqual({
      canManageWorkspace: true,
      canManagePortfolio: true,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
    });
  });
});
