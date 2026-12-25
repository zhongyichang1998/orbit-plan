import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializeWbsTask } from "@/lib/serializers";
import { MyTasksClient } from "@/components/projects/my-tasks-client";

export const dynamic = "force-dynamic";

export default async function MyTasksPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const tasks = await prisma.wbsTask.findMany({
    where: {
      project: { workspaceId: auth.activeWorkspace.id },
      assigneeId: auth.user.id,
      type: { not: "PHASE" },
    },
    include: {
      assignee: { select: { id: true, name: true, email: true } },
      project: { select: { id: true, code: true, name: true } },
    },
    orderBy: [{ endDate: "asc" }, { updatedAt: "desc" }],
  });

  return (
    <MyTasksClient
      initialTasks={tasks.map(serializeWbsTask)}
      canEdit={auth.permissions.canEditTask}
      isPersonal={auth.activeWorkspace.type === "PERSONAL"}
    />
  );
}
