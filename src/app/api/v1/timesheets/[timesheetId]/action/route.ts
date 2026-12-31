import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadWorkspaceRateMap } from "@/lib/project-finance";
import { serializeTimesheet } from "@/lib/serializers";
import {
  deriveOverallTimesheetStatus,
  formatUtcDateKey,
  validateTimesheetTransition,
} from "@/lib/timesheet";
import { findFirstClosedWorkDate } from "@/lib/timesheets/close-lock";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { canApproveProjectTimesheet } from "@/lib/project-access";
import { isProjectTimesheetLocked } from "@/lib/timesheets/schemas";
import {
  applyProjectScopedTimesheetActionTx,
  buildProjectActionGovernanceEvent,
  buildWholeWeekSubmitGovernanceEvent,
  resolveProjectActionRecipients,
  resolveWholeWeekSubmitRecipients,
} from "@/lib/timesheets/actions";
import type { TimesheetStatus } from "@/types/domain";

const timesheetInclude = {
  user: { select: { id: true, name: true, email: true } },
  reviewedBy: { select: { id: true, name: true, email: true } },
  entries: {
    include: {
      project: { select: { id: true, code: true, name: true } },
      task: { select: { id: true, wbsCode: true, title: true } },
    },
    orderBy: [{ workDate: "asc" as const }, { createdAt: "asc" as const }],
  },
  projectApprovals: {
    include: {
      project: { select: { id: true, code: true, name: true, ownerId: true } },
      reviewedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ project: { code: "asc" as const } }],
  },
};

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["SUBMIT", "RECALL", "APPROVE", "REJECT", "REOPEN"]),
  projectId: z.string().optional(),
  comment: z.string().trim().max(500).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ timesheetId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const { timesheetId } = await context.params;
  const existing = await prisma.timesheet.findFirst({
    where: { id: timesheetId, workspaceId },
    include: {
      user: { select: { id: true, name: true, email: true } },
      entries: {
        include: {
          project: { select: { id: true, code: true, name: true, ownerId: true, status: true } },
        },
      },
      projectApprovals: {
        include: {
          project: { select: { id: true, code: true, name: true, ownerId: true, status: true } },
        },
      },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "工时单不存在或无权访问" }, { status: 404 });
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

    const { action, comment, projectId } = parsed.data;
    const workspaceRow = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { financialClosedThrough: true },
    });
    const financialClosedThrough = workspaceRow?.financialClosedThrough ?? null;

    // 财务关账锁按明细行 workDate 校验：仅拦截本次操作实际涉及的关账明细，
    // 同一周内仅含开放期（workDate > 关账截止）明细的项目分片可正常流转。
    const assertNoClosedEntries = (
      scopedEntries: typeof existing.entries
    ): NextResponse | null => {
      const closedHit = findFirstClosedWorkDate(scopedEntries, financialClosedThrough);
      if (!closedHit || !financialClosedThrough) return null;
      return NextResponse.json(
        {
          error: `明细 ${formatUtcDateKey(closedHit)} 处于已财务关账期间（截止 ${formatUtcDateKey(
            financialClosedThrough
          )}），不可提交、审批、撤回或冲红重开`,
        },
        { status: 403 }
      );
    };

    const isOwner = existing.userId === auth.user.id;
    const isPmoPlus = auth.permissions.canManagePortfolio;
    const now = new Date();
    const weekKey = existing.weekStart.toISOString().slice(0, 10);

    // Project-scoped action (APPROVE / REJECT / REOPEN / single-project SUBMIT or RECALL)
    if (projectId) {
      const slice = existing.projectApprovals.find((pa) => pa.projectId === projectId);
      if (!slice) {
        return NextResponse.json({ error: "未找到该项目的工时审批分片" }, { status: 404 });
      }
      const projectClosedGate = assertNoClosedEntries(
        existing.entries.filter((e) => e.projectId === projectId)
      );
      if (projectClosedGate) return projectClosedGate;
      if (
        (action === "SUBMIT" || action === "APPROVE") &&
        isProjectTimesheetLocked(slice.project.status, auth.activeWorkspace.type)
      ) {
        return NextResponse.json(
          {
            error: `项目「${slice.project.name}」当前状态（${slice.project.status}）不允许${action === "SUBMIT" ? "提交" : "批准入账"}工时`,
          },
          { status: 400 }
        );
      }

      const isProjectOwner = slice.project.ownerId === auth.user.id;
      let projectMemberRole: string | null = null;
      if (
        auth.activeWorkspace.type === "ENTERPRISE" &&
        !isPmoPlus &&
        !isProjectOwner
      ) {
        const membership = await prisma.projectMember.findUnique({
          where: { projectId_userId: { projectId, userId: auth.user.id } },
          select: { role: true },
        });
        projectMemberRole = membership?.role ?? null;
      }
      const canApproveSlice = canApproveProjectTimesheet({
        workspaceType: auth.activeWorkspace.type,
        canApproveTimesheet: auth.permissions.canApproveTimesheet,
        isPmoPlus,
        userId: auth.user.id,
        projectOwnerId: slice.project.ownerId,
        projectMemberRole,
        isSelf: isOwner,
      });
      const transition = validateTimesheetTransition(
        slice.status as TimesheetStatus,
        action,
        {
          isOwner,
          canApprove: canApproveSlice,
          canReopen: isPmoPlus,
          totalHours: slice.totalHours,
          comment,
        }
      );
      if (!transition.ok) {
        return NextResponse.json({ error: transition.error }, { status: transition.httpStatus });
      }

      const rateMap = action === "APPROVE" ? await loadWorkspaceRateMap(workspaceId) : null;
      const frozenRate = rateMap?.get(existing.userId) ?? 0;

      const updated = await prisma.$transaction((tx) =>
        applyProjectScopedTimesheetActionTx(tx, {
          timesheetId: existing.id,
          sliceId: slice.id,
          projectId,
          action,
          actorId: auth.user.id,
          now,
          comment,
          frozenRate,
        })
      );

      const recipientIds = await resolveProjectActionRecipients({
        action,
        workspaceId,
        actorId: auth.user.id,
        submitterId: existing.userId,
        projectId,
        projectOwnerId: slice.project.ownerId,
      });

      await emitGovernanceEvent(
        buildProjectActionGovernanceEvent({
          action,
          workspaceId,
          actorId: auth.user.id,
          updated: { id: updated.id, userName: updated.user.name },
          projectId,
          projectCode: slice.project.code,
          totalHours: slice.totalHours,
          comment,
          weekKey,
          frozenRate,
          recipientIds,
          auditMeta: getRequestAuditMeta(req),
        })
      );

      return NextResponse.json({ timesheet: serializeTimesheet(updated) });
    }

    // Whole-week SUBMIT or RECALL (submits/recalls each editable project slice independently)
    if (action === "SUBMIT") {
      if (!isOwner) {
        return NextResponse.json({ error: "仅工时本人可提交审批" }, { status: 403 });
      }
      if (existing.totalHours <= 0) {
        return NextResponse.json({ error: "工时总计必须大于 0 才能提交审批" }, { status: 400 });
      }

      const targetProjects = existing.projectApprovals.filter(
        (pa) => pa.status === "DRAFT" || pa.status === "REJECTED"
      );
      if (targetProjects.length === 0) {
        return NextResponse.json({ error: "当前周暂无可提交的草稿或驳回项目工时" }, { status: 400 });
      }
      const submitClosedGate = assertNoClosedEntries(
        existing.entries.filter((e) =>
          targetProjects.some((t) => t.projectId === e.projectId)
        )
      );
      if (submitClosedGate) return submitClosedGate;
      for (const slice of targetProjects) {
        if (isProjectTimesheetLocked(slice.project.status, auth.activeWorkspace.type)) {
          return NextResponse.json(
            { error: `项目「${slice.project.name}」当前状态（${slice.project.status}）不允许提交工时` },
            { status: 400 }
          );
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        for (const slice of targetProjects) {
          await tx.timesheetProjectApproval.update({
            where: { id: slice.id },
            data: {
              status: "SUBMITTED",
              submittedAt: now,
              reviewedById: null,
              reviewedAt: null,
              reviewComment: null,
            },
          });
        }
        return tx.timesheet.update({
          where: { id: existing.id },
          data: { status: "SUBMITTED", submittedAt: now },
          include: timesheetInclude,
        });
      });

      const recipientIds = await resolveWholeWeekSubmitRecipients({
        workspaceId,
        actorId: auth.user.id,
        slices: targetProjects,
      });

      await emitGovernanceEvent(
        buildWholeWeekSubmitGovernanceEvent({
          workspaceId,
          actorId: auth.user.id,
          updated: {
            id: updated.id,
            userName: updated.user.name,
            totalHours: updated.totalHours,
          },
          weekKey,
          projectCodes: targetProjects.map((t) => t.project.code),
          projectCount: targetProjects.length,
          recipientIds,
          auditMeta: getRequestAuditMeta(req),
        })
      );

      return NextResponse.json({ timesheet: serializeTimesheet(updated) });
    }

    if (action === "RECALL") {
      if (!isOwner) {
        return NextResponse.json({ error: "仅工时本人可撤回审批" }, { status: 403 });
      }
      const submittedSlices = existing.projectApprovals.filter((pa) => pa.status === "SUBMITTED");
      if (submittedSlices.length === 0) {
        return NextResponse.json({ error: "仅待审批状态的项目工时可撤回" }, { status: 400 });
      }
      const recallClosedGate = assertNoClosedEntries(
        existing.entries.filter((e) =>
          submittedSlices.some((s) => s.projectId === e.projectId)
        )
      );
      if (recallClosedGate) return recallClosedGate;
      const updated = await prisma.$transaction(async (tx) => {
        await tx.timesheetProjectApproval.updateMany({
          where: { id: { in: submittedSlices.map((s) => s.id) } },
          data: { status: "DRAFT", submittedAt: null },
        });
        const allSlices = await tx.timesheetProjectApproval.findMany({
          where: { timesheetId: existing.id },
          select: { status: true },
        });
        return tx.timesheet.update({
          where: { id: existing.id },
          data: {
            status: deriveOverallTimesheetStatus(
              allSlices.map((s) => s.status as TimesheetStatus)
            ),
          },
          include: timesheetInclude,
        });
      });
      await emitGovernanceEvent({
        audit: {
          workspaceId,
          actorId: auth.user.id,
          action: "TIMESHEET_RECALLED",
          entityType: "TIMESHEET",
          entityId: updated.id,
          entityLabel: `${updated.user.name} · ${weekKey}`,
          summary: `${updated.user.name} 撤回 ${submittedSlices.length} 个项目的待审工时`,
          metadata: { projectCodes: submittedSlices.map((s) => s.project.code) },
          ...getRequestAuditMeta(req),
        },
      });
      return NextResponse.json({ timesheet: serializeTimesheet(updated) });
    }

    return NextResponse.json(
      { error: "按项目拆分审批模式下，请指定 projectId 执行批准、驳回或冲红重开" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Timesheet action error:", error);
    return NextResponse.json({ error: "工时单状态更新失败" }, { status: 500 });
  }
}