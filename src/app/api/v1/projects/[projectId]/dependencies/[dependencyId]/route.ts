import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeDependency } from "@/lib/serializers";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; dependencyId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权删除任务依赖" }, { status: 403 });
  }

  const { projectId, dependencyId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.taskDependency.findFirst({
    where: { id: dependencyId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "依赖关系不存在" }, { status: 404 });
  }

  await prisma.taskDependency.delete({ where: { id: dependencyId } });
  const dependencies = await prisma.taskDependency.findMany({
    where: { projectId },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    ok: true,
    dependencies: dependencies.map(serializeDependency),
  });
}
