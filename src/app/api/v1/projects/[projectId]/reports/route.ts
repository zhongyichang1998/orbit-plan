import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { canManageProject } from "@/lib/project-access";
import { evaluateReportRagOverride } from "@/lib/project-governance";
import { parseOptionalDate, serializeStatusReport } from "@/lib/serializers";
import { redactStatusReportForNonManager } from "@/lib/ppm-redaction";
import {
  emitGovernanceEvent,
  getRequestAuditMeta,
  getWorkspaceManagerUserIds,
} from "@/lib/governance";

export const dynamic = "force-dynamic";

const createReportSchema = z.object({
  periodLabel: z.string().trim().min(1, "请输入报告周期").max(80),
  reportDate: z.string().nullable().optional(),
  overallRag: z.enum(["GREEN", "AMBER", "RED"]).default("GREEN"),
  scheduleRag: z.enum(["GREEN", "AMBER", "RED"]).default("GREEN"),
  scopeRag: z.enum(["GREEN", "AMBER", "RED"]).default("GREEN"),
  riskRag: z.enum(["GREEN", "AMBER", "RED"]).default("GREEN"),
  summary: z.string().trim().min(1, "请输入本周总体概述").max(2000),
  accomplishments: z.string().trim().max(4000).nullable().optional(),
  nextWeekPlan: z.string().trim().max(4000).nullable().optional(),
  blockers: z.string().trim().max(4000).nullable().optional(),
  ragOverrideReason: z.string().trim().max(1000).nullable().optional(),
  syncProjectRag: z.boolean().optional().default(true),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const manageAccess = await canManageProject(auth, projectId);
  if (!manageAccess.ok && manageAccess.status === 404) {
    return NextResponse.json({ error: manageAccess.error }, { status: 404 });
  }

  const reports = await prisma.statusReport.findMany({
    where: { projectId },
    include: { author: { select: { id: true, name: true, email: true } } },
    orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
  });
  const serialized = reports.map(serializeStatusReport);

  // 企业空间非项目管理者仍可读周报，但成本/待批 CPI 快照与 SSR 同源脱敏
  return NextResponse.json({
    reports: manageAccess.ok ? serialized : serialized.map(redactStatusReportForNonManager),
  });
}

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

  const workspaceId = auth.activeWorkspace.id;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
    select: { id: true, code: true, name: true, progress: true, ragStatus: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = createReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const financeBundle = await loadProjectFinanceBundle(workspaceId, projectId);
    const evm = financeBundle?.evm ?? null;
    const overrideReason = parsed.data.ragOverrideReason?.trim() || null;

    const ragCheck = evaluateReportRagOverride({
      evmHealth: evm?.health,
      cpi: evm?.cpi,
      spi: evm?.spi,
      healthWithPending: evm?.healthWithPending,
      cpiWithPending: evm?.cpiWithPending,
      overallRag: parsed.data.overallRag,
      ragOverrideReason: overrideReason,
    });
    if (!ragCheck.ok) {
      return NextResponse.json({ error: ragCheck.error }, { status: ragCheck.status });
    }

    const reportDate = parseOptionalDate(parsed.data.reportDate) ?? new Date();

    const created = await prisma.$transaction(async (tx) => {
      const report = await tx.statusReport.create({
        data: {
          projectId,
          periodLabel: parsed.data.periodLabel,
          reportDate,
          overallRag: parsed.data.overallRag,
          scheduleRag: parsed.data.scheduleRag,
          scopeRag: parsed.data.scopeRag,
          riskRag: parsed.data.riskRag,
          progressSnapshot: project.progress,
          summary: parsed.data.summary,
          accomplishments: parsed.data.accomplishments ?? null,
          nextWeekPlan: parsed.data.nextWeekPlan ?? null,
          blockers: parsed.data.blockers ?? null,
          evmHealthSnapshot: evm?.health ?? null,
          cpiSnapshot: evm?.cpi ?? null,
          spiSnapshot: evm?.spi ?? null,
          approvedLaborCostSnapshot: evm?.approvedLaborCost ?? null,
          pendingLaborCostSnapshot: evm?.pendingLaborCost ?? null,
          cpiWithPendingSnapshot: evm?.cpiWithPending ?? null,
          unestimatedLeafCountSnapshot: evm?.unestimatedLeafCount ?? null,
          ragOverrideReason: overrideReason,
          authorId: auth.user.id,
        },
        include: { author: { select: { id: true, name: true, email: true } } },
      });

      if (parsed.data.syncProjectRag) {
        await tx.project.update({
          where: { id: projectId },
          data: { ragStatus: parsed.data.overallRag },
        });
      }

      return report;
    });

    const pmoIds = await getWorkspaceManagerUserIds(workspaceId, "PMO");
    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "REPORT_PUBLISHED",
        entityType: "REPORT",
        entityId: created.id,
        entityLabel: `${project.code} · ${created.periodLabel}`,
        summary: `发布项目「${project.name}」${created.periodLabel} 周报（健康度：${created.overallRag}${overrideReason ? "，含偏差覆盖说明" : ""}）`,
        metadata: {
          projectId,
          projectCode: project.code,
          overallRag: created.overallRag,
          progressSnapshot: created.progressSnapshot,
          evmHealthSnapshot: created.evmHealthSnapshot,
          cpiSnapshot: created.cpiSnapshot,
          spiSnapshot: created.spiSnapshot,
          approvedLaborCostSnapshot: created.approvedLaborCostSnapshot,
          pendingLaborCostSnapshot: created.pendingLaborCostSnapshot,
          cpiWithPendingSnapshot: created.cpiWithPendingSnapshot,
          unestimatedLeafCountSnapshot: created.unestimatedLeafCountSnapshot,
          ragOverrideReason: created.ragOverrideReason,
        },
        ...getRequestAuditMeta(req),
      },
      notification: {
        recipientIds: pmoIds,
        type: "REPORT_PUBLISHED",
        title: `${auth.user.name} 发布了 ${project.code} ${created.periodLabel} 周报`,
        body: created.summary.slice(0, 120),
        linkUrl: `/projects/${projectId}`,
        entityType: "REPORT",
        entityId: created.id,
      },
      webhook: {
        event: "report.published",
        data: {
          projectId,
          projectCode: project.code,
          periodLabel: created.periodLabel,
          overallRag: created.overallRag,
          progressSnapshot: created.progressSnapshot,
          evmHealthSnapshot: created.evmHealthSnapshot,
          cpiSnapshot: created.cpiSnapshot,
          spiSnapshot: created.spiSnapshot,
          ragOverrideReason: created.ragOverrideReason,
          summary: created.summary,
        },
      },
    });

    return NextResponse.json(
      {
        report: serializeStatusReport(created),
        projectRagStatus: parsed.data.syncProjectRag
          ? parsed.data.overallRag
          : project.ragStatus,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create status report error:", error);
    return NextResponse.json({ error: "发布周报失败" }, { status: 500 });
  }
}
