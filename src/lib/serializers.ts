import type {
  AllocationStatus,
  AuditLogDTO,
  BaselineBudgetSnapshotDTO,
  BaselineSnapshotDTO,
  BudgetCategory,
  BudgetLineDTO,
  BudgetType,
  CostEntryDTO,
  CrossProjectTaskRefDTO,
  DeliverableDTO,
  DeliverableStatus,
  DemandRequestDTO,
  DemandRoleEstimateDTO,
  DemandStatus,
  DepartmentDTO,
  DependencyType,
  EvmHealth,
  EvmSnapshotDTO,
  ImpactLevel,
  JobRoleDTO,
  NotificationDTO,
  NotificationType,
  PersonalTodoDTO,
  PersonalTodoLinkedTaskDTO,
  PortfolioDTO,
  PortfolioStatus,
  Priority,
  ProgramDTO,
  ProjectBaselineDTO,
  ProjectDTO,
  ProjectStatus,
  RagStatus,
  RaidItemDTO,
  RaidStatus,
  RaidType,
  ResourceAllocationDTO,
  ResourceProfileDTO,
  StatusReportDTO,
  TaskDependencyDTO,
  TaskStatus,
  TaskType,
  TimesheetDTO,
  TimesheetStatus,
  UserTimeOffDTO,
  WebhookDeliveryDTO,
  WebhookDeliveryStatus,
  WebhookEndpointDTO,
  WbsTaskDTO,
  WorkspaceHolidayDTO,
} from "@/types/domain";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
import { maskWebhookSecret } from "@/lib/webhook";

