import type {
  BaselineSnapshotDTO,
  DeliverableDTO,
  DeliverableStatus,
  DepartmentDTO,
  DependencyType,
  ImpactLevel,
  JobRoleDTO,
  PersonalTodoDTO,
  Priority,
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
  WbsTaskDTO,
} from "@/types/domain";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";

export function toIsoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function serializeProject(project: {
  id: string;
  workspaceId: string;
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
  createdAt: Date;
  updatedAt: Date;
  tasks?: Array<{ type: string; status: string }>;
}): ProjectDTO {
  const tasks = project.tasks ?? [];
  const leafTasks = tasks.filter((t) => t.type !== "PHASE");
  return {
    id: project.id,
    workspaceId: project.workspaceId,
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
    taskCount: leafTasks.length,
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

export function serializeDependency(dep: {
  id: string;
  projectId: string;
  predecessorId: string;
  successorId: string;
  type: string;
  lagDays: number;
  createdAt: Date;
}): TaskDependencyDTO {
  return {
    id: dep.id,
    projectId: dep.projectId,
    predecessorId: dep.predecessorId,
    successorId: dep.successorId,
    type: dep.type as DependencyType,
    lagDays: dep.lagDays,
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
  };
}

export function serializeBaseline(b: {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  isActive: boolean;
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
  }>;
}): ProjectBaselineDTO {
  return {
    id: b.id,
    projectId: b.projectId,
    name: b.name,
    description: b.description,
    isActive: b.isActive,
    createdById: b.createdById,
    createdBy: b.createdBy ?? null,
    createdAt: b.createdAt.toISOString(),
    snapshots: (b.snapshots ?? []).map(serializeBaselineSnapshot),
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
  createdAt: Date;
  updatedAt: Date;
}): PersonalTodoDTO {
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
  userId: string;
  startDate: Date;
  endDate: Date;
  allocatedHoursPerWeek: number;
  roleLabel: string | null;
  notes: string | null;
  project?: { id: string; code: string; name: string; status: string };
  user?: { id: string; name: string; email: string };
  createdAt: Date;
  updatedAt: Date;
}): ResourceAllocationDTO {
  return {
    id: a.id,
    workspaceId: a.workspaceId,
    projectId: a.projectId,
    userId: a.userId,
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
    user: a.user,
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
    notes: string | null;
    project?: { id: string; code: string; name: string };
    task?: { id: string; wbsCode: string; title: string } | null;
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
      notes: e.notes,
      project: e.project,
      task: e.task ?? null,
    })),
    createdAt: ts.createdAt.toISOString(),
    updatedAt: ts.updatedAt.toISOString(),
  };
}

export function parseOptionalDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
}
