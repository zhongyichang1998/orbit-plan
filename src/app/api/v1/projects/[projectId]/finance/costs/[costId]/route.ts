import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; costId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, costId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.costEntry.findFirst({
    where: { id: costId, projectId },
    select: { id: true, title: true, amount: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "费用记录不存在" }, { status: 404 });
  }

  await prisma.costEntry.delete({ where: { id: costId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId: auth.activeWorkspace.id,
      actorId: auth.user.id,
      action: "COST_DELETED",
      entityType: "FINANCE",
      entityId: existing.id,
      entityLabel: project.code,
      summary: `删除费用记录「${existing.title}」（¥${existing.amount.toLocaleString("zh-CN")}）`,
      metadata: { projectId, amount: existing.amount },
      ...getRequestAuditMeta(req),
    },
  });

  const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
  return NextResponse.json({ ok: true, evm: bundle?.evm });
}
