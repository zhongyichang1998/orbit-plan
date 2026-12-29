import type { Prisma } from "@prisma/client";

export const PERSONAL_TODO_INCLUDE = {
  project: { select: { id: true, code: true, name: true } },
  linkedTask: {
    select: {
      id: true,
      projectId: true,
      wbsCode: true,
      title: true,
      type: true,
      status: true,
      progress: true,
      project: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.PersonalTodoInclude;

export const TODO_LINKABLE_TASK_SELECT = {
  id: true,
  projectId: true,
  wbsCode: true,
  title: true,
  type: true,
  status: true,
  progress: true,
  project: { select: { id: true, code: true, name: true } },
} satisfies Prisma.WbsTaskSelect;
