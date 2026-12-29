import type { Prisma } from "@prisma/client";
import { computeCascadeDateUpdates } from "@/lib/cpm";

/**
 * Apply dependency-driven date cascades inside a task update transaction.
 */
export async function applyTaskDependencyCascade(params: {
  tx: Prisma.TransactionClient;
  projectId: string;
  workspaceId: string;
  taskId: string;
  resolvedStart: Date;
  resolvedEnd: Date;
  respectCalendar: boolean;
}): Promise<string[]> {
  const { tx, projectId, workspaceId, taskId, resolvedStart, resolvedEnd, respectCalendar } = params;
  const [allProjectTasks, intraDeps, holidays, timeOffs] = await Promise.all([
    tx.wbsTask.findMany({
      where: { projectId },
      select: {
        id: true,
        parentId: true,
        type: true,
        assigneeId: true,
        startDate: true,
        endDate: true,
      },
    }),
    tx.taskDependency.findMany({
      where: {
        projectId,
        isCrossProject: false,
        predecessor: { projectId },
        successor: { projectId },
      },
      select: {
        id: true,
        predecessorId: true,
        successorId: true,
        type: true,
        lagDays: true,
      },
    }),
    respectCalendar
      ? tx.workspaceHoliday.findMany({
          where: { workspaceId },
          select: { date: true, name: true, isWorkday: true },
        })
      : Promise.resolve([]),
    respectCalendar
      ? tx.userTimeOff.findMany({
          where: { workspaceId },
          select: { userId: true, startDate: true, endDate: true, reason: true },
        })
      : Promise.resolve([]),
  ]);

  const cascadeUpdates = computeCascadeDateUpdates(
    allProjectTasks,
    intraDeps,
    taskId,
    resolvedStart,
    resolvedEnd,
    respectCalendar ? { holidays, timeOffs, respectWeekends: true } : undefined
  );
  const cascadedTaskIds: string[] = [];
  for (const cu of cascadeUpdates) {
    await tx.wbsTask.update({
      where: { id: cu.taskId },
      data: { startDate: cu.startDate, endDate: cu.endDate },
    });
    cascadedTaskIds.push(cu.taskId);
  }
  return cascadedTaskIds;
}
