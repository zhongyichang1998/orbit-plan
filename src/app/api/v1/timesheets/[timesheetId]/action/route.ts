import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadWorkspaceRateMap } from "@/lib/project-finance";
import { serializeTimesheet } from "@/lib/serializers";
import { deriveOverallTimesheetStatus } from "@/lib/timesheet";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { acquireAdvisoryLock, buildTimesheetLockKey } from "@/lib/db-lock";
import {
  actionSheetInclude,
  createProjectScopedValidator,
  reloadActionSheetInTx,
  validateRecallSheet,
  validateWholeWeekSubmitSheet,
} from "@/lib/timesheets/action-guards";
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

const TX_OPTIONS = { timeout: 15000, maxWait: 5000 } as const;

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
    include: actionSheetInclude,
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
    const now = new Date();
    const weekKey = existing.weekStart.toISOString().slice(0, 10);
    const lockKey = buildTimesheetLockKey(workspaceId, existing.userId, existing.weekStart);

    // Project-scoped action (APPROVE / REJECT / REOPEN / single-project SUBMIT or RECALL)
    if (projectId) {
      const validateProjectScoped = createProjectScopedValidator({
        auth,
        action,
        comment,
        projectId,
        financialClosedThrough,
      });
      const check = await validateProjectScoped(existing);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: check.status });
      }
      const rateMap = action === "APPROVE" ? await loadWorkspaceRateMap(workspaceId) : null;
      const result = await prisma.$transaction(
        async (tx) => {
          await acquireAdvisoryLock(tx, lockKey);
          const fresh = await reloadActionSheetInTx(tx, {
            timesheetId,
            workspaceId,
            fallback: existing,
          });
          const freshCheck = await validateProjectScoped(fresh, tx);
          if (!freshCheck.ok) return freshCheck;
          const freshSlice = freshCheck.slice;
          const updated = await applyProjectScopedTimesheetActionTx(tx, {
            timesheetId: fresh.id,
            sliceId: freshSlice.id,
            projectId,
            action,
            actorId: auth.user.id,
            now,
            comment,
            frozenRate: action === "APPROVE" ? (rateMap?.get(fresh.userId) ?? 0) : 0,
          });
          return { ok: true as const, updated, slice: freshSlice, sheetUserId: fresh.userId };
        },
        TX_OPTIONS
      );
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      const { updated, slice, sheetUserId } = result;
      const frozenRate = action === "APPROVE" ? (rateMap?.get(sheetUserId) ?? 0) : 0;
      const recipientIds = await resolveProjectActionRecipients({
        action,
        workspaceId,
        actorId: auth.user.id,
        submitterId: sheetUserId,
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
      const validateSubmit = validateWholeWeekSubmitSheet({ auth, financialClosedThrough });
      const check = validateSubmit(existing);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: check.status });
      }
      const result = await prisma.$transaction(
        async (tx) => {
          await acquireAdvisoryLock(tx, lockKey);
          const fresh = await reloadActionSheetInTx(tx, {
            timesheetId,
            workspaceId,
            fallback: existing,
          });
          const freshCheck = validateSubmit(fresh);
          if (!freshCheck.ok) return freshCheck;
          for (const slice of freshCheck.targetProjects) {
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
          const updated = await tx.timesheet.update({
            where: { id: fresh.id },
            data: { status: "SUBMITTED", submittedAt: now },
            include: timesheetInclude,
          });
          return { ok: true as const, updated, targetProjects: freshCheck.targetProjects };
        },
        TX_OPTIONS
      );
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      const { updated, targetProjects } = result;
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
      const validateRecall = validateRecallSheet({ auth, financialClosedThrough });
      const check = validateRecall(existing);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: check.status });
      }
      const result = await prisma.$transaction(
        async (tx) => {
          await acquireAdvisoryLock(tx, lockKey);
          const fresh = await reloadActionSheetInTx(tx, {
            timesheetId,
            workspaceId,
            fallback: existing,
          });
          const freshCheck = validateRecall(fresh);
          if (!freshCheck.ok) return freshCheck;
          const submittedSlices = freshCheck.submittedSlices;
          await tx.timesheetProjectApproval.updateMany({
            where: { id: { in: submittedSlices.map((s) => s.id) } },
            data: { status: "DRAFT", submittedAt: null },
          });
          const allSlices = await tx.timesheetProjectApproval.findMany({
            where: { timesheetId: fresh.id },
            select: { status: true },
          });
          const updated = await tx.timesheet.update({
            where: { id: fresh.id },
            data: {
              status: deriveOverallTimesheetStatus(
                allSlices.map((s) => s.status as TimesheetStatus)
              ),
            },
            include: timesheetInclude,
          });
          return { ok: true as const, updated, submittedSlices };
        },
        TX_OPTIONS
      );
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      const { updated, submittedSlices } = result;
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
