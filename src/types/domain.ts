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
  | "ARCHIVED"
  | "CANCELLED";

export type RagStatus = "GREEN" | "AMBER" | "RED";

export type Priority = "URGENT" | "HIGH" | "MEDIUM" | "LOW";

export type TaskType = "PHASE" | "TASK" | "MILESTONE";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";

export type ProjectTemplate = "BLANK" | "AGILE" | "WATERFALL";

export type DependencyType = "FS" | "SS" | "FF" | "SF";

export type RaidType = "RISK" | "ASSUMPTION" | "ISSUE" | "DECISION" | "CHANGE";

export type RaidStatus = "OPEN" | "IN_PROGRESS" | "MITIGATED" | "RESOLVED" | "CLOSED";

export type ChangeApprovalStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED" | "IMPLEMENTED";

export type ImpactLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type DeliverableStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "APPROVED"
  | "REJECTED";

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
  mustChangePassword?: boolean;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  type: WorkspaceType;
  description: string | null;
  enforceDemandIntake?: boolean;
  financialClosedThrough?: string | null;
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

export interface SessionDTO {
  id: string;
  activeWorkspaceId: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export type GlobalSearchItemType = "project" | "task" | "demand" | "raid" | "deliverable";

export interface GlobalSearchItemDTO {
  type: GlobalSearchItemType;
  id: string;
  code: string;
  title: string;
  subtitle: string;
  url: string;
}

export interface GlobalSearchResponseDTO {
  query: string;
  items: GlobalSearchItemDTO[];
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
  portfolioId?: string | null;
  programId?: string | null;
  portfolio?: { id: string; code: string; name: string } | null;
  program?: { id: string; code: string; name: string } | null;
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
  autoScheduleDates?: boolean;
  autoLaborCosting?: boolean;
  pausedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  releasedBudget?: number;
  sourceDemandId?: string | null;
  taskCount: number;
  totalTaskCount: number;
  doneTaskCount: number;
  milestoneCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMemberDTO {
  id: string;
  projectId: string;
  userId: string;
  role: string;
  joinedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  };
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

export interface CrossProjectTaskRefDTO {
  id: string;
  projectId: string;
  wbsCode: string;
  title: string;
  type: TaskType;
  status: TaskStatus;
  startDate: string | null;
  endDate: string | null;
  project: {
    id: string;
    code: string;
    name: string;
    status: ProjectStatus;
    ragStatus: RagStatus;
    programId: string | null;
  };
}

export interface TaskDependencyDTO {
  id: string;
  projectId: string;
  predecessorId: string;
  successorId: string;
  type: DependencyType;
  lagDays: number;
  isCrossProject?: boolean;
  predecessorTask?: CrossProjectTaskRefDTO | null;
  successorTask?: CrossProjectTaskRefDTO | null;
  createdAt: string;
}

export interface CrossProjectRiskDTO {
  dependencyId: string;
  successorTaskId: string;
  successorWbsCode: string;
  successorTitle: string;
  predecessorTask: CrossProjectTaskRefDTO;
  severity: "BLOCKED" | "WARNING" | "OK";
  reason: string;
}

export interface WorkspaceHolidayDTO {
  id: string;
  workspaceId: string;
  date: string;
  name: string;
  isWorkday: boolean;
  createdAt: string;
}

export interface UserTimeOffDTO {
  id: string;
  workspaceId: string;
  userId: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface BaselineSnapshotDTO {
  id: string;
  baselineId: string;
  taskId: string;
  wbsCode: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  progress: number;
  estimatedHours: number | null;
  isLeaf?: boolean | null;
}

export interface BaselineBudgetSnapshotDTO {
  id: string;
  baselineId: string;
  budgetLineId: string | null;
  name: string;
  type: BudgetType;
  category: BudgetCategory;
  plannedAmount: number;
}

export interface ProjectBaselineDTO {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  bacSnapshot?: number | null;
  changeRaidItemId?: string | null;
  changeRaidItem?: { id: string; code: string; title: string } | null;
  rebaselineReason?: string | null;
  approvedById?: string | null;
  approvedBy?: ProjectOwnerDTO | null;
  createdById: string | null;
  createdBy: ProjectOwnerDTO | null;
  createdAt: string;
  snapshots: BaselineSnapshotDTO[];
  budgetSnapshots?: BaselineBudgetSnapshotDTO[];
}

export interface RaidItemDTO {
  id: string;
  projectId: string;
  code: string;
  type: RaidType;
  title: string;
  description: string | null;
  status: RaidStatus;
  severity: ImpactLevel;
  probability: ImpactLevel | null;
  mitigationPlan: string | null;
  ownerId: string | null;
  owner: ProjectOwnerDTO | null;
  dueDate: string | null;
  changeApprovalStatus?: ChangeApprovalStatus | null;
  impactScheduleDays?: number | null;
  impactBudget?: number | null;
  changeReviewedById?: string | null;
  changeReviewedBy?: ProjectOwnerDTO | null;
  changeReviewedAt?: string | null;
  changeReviewNotes?: string | null;
  createdAt: string;
  updatedAt: string;
  project?: {
    id: string;
    code: string;
    name: string;
  };
}

export interface DeliverableDTO {
  id: string;
  projectId: string;
  taskId: string | null;
  task: { id: string; wbsCode: string; title: string } | null;
  name: string;
  category: string;
  version: string;
  status: DeliverableStatus;
  ownerId: string | null;
  owner: ProjectOwnerDTO | null;
  dueDate: string | null;
  submittedAt: string | null;
  artifactUrl: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StatusReportDTO {
  id: string;
  projectId: string;
  periodLabel: string;
  reportDate: string;
  overallRag: RagStatus;
  scheduleRag: RagStatus;
  scopeRag: RagStatus;
  riskRag: RagStatus;
  progressSnapshot: number;
  summary: string;
  accomplishments: string | null;
  nextWeekPlan: string | null;
  blockers: string | null;
  evmHealthSnapshot?: EvmHealth | null;
  cpiSnapshot?: number | null;
  spiSnapshot?: number | null;
  approvedLaborCostSnapshot?: number | null;
  pendingLaborCostSnapshot?: number | null;
  cpiWithPendingSnapshot?: number | null;
  unestimatedLeafCountSnapshot?: number | null;
  ragOverrideReason?: string | null;
  authorId: string | null;
  author: ProjectOwnerDTO | null;
  createdAt: string;
  updatedAt: string;
}

export interface CpmTaskMetricDTO {
  taskId: string;
  durationDays: number;
  earlyStart: number;
  earlyFinish: number;
  lateStart: number;
  lateFinish: number;
  totalFloat: number;
  isCritical: boolean;
}

export interface CpmResultDTO {
  criticalTaskIds: string[];
  criticalDependencyIds: string[];
  violatedDependencyIds: string[];
  totalDurationDays: number;
  metricsByTaskId: Record<string, CpmTaskMetricDTO>;
  hasCycle: boolean;
}

export type BaselineVarianceStatus = "ON_TRACK" | "DELAYED" | "AHEAD" | "UNBASELINED";

export interface BaselineTaskVarianceDTO {
  taskId: string;
  baselineStart: string | null;
  baselineEnd: string | null;
  baselineProgress: number;
  startVarianceDays: number | null;
  endVarianceDays: number | null;
  progressVariance: number;
  varianceStatus: BaselineVarianceStatus;
}

export interface PersonalTodoLinkedTaskDTO {
  id: string;
  projectId: string;
  wbsCode: string;
  title: string;
  type: TaskType;
  status: TaskStatus;
  progress: number;
  project: { id: string; code: string; name: string };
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
  linkedTaskId: string | null;
  linkedTask: PersonalTodoLinkedTaskDTO | null;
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
  CANCELLED: "已终止",
};

export const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  PLANNING:
    "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  ACTIVE: "bg-[var(--secondary)] text-[var(--secondary-foreground)] border-[var(--primary)]/25",
  ON_HOLD:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  COMPLETED:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  ARCHIVED:
    "bg-[var(--status-neutral-bg)] text-[var(--subtle-foreground)] border-[var(--status-neutral-border)]",
  CANCELLED:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
};

export const RAG_LABELS: Record<RagStatus, string> = {
  GREEN: "正常",
  AMBER: "预警",
  RED: "风险",
};

export const RAG_DOT_STYLES: Record<RagStatus, string> = {
  GREEN: "bg-[var(--status-success)]",
  AMBER: "bg-[var(--status-warning)]",
  RED: "bg-[var(--status-danger)]",
};

export const RAG_BADGE_STYLES: Record<RagStatus, string> = {
  GREEN:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  AMBER:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  RED: "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  URGENT: "紧急",
  HIGH: "高",
  MEDIUM: "中",
  LOW: "低",
};

export const PRIORITY_STYLES: Record<Priority, string> = {
  URGENT:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  HIGH: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  MEDIUM:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  LOW: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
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
  TODO: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  IN_PROGRESS:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  IN_REVIEW:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  DONE: "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
};

export const DEPENDENCY_TYPE_LABELS: Record<DependencyType, string> = {
  FS: "完成→开始 (FS)",
  SS: "开始→开始 (SS)",
  FF: "完成→完成 (FF)",
  SF: "开始→完成 (SF)",
};

export const RAID_TYPE_LABELS: Record<RaidType, string> = {
  RISK: "风险",
  ASSUMPTION: "假设",
  ISSUE: "问题",
  DECISION: "决策",
  CHANGE: "变更",
};

export const RAID_TYPE_STYLES: Record<RaidType, string> = {
  RISK: "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  ASSUMPTION:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  ISSUE:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  DECISION: "bg-[var(--secondary)] text-[var(--secondary-foreground)] border-[var(--primary)]/25",
  CHANGE:
    "bg-[var(--status-violet-bg)] text-[var(--status-violet)] border-[var(--status-violet-border)]",
};

export const RAID_STATUS_LABELS: Record<RaidStatus, string> = {
  OPEN: "待处理",
  IN_PROGRESS: "跟进中",
  MITIGATED: "已缓解",
  RESOLVED: "已解决",
  CLOSED: "已关闭",
};

export const RAID_STATUS_STYLES: Record<RaidStatus, string> = {
  OPEN: "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  IN_PROGRESS:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  MITIGATED:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  RESOLVED:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  CLOSED:
    "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
};

export const IMPACT_LABELS: Record<ImpactLevel, string> = {
  LOW: "低",
  MEDIUM: "中",
  HIGH: "高",
  CRITICAL: "严重",
};

export const IMPACT_STYLES: Record<ImpactLevel, string> = {
  LOW: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  MEDIUM:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  HIGH: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  CRITICAL:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
};

export const DELIVERABLE_STATUS_LABELS: Record<DeliverableStatus, string> = {
  NOT_STARTED: "未开始",
  IN_PROGRESS: "编制中",
  SUBMITTED: "待评审",
  APPROVED: "已批准",
  REJECTED: "已驳回",
};

export const DELIVERABLE_STATUS_STYLES: Record<DeliverableStatus, string> = {
  NOT_STARTED:
    "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  IN_PROGRESS:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  SUBMITTED:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  APPROVED:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  REJECTED:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
};

export const TEMPLATE_LABELS: Record<ProjectTemplate, { label: string; description: string }> = {
  BLANK: { label: "空白项目", description: "从零自由搭建 WBS 层级与任务" },
  AGILE: { label: "敏捷研发模板", description: "预设 Sprint 规划、开发迭代、评审与发布里程碑" },
  WATERFALL: { label: "瀑布实施模板", description: "预设启动、需求、设计、研发、测试与验收阶段" },
};

export type TimesheetStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

export type TimesheetAction = "SUBMIT" | "RECALL" | "APPROVE" | "REJECT" | "REOPEN";

export type AllocationStatus = "PROPOSED" | "CONFIRMED";

export const ALLOCATION_STATUS_LABELS: Record<AllocationStatus, string> = {
  PROPOSED: "申请中",
  CONFIRMED: "已确认",
};

export const ALLOCATION_STATUS_STYLES: Record<AllocationStatus, string> = {
  PROPOSED:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  CONFIRMED:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
};

export interface DemandRoleEstimateDTO {
  jobRoleId: string;
  personMonths: number;
}

export interface RoleCapacityForecastDTO {
  jobRoleId: string;
  jobRoleName: string;
  headcount: number;
  weeklySupplyHours: number;
  horizonWeeks: number;
  totalSupplyHours: number;
  confirmedHours: number;
  proposedHours: number;
  placeholderHours: number;
  surplusHours: number;
  surplusPersonMonths: number;
}

export interface AllocationConflictDTO {
  userId: string;
  hasConflict: boolean;
  weeks: Array<{
    weekStart: string;
    capacityHours: number;
    existingHours: number;
    projectedHours: number;
    utilizationPct: number;
    conflictingProjects: Array<{ projectId: string; projectCode: string; projectName: string; hours: number }>;
  }>;
}

export type UtilizationLevel = "EMPTY" | "UNDER" | "OPTIMAL" | "OVERLOADED";

export interface DepartmentDTO {
  id: string;
  workspaceId: string;
  name: string;
  code: string | null;
  description: string | null;
  memberCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface JobRoleDTO {
  id: string;
  workspaceId: string;
  name: string;
  hourlyRate: number;
  currency: string;
  description: string | null;
  memberCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResourceProfileDTO {
  id: string | null;
  workspaceId: string;
  userId: string;
  departmentId: string | null;
  department: { id: string; name: string; code: string | null } | null;
  jobRoleId: string | null;
  jobRole: { id: string; name: string; hourlyRate: number; currency: string } | null;
  title: string | null;
  weeklyCapacityHours: number;
  hourlyRateOverride: number | null;
  effectiveHourlyRate: number;
  skills: string[];
  active: boolean;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  };
}

export interface ResourceAllocationDTO {
  id: string;
  workspaceId: string;
  projectId: string;
  userId: string | null;
  jobRoleId?: string | null;
  status?: AllocationStatus;
  startDate: string;
  endDate: string;
  allocatedHoursPerWeek: number;
  roleLabel: string | null;
  notes: string | null;
  project?: { id: string; code: string; name: string; status: ProjectStatus };
  user?: { id: string; name: string; email: string } | null;
  jobRole?: { id: string; name: string; hourlyRate: number; currency: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface TimesheetEntryDTO {
  id: string;
  timesheetId: string;
  projectId: string;
  taskId: string | null;
  workDate: string;
  hours: number;
  billable: boolean;
  costType?: BudgetType;
  unitRateSnapshot?: number | null;
  notes: string | null;
  project?: { id: string; code: string; name: string };
  task?: { id: string; wbsCode: string; title: string } | null;
}

export interface TimesheetProjectApprovalDTO {
  id: string;
  timesheetId: string;
  projectId: string;
  status: TimesheetStatus;
  totalHours: number;
  submittedAt: string | null;
  reviewedById: string | null;
  reviewedBy?: { id: string; name: string; email: string } | null;
  reviewedAt: string | null;
  reviewComment: string | null;
  project?: { id: string; code: string; name: string; ownerId?: string | null };
}

export interface TimesheetDTO {
  id: string;
  workspaceId: string;
  userId: string;
  weekStart: string;
  status: TimesheetStatus;
  totalHours: number;
  submittedAt: string | null;
  reviewedById: string | null;
  reviewedBy?: { id: string; name: string; email: string } | null;
  reviewedAt: string | null;
  reviewComment: string | null;
  user?: { id: string; name: string; email: string };
  entries: TimesheetEntryDTO[];
  projectApprovals?: TimesheetProjectApprovalDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface CapacityWeekBucketDTO {
  weekStart: string;
  weekEnd: string;
  label: string;
  isCurrentWeek: boolean;
}

export interface CapacityAllocationBreakdownDTO {
  allocationId: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  hours: number;
  roleLabel: string | null;
  status?: AllocationStatus;
}

export interface CapacityTaskBreakdownDTO {
  taskId: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  wbsCode: string;
  title: string;
  hours: number;
}

export interface CapacityActualBreakdownDTO {
  projectId: string;
  projectCode: string;
  projectName: string;
  hours: number;
}

export interface CapacityCellDTO {
  weekStart: string;
  allocatedHours: number;
  capacityHours: number;
  utilizationPct: number;
  level: UtilizationLevel;
  items: CapacityAllocationBreakdownDTO[];
  taskDemandHours?: number;
  actualHours?: number;
  taskUtilizationPct?: number;
  actualUtilizationPct?: number;
  taskItems?: CapacityTaskBreakdownDTO[];
  actualItems?: CapacityActualBreakdownDTO[];
  deductedHours?: number;
  calendarNotes?: string[];
}

export interface ResourceHeatmapRowDTO {
  userId: string;
  userName: string;
  email: string;
  departmentId: string | null;
  departmentName: string | null;
  jobRoleName: string | null;
  weeklyCapacityHours: number;
  effectiveHourlyRate: number;
  avgUtilizationPct: number;
  overloadedWeeks: number;
  cells: CapacityCellDTO[];
}

export interface CapacityHeatmapResultDTO {
  weeks: CapacityWeekBucketDTO[];
  rows: ResourceHeatmapRowDTO[];
  summary: {
    totalResources: number;
    totalCapacityHours: number;
    totalAllocatedHours: number;
    avgUtilizationPct: number;
    overloadedCellCount: number;
    overloadedResourceCount: number;
  };
}

export interface TaskEffortMetricDTO {
  taskId: string;
  estimatedHours: number;
  approvedHours: number;
  pendingHours: number;
  totalLoggedHours: number;
  varianceHours: number;
  burnRatePct: number;
}

export interface TaskEffortSummaryDTO {
  byTaskId: Record<string, TaskEffortMetricDTO>;
  totalEstimatedHours: number;
  totalLoggedHours: number;
  approvedHours: number;
  pendingHours: number;
}

export const TIMESHEET_STATUS_LABELS: Record<TimesheetStatus, string> = {
  DRAFT: "草稿",
  SUBMITTED: "待审批",
  APPROVED: "已批准",
  REJECTED: "已驳回",
};

export const TIMESHEET_STATUS_STYLES: Record<TimesheetStatus, string> = {
  DRAFT:
    "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  SUBMITTED:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  APPROVED:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  REJECTED:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
};

export type PortfolioStatus = "ACTIVE" | "ON_HOLD" | "ARCHIVED";

export type DemandStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "REVIEWING"
  | "APPROVED"
  | "REJECTED"
  | "CONVERTED";

export type DemandAction = "SUBMIT" | "START_REVIEW" | "APPROVE" | "REJECT" | "CONVERT";

export type BudgetType = "CAPEX" | "OPEX";

export type BudgetCategory =
  | "LABOR"
  | "HARDWARE"
  | "SOFTWARE"
  | "VENDOR"
  | "TRAVEL"
  | "OTHER";

export type EvmHealth = "HEALTHY" | "WATCH" | "CRITICAL";

export interface PortfolioDTO {
  id: string;
  workspaceId: string;
  code: string;
  name: string;
  description: string | null;
  strategicTheme: string | null;
  status: PortfolioStatus;
  ragStatus: RagStatus;
  ragOverrideReason?: string | null;
  ownerId: string | null;
  owner?: ProjectOwnerDTO | null;
  fiscalYear: number;
  budgetCap: number;
  programCount?: number;
  projectCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProgramDTO {
  id: string;
  workspaceId: string;
  portfolioId: string | null;
  portfolio?: { id: string; code: string; name: string } | null;
  code: string;
  name: string;
  description: string | null;
  status: PortfolioStatus;
  ragStatus: RagStatus;
  ragOverrideReason?: string | null;
  managerId: string | null;
  manager?: ProjectOwnerDTO | null;
  budgetCap: number;
  startDate: string | null;
  endDate: string | null;
  projectCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DemandRequestDTO {
  id: string;
  workspaceId: string;
  code: string;
  title: string;
  description: string | null;
  businessCase: string | null;
  status: DemandStatus;
  priority: Priority;
  requesterId: string | null;
  requester?: ProjectOwnerDTO | null;
  reviewerId: string | null;
  reviewer?: ProjectOwnerDTO | null;
  portfolioId: string | null;
  portfolio?: { id: string; code: string; name: string } | null;
  programId: string | null;
  program?: { id: string; code: string; name: string } | null;
  estimatedBudget: number;
  expectedBenefit: number;
  strategicScore: number;
  valueScore: number;
  urgencyScore: number;
  riskScore: number;
  weightedScore: number;
  reviewerStrategicScore?: number | null;
  reviewerValueScore?: number | null;
  reviewerUrgencyScore?: number | null;
  reviewerRiskScore?: number | null;
  reviewerWeightedScore?: number | null;
  reviewNotes: string | null;
  roleEstimates?: DemandRoleEstimateDTO[];
  convertedProjectId: string | null;
  convertedProject?: { id: string; code: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetLineDTO {
  id: string;
  projectId: string;
  name: string;
  type: BudgetType;
  category: BudgetCategory;
  plannedAmount: number;
  changeRaidItemId?: string | null;
  changeRaidItem?: { id: string; code: string; title: string } | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CostEntryDTO {
  id: string;
  projectId: string;
  budgetLineId: string | null;
  budgetLine?: { id: string; name: string } | null;
  title: string;
  type: BudgetType;
  category: BudgetCategory;
  amount: number;
  incurredDate: string;
  vendor: string | null;
  notes: string | null;
  recordedById: string | null;
  recordedBy?: ProjectOwnerDTO | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvmSnapshotDTO {
  id: string;
  projectId: string;
  snapshotDate: string;
  label: string;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  cpi: number;
  spi: number;
  eac: number;
  vac: number;
  weekKey?: string | null;
  isAuto?: boolean;
  notes: string | null;
  createdById: string | null;
  createdBy?: ProjectOwnerDTO | null;
  createdAt: string;
}

export interface EvmCategoryBreakdownDTO {
  category: BudgetCategory;
  planned: number;
  actual: number;
  burnPct: number;
}

export interface EvmMetricsDTO {
  bac: number;
  capexPlanned: number;
  opexPlanned: number;
  capexActual: number;
  opexActual: number;
  approvedLaborCost: number;
  approvedCapexLaborCost?: number;
  approvedOpexLaborCost?: number;
  billableLaborCost?: number;
  nonBillableLaborCost?: number;
  pendingLaborCost: number;
  manualCostTotal: number;
  /** 当项目关闭自动人工计价（autoLaborCosting = false）时为 false，人工成本不再计入 AC */
  autoLaborCosting?: boolean;
  schedulePlannedPct: number;
  pvBasis?: "BASELINE" | "WBS" | "LINEAR" | "FROZEN";
  pvFrozen?: boolean;
  baselineBac?: number | null;
  pvBacSource?: "BASELINE_BAC" | "LIVE_BAC";
  /** 基线口径 PV 只读对比值：baselineBac * schedulePlannedPct */
  baselinePv?: number | null;
  /** 基线口径 EV 只读对比值：baselineBac * clampedProgress */
  baselineEv?: number | null;
  /** 实时 BAC 相对基线 BAC 的预算增减：bac - baselineBac */
  budgetDeltaFromBaseline?: number | null;
  acWithPending?: number;
  cpiWithPending?: number;
  cvWithPending?: number;
  pendingLaborSharePct?: number;
  healthWithPending?: EvmHealth;
  leafTaskCount?: number;
  unestimatedLeafCount?: number;
  estimateCoveragePct?: number;
  pv: number;
  ev: number;
  ac: number;
  cv: number;
  sv: number;
  cpi: number;
  spi: number;
  eac: number;
  etc: number;
  vac: number;
  tcpi: number | null;
  budgetBurnPct: number;
  health: EvmHealth;
  byCategory: EvmCategoryBreakdownDTO[];
}

export interface ProjectFinancialSummaryDTO {
  project: ProjectDTO;
  evm: EvmMetricsDTO;
  highRaidCount: number;
  criticalRaidCount?: number;
  totalEstimatedHours?: number;
  isOnHold?: boolean;
  hasActiveBaseline?: boolean;
  needsKillReview?: boolean;
  killReviewReasons?: string[];
}

export interface ProgramRollupDTO {
  program: ProgramDTO;
  projectCount: number;
  avgProgress: number;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  cpi: number;
  spi: number;
  health: EvmHealth;
  derivedRagStatus?: RagStatus;
  effectiveRagStatus?: RagStatus;
  ragOverridden?: boolean;
  budgetCapUsagePct?: number | null;
  isOverBudgetCap?: boolean;
  onHoldProjectCount?: number;
  killReviewCount?: number;
  capexPlanned: number;
  opexPlanned: number;
  capexActual: number;
  opexActual: number;
  highRaidCount: number;
  projects: ProjectFinancialSummaryDTO[];
}

export interface PortfolioRollupDTO {
  portfolio: PortfolioDTO;
  programCount: number;
  projectCount: number;
  avgProgress: number;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  cpi: number;
  spi: number;
  health: EvmHealth;
  derivedRagStatus?: RagStatus;
  effectiveRagStatus?: RagStatus;
  ragOverridden?: boolean;
  budgetCapUsagePct?: number | null;
  isOverBudgetCap?: boolean;
  onHoldProjectCount?: number;
  killReviewCount?: number;
  capexPlanned: number;
  opexPlanned: number;
  capexActual: number;
  opexActual: number;
  highRaidCount: number;
  programs: ProgramRollupDTO[];
  directProjects: ProjectFinancialSummaryDTO[];
}

export interface ExecutiveSummaryDTO {
  portfolioCount: number;
  programCount: number;
  projectCount: number;
  activeProjectCount: number;
  avgProgress: number;
  onHoldProjectCount?: number;
  excludedProjectCount?: number;
  killReviewCount?: number;
  totalBac: number;
  totalPv: number;
  totalEv: number;
  totalAc: number;
  overallCpi: number;
  overallSpi: number;
  overallHealth: EvmHealth;
  capexPlanned: number;
  opexPlanned: number;
  capexActual: number;
  opexActual: number;
  ragCounts: Record<RagStatus, number>;
  pendingDemandCount: number;
  highRaidCount: number;
  portfolios: PortfolioRollupDTO[];
  unassignedProjects: ProjectFinancialSummaryDTO[];
}

export const PORTFOLIO_STATUS_LABELS: Record<PortfolioStatus, string> = {
  ACTIVE: "运行中",
  ON_HOLD: "已暂停",
  ARCHIVED: "已归档",
};

export const PORTFOLIO_STATUS_STYLES: Record<PortfolioStatus, string> = {
  ACTIVE: "bg-[var(--secondary)] text-[var(--secondary-foreground)] border-[var(--primary)]/25",
  ON_HOLD:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  ARCHIVED:
    "bg-[var(--status-neutral-bg)] text-[var(--subtle-foreground)] border-[var(--status-neutral-border)]",
};

export const DEMAND_STATUS_LABELS: Record<DemandStatus, string> = {
  DRAFT: "草稿",
  SUBMITTED: "待评审",
  REVIEWING: "评审中",
  APPROVED: "已批准",
  REJECTED: "已驳回",
  CONVERTED: "已立项",
};

export const DEMAND_STATUS_STYLES: Record<DemandStatus, string> = {
  DRAFT:
    "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  SUBMITTED:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  REVIEWING:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  APPROVED:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  REJECTED:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  CONVERTED: "bg-[var(--secondary)] text-[var(--secondary-foreground)] border-[var(--primary)]/25",
};

export const BUDGET_TYPE_LABELS: Record<BudgetType, string> = {
  CAPEX: "资本性支出 (CAPEX)",
  OPEX: "运营性支出 (OPEX)",
};

export const BUDGET_CATEGORY_LABELS: Record<BudgetCategory, string> = {
  LABOR: "人力成本",
  HARDWARE: "硬件设施",
  SOFTWARE: "软件订阅",
  VENDOR: "外包/供应商",
  TRAVEL: "差旅会议",
  OTHER: "其他费用",
};

export const EVM_HEALTH_LABELS: Record<EvmHealth, string> = {
  HEALTHY: "受控健康",
  WATCH: "需关注",
  CRITICAL: "偏差预警",
};

export const EVM_HEALTH_STYLES: Record<EvmHealth, string> = {
  HEALTHY:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  WATCH:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  CRITICAL:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
};

export type NotificationType =
  | "TASK_ASSIGNED"
  | "TIMESHEET_SUBMITTED"
  | "TIMESHEET_REVIEWED"
  | "DEMAND_REVIEWED"
  | "RAID_CRITICAL"
  | "REPORT_PUBLISHED"
  | "MEMBER_CHANGED"
  | "SYSTEM";

export type WebhookDeliveryStatus = "SUCCESS" | "FAILED" | "SKIPPED";

export interface WebhookEventDef {
  event: string;
  label: string;
  description: string;
}

export interface AuditLogDTO {
  id: string;
  workspaceId: string;
  actorId: string | null;
  actor?: ProjectOwnerDTO | null;
  action: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string | null;
  summary: string;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface NotificationDTO {
  id: string;
  workspaceId: string;
  recipientId: string;
  actorId: string | null;
  actor?: ProjectOwnerDTO | null;
  type: NotificationType;
  title: string;
  body: string | null;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface WebhookEndpointDTO {
  id: string;
  workspaceId: string;
  name: string;
  url: string;
  secretPreview: string;
  events: string[];
  active: boolean;
  description: string | null;
  createdById: string | null;
  createdBy?: ProjectOwnerDTO | null;
  lastTriggeredAt: string | null;
  lastStatusCode: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDeliveryDTO {
  id: string;
  endpointId: string;
  endpoint?: { id: string; name: string; url: string } | null;
  workspaceId: string;
  event: string;
  status: WebhookDeliveryStatus;
  statusCode: number | null;
  durationMs: number | null;
  requestPayload: Record<string, unknown> | null;
  responseSnippet: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  PROJECT: "项目",
  TASK: "WBS 任务",
  BASELINE: "计划基线",
  RAID: "RAID 台账",
  DELIVERABLE: "交付物",
  REPORT: "健康度周报",
  TIMESHEET: "工时单",
  RESOURCE: "资源分配",
  DEMAND: "需求立项",
  FINANCE: "财务预算/成本",
  MEMBER: "空间成员",
  USER: "用户账号",
  WORKSPACE: "工作空间",
  WEBHOOK: "Webhook 集成",
  EXPORT: "数据导出",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  PROJECT_CREATED: "创建项目",
  PROJECT_UPDATED: "更新项目",
  PROJECT_DELETED: "删除项目",
  PROJECT_CANCELLED: "止损终止项目",
  PROJECT_RESUMED: "恢复项目并顺延排期",
  PROJECT_SPLIT: "拆分 WBS 为独立项目",
  CALENDAR_UPDATED: "更新工作日历/休假",
  DEPENDENCY_CREATED: "配置任务依赖",
  TASK_CREATED: "创建任务",
  TASK_UPDATED: "更新任务",
  TASK_COMPLETED: "完成任务",
  TASK_DELETED: "删除任务",
  TASK_IMPORTED: "导入 WBS",
  BASELINE_CREATED: "固化基线",
  BASELINE_REBASELINED: "重设生效基线",
  BASELINE_ACTIVATED: "激活计划基线",
  BASELINE_DEACTIVATED: "停用计划基线",
  CHANGE_SUBMITTED: "提交变更单审批",
  CHANGE_APPROVED: "批准变更单",
  CHANGE_REJECTED: "驳回变更单",
  CHANGE_IMPLEMENTED: "标记变更单已实施",
  CHANGE_IMPACT_UPDATED: "更新已批变更影响评估",
  RAID_CREATED: "新增 RAID",
  RAID_DELETED: "删除 RAID 记录",
  DELIVERABLE_UPDATED: "更新交付物（含任务关联变更）",
  DELIVERABLE_DELETED: "删除交付物",
  REPORT_PUBLISHED: "发布周报",
  REPORT_UPDATED: "更新周报",
  REPORT_DELETED: "删除周报",
  TIMESHEET_SUBMITTED: "提交工时",
  TIMESHEET_RECALLED: "撤回工时",
  TIMESHEET_APPROVED: "批准工时",
  TIMESHEET_REJECTED: "驳回工时",
  TIMESHEET_REOPENED: "冲红重开工时",
  RESOURCE_ALLOCATION_CREATED: "新增资源分配",
  RESOURCE_ALLOCATION_UPDATED: "调整资源分配",
  RESOURCE_ALLOCATION_CONFIRMED: "确认锁定资源",
  RESOURCE_ALLOCATION_DELETED: "移除资源分配",
  DEMAND_UPDATED: "更新/校准需求",
  DEMAND_SUBMITTED: "提交需求",
  DEMAND_REVIEWING: "开始评审",
  DEMAND_APPROVED: "批准需求",
  DEMAND_REJECTED: "驳回需求",
  DEMAND_CONVERTED: "需求立项",
  BUDGET_CREATED: "新增预算科目",
  BUDGET_UPDATED: "变更预算科目",
  BUDGET_DELETED: "删除预算科目",
  COST_RECORDED: "登记成本",
  COST_UPDATED: "更新费用记录",
  COST_DELETED: "删除费用记录",
  MEMBER_ADDED: "添加成员",
  MEMBER_ROLE_UPDATED: "变更角色",
  MEMBER_REMOVED: "移除成员",
  PROFILE_UPDATED: "更新个人资料",
  PASSWORD_CHANGED: "修改登录密码",
  SESSION_REVOKED: "吊销登录会话",
  WORKSPACE_UPDATED: "更新空间设置",
  WEBHOOK_CREATED: "创建 Webhook",
  WEBHOOK_UPDATED: "更新 Webhook",
  WEBHOOK_DELETED: "删除 Webhook",
  WEBHOOK_TESTED: "测试 Webhook",
  DATA_EXPORTED: "导出数据",
};

export const CHANGE_APPROVAL_STATUS_LABELS: Record<ChangeApprovalStatus, string> = {
  DRAFT: "草稿",
  SUBMITTED: "待审批",
  APPROVED: "已批准",
  REJECTED: "已驳回",
  IMPLEMENTED: "已实施",
};

export const CHANGE_APPROVAL_STATUS_STYLES: Record<ChangeApprovalStatus, string> = {
  DRAFT: "border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]",
  SUBMITTED:
    "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  APPROVED:
    "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
  REJECTED:
    "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
  IMPLEMENTED:
    "border-[var(--status-violet-border)] bg-[var(--status-violet-bg)] text-[var(--status-violet)]",
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  TASK_ASSIGNED: "任务指派",
  TIMESHEET_SUBMITTED: "工时待审",
  TIMESHEET_REVIEWED: "工时结果",
  DEMAND_REVIEWED: "需求评审",
  RAID_CRITICAL: "风险预警",
  REPORT_PUBLISHED: "周报动态",
  MEMBER_CHANGED: "成员变更",
  SYSTEM: "系统消息",
};

export const NOTIFICATION_TYPE_STYLES: Record<NotificationType, string> = {
  TASK_ASSIGNED: "bg-[var(--secondary)] text-[var(--secondary-foreground)] border-[var(--primary)]/25",
  TIMESHEET_SUBMITTED:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  TIMESHEET_REVIEWED:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  DEMAND_REVIEWED:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  RAID_CRITICAL:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  REPORT_PUBLISHED:
    "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  MEMBER_CHANGED:
    "bg-[var(--status-violet-bg)] text-[var(--status-violet)] border-[var(--status-violet-border)]",
  SYSTEM:
    "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
};

export const WEBHOOK_DELIVERY_STATUS_LABELS: Record<WebhookDeliveryStatus, string> = {
  SUCCESS: "成功",
  FAILED: "失败",
  SKIPPED: "演练模拟",
};

export const WEBHOOK_DELIVERY_STATUS_STYLES: Record<WebhookDeliveryStatus, string> = {
  SUCCESS:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  FAILED:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  SKIPPED:
    "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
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
