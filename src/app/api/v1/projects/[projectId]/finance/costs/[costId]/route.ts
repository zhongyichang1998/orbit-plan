import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; costId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可删除费用记录" }, { status: 403 });
  }

  const { projectId, costId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.costEntry.findFirst({
    where: { id: costId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "费用记录不存在" }, { status: 404 });
  }

  await prisma.costEntry.delete({ where: { id: costId } });
  const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
  return NextResponse.json({ ok: true, evm: bundle?.evm });
}
