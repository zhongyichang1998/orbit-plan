import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeProject, serializeWbsTask } from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import {
  canManageProject,
  canMutateProjectTasks,
  ensureProjectMember,
} from "@/lib/project-access";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import type { ProjectStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const splitSchema = z.object({
  name: z.string().trim().min(1, "项目名称不能为空").max(120).optional(),
  code: z.string().trim().min(2, "项目编号至少 2 个字符").max(32).optional(),
  ownerId: z.string().nullable().optional(),
  keepPortfolioProgram: z.boolean().optional().default(true),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; taskId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const { projectId: oldProjectId, taskId } = await context.params;

  const access = await canManageProject(auth, oldProjectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  // AUDIT-P1-05：拆分会改写原项目任务结构，接入终态任务写锁
  const mutateAccess = await canMutateProjectTasks(auth, oldProjectId);
  if (!mutateAccess.ok) {
    return NextResponse.json({ error: mutateAccess.error }, { status: mutateAccess.status });
  }

  const oldProject = await prisma.project.findFirst({
    where: { id: oldProjectId, workspaceId },
  });
  if (!oldProject) {
    return NextResponse.json({ error: "原项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = splitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const allTasks = await prisma.wbsTask.findMany({
      where: { projectId: oldProjectId },
      select: {
        id: true,
        parentId: true,
        title: true,
        type: true,
        assigneeId: true,
        startDate: true,
        endDate: true,
      },
    });
    const rootTask = allTasks.find((t) => t.id === taskId);
    if (!rootTask) {
      return NextResponse.json({ error: "待拆分节点不存在" }, { status: 404 });
    }

    // BFS collect subtree task IDs
    const childrenMap = new Map<string, string[]>();
    for (const t of allTasks) {
      if (!t.parentId) continue;
      const list = childrenMap.get(t.parentId) ?? [];
      list.push(t.id);
      childrenMap.set(t.parentId, list);
    }
    const subtreeIds: string[] = [];
    const queue = [taskId];
    const subtreeSet = new Set<string>();
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (subtreeSet.has(cur)) continue;
      subtreeSet.add(cur);
      subtreeIds.push(cur);
      for (const childId of childrenMap.get(cur) ?? []) {
        queue.push(childId);
      }
    }

    const ownerId = parsed.data.ownerId !== undefined
      ? parsed.data.ownerId
      : oldProject.ownerId ?? auth.user.id;
    if (ownerId) {
      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: ownerId } },
        select: { userId: true },
      });
      if (!member) {
        return NextResponse.json({ error: "所选项目负责人不是当前空间成员" }, { status: 400 });
      }
    }

    let nextCode = parsed.data.code?.toUpperCase();
    if (nextCode) {
      const dup = await prisma.project.findUnique({
        where: { workspaceId_code: { workspaceId, code: nextCode } },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json({ error: `项目编号 ${nextCode} 已存在` }, { status: 409 });
      }
    } else {
      const year = new Date().getUTCFullYear();
      const prefix = `PRJ-${year}-`;
      const existingCodes = await prisma.project.findMany({
        where: { workspaceId, code: { startsWith: prefix } },
        select: { code: true },
      });
      let maxNum = 0;
      for (const row of existingCodes) {
        const suffix = row.code.slice(prefix.length);
        if (/^\d+$/.test(suffix)) {
          const n = Number.parseInt(suffix, 10);
          if (n > maxNum) maxNum = n;
        }
      }
      nextCode = `${prefix}${String(maxNum + 1).padStart(3, "0")}`;
    }

    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { type: true, enforceDemandIntake: true },
    });
    const newStatus: ProjectStatus =
      ws?.type === "ENTERPRISE" &&
      ws.enforceDemandIntake &&
      !auth.permissions.canManagePortfolio
        ? "PLANNING"
        : oldProject.status === "ACTIVE"
          ? "ACTIVE"
          : "PLANNING";

    const newName = parsed.data.name || `${rootTask.title}（拆分独立项目）`;
    const keepHierarchy = parsed.data.keepPortfolioProgram;
    const subtreeTaskRows = allTasks.filter((t) => subtreeSet.has(t.id));
    const taskTypeById = new Map(allTasks.map((t) => [t.id, t.type]));

    const result = await prisma.$transaction(async (tx) => {
      const createdProject = await tx.project.create({
        data: {
          workspaceId,
          portfolioId: keepHierarchy ? oldProject.portfolioId : null,
          programId: keepHierarchy ? oldProject.programId : null,
          code: nextCode,
          name: newName,
          description: `从项目 ${oldProject.code}（${oldProject.name}）WBS 子树「${rootTask.title}」拆分独立管理。`,
          status: newStatus,
          ragStatus: "GREEN",
          priority: oldProject.priority,
          ownerId: ownerId || null,
          autoScheduleDates: true,
          autoLaborCosting: oldProject.autoLaborCosting,
        },
      });

      const memberIds = new Set<string>();
      if (ownerId) memberIds.add(ownerId);
      for (const st of subtreeTaskRows) {
        if (st.assigneeId) memberIds.add(st.assigneeId);
      }
      for (const uid of memberIds) {
        await ensureProjectMember(
          tx,
          createdProject.id,
          uid,
          uid === ownerId ? "PM" : "MEMBER"
        );
      }

      // Preserve historical timesheet entries on original project by detaching taskId only
      const preservedTimesheets = await tx.timesheetEntry.updateMany({
        where: { projectId: oldProjectId, taskId: { in: subtreeIds } },
        data: { taskId: null },
      });

      // Move linked deliverables with the split tasks
      await tx.deliverable.updateMany({
        where: { projectId: oldProjectId, taskId: { in: subtreeIds } },
        data: { projectId: createdProject.id },
      });

      // Detach root node from old parent and move entire subtree into new project
      await tx.wbsTask.update({
        where: { id: taskId },
        data: { parentId: null },
      });
      await tx.wbsTask.updateMany({
        where: { id: { in: subtreeIds } },
        data: { projectId: createdProject.id },
      });

      // Re-scope dependencies touching the subtree
      const touchingDeps = await tx.taskDependency.findMany({
        where: {
          OR: [
            { predecessorId: { in: subtreeIds } },
            { successorId: { in: subtreeIds } },
          ],
        },
        select: { id: true, predecessorId: true, successorId: true, projectId: true },
      });

      for (const dep of touchingDeps) {
        const predInSubtree = subtreeSet.has(dep.predecessorId);
        const succInSubtree = subtreeSet.has(dep.successorId);
        if (predInSubtree && succInSubtree) {
          await tx.taskDependency.update({
            where: { id: dep.id },
            data: { projectId: createdProject.id, isCrossProject: false },
          });
        } else if (predInSubtree || succInSubtree) {
          const otherInOld =
            taskTypeById.has(predInSubtree ? dep.successorId : dep.predecessorId);
          const predIsMs = taskTypeById.get(dep.predecessorId) === "MILESTONE";
          const succIsMs = taskTypeById.get(dep.successorId) === "MILESTONE";
          if (otherInOld && keepHierarchy && oldProject.programId && (predIsMs || succIsMs)) {
            await tx.taskDependency.update({
              where: { id: dep.id },
              data: {
                isCrossProject: true,
                projectId: succInSubtree ? createdProject.id : oldProjectId,
              },
            });
          } else if (otherInOld) {
            await tx.taskDependency.delete({ where: { id: dep.id } });
          } else if (succInSubtree) {
            // Existing external cross-project dependency pointing into subtree
            await tx.taskDependency.update({
              where: { id: dep.id },
              data: {
                projectId: keepHierarchy && oldProject.programId ? createdProject.id : dep.projectId,
                isCrossProject: true,
              },
            });
          }
        }
      }

      const oldProgress = await recalculateProjectRollups(tx, oldProjectId);
      await recalculateProjectRollups(tx, createdProject.id);

      const [remainingTasks, hydratedNewProject] = await Promise.all([
        tx.wbsTask.findMany({
          where: { projectId: oldProjectId },
          include: { assignee: { select: { id: true, name: true, email: true } } },
        }),
        tx.project.findUniqueOrThrow({
          where: { id: createdProject.id },
          include: {
            owner: { select: { id: true, name: true, email: true } },
            portfolio: { select: { id: true, code: true, name: true } },
            program: { select: { id: true, code: true, name: true } },
            sourceDemand: { select: { id: true } },
            tasks: { select: { type: true, status: true } },
          },
        }),
      ]);

      return {
        newProject: hydratedNewProject,
        remainingTasks,
        oldProgress,
        preservedTimesheetCount: preservedTimesheets.count,
      };
    }, { timeout: 30000, maxWait: 10000 });

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "PROJECT_SPLIT",
        entityType: "PROJECT",
        entityId: result.newProject.id,
        entityLabel: `${oldProject.code} → ${result.newProject.code}`,
        summary: `从项目「${oldProject.name}」拆分 WBS 子树「${rootTask.title}」（${subtreeIds.length} 个节点）为独立项目 ${result.newProject.code}，原项目保留 ${result.preservedTimesheetCount} 条历史工时`,
        metadata: {
          sourceProjectId: oldProjectId,
          sourceProjectCode: oldProject.code,
          newProjectId: result.newProject.id,
          newProjectCode: result.newProject.code,
          rootTaskId: taskId,
          movedTaskCount: subtreeIds.length,
          preservedTimesheetCount: result.preservedTimesheetCount,
        },
        ...getRequestAuditMeta(req),
      },
    });

    const sortedRemaining = [...result.remainingTasks]
      .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
      .map(serializeWbsTask);

    return NextResponse.json(
      {
        newProject: serializeProject(result.newProject),
        tasks: sortedRemaining,
        projectProgress: result.oldProgress,
        movedTaskCount: subtreeIds.length,
        preservedTimesheetCount: result.preservedTimesheetCount,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Split WBS subtree error:", error);
    return NextResponse.json({ error: "拆分 WBS 子树失败" }, { status: 500 });
  }
}
