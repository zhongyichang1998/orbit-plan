export type WorkspaceType = "PERSONAL" | "ENTERPRISE";

export type WorkspaceRole =
  | "OWNER"
  | "ADMIN"
  | "PMO"
  | "PROJECT_MANAGER"
  | "MEMBER"
  | "VIEWER";

export type ProjectStatus =
  | "PLANNING"
  | "ACTIVE"
  | "ON_HOLD"
  | "COMPLETED"
  | "ARCHIVED";

export type RagStatus = "GREEN" | "AMBER" | "RED";

export type Priority = "URGENT" | "HIGH" | "MEDIUM" | "LOW";

export type TaskType = "PHASE" | "TASK" | "MILESTONE";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";

export type ProjectTemplate = "BLANK" | "AGILE" | "WATERFALL";

export interface WorkspacePermissionSet {
  canManageWorkspace: boolean;
  canManagePortfolio: boolean;
  canCreateProject: boolean;
  canEditTask: boolean;
  canApproveTimesheet: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  locale: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  type: WorkspaceType;
  description: string | null;
  role: WorkspaceRole;
  memberCount?: number;
  projectCount?: number;
}

export interface AuthContextDTO {
  user: AuthUser;
  sessionId: string;
  activeWorkspace: WorkspaceSummary;
  role: WorkspaceRole;
  permissions: WorkspacePermissionSet;
  workspaces: WorkspaceSummary[];
}

export interface MemberDTO {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  };
}

export interface ProjectOwnerDTO {
  id: string;
  name: string;
  email: string;
}

export interface ProjectDTO {
  id: string;
  workspaceId: string;
  code: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  ragStatus: RagStatus;
  priority: Priority;
  ownerId: string | null;
  owner: ProjectOwnerDTO | null;
  startDate: string | null;
  endDate: string | null;
  progress: number;
  taskCount: number;
  doneTaskCount: number;
  milestoneCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WbsTaskDTO {
  id: string;
  projectId: string;
  parentId: string | null;
  wbsCode: string;
  sortOrder: number;
  title: string;
  description: string | null;
  type: TaskType;
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null;
  assignee: ProjectOwnerDTO | null;
  startDate: string | null;
  endDate: string | null;
  estimatedHours: number | null;
  progress: number;
  createdAt: string;
  updatedAt: string;
  project?: {
    id: string;
    code: string;
    name: string;
  };
}

export interface PersonalTodoDTO {
  id: string;
  workspaceId: string;
  userId: string;
  title: string;
  notes: string | null;
  completed: boolean;
  completedAt: string | null;
  isMyDay: boolean;
  priority: Priority;
  dueDate: string | null;
  tags: string[];
  projectId: string | null;
  project: { id: string; code: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: "所有者",
  ADMIN: "管理员",
  PMO: "PMO 总监",
  PROJECT_MANAGER: "项目经理",
  MEMBER: "成员",
  VIEWER: "只读访客",
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNING: "规划中",
  ACTIVE: "进行中",
  ON_HOLD: "已暂停",
  COMPLETED: "已完成",
  ARCHIVED: "已归档",
};

export const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  PLANNING: "bg-slate-100 text-slate-700 border-slate-200",
  ACTIVE: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ON_HOLD: "bg-amber-50 text-amber-700 border-amber-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ARCHIVED: "bg-zinc-100 text-zinc-500 border-zinc-200",
};

export const RAG_LABELS: Record<RagStatus, string> = {
  GREEN: "正常",
  AMBER: "预警",
  RED: "风险",
};

export const RAG_DOT_STYLES: Record<RagStatus, string> = {
  GREEN: "bg-emerald-500",
  AMBER: "bg-amber-500",
  RED: "bg-rose-500",
};

export const RAG_BADGE_STYLES: Record<RagStatus, string> = {
  GREEN: "bg-emerald-50 text-emerald-700 border-emerald-200",
  AMBER: "bg-amber-50 text-amber-700 border-amber-200",
  RED: "bg-rose-50 text-rose-700 border-rose-200",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  URGENT: "紧急",
  HIGH: "高",
  MEDIUM: "中",
  LOW: "低",
};

export const PRIORITY_STYLES: Record<Priority, string> = {
  URGENT: "bg-rose-50 text-rose-700 border-rose-200",
  HIGH: "bg-orange-50 text-orange-700 border-orange-200",
  MEDIUM: "bg-blue-50 text-blue-700 border-blue-200",
  LOW: "bg-slate-100 text-slate-600 border-slate-200",
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  PHASE: "阶段",
  TASK: "任务",
  MILESTONE: "里程碑",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: "待处理",
  IN_PROGRESS: "进行中",
  IN_REVIEW: "评审中",
  DONE: "已完成",
};

export const TASK_STATUS_STYLES: Record<TaskStatus, string> = {
  TODO: "bg-slate-100 text-slate-700 border-slate-200",
  IN_PROGRESS: "bg-blue-50 text-blue-700 border-blue-200",
  IN_REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
  DONE: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export const TEMPLATE_LABELS: Record<ProjectTemplate, { label: string; description: string }> = {
  BLANK: { label: "空白项目", description: "从零自由搭建 WBS 层级与任务" },
  AGILE: { label: "敏捷研发模板", description: "预设 Sprint 规划、开发迭代、评审与发布里程碑" },
  WATERFALL: { label: "瀑布实施模板", description: "预设启动、需求、设计、研发、测试与验收阶段" },
};

export function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "OP";
  const cleaned = trimmed.split("·")[0]?.trim() || trimmed;
  if (/[\u4e00-\u9fa5]/.test(cleaned)) {
    return cleaned.slice(-2);
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}
