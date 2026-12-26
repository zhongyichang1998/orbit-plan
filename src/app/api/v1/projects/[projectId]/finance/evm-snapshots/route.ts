import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { ensureWeeklyEvmSnapshot, loadProjectFinanceBundle } from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import { serializeEvmSnapshot } from "@/lib/serializers";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";

export const dynamic = "force-dynamic";

const createSnapshotSchema = z.union([
  z.object({
    mode: z.literal("AUTO_BACKFILL"),
  }),
  z.object({
    mode: z.literal("MANUAL").optional(),
    label: z.string().trim().min(1, "请输入快照标签").max(80),
    notes: z.string().trim().max(500).nullable().optional(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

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

    if (parsed.data.mode === "AUTO_BACKFILL") {
      const snapshot = await ensureWeeklyEvmSnapshot(
        auth.activeWorkspace.id,
        projectId,
        bundle
      );
      if (!snapshot) {
        return NextResponse.json({
          snapshot: null,
          skipped: true,
          message: "本周快照已存在，或当前项目非运行中/无有效预算(BAC)",
        });
      }
      return NextResponse.json({ snapshot, created: true }, { status: 201 });
    }

    const { evm } = bundle;
    const weekKey = formatUtcDateKey(normalizeWeekStart(new Date()));
    const created = await prisma.evmSnapshot.create({
      data: {
        projectId,
        snapshotDate: new Date(),
        label: parsed.data.label,
        weekKey,
        isAuto: false,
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
