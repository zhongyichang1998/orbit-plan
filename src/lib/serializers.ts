import type {
  PersonalTodoDTO,
  Priority,
  ProjectDTO,
  ProjectStatus,
  RagStatus,
  TaskStatus,
  TaskType,
  WbsTaskDTO,
} from "@/types/domain";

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

export function parseOptionalDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
}
