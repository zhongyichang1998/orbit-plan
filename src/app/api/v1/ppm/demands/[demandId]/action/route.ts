import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { validateDemandTransition } from "@/lib/ppm";
import { buildTemplateTasks } from "@/lib/project-templates";
import { parseOptionalDate, serializeDemandRequest, serializeProject } from "@/lib/serializers";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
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
  template: z.enum(["BLANK", "AGILE", "WATERFALL"]).optional().default("WATERFALL"),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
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

      const startDate = parseOptionalDate(parsed.data.startDate) ?? new Date();
      const endDate = parseOptionalDate(parsed.data.endDate) ?? null;
      const ownerId = existing.requesterId ?? auth.user.id;

      const result = await prisma.$transaction(async (tx) => {
        const createdProject = await tx.project.create({
          data: {
            workspaceId,
            portfolioId: existing.portfolioId,
            programId: existing.programId,
            code: projectCode,
            name: parsed.data.projectName || existing.title,
            description: existing.description || existing.businessCase || null,
            status: "PLANNING",
            ragStatus: "GREEN",
            priority: existing.priority,
            ownerId,
            startDate,
            endDate,
            progress: 0,
          },
        });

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
              assigneeId: ownerId,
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
                assigneeId: ownerId,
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
            tasks: { select: { type: true, status: true } },
          },
        });

        return { updatedDemand, freshProject };
      });

      return NextResponse.json({
        demand: serializeDemandRequest(result.updatedDemand),
        project: serializeProject(result.freshProject),
      });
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

    return NextResponse.json({ demand: serializeDemandRequest(updated) });
  } catch (error) {
    console.error("Demand action error:", error);
    return NextResponse.json({ error: "需求状态流转失败" }, { status: 500 });
  }
}
