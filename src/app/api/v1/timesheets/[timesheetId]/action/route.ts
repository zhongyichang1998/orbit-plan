import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { serializeTimesheet } from "@/lib/serializers";
import { validateTimesheetTransition } from "@/lib/timesheet";
import {
  emitGovernanceEvent,
  getRequestAuditMeta,
  getWorkspaceManagerUserIds,
} from "@/lib/governance";
import type { TimesheetStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["SUBMIT", "RECALL", "APPROVE", "REJECT"]),
  comment: z.string().trim().max(500).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ timesheetId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { timesheetId } = await context.params;
  const existing = await prisma.timesheet.findFirst({
    where: { id: timesheetId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, userId: true, status: true, totalHours: true },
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

    const { action, comment } = parsed.data;
    const transition = validateTimesheetTransition(
      existing.status as TimesheetStatus,
      action,
      {
        isOwner: existing.userId === auth.user.id,
        canApprove: auth.permissions.canApproveTimesheet,
        totalHours: existing.totalHours,
        comment,
      }
    );

    if (!transition.ok) {
      return NextResponse.json({ error: transition.error }, { status: transition.httpStatus });
    }

    const now = new Date();
    const data =
      action === "SUBMIT"
        ? {
            status: transition.nextStatus,
            submittedAt: now,
            reviewedById: null,
            reviewedAt: null,
            reviewComment: null,
          }
        : action === "RECALL"
          ? {
              status: transition.nextStatus,
              submittedAt: null,
            }
          : {
              status: transition.nextStatus,
              reviewedById: auth.user.id,
              reviewedAt: now,
              reviewComment: comment?.trim() || null,
            };

    const updated = await prisma.timesheet.update({
      where: { id: existing.id },
      data,
      include: {
        user: { select: { id: true, name: true, email: true } },
        reviewedBy: { select: { id: true, name: true, email: true } },
        entries: {
          include: {
            project: { select: { id: true, code: true, name: true } },
            task: { select: { id: true, wbsCode: true, title: true } },
          },
          orderBy: [{ workDate: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    if (action === "SUBMIT") {
      const approverIds = await getWorkspaceManagerUserIds(
        auth.activeWorkspace.id,
        "PROJECT_MANAGER"
      );
      await emitGovernanceEvent({
        audit: {
          workspaceId: auth.activeWorkspace.id,
          actorId: auth.user.id,
          action: "TIMESHEET_SUBMITTED",
          entityType: "TIMESHEET",
          entityId: updated.id,
          entityLabel: `${updated.user.name} · ${updated.weekStart.toISOString().slice(0, 10)}`,
          summary: `${updated.user.name} 提交周工时单（${updated.totalHours}h）等待审批`,
          metadata: { totalHours: updated.totalHours, status: updated.status },
          ...getRequestAuditMeta(req),
        },
        notification: {
          recipientIds: approverIds,
          type: "TIMESHEET_SUBMITTED",
          title: `${updated.user.name} 提交了本周工时单（${updated.totalHours}h）等待审批`,
          body: `周起始日 ${updated.weekStart.toISOString().slice(0, 10)}，请前往工时审批队列审核。`,
          linkUrl: "/timesheets",
          entityType: "TIMESHEET",
          entityId: updated.id,
        },
        webhook: {
          event: "timesheet.submitted",
          data: {
            timesheetId: updated.id,
            userName: updated.user.name,
            weekStart: updated.weekStart.toISOString().slice(0, 10),
            totalHours: updated.totalHours,
          },
        },
      });
    } else if (action === "RECALL") {
      await emitGovernanceEvent({
        audit: {
          workspaceId: auth.activeWorkspace.id,
          actorId: auth.user.id,
          action: "TIMESHEET_RECALLED",
          entityType: "TIMESHEET",
          entityId: updated.id,
          entityLabel: `${updated.user.name} · ${updated.weekStart.toISOString().slice(0, 10)}`,
          summary: `${updated.user.name} 撤回待审周工时单`,
          metadata: { totalHours: updated.totalHours },
          ...getRequestAuditMeta(req),
        },
      });
    } else {
      const approved = action === "APPROVE";
      await emitGovernanceEvent({
        audit: {
          workspaceId: auth.activeWorkspace.id,
          actorId: auth.user.id,
          action: approved ? "TIMESHEET_APPROVED" : "TIMESHEET_REJECTED",
          entityType: "TIMESHEET",
          entityId: updated.id,
          entityLabel: `${updated.user.name} · ${updated.weekStart.toISOString().slice(0, 10)}`,
          summary: `${approved ? "批准" : "驳回"} ${updated.user.name} 的周工时单（${updated.totalHours}h）`,
          metadata: {
            totalHours: updated.totalHours,
            comment: updated.reviewComment,
          },
          ...getRequestAuditMeta(req),
        },
        notification: {
          recipientIds: [updated.userId],
          type: "TIMESHEET_REVIEWED",
          title: `你 ${updated.weekStart.toISOString().slice(0, 10)} 周的工时单已${approved ? "批准通过" : "被驳回"}`,
          body: updated.reviewComment ? `审批意见：${updated.reviewComment}` : `总工时 ${updated.totalHours}h`,
          linkUrl: "/timesheets",
          entityType: "TIMESHEET",
          entityId: updated.id,
        },
        webhook: {
          event: "timesheet.reviewed",
          data: {
            timesheetId: updated.id,
            action,
            status: updated.status,
            userName: updated.user.name,
            totalHours: updated.totalHours,
            comment: updated.reviewComment,
          },
        },
      });
    }

    return NextResponse.json({ timesheet: serializeTimesheet(updated) });
  } catch (error) {
    console.error("Timesheet action error:", error);
    return NextResponse.json({ error: "工时单状态更新失败" }, { status: 500 });
  }
}
