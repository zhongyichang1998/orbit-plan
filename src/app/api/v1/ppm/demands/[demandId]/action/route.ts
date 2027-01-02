import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { validateDemandTransition } from "@/lib/ppm";
import { computeBudgetCapWarnings } from "@/lib/project-finance";
import { evaluateBudgetCapGate } from "@/lib/project-governance";
import { serializeDemandRequest, serializeProject } from "@/lib/serializers";
import {
  emitGovernanceEvent,
  getRequestAuditMeta,
  getWorkspaceManagerUserIds,
} from "@/lib/governance";
import { convertDemandToProject, demandInclude } from "@/lib/demand-convert";
import type { DemandStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["SUBMIT", "START_REVIEW", "APPROVE", "REJECT", "CONVERT"]),
  reviewNotes: z.string().trim().max(1000).nullable().optional(),
  projectCode: z.string().trim().min(2).max(32).optional(),
  projectName: z.string().trim().min(1).max(120).optional(),
  ownerId: z.string().nullable().optional(),
  template: z.enum(["BLANK", "AGILE", "WATERFALL"]).optional().default("WATERFALL"),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  autoScheduleDates: z.boolean().optional(),
  budgetCapOverrideReason: z.string().trim().max(1000).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ demandId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { demandId } = await context.params;
  const workspaceId = auth.activeWorkspace.id;

  const existing = await prisma.demandRequest.findFirst({
    where: { id: demandId, workspaceId },
  });
  if (!existing) {
    return NextResponse.json({ error: "需求不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const { action, reviewNotes } = parsed.data;
    const transition = validateDemandTransition(existing.status as DemandStatus, action, {
      isRequester: existing.requesterId === auth.user.id,
      canManagePortfolio: auth.permissions.canManagePortfolio,
      reviewNotes,
      alreadyConverted: Boolean(existing.convertedProjectId),
    });

    if (!transition.ok) {
      return NextResponse.json({ error: transition.error }, { status: transition.httpStatus });
    }

    if (action === "CONVERT") {
      const converted = await convertDemandToProject({
        auth,
        workspaceId,
        existing,
        payload: parsed.data,
        reviewNotes,
        auditMeta: getRequestAuditMeta(req),
      });
      if (!converted.ok) {
        return NextResponse.json(
          {
            error: converted.error,
            ...(converted.code ? { code: converted.code } : {}),
            ...(converted.budgetCapWarnings !== undefined
              ? { budgetCapWarnings: converted.budgetCapWarnings }
              : {}),
          },
          { status: converted.status }
        );
      }
      return NextResponse.json({
        demand: serializeDemandRequest(converted.demand),
        project: serializeProject(converted.project),
        budgetCapWarnings: converted.budgetCapWarnings,
      });
    }

    const budgetCapWarnings =
      action === "APPROVE"
        ? await computeBudgetCapWarnings(workspaceId, {
            portfolioId: existing.portfolioId,
            programId: existing.programId,
            additionalBac: existing.estimatedBudget,
          })
        : [];
    const capGate =
      action === "APPROVE"
        ? evaluateBudgetCapGate(budgetCapWarnings, parsed.data.budgetCapOverrideReason)
        : { ok: true as const, overrideReason: null };
    if (!capGate.ok) {
      return NextResponse.json(
        {
          code: capGate.code,
          error: capGate.error,
          budgetCapWarnings: capGate.budgetCapWarnings,
        },
        { status: capGate.status }
      );
    }

    const updated = await prisma.demandRequest.update({
      where: { id: existing.id },
      data: {
        status: transition.nextStatus,
        ...(action === "SUBMIT"
          ? { reviewerId: null }
          : {
              reviewerId: auth.user.id,
              reviewNotes:
                reviewNotes !== undefined
                  ? reviewNotes?.trim() || null
                  : existing.reviewNotes,
            }),
      },
      include: demandInclude,
    });

    const actionAuditMap = {
      SUBMIT: "DEMAND_SUBMITTED",
      START_REVIEW: "DEMAND_REVIEWING",
      APPROVE: "DEMAND_APPROVED",
      REJECT: "DEMAND_REJECTED",
    } as const;
    const recipientIds =
      action === "SUBMIT"
        ? await getWorkspaceManagerUserIds(workspaceId, "PMO")
        : updated.requesterId
          ? [updated.requesterId]
          : [];

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: actionAuditMap[action],
        entityType: "DEMAND",
        entityId: updated.id,
        entityLabel: updated.code,
        summary: `需求「${updated.code} ${updated.title}」状态变更为 ${updated.status}${capGate.overrideReason ? `（超帽特批：${capGate.overrideReason}）` : ""}`,
        metadata: {
          code: updated.code,
          status: updated.status,
          reviewNotes: updated.reviewNotes,
          budgetCapWarnings,
          budgetCapOverrideReason: capGate.overrideReason,
        },
        ...getRequestAuditMeta(req),
      },
      ...(recipientIds.length > 0
        ? {
            notification: {
              recipientIds,
              type: "DEMAND_REVIEWED" as const,
              title:
                action === "SUBMIT"
                  ? `新需求 ${updated.code} 已提交等待立项评审`
                  : `需求 ${updated.code} 评审状态更新为 ${updated.status}`,
              body: updated.reviewNotes || updated.title,
              linkUrl: "/portfolios",
              entityType: "DEMAND",
              entityId: updated.id,
            },
          }
        : {}),
      webhook: {
        event: "demand.reviewed",
        data: {
          demandId: updated.id,
          code: updated.code,
          title: updated.title,
          action,
          status: updated.status,
        },
      },
    });

    return NextResponse.json({
      demand: serializeDemandRequest(updated),
      budgetCapWarnings,
    });
  } catch (error) {
    console.error("Demand action error:", error);
    return NextResponse.json({ error: "需求状态流转失败" }, { status: 500 });
  }
}
