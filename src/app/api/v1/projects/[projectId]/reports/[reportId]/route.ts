import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeStatusReport } from "@/lib/serializers";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import { evaluateReportRagOverride } from "@/lib/project-governance";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

const updateReportSchema = z.object({
  periodLabel: z.string().trim().min(1).max(80).optional(),
  reportDate: z.string().nullable().optional(),
  overallRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  scheduleRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  scopeRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  riskRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  summary: z.string().trim().min(1).max(2000).optional(),
  accomplishments: z.string().trim().max(4000).nullable().optional(),
  nextWeekPlan: z.string().trim().max(4000).nullable().optional(),
  blockers: z.string().trim().max(4000).nullable().optional(),
  ragOverrideReason: z.string().trim().max(1000).nullable().optional(),
  syncProjectRag: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; reportId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, reportId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const workspaceId = auth.activeWorkspace.id;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
    select: { id: true, code: true, name: true, ragStatus: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.statusReport.findFirst({
    where: { id: reportId, projectId },
    select: {
      id: true,
      periodLabel: true,
      overallRag: true,
      ragOverrideReason: true,
      evmHealthSnapshot: true,
      cpiSnapshot: true,
      spiSnapshot: true,
      cpiWithPendingSnapshot: true,
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "周报不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const effectiveOverallRag = parsed.data.overallRag ?? existing.overallRag;
    const effectiveOverrideReason =
      parsed.data.ragOverrideReason !== undefined
        ? parsed.data.ragOverrideReason?.trim() || null
        : existing.ragOverrideReason;

    const financeBundle = await loadProjectFinanceBundle(workspaceId, projectId);
    const evmHealth = financeBundle?.evm.health ?? existing.evmHealthSnapshot;
    const cpi = financeBundle?.evm.cpi ?? existing.cpiSnapshot;
    const spi = financeBundle?.evm.spi ?? existing.spiSnapshot;
    const healthWithPending =
      financeBundle?.evm.healthWithPending ??
      (existing.cpiWithPendingSnapshot != null && existing.cpiWithPendingSnapshot < 0.85
        ? "CRITICAL"
        : null);
    const cpiWithPending =
      financeBundle?.evm.cpiWithPending ?? existing.cpiWithPendingSnapshot ?? null;

    const ragCheck = evaluateReportRagOverride({
      evmHealth,
      cpi,
      spi,
      healthWithPending,
      cpiWithPending,
      overallRag: effectiveOverallRag,
      ragOverrideReason: effectiveOverrideReason,
    });
    if (!ragCheck.ok) {
      return NextResponse.json({ error: ragCheck.error }, { status: ragCheck.status });
    }

    const reportDate = parseOptionalDate(parsed.data.reportDate);
    const updated = await prisma.$transaction(async (tx) => {
      const report = await tx.statusReport.update({
        where: { id: reportId },
        data: {
          ...(parsed.data.periodLabel !== undefined
            ? { periodLabel: parsed.data.periodLabel }
            : {}),
          ...(reportDate !== undefined && reportDate !== null ? { reportDate } : {}),
          ...(parsed.data.overallRag !== undefined ? { overallRag: parsed.data.overallRag } : {}),
          ...(parsed.data.scheduleRag !== undefined
            ? { scheduleRag: parsed.data.scheduleRag }
            : {}),
          ...(parsed.data.scopeRag !== undefined ? { scopeRag: parsed.data.scopeRag } : {}),
          ...(parsed.data.riskRag !== undefined ? { riskRag: parsed.data.riskRag } : {}),
          ...(parsed.data.summary !== undefined ? { summary: parsed.data.summary } : {}),
          ...(parsed.data.accomplishments !== undefined
            ? { accomplishments: parsed.data.accomplishments }
            : {}),
          ...(parsed.data.nextWeekPlan !== undefined
            ? { nextWeekPlan: parsed.data.nextWeekPlan }
            : {}),
          ...(parsed.data.blockers !== undefined ? { blockers: parsed.data.blockers } : {}),
          ...(parsed.data.ragOverrideReason !== undefined
            ? { ragOverrideReason: effectiveOverrideReason }
            : {}),
        },
        include: { author: { select: { id: true, name: true, email: true } } },
      });

      if (parsed.data.syncProjectRag) {
        await tx.project.update({
          where: { id: projectId },
          data: { ragStatus: effectiveOverallRag },
        });
      }

      return report;
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "REPORT_UPDATED",
        entityType: "REPORT",
        entityId: updated.id,
        entityLabel: `${project.code} · ${updated.periodLabel}`,
        summary: `更新项目「${project.name}」${updated.periodLabel} 周报（健康度：${updated.overallRag}${effectiveOverrideReason ? "，含偏差覆盖说明" : ""}）`,
        metadata: {
          projectId,
          projectCode: project.code,
          overallRag: updated.overallRag,
          evmHealth,
          cpiSnapshot: cpi,
          spiSnapshot: spi,
          ragOverrideReason: updated.ragOverrideReason,
          syncProjectRag: Boolean(parsed.data.syncProjectRag),
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json({
      report: serializeStatusReport(updated),
      projectRagStatus: parsed.data.syncProjectRag ? effectiveOverallRag : project.ragStatus,
    });
  } catch (error) {
    console.error("Update status report error:", error);
    return NextResponse.json({ error: "更新周报失败" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; reportId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId, reportId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const workspaceId = auth.activeWorkspace.id;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
    select: { id: true, code: true, name: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.statusReport.findFirst({
    where: { id: reportId, projectId },
    select: { id: true, periodLabel: true, overallRag: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "周报不存在" }, { status: 404 });
  }

  await prisma.statusReport.delete({ where: { id: reportId } });

  await emitGovernanceEvent({
    audit: {
      workspaceId,
      actorId: auth.user.id,
      action: "REPORT_DELETED",
      entityType: "REPORT",
      entityId: existing.id,
      entityLabel: `${project.code} · ${existing.periodLabel}`,
      summary: `删除项目「${project.name}」${existing.periodLabel} 周报（原健康度：${existing.overallRag}）`,
      metadata: {
        projectId,
        projectCode: project.code,
        periodLabel: existing.periodLabel,
        overallRag: existing.overallRag,
      },
      ...getRequestAuditMeta(req),
    },
  });

  return NextResponse.json({ ok: true });
}
