import type { Prisma } from "@prisma/client";
import { acquireAdvisoryLock } from "@/lib/db-lock";
import { wouldCreateCycle } from "@/lib/wbs-rollup";

export class WbsMutationConflictError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

/**
 * 在事务内对 WBS 结构/里程碑完成态做串行化复核：
 * 1) 修改 parentId 时复核父节点存在、非里程碑、不构成环；
 * 2) 里程碑变更为 DONE 或 progress=100 时复核关联交付物全部 APPROVED。
 */
export async function lockAndRecheckWbsMutation(
  tx: Prisma.TransactionClient,
  params: {
    projectId: string;
    taskId: string;
    parentId?: string | null;
    nextType: string;
    nextStatus: string | null;
    nextProgress: number | null | undefined;
  }
): Promise<void> {
  await acquireAdvisoryLock(tx, `project_wbs:${params.projectId}`);

  if (params.parentId !== undefined && params.parentId !== null) {
    const rows =
      typeof tx.wbsTask?.findMany === "function"
        ? await tx.wbsTask.findMany({
            where: { projectId: params.projectId },
            select: { id: true, parentId: true, type: true },
          })
        : [];
    const parent = rows.find((row) => row.id === params.parentId);
    if (!parent) throw new WbsMutationConflictError(400, "目标父级节点不存在");
    if (parent.type === "MILESTONE") {
      throw new WbsMutationConflictError(400, "里程碑节点不能包含子节点");
    }
    if (wouldCreateCycle(rows, params.taskId, params.parentId)) {
      throw new WbsMutationConflictError(400, "不能将任务移动至自身或子任务下");
    }
  }

  if (
    params.nextType === "MILESTONE" &&
    (params.nextStatus === "DONE" || params.nextProgress === 100)
  ) {
    const pending =
      typeof tx.deliverable?.findMany === "function"
        ? await tx.deliverable.findMany({
            where: { projectId: params.projectId, taskId: params.taskId, status: { not: "APPROVED" } },
            select: { name: true, status: true },
          })
        : [];
    if (pending.length > 0) {
      const names = pending.map((d) => `「${d.name}」`).join("、");
      throw new WbsMutationConflictError(
        400,
        `里程碑存在未批准的关联交付物（${names}），须全部审批通过（APPROVED）后才可标记为已完成`
      );
    }
  }
}
