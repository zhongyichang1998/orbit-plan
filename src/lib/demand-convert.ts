import type { DemandRequest, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { computeBudgetCapWarnings, validateProgramPortfolioHierarchy } from "@/lib/project-finance";
import { evaluateBudgetCapGate, resolveInitialAutoScheduleDates } from "@/lib/project-governance";
import { parseOptionalDate } from "@/lib/serializers";
import { acquireAdvisoryLock } from "@/lib/db-lock";
import { emitGovernanceEvent } from "@/lib/governance";
import { provisionProjectFromDemand } from "@/lib/demand-convert-provision";
import type { AuthContextDTO, DemandStatus } from "@/types/domain";

export const demandInclude = {
  requester: { select: { id: true, name: true, email: true } },
  reviewer: { select: { id: true, name: true, email: true } },
  portfolio: { select: { id: true, code: true, name: true } },
  program: { select: { id: true, code: true, name: true } },
  convertedProject: { select: { id: true, code: true, name: true } },
};

const PROJECT_INCLUDE = {
  owner: { select: { id: true, name: true, email: true } },
  portfolio: { select: { id: true, code: true, name: true } },
  program: { select: { id: true, code: true, name: true } },
  sourceDemand: { select: { id: true } },
  tasks: { select: { type: true, status: true } },
} as const;

export interface DemandConvertPayload {
  projectCode?: string;
  projectName?: string;
  ownerId?: string | null;
  template: "BLANK" | "AGILE" | "WATERFALL";
  startDate?: string | null;
  endDate?: string | null;
  autoScheduleDates?: boolean;
  budgetCapOverrideReason?: string | null;
}

export type DemandConvertOutcome =
  | {
      ok: true;
      demand: Prisma.DemandRequestGetPayload<{ include: typeof demandInclude }>;
      project: Prisma.ProjectGetPayload<{ include: typeof PROJECT_INCLUDE }>;
      budgetCapWarnings: string[];
      overrideReason: string | null;
    }
  | { ok: false; status: number; error: string; code?: string; budgetCapWarnings?: string[] };

class DemandConvertAbortError extends Error {
  constructor(readonly outcome: { status: number; error: string; code?: string; budgetCapWarnings?: string[] }) {
    super(outcome.error);
  }
}

const CONFLICT_ERROR = "该需求已转立项或状态已变更，请刷新后重试";
const DUPLICATE_PROJECT_CODE_ERROR = "项目编号已存在，请刷新或更换编号后重试";
const STATUS_APPROVED: DemandStatus = "APPROVED";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function convertDemandToProject(params: {
  auth: AuthContextDTO;
  workspaceId: string;
  existing: DemandRequest;
  payload: DemandConvertPayload;
  reviewNotes?: string | null;
  auditMeta: { ipAddress: string | null; userAgent: string | null };
}): Promise<DemandConvertOutcome> {
  const { auth, workspaceId, existing, payload, reviewNotes, auditMeta } = params;
  const demandId = existing.id;

  const startDate = parseOptionalDate(payload.startDate) ?? new Date();
  const endDate = parseOptionalDate(payload.endDate);
  if (!endDate) return { ok: false, status: 400, error: "转立项必须指定计划结束日期（用于计算项目 SPI 进度绩效）" };
  if (endDate.getTime() < startDate.getTime()) return { ok: false, status: 400, error: "计划结束日期不能早于启动日期" };
  const ownerId = payload.ownerId?.trim();
  if (!ownerId) return { ok: false, status: 400, error: "转立项必须明确指派项目经理（负责人）" };
  const ownerMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: ownerId } },
    select: { userId: true },
  });
  if (!ownerMember) return { ok: false, status: 400, error: "所选项目经理不是当前工作空间成员" };
  const hierarchy = await validateProgramPortfolioHierarchy(workspaceId, existing.portfolioId, existing.programId);
  if (!hierarchy.ok) return { ok: false, status: 400, error: hierarchy.error };

  const year = new Date().getUTCFullYear();
  let projectCode = payload.projectCode?.toUpperCase();
  if (!projectCode) {
    const rows = await prisma.project.findMany({ where: { workspaceId }, select: { code: true } });
    let maxNum = 0;
    const re = new RegExp(`^PRJ-${year}-(\\d+)$`, "i");
    for (const row of rows) {
      const m = row.code.match(re);
      if (m) maxNum = Math.max(maxNum, Number.parseInt(m[1], 10));
    }
    projectCode = `PRJ-${year}-${String(maxNum + 1).padStart(3, "0")}`;
  }
  const duplicate = await prisma.project.findUnique({
    where: { workspaceId_code: { workspaceId, code: projectCode } },
    select: { id: true },
  });
  if (duplicate) return { ok: false, status: 409, error: `项目编号 ${projectCode} 已存在` };

  const capInput = {
    portfolioId: hierarchy.portfolioId,
    programId: hierarchy.programId,
    additionalBac: existing.estimatedBudget,
  };
  const capWarnings = await computeBudgetCapWarnings(workspaceId, capInput);
  const capGate = evaluateBudgetCapGate(capWarnings, payload.budgetCapOverrideReason);
  if (!capGate.ok) {
    const { status, error, code, budgetCapWarnings } = capGate;
    return { ok: false, status, error, code, budgetCapWarnings };
  }
  const autoScheduleDates = resolveInitialAutoScheduleDates(true, payload.autoScheduleDates);

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        await acquireAdvisoryLock(tx, `demand_convert:${workspaceId}:${demandId}`);

        // 事务内重读需求状态，防止并发 CONVERT 产生双倍项目与预算
        const freshDemand = await tx.demandRequest.findFirst({ where: { id: demandId, workspaceId } });
        if (!freshDemand || freshDemand.status !== STATUS_APPROVED || freshDemand.convertedProjectId) {
          throw new DemandConvertAbortError({ status: 409, error: CONFLICT_ERROR });
        }

        // 事务内复检预算帽
        const freshWarnings = await computeBudgetCapWarnings(
          workspaceId,
          { ...capInput, additionalBac: freshDemand.estimatedBudget },
          tx
        );
        const freshGate = evaluateBudgetCapGate(freshWarnings, payload.budgetCapOverrideReason);
        if (!freshGate.ok) {
          const { status, error, code, budgetCapWarnings } = freshGate;
          throw new DemandConvertAbortError({ status, error, code, budgetCapWarnings });
        }

        const createdProject = await provisionProjectFromDemand(tx, {
          workspaceId,
          portfolioId: hierarchy.portfolioId,
          programId: hierarchy.programId,
          projectCode: projectCode!,
          name: payload.projectName || freshDemand.title,
          description: freshDemand.description || freshDemand.businessCase || null,
          priority: freshDemand.priority,
          ownerId,
          startDate,
          endDate,
          autoScheduleDates,
          template: payload.template,
          estimatedBudget: freshDemand.estimatedBudget,
          demandCode: freshDemand.code,
        });

        // 条件抢占：只有仍为 APPROVED 且未绑定的需求才能绑定项目，失败则整笔事务回滚
        const claimed = await tx.demandRequest.updateMany({
          where: { id: demandId, status: "APPROVED", convertedProjectId: null },
          data: {
            status: "CONVERTED",
            convertedProjectId: createdProject.id,
            reviewerId: auth.user.id,
            reviewNotes: reviewNotes?.trim() || freshDemand.reviewNotes,
          },
        });
        if (claimed.count !== 1) throw new DemandConvertAbortError({ status: 409, error: CONFLICT_ERROR });
        const updatedDemand = await tx.demandRequest.findUniqueOrThrow({ where: { id: demandId }, include: demandInclude });
        const freshProject = await tx.project.findUniqueOrThrow({ where: { id: createdProject.id }, include: PROJECT_INCLUDE });
        return { updatedDemand, freshProject, budgetCapWarnings: freshWarnings, overrideReason: freshGate.overrideReason };
      },
      { timeout: 30000, maxWait: 10000 }
    );

    await emitGovernanceEvent({
      audit: {
        workspaceId,
        actorId: auth.user.id,
        action: "DEMAND_CONVERTED",
        entityType: "DEMAND",
        entityId: result.updatedDemand.id,
        entityLabel: `${result.updatedDemand.code} → ${result.freshProject.code}`,
        summary: `需求「${result.updatedDemand.title}」一键立项转化为项目 ${result.freshProject.code}${result.overrideReason ? `（超帽特批：${result.overrideReason}）` : ""}`,
        metadata: {
          demandCode: result.updatedDemand.code,
          projectId: result.freshProject.id,
          projectCode: result.freshProject.code,
          ownerId,
          template: payload.template,
          autoScheduleDates,
          budgetCapWarnings: result.budgetCapWarnings,
          budgetCapOverrideReason: result.overrideReason,
        },
        ...auditMeta,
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
          demandId: result.updatedDemand.id, demandCode: result.updatedDemand.code,
          projectId: result.freshProject.id, projectCode: result.freshProject.code, projectName: result.freshProject.name,
        },
      },
    });

    return {
      ok: true,
      demand: result.updatedDemand,
      project: result.freshProject,
      budgetCapWarnings: result.budgetCapWarnings,
      overrideReason: result.overrideReason,
    };
  } catch (error) {
    if (error instanceof DemandConvertAbortError) return { ok: false, ...error.outcome };
    if (isUniqueConstraintError(error)) {
      return { ok: false, status: 409, error: DUPLICATE_PROJECT_CODE_ERROR };
    }
    throw error;
  }
}
