import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; snapshotId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可删除 EVM 快照" }, { status: 403 });
  }

  const { projectId, snapshotId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.evmSnapshot.findFirst({
    where: { id: snapshotId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "EVM 快照不存在" }, { status: 404 });
  }

  await prisma.evmSnapshot.delete({ where: { id: snapshotId } });
  return NextResponse.json({ ok: true });
}
