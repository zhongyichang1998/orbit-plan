import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeDependency } from "@/lib/serializers";
import { canMutateProjectTasks } from "@/lib/project-access";

export const dynamic = "force-dynamic";

const depTaskSelect = {
  id: true,
  projectId: true,
  wbsCode: true,
  title: true,
  type: true,
  status: true,
  startDate: true,
  endDate: true,
  project: {
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      ragStatus: true,
      programId: true,
    },
  },
} as const;

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; dependencyId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, dependencyId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const workspaceId = auth.activeWorkspace.id;
  const existing = await prisma.taskDependency.findFirst({
    where: {
      id: dependencyId,
      project: { workspaceId },
      OR: [
        { projectId },
        { predecessor: { projectId } },
        { successor: { projectId } },
      ],
    },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "依赖关系不存在" }, { status: 404 });
  }

  await prisma.taskDependency.delete({ where: { id: dependencyId } });
  const dependencies = await prisma.taskDependency.findMany({
    where: {
      OR: [
        { projectId },
        { predecessor: { projectId } },
        { successor: { projectId } },
      ],
    },
    include: {
      predecessor: { select: depTaskSelect },
      successor: { select: depTaskSelect },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    ok: true,
    dependencies: dependencies.map(serializeDependency),
  });
}
