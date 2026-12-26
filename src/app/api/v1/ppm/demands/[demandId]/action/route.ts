import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { validateDemandTransition } from "@/lib/ppm";
import { buildTemplateTasks } from "@/lib/project-templates";
import {
  computeBudgetCapWarnings,
  validateProgramPortfolioHierarchy,
} from "@/lib/project-finance";
import { ensureProjectMember } from "@/lib/project-access";
import {
  evaluateBudgetCapGate,
  resolveInitialAutoScheduleDates,
} from "@/lib/project-governance";
import { parseOptionalDate, serializeDemandRequest, serializeProject } from "@/lib/serializers";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import {
  emitGovernanceEvent,
  getRequestAuditMeta,
  getWorkspaceManagerUserIds,
} from "@/lib/governance";
import type { DemandStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const demandInclude = {
  requester: { select: { id: true, name: true, email: true } },
  reviewer: { select: { id: true, name: true, email: true } },
  portfolio: { select: { id: true, code: true, name: true } },
  program: { select: { id: true, code: true, name: true } },
  convertedProject: { select: { id: true, code: true, name: true } },
};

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
      const startDate = parseOptionalDate(parsed.data.startDate) ?? new Date();
      const endDate = parseOptionalDate(parsed.data.endDate);
      if (!endDate) {
        return NextResponse.json(
          { error: "转立项必须指定计划结束日期（用于计算项目 SPI 进度绩效）" },
          { status: 400 }
        );
      }
      if (endDate.getTime() < startDate.getTime()) {
        return NextResponse.json({ error: "计划结束日期不能早于启动日期" }, { status: 400 });
      }

      const ownerId = parsed.data.ownerId?.trim();
      if (!ownerId) {
        return NextResponse.json(
          { error: "转立项必须明确指派项目经理（负责人）" },
          { status: 400 }
        );
      }
      const ownerMember = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: ownerId } },
        select: { userId: true },
      });
      if (!ownerMember) {
        return NextResponse.json({ error: "所选项目经理不是当前工作空间成员" }, { status: 400 });
      }

      const hierarchy = await validateProgramPortfolioHierarchy(
        workspaceId,
        existing.portfolioId,
        existing.programId
      );
      if (!hierarchy.ok) {
        return NextResponse.json({ error: hierarchy.error }, { status: 400 });
      }

      const year = new Date().getUTCFullYear();
      let projectCode = parsed.data.projectCode?.toUpperCase();
      if (!projectCode) {
        const existingCodes = await prisma.project.findMany({
          where: { workspaceId },
          select: { code: true },
        });
        let maxNum = 0;
        const re = new RegExp(`^PRJ-${year}-(\\d+)$`, "i");
        for (const row of existingCodes) {
          const m = row.code.match(re);
          if (m) {
            const n = Number.parseInt(m[1], 10);
            if (n > maxNum) maxNum = n;
          }
        }
        projectCode = `PRJ-${year}-${String(maxNum + 1).padStart(3, "0")}`;
      }

      const duplicate = await prisma.project.findUnique({
        where: { workspaceId_code: { workspaceId, code: projectCode } },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json({ error: `项目编号 ${projectCode} 已存在` }, { status: 409 });
      }

      const budgetCapWarnings = await computeBudgetCapWarnings(workspaceId, {
        portfolioId: hierarchy.portfolioId,
        programId: hierarchy.programId,
        additionalBac: existing.estimatedBudget,
      });
      const capGate = evaluateBudgetCapGate(
        budgetCapWarnings,
        parsed.data.budgetCapOverrideReason
      );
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

      const autoScheduleDates = resolveInitialAutoScheduleDates(
        true,
        parsed.data.autoScheduleDates
      );

      const result = await prisma.$transaction(async (tx) => {
        const createdProject = await tx.project.create({
          data: {
            workspaceId,
            portfolioId: hierarchy.portfolioId,
            programId: hierarchy.programId,
            code: projectCode,
            name: parsed.data.projectName || existing.title,
            description: existing.description || existing.businessCase || null,
            status: "PLANNING",
            ragStatus: "GREEN",
            priority: existing.priority,
            ownerId,
            startDate,
            endDate,
            autoScheduleDates,
            autoLaborCosting: true,
            progress: 0,
          },
        });

        await ensureProjectMember(tx, createdProject.id, ownerId, "PM");

        const templateNodes = buildTemplateTasks(parsed.data.template, startDate);
        for (let i = 0; i < templateNodes.length; i += 1) {
          const node = templateNodes[i];
          const parent = await tx.wbsTask.create({
            data: {
              projectId: createdProject.id,
              parentId: null,
              wbsCode: String(i + 1),
              sortOrder: i + 1,
              title: node.title,
              description: node.description ?? null,
              type: node.type,
              status: node.status ?? "TODO",
              priority: node.priority ?? "MEDIUM",
              assigneeId: null,
              startDate: node.startDate,
              endDate: node.endDate,
              estimatedHours: node.estimatedHours,
              progress: 0,
            },
          });

          for (let j = 0; j < node.children.length; j += 1) {
            const child = node.children[j];
            await tx.wbsTask.create({
              data: {
                projectId: createdProject.id,
                parentId: parent.id,
                wbsCode: `${i + 1}.${j + 1}`,
                sortOrder: j + 1,
                title: child.title,
                description: child.description ?? null,
                type: child.type,
                status: child.status ?? "TODO",
                priority: child.priority ?? "MEDIUM",
                assigneeId: null,
                startDate: child.startDate,
                endDate: child.endDate,
                estimatedHours: child.estimatedHours,
                progress: 0,
              },
            });
          }
        }

        if (templateNodes.length > 0) {
          await recalculateProjectRollups(tx, createdProject.id);
        }

        if (existing.estimatedBudget > 0) {
          await tx.budgetLine.create({
            data: {
              projectId: createdProject.id,
              name: "立项初始总预算",
              type: "OPEX",
              category: "LABOR",
              plannedAmount: existing.estimatedBudget,
              notes: `由需求 ${existing.code} 一键转立项自动生成`,
            },
          });
        }

        const updatedDemand = await tx.demandRequest.update({
          where: { id: existing.id },
          data: {
            status: "CONVERTED",
            convertedProjectId: createdProject.id,
            reviewerId: auth.user.id,
            reviewNotes: reviewNotes?.trim() || existing.reviewNotes,
          },
          include: demandInclude,
        });

        const freshProject = await tx.project.findUniqueOrThrow({
          where: { id: createdProject.id },
          include: {
            owner: { select: { id: true, name: true, email: true } },
            portfolio: { select: { id: true, code: true, name: true } },
            program: { select: { id: true, code: true, name: true } },
            sourceDemand: { select: { id: true } },
            tasks: { select: { type: true, status: true } },
          },
        });

        return { updatedDemand, freshProject };
      });

      await emitGovernanceEvent({
        audit: {
          workspaceId,
          actorId: auth.user.id,
          action: "DEMAND_CONVERTED",
          entityType: "DEMAND",
          entityId: result.updatedDemand.id,
          entityLabel: `${result.updatedDemand.code} → ${result.freshProject.code}`,
          summary: `需求「${result.updatedDemand.title}」一键立项转化为项目 ${result.freshProject.code}${capGate.overrideReason ? `（超帽特批：${capGate.overrideReason}）` : ""}`,
          metadata: {
            demandCode: result.updatedDemand.code,
            projectId: result.freshProject.id,
            projectCode: result.freshProject.code,
            ownerId,
            template: parsed.data.template,
            autoScheduleDates,
            budgetCapWarnings,
            budgetCapOverrideReason: capGate.overrideReason,
          },
          ...getRequestAuditMeta(req),
        },
        ...(result.updatedDemand.requesterId
          ? {
              notification: {
                recipientIds: [result.updatedDemand.requesterId],
                type: "DEMAND_REVIEWED" as const,
                title: `需求 ${result.updatedDemand.code} 已立项为项目 ${result.freshProject.code}`,
                body: `项目「${result.freshProject.name}」及初始 WBS/预算已就绪。`,
                linkUrl: `/projects/${result.freshProject.id}`,
                entityType: "PROJECT",
                entityId: result.freshProject.id,
              },
            }
          : {}),
        webhook: {
          event: "demand.converted",
          data: {
            demandId: result.updatedDemand.id,
            demandCode: result.updatedDemand.code,
            projectId: result.freshProject.id,
            projectCode: result.freshProject.code,
            projectName: result.freshProject.name,
          },
        },
      });

      return NextResponse.json({
        demand: serializeDemandRequest(result.updatedDemand),
        project: serializeProject(result.freshProject),
        budgetCapWarnings,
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
