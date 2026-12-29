import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const requireApiAuthMock = vi.fn();
const todoFindManyMock = vi.fn();
const todoFindFirstMock = vi.fn();
const todoCreateMock = vi.fn();
const todoUpdateMock = vi.fn();
const projectFindFirstMock = vi.fn();
const wbsTaskFindFirstMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    personalTodo: {
      findMany: (...args: unknown[]) => todoFindManyMock(...args),
      findFirst: (...args: unknown[]) => todoFindFirstMock(...args),
      create: (...args: unknown[]) => todoCreateMock(...args),
      update: (...args: unknown[]) => todoUpdateMock(...args),
    },
    project: {
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
    },
    wbsTask: {
      findFirst: (...args: unknown[]) => wbsTaskFindFirstMock(...args),
    },
  },
}));

import { GET as listTodos, POST as createTodo } from "@/app/api/v1/personal/todos/route";
import { PATCH as patchTodo } from "@/app/api/v1/personal/todos/[todoId]/route";

function makeAuth(): AuthContextDTO {
  return {
    user: {
      id: "u-1",
      email: "demo@orbitplan.local",
      name: "演示用户",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: "ws-1",
      name: "个人空间",
      slug: "personal",
      type: "PERSONAL",
      description: null,
      enforceDemandIntake: false,
      financialClosedThrough: null,
      role: "OWNER",
      memberCount: 1,
      projectCount: 1,
    },
    role: "OWNER",
    permissions: {
      canManageWorkspace: true,
      canManagePortfolio: false,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
    },
    workspaces: [],
  };
}

const now = new Date("2026-12-29T08:00:00.000Z");

const linkedTask = {
  id: "task-1",
  projectId: "proj-1",
  wbsCode: "1.2",
  title: "完成需求评审",
  type: "TASK",
  status: "IN_PROGRESS",
  progress: 40,
  project: { id: "proj-1", code: "PRJ-1", name: "星轨升级" },
};

