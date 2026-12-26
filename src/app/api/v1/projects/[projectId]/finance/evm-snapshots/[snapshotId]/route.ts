import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageProject } from "@/lib/project-access";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; snapshotId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, snapshotId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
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
