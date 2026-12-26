import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { computeDemandWeightedScore } from "@/lib/ppm";
import {
  computeBudgetCapWarnings,
  validateProgramPortfolioHierarchy,
} from "@/lib/project-finance";
import { serializeDemandRequest } from "@/lib/serializers";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

const demandInclude = {
  requester: { select: { id: true, name: true, email: true } },
  reviewer: { select: { id: true, name: true, email: true } },
  portfolio: { select: { id: true, code: true, name: true } },
  program: { select: { id: true, code: true, name: true } },
  convertedProject: { select: { id: true, code: true, name: true } },
};

const roleEstimateSchema = z.object({
  jobRoleId: z.string().min(1),
  personMonths: z.coerce.number().gt(0, "预估人月必须大于 0").max(1000, "单岗位人月上限 1000"),
});

const updateDemandSchema = z.object({
  mode: z.enum(["EDIT", "REVIEW_CALIBRATION"]).optional().default("EDIT"),
  title: z.string().trim().min(1, "标题不能为空").max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  businessCase: z.string().trim().max(2000).nullable().optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional(),
  portfolioId: z.string().nullable().optional(),
  programId: z.string().nullable().optional(),
  estimatedBudget: z.coerce.number().min(0).optional(),
  expectedBenefit: z.coerce.number().min(0).optional(),
  roleEstimates: z.array(roleEstimateSchema).max(30).nullable().optional(),
  strategicScore: z.coerce.number().int().min(1).max(5).optional(),
  valueScore: z.coerce.number().int().min(1).max(5).optional(),
  urgencyScore: z.coerce.number().int().min(1).max(5).optional(),
  riskScore: z.coerce.number().int().min(1).max(5).optional(),
  reviewerStrategicScore: z.coerce.number().int().min(1).max(5).optional(),
  reviewerValueScore: z.coerce.number().int().min(1).max(5).optional(),
  reviewerUrgencyScore: z.coerce.number().int().min(1).max(5).optional(),
  reviewerRiskScore: z.coerce.number().int().min(1).max(5).optional(),
  reviewNotes: z.string().trim().max(1000).nullable().optional(),
});

