import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializePersonalTodo } from "@/lib/serializers";
import { TodoWorkspace } from "@/components/personal/todo-workspace";

export const dynamic = "force-dynamic";

export default async function MyDayPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const [todos, projects] = await Promise.all([
    prisma.personalTodo.findMany({
      where: {
        workspaceId: auth.activeWorkspace.id,
        userId: auth.user.id,
      },
      include: { project: { select: { id: true, code: true, name: true } } },
      orderBy: [{ completed: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    }),
    prisma.project.findMany({
      where: { workspaceId: auth.activeWorkspace.id },
      select: { id: true, code: true, name: true },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  return (
    <TodoWorkspace
      mode="my-day"
      initialTodos={todos.map(serializePersonalTodo)}
      projects={projects}
    />
  );
}
