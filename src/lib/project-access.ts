import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { AuthContextDTO } from "@/types/domain";

export type ProjectTaskAccessResult =
  | { ok: true; isProjectManager: boolean; ownerId: string | null }
  | { ok: false; error: string; status: number };

/**
 * Enforce project-level membership boundary for mutating WBS tasks inside a project.
 * PERSONAL workspaces, PMO+, and the project owner are always authorized;
 * ordinary MEMBERs must be listed in ProjectMember (preventing cross-project edits/deletes).
 */
export async function canMutateProjectTasks(
  auth: AuthContextDTO,
  projectId: string
): Promise<ProjectTaskAccessResult> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, ownerId: true },
  });
  if (!project) {
    return { ok: false, error: "项目不存在或无权访问", status: 404 };
  }

  if (!auth.permissions.canEditTask) {
    return { ok: false, error: "当前只读角色无权修改项目任务", status: 403 };
  }

  if (auth.activeWorkspace.type === "PERSONAL") {
    return { ok: true, isProjectManager: true, ownerId: project.ownerId };
  }

  if (auth.permissions.canManagePortfolio || project.ownerId === auth.user.id) {
    return { ok: true, isProjectManager: true, ownerId: project.ownerId };
  }

  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: auth.user.id } },
    select: { role: true },
  });
  if (!membership) {
    return {
      ok: false,
      error: "您不是该项目成员，无权跨项目修改或删除任务",
      status: 403,
    };
  }

  return {
    ok: true,
    isProjectManager: auth.permissions.canCreateProject || membership.role === "PM",
    ownerId: project.ownerId,
  };
}

/**
 * Idempotently ensure a user is registered as a member of a project inside a transaction or root client.
 */
export async function ensureProjectMember(
  client: Prisma.TransactionClient | typeof prisma,
  projectId: string,
  userId: string | null | undefined,
  role: "PM" | "MEMBER" = "MEMBER"
): Promise<void> {
  if (!userId) return;
  await client.projectMember.upsert({
    where: { projectId_userId: { projectId, userId } },
    update: role === "PM" ? { role: "PM" } : {},
    create: { projectId, userId, role },
  });
}
