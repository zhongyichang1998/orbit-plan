import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { serializeEvmSnapshot } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createSnapshotSchema = z.object({
  label: z.string().trim().min(1, "请输入快照标签").max(80),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可固化 EVM 快照" }, { status: 403 });
  }

  const { projectId } = await context.params;
  const bundle = await loadProjectFinanceBundle(auth.activeWorkspace.id, projectId);
  if (!bundle) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = createSnapshotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const { evm } = bundle;
    const created = await prisma.evmSnapshot.create({
      data: {
        projectId,
        snapshotDate: new Date(),
        label: parsed.data.label,
        bac: evm.bac,
        pv: evm.pv,
        ev: evm.ev,
        ac: evm.ac,
        cpi: evm.cpi,
        spi: evm.spi,
        eac: evm.eac,
        vac: evm.vac,
        notes: parsed.data.notes || null,
        createdById: auth.user.id,
      },
      include: { createdBy: { select: { id: true, name: true, email: true } } },
    });

    return NextResponse.json({ snapshot: serializeEvmSnapshot(created) }, { status: 201 });
  } catch (error) {
    console.error("Create EVM snapshot error:", error);
    return NextResponse.json({ error: "固化 EVM 快照失败" }, { status: 500 });
  }
}