export async function PATCH(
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
    return NextResponse.json({ error: "需求不存在" }, { status: 404 });
  }

  const isRequester = existing.requesterId === auth.user.id;
  const canEdit =
    auth.permissions.canManagePortfolio ||
    (isRequester && (existing.status === "DRAFT" || existing.status === "REJECTED"));
  if (!canEdit) {
    return NextResponse.json({ error: "无权修改当前状态下的需求" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = updateDemandSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const isCalibration =
      parsed.data.mode === "REVIEW_CALIBRATION" ||
      parsed.data.reviewerStrategicScore !== undefined ||
      parsed.data.reviewerValueScore !== undefined ||
      parsed.data.reviewerUrgencyScore !== undefined ||
      parsed.data.reviewerRiskScore !== undefined;

    if (isCalibration) {
      if (!auth.permissions.canManagePortfolio) {
        return NextResponse.json(
          { error: "仅 PMO 及以上角色可进行评审打分校准" },
          { status: 403 }
        );
      }

      const rStrategic =
        parsed.data.reviewerStrategicScore ??
        existing.reviewerStrategicScore ??
        existing.strategicScore;
      const rValue =
        parsed.data.reviewerValueScore ??
        existing.reviewerValueScore ??
        existing.valueScore;
      const rUrgency =
        parsed.data.reviewerUrgencyScore ??
        existing.reviewerUrgencyScore ??
        existing.urgencyScore;
      const rRisk =
        parsed.data.reviewerRiskScore ??
        existing.reviewerRiskScore ??
        existing.riskScore;
      const reviewerWeightedScore = computeDemandWeightedScore({
        strategicScore: rStrategic,
        valueScore: rValue,
        urgencyScore: rUrgency,
        riskScore: rRisk,
      });

      const updated = await prisma.demandRequest.update({
        where: { id: demandId },
        data: {
          reviewerId: auth.user.id,
          reviewerStrategicScore: rStrategic,
          reviewerValueScore: rValue,
          reviewerUrgencyScore: rUrgency,
          reviewerRiskScore: rRisk,
          reviewerWeightedScore,
          weightedScore: reviewerWeightedScore,
          ...(parsed.data.reviewNotes !== undefined
            ? { reviewNotes: parsed.data.reviewNotes || null }
            : {}),
        },
        include: demandInclude,
      });

      const budgetCapWarnings = await computeBudgetCapWarnings(workspaceId, {
        portfolioId: updated.portfolioId,
        programId: updated.programId,
        additionalBac: updated.estimatedBudget,
      });

      await emitGovernanceEvent({
        audit: {
          workspaceId,
          actorId: auth.user.id,
          action: "DEMAND_UPDATED",
          entityType: "DEMAND",
          entityId: updated.id,
          entityLabel: updated.code,
          summary: `PMO 校准需求「${updated.code} ${updated.title}」评审打分（加权得分 ${reviewerWeightedScore}）`,
          metadata: {
            mode: "REVIEW_CALIBRATION",
            reviewerWeightedScore,
            reviewerScores: { rStrategic, rValue, rUrgency, rRisk },
          },
          ...getRequestAuditMeta(req),
        },
      });

      return NextResponse.json({
        demand: serializeDemandRequest(updated),
        budgetCapWarnings,
      });
    }

    // Standard requester / draft edit
    const effectivePortfolio =
      parsed.data.portfolioId !== undefined ? parsed.data.portfolioId : existing.portfolioId;
    const effectiveProgram =
      parsed.data.programId !== undefined ? parsed.data.programId : existing.programId;

    const hierarchy = await validateProgramPortfolioHierarchy(
      workspaceId,
      effectivePortfolio,
      effectiveProgram
    );
    if (!hierarchy.ok) {
      return NextResponse.json({ error: hierarchy.error }, { status: 400 });
    }

    const strategicScore = parsed.data.strategicScore ?? existing.strategicScore;
    const valueScore = parsed.data.valueScore ?? existing.valueScore;
    const urgencyScore = parsed.data.urgencyScore ?? existing.urgencyScore;
    const riskScore = parsed.data.riskScore ?? existing.riskScore;
    const selfWeightedScore = computeDemandWeightedScore({
      strategicScore,
      valueScore,
      urgencyScore,
      riskScore,
    });

    let normalizedRoleEstimates: Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined;
    if (parsed.data.roleEstimates && parsed.data.roleEstimates.length > 0) {
      const roleIds = Array.from(new Set(parsed.data.roleEstimates.map((r) => r.jobRoleId)));
      const validRoles = await prisma.jobRole.findMany({
        where: { workspaceId, id: { in: roleIds } },
        select: { id: true },
      });
      if (validRoles.length !== roleIds.length) {
        return NextResponse.json({ error: "包含无效的岗位 ID" }, { status: 400 });
      }
      const merged = new Map<string, number>();
      for (const item of parsed.data.roleEstimates) {
        merged.set(
          item.jobRoleId,
          Math.round(((merged.get(item.jobRoleId) ?? 0) + item.personMonths) * 100) / 100
        );
      }
      normalizedRoleEstimates = Array.from(merged.entries()).map(([jobRoleId, personMonths]) => ({
        jobRoleId,
        personMonths,
      }));
    } else if (parsed.data.roleEstimates !== undefined) {
      normalizedRoleEstimates = Prisma.JsonNull;
    }

    const updated = await prisma.demandRequest.update({
      where: { id: demandId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
        ...(parsed.data.businessCase !== undefined
          ? { businessCase: parsed.data.businessCase || null }
          : {}),
        ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.portfolioId !== undefined || parsed.data.programId !== undefined
          ? { portfolioId: hierarchy.portfolioId, programId: hierarchy.programId }
          : {}),
        ...(parsed.data.estimatedBudget !== undefined
          ? { estimatedBudget: parsed.data.estimatedBudget }
          : {}),
        ...(parsed.data.expectedBenefit !== undefined
          ? { expectedBenefit: parsed.data.expectedBenefit }
          : {}),
        ...(normalizedRoleEstimates !== undefined ? { roleEstimates: normalizedRoleEstimates } : {}),
        strategicScore,
        valueScore,
        urgencyScore,
        riskScore,
        weightedScore:
          existing.reviewerWeightedScore !== null && existing.status !== "DRAFT" && existing.status !== "REJECTED"
            ? existing.reviewerWeightedScore
            : selfWeightedScore,
      },
      include: demandInclude,
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "DEMAND_UPDATED",
        entityType: "DEMAND",
        entityId: updated.id,
        entityLabel: updated.code,
        summary: `编辑更新需求「${updated.code} ${updated.title}」商业论证与自评得分`,
        metadata: { mode: "EDIT", selfWeightedScore },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json({ demand: serializeDemandRequest(updated) });
  } catch (error) {
    console.error("Update demand error:", error);
    return NextResponse.json({ error: "更新需求失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ demandId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { demandId } = await context.params;
  const existing = await prisma.demandRequest.findFirst({
    where: { id: demandId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, requesterId: true, status: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "需求不存在" }, { status: 404 });
  }

  const canDelete =
    auth.permissions.canManagePortfolio ||
    (existing.requesterId === auth.user.id && existing.status === "DRAFT");
  if (!canDelete) {
    return NextResponse.json({ error: "仅 PMO 或草稿发起人可删除该需求" }, { status: 403 });
  }

  await prisma.demandRequest.delete({ where: { id: demandId } });
  return NextResponse.json({ ok: true });
}