export function toIsoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function serializeProject(project: {
  id: string;
  workspaceId: string;
  portfolioId?: string | null;
  programId?: string | null;
  portfolio?: { id: string; code: string; name: string } | null;
  program?: { id: string; code: string; name: string } | null;
  code: string;
  name: string;
  description: string | null;
  status: string;
  ragStatus: string;
  priority: string;
  ownerId: string | null;
  owner?: { id: string; name: string; email: string } | null;
  startDate: Date | null;
  endDate: Date | null;
  progress: number;
  autoScheduleDates?: boolean;
  autoLaborCosting?: boolean;
  pausedAt?: Date | null;
  cancelledAt?: Date | null;
  cancelReason?: string | null;
  releasedBudget?: number;
  sourceDemand?: { id: string } | null;
  createdAt: Date;
  updatedAt: Date;
  tasks?: Array<{ type: string; status: string }>;
}): ProjectDTO {
  const tasks = project.tasks ?? [];
  const leafTasks = tasks.filter((t) => t.type !== "PHASE");
  return {
    id: project.id,
    workspaceId: project.workspaceId,
    portfolioId: project.portfolioId ?? null,
    programId: project.programId ?? null,
    portfolio: project.portfolio ?? null,
    program: project.program ?? null,
    code: project.code,
    name: project.name,
    description: project.description,
    status: project.status as ProjectStatus,
    ragStatus: project.ragStatus as RagStatus,
    priority: project.priority as Priority,
    ownerId: project.ownerId,
    owner: project.owner ?? null,
    startDate: toIsoOrNull(project.startDate),
    endDate: toIsoOrNull(project.endDate),
    progress: project.progress,
    autoScheduleDates: project.autoScheduleDates ?? true,
    autoLaborCosting: project.autoLaborCosting ?? true,
    pausedAt: toIsoOrNull(project.pausedAt),
    cancelledAt: toIsoOrNull(project.cancelledAt),
    cancelReason: project.cancelReason ?? null,
    releasedBudget: project.releasedBudget ?? 0,
    sourceDemandId: project.sourceDemand?.id ?? null,
    taskCount: leafTasks.length,
    totalTaskCount: tasks.length,
    doneTaskCount: leafTasks.filter((t) => t.status === "DONE").length,
    milestoneCount: tasks.filter((t) => t.type === "MILESTONE").length,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function serializeWbsTask(task: {
  id: string;
  projectId: string;
  parentId: string | null;
  wbsCode: string;
  sortOrder: number;
  title: string;
  description: string | null;
  type: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  assignee?: { id: string; name: string; email: string } | null;
  startDate: Date | null;
  endDate: Date | null;
  estimatedHours: number | null;
  progress: number;
  createdAt: Date;
  updatedAt: Date;
  project?: { id: string; code: string; name: string };
}): WbsTaskDTO {
  return {
    id: task.id,
    projectId: task.projectId,
    parentId: task.parentId,
    wbsCode: task.wbsCode,
    sortOrder: task.sortOrder,
    title: task.title,
    description: task.description,
    type: task.type as TaskType,
    status: task.status as TaskStatus,
    priority: task.priority as Priority,
    assigneeId: task.assigneeId,
    assignee: task.assignee ?? null,
    startDate: toIsoOrNull(task.startDate),
    endDate: toIsoOrNull(task.endDate),
    estimatedHours: task.estimatedHours,
    progress: task.progress,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    project: task.project,
  };
}

interface CrossProjectTaskRow {
  id: string;
  projectId: string;
  wbsCode: string;
  title: string;
  type: string;
  status: string;
  startDate: Date | null;
  endDate: Date | null;
  project: {
    id: string;
    code: string;
    name: string;
    status: string;
    ragStatus: string;
    programId: string | null;
  };
}

function serializeCrossProjectTaskRef(t: CrossProjectTaskRow | null | undefined): CrossProjectTaskRefDTO | null {
  if (!t) return null;
  return {
    id: t.id,
    projectId: t.projectId,
    wbsCode: t.wbsCode,
    title: t.title,
    type: t.type as TaskType,
    status: t.status as TaskStatus,
    startDate: toIsoOrNull(t.startDate),
    endDate: toIsoOrNull(t.endDate),
    project: {
      id: t.project.id,
      code: t.project.code,
      name: t.project.name,
      status: t.project.status as ProjectStatus,
      ragStatus: t.project.ragStatus as RagStatus,
      programId: t.project.programId,
    },
  };
}

export function serializeDependency(dep: {
  id: string;
  projectId: string;
  predecessorId: string;
  successorId: string;
  type: string;
  lagDays: number;
  isCrossProject?: boolean;
  predecessor?: CrossProjectTaskRow | null;
  successor?: CrossProjectTaskRow | null;
  createdAt: Date;
}): TaskDependencyDTO {
  return {
    id: dep.id,
    projectId: dep.projectId,
    predecessorId: dep.predecessorId,
    successorId: dep.successorId,
    type: dep.type as DependencyType,
    lagDays: dep.lagDays,
    isCrossProject: dep.isCrossProject ?? false,
    predecessorTask: serializeCrossProjectTaskRef(dep.predecessor),
    successorTask: serializeCrossProjectTaskRef(dep.successor),
    createdAt: dep.createdAt.toISOString(),
  };
}

export function serializeBaselineSnapshot(s: {
  id: string;
  baselineId: string;
  taskId: string;
  wbsCode: string;
  title: string;
  startDate: Date | null;
  endDate: Date | null;
  progress: number;
  estimatedHours: number | null;
  isLeaf?: boolean | null;
}): BaselineSnapshotDTO {
  return {
    id: s.id,
    baselineId: s.baselineId,
    taskId: s.taskId,
    wbsCode: s.wbsCode,
    title: s.title,
    startDate: toIsoOrNull(s.startDate),
    endDate: toIsoOrNull(s.endDate),
    progress: s.progress,
    estimatedHours: s.estimatedHours,
    isLeaf: s.isLeaf ?? null,
  };
}

export function serializeBaseline(b: {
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
  approvedBy?: { id: string; name: string; email: string } | null;
  createdById: string | null;
  createdBy?: { id: string; name: string; email: string } | null;
  createdAt: Date;
  snapshots?: Array<{
    id: string;
    baselineId: string;
    taskId: string;
    wbsCode: string;
    title: string;
    startDate: Date | null;
    endDate: Date | null;
    progress: number;
    estimatedHours: number | null;
    isLeaf?: boolean | null;
  }>;
  budgetSnapshots?: Array<{
    id: string;
    baselineId: string;
    budgetLineId: string | null;
    name: string;
    type: string;
    category: string;
    plannedAmount: number;
  }>;
}): ProjectBaselineDTO {
  return {
    id: b.id,
    projectId: b.projectId,
    name: b.name,
    description: b.description,
    isActive: b.isActive,
    bacSnapshot: b.bacSnapshot ?? null,
    changeRaidItemId: b.changeRaidItemId ?? null,
    changeRaidItem: b.changeRaidItem ?? null,
    rebaselineReason: b.rebaselineReason ?? null,
    approvedById: b.approvedById ?? null,
    approvedBy: b.approvedBy ?? null,
    createdById: b.createdById,
    createdBy: b.createdBy ?? null,
    createdAt: b.createdAt.toISOString(),
    snapshots: (b.snapshots ?? []).map(serializeBaselineSnapshot),
    budgetSnapshots: (b.budgetSnapshots ?? []).map((snap) => ({
      id: snap.id,
      baselineId: snap.baselineId,
      budgetLineId: snap.budgetLineId,
      name: snap.name,
      type: snap.type as BudgetType,
      category: snap.category as BudgetCategory,
      plannedAmount: snap.plannedAmount,
    } satisfies BaselineBudgetSnapshotDTO)),
  };
}

export function serializeRaidItem(item: {
  id: string;
  projectId: string;
  code: string;
  type: string;
  title: string;
  description: string | null;
  status: string;
  severity: string;
  probability: string | null;
  mitigationPlan: string | null;
  ownerId: string | null;
  owner?: { id: string; name: string; email: string } | null;
  dueDate: Date | null;
  changeApprovalStatus?: string | null;
  impactScheduleDays?: number | null;
  impactBudget?: number | null;
  changeReviewedById?: string | null;
  changeReviewedBy?: { id: string; name: string; email: string } | null;
  changeReviewedAt?: Date | null;
  changeReviewNotes?: string | null;
  createdAt: Date;
  updatedAt: Date;
  project?: { id: string; code: string; name: string };
}): RaidItemDTO {
  return {
    id: item.id,
    projectId: item.projectId,
    code: item.code,
    type: item.type as RaidType,
    title: item.title,
    description: item.description,
    status: item.status as RaidStatus,
    severity: item.severity as ImpactLevel,
    probability: (item.probability as ImpactLevel | null) ?? null,
    mitigationPlan: item.mitigationPlan,
    ownerId: item.ownerId,
    owner: item.owner ?? null,
    dueDate: toIsoOrNull(item.dueDate),
    changeApprovalStatus: (item.changeApprovalStatus as RaidItemDTO["changeApprovalStatus"]) ?? null,
    impactScheduleDays: item.impactScheduleDays ?? null,
    impactBudget: item.impactBudget ?? null,
    changeReviewedById: item.changeReviewedById ?? null,
    changeReviewedBy: item.changeReviewedBy ?? null,
    changeReviewedAt: toIsoOrNull(item.changeReviewedAt),
    changeReviewNotes: item.changeReviewNotes ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    project: item.project,
  };
}

export function serializeDeliverable(item: {
  id: string;
  projectId: string;
  taskId: string | null;
  task?: { id: string; wbsCode: string; title: string } | null;
  name: string;
  category: string;
  version: string;
  status: string;
  ownerId: string | null;
  owner?: { id: string; name: string; email: string } | null;
  dueDate: Date | null;
  submittedAt: Date | null;
  artifactUrl: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): DeliverableDTO {
  return {
    id: item.id,
    projectId: item.projectId,
    taskId: item.taskId,
    task: item.task ?? null,
    name: item.name,
    category: item.category,
    version: item.version,
    status: item.status as DeliverableStatus,
    ownerId: item.ownerId,
    owner: item.owner ?? null,
    dueDate: toIsoOrNull(item.dueDate),
    submittedAt: toIsoOrNull(item.submittedAt),
    artifactUrl: item.artifactUrl,
    notes: item.notes,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function serializeStatusReport(report: {
  id: string;
  projectId: string;
  periodLabel: string;
  reportDate: Date;
  overallRag: string;
  scheduleRag: string;
  scopeRag: string;
  riskRag: string;
  progressSnapshot: number;
  summary: string;
  accomplishments: string | null;
  nextWeekPlan: string | null;
  blockers: string | null;
  evmHealthSnapshot?: string | null;
  cpiSnapshot?: number | null;
  spiSnapshot?: number | null;
  approvedLaborCostSnapshot?: number | null;
  pendingLaborCostSnapshot?: number | null;
  cpiWithPendingSnapshot?: number | null;
  unestimatedLeafCountSnapshot?: number | null;
  ragOverrideReason?: string | null;
  authorId: string | null;
  author?: { id: string; name: string; email: string } | null;
  createdAt: Date;
  updatedAt: Date;
}): StatusReportDTO {
  return {
    id: report.id,
    projectId: report.projectId,
    periodLabel: report.periodLabel,
    reportDate: report.reportDate.toISOString(),
    overallRag: report.overallRag as RagStatus,
    scheduleRag: report.scheduleRag as RagStatus,
    scopeRag: report.scopeRag as RagStatus,
    riskRag: report.riskRag as RagStatus,
    progressSnapshot: report.progressSnapshot,
    summary: report.summary,
    accomplishments: report.accomplishments,
    nextWeekPlan: report.nextWeekPlan,
    blockers: report.blockers,
    evmHealthSnapshot: (report.evmHealthSnapshot as EvmHealth | null) ?? null,
    cpiSnapshot: report.cpiSnapshot ?? null,
    spiSnapshot: report.spiSnapshot ?? null,
    approvedLaborCostSnapshot: report.approvedLaborCostSnapshot ?? null,
    pendingLaborCostSnapshot: report.pendingLaborCostSnapshot ?? null,
    cpiWithPendingSnapshot: report.cpiWithPendingSnapshot ?? null,
    unestimatedLeafCountSnapshot: report.unestimatedLeafCountSnapshot ?? null,
    ragOverrideReason: report.ragOverrideReason ?? null,
    authorId: report.authorId,
    author: report.author ?? null,
    createdAt: report.createdAt.toISOString(),
    updatedAt: report.updatedAt.toISOString(),
  };
}

export function serializePersonalTodo(todo: {
  id: string;
  workspaceId: string;
  userId: string;
  title: string;
  notes: string | null;
  completed: boolean;
  completedAt: Date | null;
  isMyDay: boolean;
  priority: string;
  dueDate: Date | null;
  tags: string[];
  projectId: string | null;
  project?: { id: string; code: string; name: string } | null;
  linkedTaskId?: string | null;
  linkedTask?: {
    id: string;
    projectId: string;
    wbsCode: string;
    title: string;
    type: string;
    status: string;
    progress: number;
    project: { id: string; code: string; name: string };
  } | null;
  createdAt: Date;
  updatedAt: Date;
}): PersonalTodoDTO {
  const linkedTask: PersonalTodoLinkedTaskDTO | null = todo.linkedTask
    ? {
        ...todo.linkedTask,
        type: todo.linkedTask.type as TaskType,
        status: todo.linkedTask.status as TaskStatus,
      }
    : null;
  return {
    id: todo.id,
    workspaceId: todo.workspaceId,
    userId: todo.userId,
    title: todo.title,
    notes: todo.notes,
    completed: todo.completed,
    completedAt: toIsoOrNull(todo.completedAt),
    isMyDay: todo.isMyDay,
    priority: todo.priority as Priority,
    dueDate: toIsoOrNull(todo.dueDate),
    tags: todo.tags,
    projectId: todo.projectId,
    project: todo.project ?? null,
    linkedTaskId: todo.linkedTaskId ?? linkedTask?.id ?? null,
    linkedTask,
    createdAt: todo.createdAt.toISOString(),
    updatedAt: todo.updatedAt.toISOString(),
  };
}

export function serializeDepartment(d: {
  id: string;
  workspaceId: string;
  name: string;
  code: string | null;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { resourceProfiles: number };
}): DepartmentDTO {
  return {
    id: d.id,
    workspaceId: d.workspaceId,
    name: d.name,
    code: d.code,
    description: d.description,
    memberCount: d._count?.resourceProfiles ?? 0,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

export function serializeJobRole(r: {
  id: string;
  workspaceId: string;
  name: string;
  hourlyRate: number;
  currency: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { resourceProfiles: number };
}): JobRoleDTO {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    name: r.name,
    hourlyRate: r.hourlyRate,
    currency: r.currency,
    description: r.description,
    memberCount: r._count?.resourceProfiles ?? 0,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export function serializeResourceProfile(
  member: {
    workspaceId: string;
    userId: string;
    user: { id: string; name: string; email: string; avatarUrl: string | null };
  },
  profile: {
    id: string;
    departmentId: string | null;
    department: { id: string; name: string; code: string | null } | null;
    jobRoleId: string | null;
    jobRole: { id: string; name: string; hourlyRate: number; currency: string } | null;
    title: string | null;
    weeklyCapacityHours: number;
    hourlyRateOverride: number | null;
    skills: string[];
    active: boolean;
  } | null
): ResourceProfileDTO {
  const hourlyRateOverride = profile?.hourlyRateOverride ?? null;
  const jobRole = profile?.jobRole ?? null;
  return {
    id: profile?.id ?? null,
    workspaceId: member.workspaceId,
    userId: member.userId,
    departmentId: profile?.departmentId ?? null,
    department: profile?.department ?? null,
    jobRoleId: profile?.jobRoleId ?? null,
    jobRole,
    title: profile?.title ?? null,
    weeklyCapacityHours: profile?.weeklyCapacityHours ?? 40,
    hourlyRateOverride,
    effectiveHourlyRate: getEffectiveHourlyRate({ hourlyRateOverride, jobRole }),
    skills: profile?.skills ?? [],
    active: profile?.active ?? true,
    user: member.user,
  };
}

export function serializeAllocation(a: {
  id: string;
  workspaceId: string;
  projectId: string;
  userId: string | null;
  jobRoleId?: string | null;
  status?: string;
  startDate: Date;
  endDate: Date;
  allocatedHoursPerWeek: number;
  roleLabel: string | null;
  notes: string | null;
  project?: { id: string; code: string; name: string; status: string };
  user?: { id: string; name: string; email: string } | null;
  jobRole?: { id: string; name: string; hourlyRate: number; currency: string } | null;
  createdAt: Date;
  updatedAt: Date;
}): ResourceAllocationDTO {
  return {
    id: a.id,
    workspaceId: a.workspaceId,
    projectId: a.projectId,
    userId: a.userId,
    jobRoleId: a.jobRoleId ?? null,
    status: (a.status as AllocationStatus) ?? "CONFIRMED",
    startDate: a.startDate.toISOString(),
    endDate: a.endDate.toISOString(),
    allocatedHoursPerWeek: a.allocatedHoursPerWeek,
    roleLabel: a.roleLabel,
    notes: a.notes,
    project: a.project
      ? {
          id: a.project.id,
          code: a.project.code,
          name: a.project.name,
          status: a.project.status as ProjectStatus,
        }
      : undefined,
    user: a.user ?? null,
    jobRole: a.jobRole ?? null,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

export function serializeTimesheet(ts: {
  id: string;
  workspaceId: string;
  userId: string;
  weekStart: Date;
  status: string;
  totalHours: number;
  submittedAt: Date | null;
  reviewedById: string | null;
  reviewedBy?: { id: string; name: string; email: string } | null;
  reviewedAt: Date | null;
  reviewComment: string | null;
  user?: { id: string; name: string; email: string };
  entries: Array<{
    id: string;
    timesheetId: string;
    projectId: string;
    taskId: string | null;
    workDate: Date;
    hours: number;
    billable: boolean;
    costType?: string;
    unitRateSnapshot?: number | null;
    notes: string | null;
    project?: { id: string; code: string; name: string };
    task?: { id: string; wbsCode: string; title: string } | null;
  }>;
  projectApprovals?: Array<{
    id: string;
    timesheetId: string;
    projectId: string;
    status: string;
    totalHours: number;
    submittedAt: Date | null;
    reviewedById: string | null;
    reviewedBy?: { id: string; name: string; email: string } | null;
    reviewedAt: Date | null;
    reviewComment: string | null;
    project?: { id: string; code: string; name: string; ownerId?: string | null };
  }>;
  createdAt: Date;
  updatedAt: Date;
}): TimesheetDTO {
  return {
    id: ts.id,
    workspaceId: ts.workspaceId,
    userId: ts.userId,
    weekStart: ts.weekStart.toISOString(),
    status: ts.status as TimesheetStatus,
    totalHours: ts.totalHours,
    submittedAt: toIsoOrNull(ts.submittedAt),
    reviewedById: ts.reviewedById,
    reviewedBy: ts.reviewedBy ?? null,
    reviewedAt: toIsoOrNull(ts.reviewedAt),
    reviewComment: ts.reviewComment,
    user: ts.user,
    entries: ts.entries.map((e) => ({
      id: e.id,
      timesheetId: e.timesheetId,
      projectId: e.projectId,
      taskId: e.taskId,
      workDate: e.workDate.toISOString(),
      hours: e.hours,
      billable: e.billable,
      costType: (e.costType as BudgetType) ?? "OPEX",
      unitRateSnapshot: e.unitRateSnapshot ?? null,
      notes: e.notes,
      project: e.project,
      task: e.task ?? null,
    })),
    projectApprovals: ts.projectApprovals?.map((pa) => ({
      id: pa.id,
      timesheetId: pa.timesheetId,
      projectId: pa.projectId,
      status: pa.status as TimesheetStatus,
      totalHours: pa.totalHours,
      submittedAt: toIsoOrNull(pa.submittedAt),
      reviewedById: pa.reviewedById,
      reviewedBy: pa.reviewedBy ?? null,
      reviewedAt: toIsoOrNull(pa.reviewedAt),
      reviewComment: pa.reviewComment,
      project: pa.project,
    })),
    createdAt: ts.createdAt.toISOString(),
    updatedAt: ts.updatedAt.toISOString(),
  };
}

export function serializePortfolio(p: {
  id: string;
  workspaceId: string;
  code: string;
  name: string;
  description: string | null;
  strategicTheme: string | null;
  status: string;
  ragStatus: string;
  ragOverrideReason?: string | null;
  ownerId: string | null;
  owner?: { id: string; name: string; email: string } | null;
  fiscalYear: number;
  budgetCap: number;
  createdAt: Date;
  updatedAt: Date;
  _count?: { programs: number; projects: number };
}): PortfolioDTO {
  return {
    id: p.id,
    workspaceId: p.workspaceId,
    code: p.code,
    name: p.name,
    description: p.description,
    strategicTheme: p.strategicTheme,
    status: p.status as PortfolioStatus,
    ragStatus: p.ragStatus as RagStatus,
    ragOverrideReason: p.ragOverrideReason ?? null,
    ownerId: p.ownerId,
    owner: p.owner ?? null,
    fiscalYear: p.fiscalYear,
    budgetCap: p.budgetCap,
    programCount: p._count?.programs ?? 0,
    projectCount: p._count?.projects ?? 0,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function serializeProgram(p: {
  id: string;
  workspaceId: string;
  portfolioId: string | null;
  portfolio?: { id: string; code: string; name: string } | null;
  code: string;
  name: string;
  description: string | null;
  status: string;
  ragStatus: string;
  ragOverrideReason?: string | null;
  managerId: string | null;
  manager?: { id: string; name: string; email: string } | null;
  budgetCap: number;
  startDate: Date | null;
  endDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { projects: number };
}): ProgramDTO {
  return {
    id: p.id,
    workspaceId: p.workspaceId,
    portfolioId: p.portfolioId,
    portfolio: p.portfolio ?? null,
    code: p.code,
    name: p.name,
    description: p.description,
    status: p.status as PortfolioStatus,
    ragStatus: p.ragStatus as RagStatus,
    ragOverrideReason: p.ragOverrideReason ?? null,
    managerId: p.managerId,
    manager: p.manager ?? null,
    budgetCap: p.budgetCap,
    startDate: toIsoOrNull(p.startDate),
    endDate: toIsoOrNull(p.endDate),
    projectCount: p._count?.projects ?? 0,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function serializeDemandRequest(d: {
  id: string;
  workspaceId: string;
  code: string;
  title: string;
  description: string | null;
  businessCase: string | null;
  status: string;
  priority: string;
  requesterId: string | null;
  requester?: { id: string; name: string; email: string } | null;
  reviewerId: string | null;
  reviewer?: { id: string; name: string; email: string } | null;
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
  roleEstimates?: unknown;
  convertedProjectId: string | null;
  convertedProject?: { id: string; code: string; name: string } | null;
  createdAt: Date;
  updatedAt: Date;
}): DemandRequestDTO {
  const parsedRoleEstimates: DemandRoleEstimateDTO[] = Array.isArray(d.roleEstimates)
    ? d.roleEstimates
        .filter(
          (item): item is { jobRoleId: string; personMonths: number } =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as { jobRoleId?: unknown }).jobRoleId === "string" &&
            typeof (item as { personMonths?: unknown }).personMonths === "number" &&
            Number.isFinite((item as { personMonths: number }).personMonths) &&
            (item as { personMonths: number }).personMonths > 0
        )
        .map((item) => ({
          jobRoleId: item.jobRoleId,
          personMonths: Math.round(item.personMonths * 100) / 100,
        }))
    : [];

  return {
    id: d.id,
    workspaceId: d.workspaceId,
    code: d.code,
    title: d.title,
    description: d.description,
    businessCase: d.businessCase,
    status: d.status as DemandStatus,
    priority: d.priority as Priority,
    requesterId: d.requesterId,
    requester: d.requester ?? null,
    reviewerId: d.reviewerId,
    reviewer: d.reviewer ?? null,
    portfolioId: d.portfolioId,
    portfolio: d.portfolio ?? null,
    programId: d.programId,
    program: d.program ?? null,
    estimatedBudget: d.estimatedBudget,
    expectedBenefit: d.expectedBenefit,
    strategicScore: d.strategicScore,
    valueScore: d.valueScore,
    urgencyScore: d.urgencyScore,
    riskScore: d.riskScore,
    weightedScore: d.weightedScore,
    reviewerStrategicScore: d.reviewerStrategicScore ?? null,
    reviewerValueScore: d.reviewerValueScore ?? null,
    reviewerUrgencyScore: d.reviewerUrgencyScore ?? null,
    reviewerRiskScore: d.reviewerRiskScore ?? null,
    reviewerWeightedScore: d.reviewerWeightedScore ?? null,
    reviewNotes: d.reviewNotes,
    roleEstimates: parsedRoleEstimates,
    convertedProjectId: d.convertedProjectId,
    convertedProject: d.convertedProject ?? null,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

export function serializeBudgetLine(b: {
  id: string;
  projectId: string;
  name: string;
  type: string;
  category: string;
  plannedAmount: number;
  changeRaidItemId?: string | null;
  changeRaidItem?: { id: string; code: string; title: string } | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): BudgetLineDTO {
  return {
    id: b.id,
    projectId: b.projectId,
    name: b.name,
    type: b.type as BudgetType,
    category: b.category as BudgetCategory,
    plannedAmount: b.plannedAmount,
    changeRaidItemId: b.changeRaidItemId ?? null,
    changeRaidItem: b.changeRaidItem ?? null,
    notes: b.notes,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

export function serializeCostEntry(c: {
  id: string;
  projectId: string;
  budgetLineId: string | null;
  budgetLine?: { id: string; name: string } | null;
  title: string;
  type: string;
  category: string;
  amount: number;
  incurredDate: Date;
  vendor: string | null;
  notes: string | null;
  recordedById: string | null;
  recordedBy?: { id: string; name: string; email: string } | null;
  createdAt: Date;
  updatedAt: Date;
}): CostEntryDTO {
  return {
    id: c.id,
    projectId: c.projectId,
    budgetLineId: c.budgetLineId,
    budgetLine: c.budgetLine ?? null,
    title: c.title,
    type: c.type as BudgetType,
    category: c.category as BudgetCategory,
    amount: c.amount,
    incurredDate: c.incurredDate.toISOString(),
    vendor: c.vendor,
    notes: c.notes,
    recordedById: c.recordedById,
    recordedBy: c.recordedBy ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export function serializeEvmSnapshot(s: {
  id: string;
  projectId: string;
  snapshotDate: Date;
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
  createdBy?: { id: string; name: string; email: string } | null;
  createdAt: Date;
}): EvmSnapshotDTO {
  return {
    id: s.id,
    projectId: s.projectId,
    snapshotDate: s.snapshotDate.toISOString(),
    label: s.label,
    bac: s.bac,
    pv: s.pv,
    ev: s.ev,
    ac: s.ac,
    cpi: s.cpi,
    spi: s.spi,
    eac: s.eac,
    vac: s.vac,
    weekKey: s.weekKey ?? null,
    isAuto: s.isAuto ?? false,
    notes: s.notes,
    createdById: s.createdById,
    createdBy: s.createdBy ?? null,
    createdAt: s.createdAt.toISOString(),
  };
}

function toRecordOrNull(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function serializeAuditLog(log: {
  id: string;
  workspaceId: string;
  actorId: string | null;
  actor?: { id: string; name: string; email: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string | null;
  summary: string;
  metadata: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
}): AuditLogDTO {
  return {
    id: log.id,
    workspaceId: log.workspaceId,
    actorId: log.actorId,
    actor: log.actor ?? null,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    entityLabel: log.entityLabel,
    summary: log.summary,
    metadata: toRecordOrNull(log.metadata),
    ipAddress: log.ipAddress,
    userAgent: log.userAgent,
    createdAt: log.createdAt.toISOString(),
  };
}

export function serializeNotification(n: {
  id: string;
  workspaceId: string;
  recipientId: string;
  actorId: string | null;
  actor?: { id: string; name: string; email: string } | null;
  type: string;
  title: string;
  body: string | null;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDTO {
  return {
    id: n.id,
    workspaceId: n.workspaceId,
    recipientId: n.recipientId,
    actorId: n.actorId,
    actor: n.actor ?? null,
    type: n.type as NotificationType,
    title: n.title,
    body: n.body,
    linkUrl: n.linkUrl,
    entityType: n.entityType,
    entityId: n.entityId,
    readAt: toIsoOrNull(n.readAt),
    createdAt: n.createdAt.toISOString(),
  };
}

export function serializeWebhookEndpoint(ep: {
  id: string;
  workspaceId: string;
  name: string;
  url: string;
  secret: string;
  events: string[];
  active: boolean;
  description: string | null;
  createdById: string | null;
  createdBy?: { id: string; name: string; email: string } | null;
  lastTriggeredAt: Date | null;
  lastStatusCode: number | null;
  createdAt: Date;
  updatedAt: Date;
}): WebhookEndpointDTO {
  return {
    id: ep.id,
    workspaceId: ep.workspaceId,
    name: ep.name,
    url: ep.url,
    secretPreview: maskWebhookSecret(ep.secret),
    events: ep.events,
    active: ep.active,
    description: ep.description,
    createdById: ep.createdById,
    createdBy: ep.createdBy ?? null,
    lastTriggeredAt: toIsoOrNull(ep.lastTriggeredAt),
    lastStatusCode: ep.lastStatusCode,
    createdAt: ep.createdAt.toISOString(),
    updatedAt: ep.updatedAt.toISOString(),
  };
}

export function serializeWebhookDelivery(d: {
  id: string;
  endpointId: string;
  endpoint?: { id: string; name: string; url: string } | null;
  workspaceId: string;
  event: string;
  status: string;
  statusCode: number | null;
  durationMs: number | null;
  requestPayload: unknown;
  responseSnippet: string | null;
  errorMessage: string | null;
  createdAt: Date;
}): WebhookDeliveryDTO {
  return {
    id: d.id,
    endpointId: d.endpointId,
    endpoint: d.endpoint ?? null,
    workspaceId: d.workspaceId,
    event: d.event,
    status: d.status as WebhookDeliveryStatus,
    statusCode: d.statusCode,
    durationMs: d.durationMs,
    requestPayload: toRecordOrNull(d.requestPayload),
    responseSnippet: d.responseSnippet,
    errorMessage: d.errorMessage,
    createdAt: d.createdAt.toISOString(),
  };
}

export function serializeWorkspaceHoliday(h: {
  id: string;
  workspaceId: string;
  date: Date;
  name: string;
  isWorkday: boolean;
  createdAt: Date;
}): WorkspaceHolidayDTO {
  return {
    id: h.id,
    workspaceId: h.workspaceId,
    date: h.date.toISOString(),
    name: h.name,
    isWorkday: h.isWorkday,
    createdAt: h.createdAt.toISOString(),
  };
}

export function serializeUserTimeOff(t: {
  id: string;
  workspaceId: string;
  userId: string;
  startDate: Date;
  endDate: Date;
  reason: string | null;
  user?: { id: string; name: string; email: string } | null;
  createdAt: Date;
  updatedAt: Date;
}): UserTimeOffDTO {
  return {
    id: t.id,
    workspaceId: t.workspaceId,
    userId: t.userId,
    startDate: t.startDate.toISOString(),
    endDate: t.endDate.toISOString(),
    reason: t.reason,
    ...(t.user ? { user: t.user } : {}),
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export function parseOptionalDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
}