function makeTodo(overrides: Record<string, unknown> = {}) {
  return {
    id: "todo-1",
    workspaceId: "ws-1",
    userId: "u-1",
    title: "跟进需求评审",
    notes: null,
    completed: false,
    completedAt: null,
    isMyDay: true,
    priority: "MEDIUM",
    dueDate: now,
    tags: ["评审"],
    projectId: "proj-1",
    project: { id: "proj-1", code: "PRJ-1", name: "星轨升级" },
    linkedTaskId: "task-1",
    linkedTask,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function jsonRequest(url: string, method: string, body: Record<string, unknown>) {
  return new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GAP-08: personal todos lightweight linked WBS task", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    projectFindFirstMock.mockResolvedValue({ id: "proj-1" });
    wbsTaskFindFirstMock.mockResolvedValue({ id: "task-1", projectId: "proj-1" });
  });

  it("GET returns serialized linkedTask metadata for each todo", async () => {
    todoFindManyMock.mockResolvedValueOnce([makeTodo()]);

    const res = await listTodos(
      new NextRequest("http://localhost/api/v1/personal/todos?view=inbox")
    );
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(todoFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          linkedTask: expect.objectContaining({
            select: expect.objectContaining({
              id: true,
              wbsCode: true,
              projectId: true,
              project: { select: { id: true, code: true, name: true } },
            }),
          }),
        }),
      })
    );
    expect(payload.todos[0]).toMatchObject({
      linkedTaskId: "task-1",
      linkedTask: {
        id: "task-1",
        projectId: "proj-1",
        wbsCode: "1.2",
        title: "完成需求评审",
        type: "TASK",
        status: "IN_PROGRESS",
        progress: 40,
        project: { id: "proj-1", code: "PRJ-1", name: "星轨升级" },
      },
    });
  });

  it("POST validates linkedTaskId within the active workspace and persists it", async () => {
    todoCreateMock.mockResolvedValueOnce(makeTodo({ id: "todo-new" }));

    const res = await createTodo(
      jsonRequest("http://localhost/api/v1/personal/todos", "POST", {
        title: "跟进需求评审",
        projectId: "proj-1",
        linkedTaskId: "task-1",
      })
    );
    const payload = await res.json();

    expect(res.status).toBe(201);
    expect(wbsTaskFindFirstMock).toHaveBeenCalledWith({
      where: { id: "task-1", project: { workspaceId: "ws-1" } },
      select: { id: true, projectId: true },
    });
    expect(todoCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          projectId: "proj-1",
          linkedTaskId: "task-1",
        }),
      })
    );
    expect(payload.todo.linkedTaskId).toBe("task-1");
    expect(payload.todo.linkedTask.wbsCode).toBe("1.2");
  });

  it("POST rejects a linkedTask from another workspace or nonexistent task with 400", async () => {
    wbsTaskFindFirstMock.mockResolvedValueOnce(null);

    const res = await createTodo(
      jsonRequest("http://localhost/api/v1/personal/todos", "POST", {
        title: "跨租户任务",
        linkedTaskId: "task-other-workspace",
      })
    );
    const payload = await res.json();

    expect(res.status).toBe(400);
    expect(payload.error).toBe("关联任务不存在或无权访问");
    expect(todoCreateMock).not.toHaveBeenCalled();
  });

  it("PATCH updates linkedTaskId after workspace validation", async () => {
    todoFindFirstMock.mockResolvedValueOnce(makeTodo());
    todoUpdateMock.mockResolvedValueOnce(makeTodo({ linkedTaskId: "task-1" }));

    const res = await patchTodo(
      jsonRequest("http://localhost/api/v1/personal/todos/todo-1", "PATCH", {
        linkedTaskId: "task-1",
      }),
      { params: Promise.resolve({ todoId: "todo-1" }) }
    );

    expect(res.status).toBe(200);
    expect(wbsTaskFindFirstMock).toHaveBeenCalledWith({
      where: { id: "task-1", project: { workspaceId: "ws-1" } },
      select: { id: true, projectId: true },
    });
    expect(todoUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "todo-1" },
        data: expect.objectContaining({ linkedTaskId: "task-1" }),
      })
    );
  });

  it("PATCH clears linkedTaskId when null is provided without validating a task", async () => {
    todoFindFirstMock.mockResolvedValueOnce(makeTodo());
    todoUpdateMock.mockResolvedValueOnce(
      makeTodo({ linkedTaskId: null, linkedTask: null })
    );

    const res = await patchTodo(
      jsonRequest("http://localhost/api/v1/personal/todos/todo-1", "PATCH", {
        linkedTaskId: null,
      }),
      { params: Promise.resolve({ todoId: "todo-1" }) }
    );
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(wbsTaskFindFirstMock).not.toHaveBeenCalled();
    expect(todoUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ linkedTaskId: null }),
      })
    );
    expect(payload.todo.linkedTask).toBeNull();
  });

  it("PATCH rejects an inaccessible linkedTaskId with 400", async () => {
    todoFindFirstMock.mockResolvedValueOnce(makeTodo());
    wbsTaskFindFirstMock.mockResolvedValueOnce(null);

    const res = await patchTodo(
      jsonRequest("http://localhost/api/v1/personal/todos/todo-1", "PATCH", {
        linkedTaskId: "task-forbidden",
      }),
      { params: Promise.resolve({ todoId: "todo-1" }) }
    );

    expect(res.status).toBe(400);
    expect(todoUpdateMock).not.toHaveBeenCalled();
  });

  it("POST auto-fills projectId from linkedTask when projectId is omitted or null", async () => {
    wbsTaskFindFirstMock.mockResolvedValueOnce({
      id: "task-auto",
      projectId: "proj-task",
    });
    todoCreateMock.mockResolvedValueOnce(
      makeTodo({
        projectId: "proj-task",
        project: { id: "proj-task", code: "PRJ-T", name: "任务归属项目" },
        linkedTaskId: "task-auto",
        linkedTask: {
          ...linkedTask,
          id: "task-auto",
          projectId: "proj-task",
          project: { id: "proj-task", code: "PRJ-T", name: "任务归属项目" },
        },
      })
    );

    const res = await createTodo(
      jsonRequest("http://localhost/api/v1/personal/todos", "POST", {
        title: "只关联任务",
        linkedTaskId: "task-auto",
      })
    );

    expect(res.status).toBe(201);
    expect(projectFindFirstMock).not.toHaveBeenCalled();
    expect(todoCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          projectId: "proj-task",
          linkedTaskId: "task-auto",
        }),
      })
    );
  });

  it("POST rejects a linkedTask whose project conflicts with an explicit projectId (400)", async () => {
    wbsTaskFindFirstMock.mockResolvedValueOnce({
      id: "task-2",
      projectId: "proj-2",
    });

    const res = await createTodo(
      jsonRequest("http://localhost/api/v1/personal/todos", "POST", {
        title: "错配项目与任务",
        projectId: "proj-1",
        linkedTaskId: "task-2",
      })
    );
    const payload = await res.json();

    expect(res.status).toBe(400);
    expect(payload.error).toBe("关联任务不属于所选项目");
    expect(todoCreateMock).not.toHaveBeenCalled();
  });

  it("PATCH clears linkedTaskId when projectId is changed or cleared without linkedTaskId", async () => {
    todoFindFirstMock.mockResolvedValue(makeTodo());
    todoUpdateMock.mockResolvedValueOnce(
      makeTodo({
        projectId: "proj-2",
        project: { id: "proj-2", code: "PRJ-2", name: "新项目" },
        linkedTaskId: null,
        linkedTask: null,
      })
    );

    const changed = await patchTodo(
      jsonRequest("http://localhost/api/v1/personal/todos/todo-1", "PATCH", {
        projectId: "proj-2",
      }),
      { params: Promise.resolve({ todoId: "todo-1" }) }
    );

    expect(changed.status).toBe(200);
    expect(projectFindFirstMock).toHaveBeenCalledWith({
      where: { id: "proj-2", workspaceId: "ws-1" },
      select: { id: true },
    });
    expect(wbsTaskFindFirstMock).not.toHaveBeenCalled();
    expect(todoUpdateMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          projectId: "proj-2",
          linkedTaskId: null,
        }),
      })
    );

    todoUpdateMock.mockResolvedValueOnce(
      makeTodo({
        projectId: null,
        project: null,
        linkedTaskId: null,
        linkedTask: null,
      })
    );

    const cleared = await patchTodo(
      jsonRequest("http://localhost/api/v1/personal/todos/todo-1", "PATCH", {
        projectId: null,
      }),
      { params: Promise.resolve({ todoId: "todo-1" }) }
    );

    expect(cleared.status).toBe(200);
    expect(todoUpdateMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          projectId: null,
          linkedTaskId: null,
        }),
      })
    );
  });
});
