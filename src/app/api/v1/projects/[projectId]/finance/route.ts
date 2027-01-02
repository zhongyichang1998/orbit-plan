import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import { computeTaskEffortSummary } from "@/lib/timesheet";
import type { TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const workspaceId = auth.activeWorkspace.id;

  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const [financeBundle, tasks, timesheetEntries] = await Promise.all([
    loadProjectFinanceBundle(workspaceId, projectId, { ensureWeeklySnapshot: true }),
    prisma.wbsTask.findMany({
      where: { projectId, project: { workspaceId } },
      select: { id: true, type: true, estimatedHours: true, parentId: true },
    }),
    prisma.timesheetEntry.findMany({
      where: { projectId, project: { workspaceId } },
      select: {
        taskId: true,
        hours: true,
        timesheet: {
          select: {
            status: true,
            projectApprovals: { where: { projectId }, select: { status: true } },
          },
        },
      },
    }),
  ]);

  if (!financeBundle) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const effortSummary = computeTaskEffortSummary(
    tasks.map((t) => ({
      id: t.id,
      type: t.type,
      estimatedHours: t.estimatedHours,
      parentId: t.parentId,
    })),
    timesheetEntries.map((e) => ({
      taskId: e.taskId,
      hours: e.hours,
      status: (e.timesheet.projectApprovals[0]?.status ?? e.timesheet.status) as TimesheetStatus,
    }))
  );

  return NextResponse.json({ financeBundle, effortSummary });
}
