import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializePersonalTodo } from "@/lib/serializers";
import { PERSONAL_TODO_INCLUDE, TODO_LINKABLE_TASK_SELECT } from "@/lib/personal-todo";
import { TodoWorkspace } from "@/components/personal/todo-workspace";

export const dynamic = "force-dynamic";

export default async function MyDayPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const [todos, projects, linkableTasks] = await Promise.all([
    prisma.personalTodo.findMany({
      where: {
        workspaceId: auth.activeWorkspace.id,
        userId: auth.user.id,
      },
      include: PERSONAL_TODO_INCLUDE,
      orderBy: [{ completed: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    }),
    prisma.project.findMany({
      where: { workspaceId: auth.activeWorkspace.id },
      select: { id: true, code: true, name: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.wbsTask.findMany({
      where: {
        project: {
          workspaceId: auth.activeWorkspace.id,
          status: { notIn: ["ARCHIVED", "CANCELLED"] },
        },
        type: { not: "PHASE" },
      },
      select: TODO_LINKABLE_TASK_SELECT,
      orderBy: [{ projectId: "asc" }, { sortOrder: "asc" }, { wbsCode: "asc" }],
      take: 300,
    }),
  ]);

  return (
    <TodoWorkspace
      mode="my-day"
      initialTodos={todos.map(serializePersonalTodo)}
      projects={projects}
      linkableTasks={linkableTasks}
    />
  );
}
