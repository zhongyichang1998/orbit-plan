import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { loadWorkspaceRateMap } from "@/lib/project-finance";
import { serializeTimesheet } from "@/lib/serializers";
import {
  deriveOverallTimesheetStatus,
  validateTimesheetTransition,
} from "@/lib/timesheet";
import {
  emitGovernanceEvent,
  getRequestAuditMeta,
  getWorkspaceManagerUserIds,
} from "@/lib/governance";
import {
  canApproveProjectTimesheet,
  getProjectPmUserIds,
} from "@/lib/project-access";
import { isProjectTimesheetLocked } from "@/lib/timesheets/schemas";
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

    if (
      workspaceRow?.financialClosedThrough &&
      existing.weekStart.getTime() <= workspaceRow.financialClosedThrough.getTime()
    ) {
      return NextResponse.json(
        {
          error: `该周处于已财务关账期间（截止 ${workspaceRow.financialClosedThrough.toISOString().slice(0, 10)}），不可提交、审批或冲红重开`,
        },
        { status: 403 }
      );
    }

    const isOwner = existing.userId === auth.user.id;
    const isPmoPlus = auth.permissions.canManagePortfolio;
    const now = new Date();
    const weekKey = existing.weekStart.toISOString().slice(0, 10);

    // Ensure every project present in entries has a TimesheetProjectApproval slice
    const hoursByProject = new Map<string, number>();
    for (const e of existing.entries) {
      hoursByProject.set(
        e.projectId,
        Math.round(((hoursByProject.get(e.projectId) ?? 0) + e.hours) * 10) / 10
      );
    }

    // Project-scoped action (APPROVE / REJECT / REOPEN / single-project SUBMIT or RECALL)
    if (projectId) {
      const slice = existing.projectApprovals.find((pa) => pa.projectId === projectId);
      if (!slice) {
        return NextResponse.json({ error: "未找到该项目的工时审批分片" }, { status: 404 });
      }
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

      const updated = await prisma.$transaction(async (tx) => {
        if (action === "APPROVE") {
          // Freeze effective hourly rate at approval time to prevent retroactive AC/CPI drift
          await tx.timesheetEntry.updateMany({
            where: { timesheetId: existing.id, projectId },
            data: { unitRateSnapshot: frozenRate },
          });
          await tx.timesheetProjectApproval.update({
            where: { id: slice.id },
            data: {
              status: "APPROVED",
              reviewedById: auth.user.id,
              reviewedAt: now,
              reviewComment: comment?.trim() || null,
            },
          });
        } else if (action === "REJECT") {
          await tx.timesheetProjectApproval.update({
            where: { id: slice.id },
            data: {
              status: "REJECTED",
              reviewedById: auth.user.id,
              reviewedAt: now,
              reviewComment: comment?.trim() || null,
            },
          });
        } else if (action === "REOPEN") {
          await tx.timesheetEntry.updateMany({
            where: { timesheetId: existing.id, projectId },
            data: { unitRateSnapshot: null },
          });
          await tx.timesheetProjectApproval.update({
            where: { id: slice.id },
            data: {
              status: "DRAFT",
              submittedAt: null,
              reviewedById: auth.user.id,
              reviewedAt: now,
              reviewComment: comment?.trim() || null,
            },
          });
        } else if (action === "SUBMIT") {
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
        } else {
          await tx.timesheetProjectApproval.update({
            where: { id: slice.id },
            data: {
              status: "DRAFT",
              submittedAt: null,
            },
          });
        }

        const allSlices = await tx.timesheetProjectApproval.findMany({
          where: { timesheetId: existing.id },
          select: { status: true },
        });
        const overallStatus = deriveOverallTimesheetStatus(
          allSlices.map((s) => s.status as TimesheetStatus)
        );
        return tx.timesheet.update({
          where: { id: existing.id },
          data: {
            status: overallStatus,
            ...(action === "APPROVE" || action === "REJECT" || action === "REOPEN"
              ? { reviewedById: auth.user.id, reviewedAt: now, reviewComment: comment?.trim() || null }
              : {}),
            ...(action === "SUBMIT" ? { submittedAt: now } : {}),
          },
          include: timesheetInclude,
        });
      });

      const actionAudit =
        action === "APPROVE"
          ? "TIMESHEET_APPROVED"
          : action === "REJECT"
            ? "TIMESHEET_REJECTED"
            : action === "REOPEN"
              ? "TIMESHEET_REOPENED"
              : action === "SUBMIT"
                ? "TIMESHEET_SUBMITTED"
                : "TIMESHEET_RECALLED";

      let recipientIds: string[] = [];
      if (action === "SUBMIT") {
        const candidateIds = new Set<string>();
        if (slice.project.ownerId && slice.project.ownerId !== auth.user.id) {
          candidateIds.add(slice.project.ownerId);
        }
        for (const pmUserId of await getProjectPmUserIds(projectId)) {
          if (pmUserId !== auth.user.id) candidateIds.add(pmUserId);
        }
        if (candidateIds.size > 0) {
          recipientIds = Array.from(candidateIds);
        } else {
          const pmoFallbackIds = await getWorkspaceManagerUserIds(workspaceId, "PMO");
          recipientIds = pmoFallbackIds.filter((id) => id !== auth.user.id);
        }
      } else if (action === "RECALL") {
        recipientIds = [];
      } else {
        recipientIds = [existing.userId];
      }

      await emitGovernanceEvent({
        audit: {
          workspaceId,
          actorId: auth.user.id,
          action: actionAudit,
          entityType: "TIMESHEET",
          entityId: updated.id,
          entityLabel: `${updated.user.name} · ${slice.project.code} · ${weekKey}`,
          summary:
            action === "APPROVE"
              ? `批准 ${updated.user.name} 在项目 ${slice.project.code} 的周工时（${slice.totalHours}h，固化费率 ¥${frozenRate}/h）`
              : action === "REJECT"
                ? `驳回 ${updated.user.name} 在项目 ${slice.project.code} 的周工时（${slice.totalHours}h）`
                : action === "REOPEN"
                  ? `冲红重开 ${updated.user.name} 在项目 ${slice.project.code} 的已批工时（${slice.totalHours}h）：${comment}`
                  : action === "SUBMIT"
                    ? `${updated.user.name} 提交项目 ${slice.project.code} 周工时（${slice.totalHours}h）`
                    : `${updated.user.name} 撤回项目 ${slice.project.code} 待审工时`,
          metadata: {
            projectId,
            projectCode: slice.project.code,
            totalHours: slice.totalHours,
            ...(action === "APPROVE" ? { unitRateSnapshot: frozenRate } : {}),
            comment: comment?.trim() || null,
          },
          ...getRequestAuditMeta(req),
        },
        ...(recipientIds.length > 0
          ? {
              notification: {
                recipientIds,
                type:
                  action === "SUBMIT" ? "TIMESHEET_SUBMITTED" : "TIMESHEET_REVIEWED",
                title:
                  action === "SUBMIT"
                    ? `${updated.user.name} 提交了项目 ${slice.project.code} 工时（${slice.totalHours}h）待审批`
                    : action === "REOPEN"
                      ? `你在 ${slice.project.code}（${weekKey} 周）的工时单已冲红重开`
                      : `你在 ${slice.project.code}（${weekKey} 周）的工时已${action === "APPROVE" ? "批准通过" : "被驳回"}`,
                body: comment?.trim() || `工时 ${slice.totalHours}h`,
                linkUrl: "/timesheets",
                entityType: "TIMESHEET",
                entityId: updated.id,
              },
            }
          : {}),
        ...(action === "SUBMIT" || action === "APPROVE" || action === "REJECT"
          ? {
              webhook: {
                event: action === "SUBMIT" ? "timesheet.submitted" : "timesheet.reviewed",
                data: {
                  timesheetId: updated.id,
                  projectId,
                  projectCode: slice.project.code,
                  action,
                  userName: updated.user.name,
                  totalHours: slice.totalHours,
                },
              },
            }
          : {}),
      });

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

      const recipientSet = new Set<string>();
      for (const slice of targetProjects) {
        if (slice.project.ownerId && slice.project.ownerId !== auth.user.id) {
          recipientSet.add(slice.project.ownerId);
        }
        for (const pmUserId of await getProjectPmUserIds(slice.projectId)) {
          if (pmUserId !== auth.user.id) recipientSet.add(pmUserId);
        }
      }
      if (recipientSet.size === 0) {
        const pmoIds = await getWorkspaceManagerUserIds(workspaceId, "PMO");
        for (const id of pmoIds) {
          if (id !== auth.user.id) recipientSet.add(id);
        }
      }

      await emitGovernanceEvent({
        audit: {
          workspaceId,
          actorId: auth.user.id,
          action: "TIMESHEET_SUBMITTED",
          entityType: "TIMESHEET",
          entityId: updated.id,
          entityLabel: `${updated.user.name} · ${weekKey}`,
          summary: `${updated.user.name} 提交 ${targetProjects.length} 个项目的周工时单（共 ${updated.totalHours}h）`,
          metadata: {
            totalHours: updated.totalHours,
            projectCodes: targetProjects.map((t) => t.project.code),
          },
          ...getRequestAuditMeta(req),
        },
        ...(recipientSet.size > 0
          ? {
              notification: {
                recipientIds: Array.from(recipientSet),
                type: "TIMESHEET_SUBMITTED",
                title: `${updated.user.name} 提交了本周项目工时待你审批`,
                body: `周起始日 ${weekKey}，涉及 ${targetProjects.map((s) => s.project.code).join("、")}。`,
                linkUrl: "/timesheets",
                entityType: "TIMESHEET",
                entityId: updated.id,
              },
            }
          : {}),
        webhook: {
          event: "timesheet.submitted",
          data: {
            timesheetId: updated.id,
            userName: updated.user.name,
            weekStart: weekKey,
            totalHours: updated.totalHours,
          },
        },
      });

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
