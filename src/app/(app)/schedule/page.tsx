import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializePersonalTodo, serializeWbsTask } from "@/lib/serializers";
import { PERSONAL_TODO_INCLUDE } from "@/lib/personal-todo";
import { WeekSchedule } from "@/components/personal/week-schedule";

export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const [todos, assignedTasks] = await Promise.all([
    prisma.personalTodo.findMany({
      where: {
        workspaceId: auth.activeWorkspace.id,
        userId: auth.user.id,
        dueDate: { not: null },
      },
      include: PERSONAL_TODO_INCLUDE,
      orderBy: { dueDate: "asc" },
    }),
    prisma.wbsTask.findMany({
      where: {
        assigneeId: auth.user.id,
        endDate: { not: null },
        type: { not: "PHASE" },
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { endDate: "asc" },
    }),
  ]);

  return (
    <WeekSchedule
      initialTodos={todos.map(serializePersonalTodo)}
      assignedTasks={assignedTasks.map(serializeWbsTask)}
    />
  );
}
