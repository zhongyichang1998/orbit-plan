export type WorkspaceRole =
  | "OWNER"
  | "ADMIN"
  | "PMO"
  | "PROJECT_MANAGER"
  | "MEMBER"
  | "VIEWER";

export const ROLE_RANK: Record<WorkspaceRole, number> = {
  VIEWER: 10,
  MEMBER: 20,
  PROJECT_MANAGER: 30,
  PMO: 40,
  ADMIN: 50,
  OWNER: 60,
};

export interface WorkspacePermissionSet {
  canManageWorkspace: boolean;
  canManagePortfolio: boolean;
  canCreateProject: boolean;
  canEditTask: boolean;
  canApproveTimesheet: boolean;
}

export function hasMinimumRole(role: WorkspaceRole, required: WorkspaceRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[required];
}

export function canManageWorkspace(role: WorkspaceRole): boolean {
  return hasMinimumRole(role, "ADMIN");
}

export function canManagePortfolio(role: WorkspaceRole): boolean {
  return hasMinimumRole(role, "PMO");
}

export function canCreateProject(role: WorkspaceRole): boolean {
  return hasMinimumRole(role, "PROJECT_MANAGER");
}

export function canEditTask(role: WorkspaceRole): boolean {
  return hasMinimumRole(role, "MEMBER");
}

export function canApproveTimesheet(role: WorkspaceRole): boolean {
  return hasMinimumRole(role, "PROJECT_MANAGER");
}

export function getWorkspacePermissions(role: WorkspaceRole): WorkspacePermissionSet {
  return {
    canManageWorkspace: canManageWorkspace(role),
    canManagePortfolio: canManagePortfolio(role),
    canCreateProject: canCreateProject(role),
    canEditTask: canEditTask(role),
    canApproveTimesheet: canApproveTimesheet(role),
  };
}
