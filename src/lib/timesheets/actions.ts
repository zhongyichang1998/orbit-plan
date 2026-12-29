import type { Prisma } from "@prisma/client";
import type { GovernanceEventInput } from "@/lib/governance";
import { getWorkspaceManagerUserIds } from "@/lib/governance";
import { getProjectPmUserIds } from "@/lib/project-access";
import { deriveOverallTimesheetStatus } from "@/lib/timesheet";
import { timesheetInclude } from "@/lib/timesheets/schemas";
import type { TimesheetStatus } from "@/types/domain";

export type TimesheetActionName =
  | "SUBMIT"
  | "RECALL"
  | "APPROVE"
  | "REJECT"
  | "REOPEN";

export interface TimesheetAuditMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface TimesheetApprovalSliceForRecipients {
  projectId: string;
  project: {
    id: string;
    code: string;
    name: string;
    ownerId: string | null;
    status: string;
  };
}

/**
 * Recipients for a project-scoped timesheet action:
 * SUBMIT -> project owner + ProjectMember.role=PM, fallback PMO+ if neither exists.
 * RECALL -> none. Other review actions -> submitter.
 */
export async function resolveProjectActionRecipients(params: {
  action: TimesheetActionName;
  workspaceId: string;
  actorId: string;
  submitterId: string;
  projectId: string;
  projectOwnerId: string | null;
}): Promise<string[]> {
  const { action, workspaceId, actorId, submitterId, projectId, projectOwnerId } = params;
  if (action === "RECALL") return [];
  if (action !== "SUBMIT") return [submitterId];

  const candidateIds = new Set<string>();
  if (projectOwnerId && projectOwnerId !== actorId) {
    candidateIds.add(projectOwnerId);
  }
  for (const pmUserId of await getProjectPmUserIds(projectId)) {
    if (pmUserId !== actorId) candidateIds.add(pmUserId);
  }
  if (candidateIds.size > 0) {
    return Array.from(candidateIds);
  }
  const pmoFallbackIds = await getWorkspaceManagerUserIds(workspaceId, "PMO");
  return pmoFallbackIds.filter((id) => id !== actorId);
}

/**
 * Recipients for whole-week SUBMIT:
 * - PM lookups for all project slices run in parallel (Promise.all)
 * - PMO fallback is evaluated per project slice, so a slice with no owner/PM
 *   still notifies PMO even when other slices already have recipients.
 */
export async function resolveWholeWeekSubmitRecipients(params: {
  workspaceId: string;
  actorId: string;
  slices: TimesheetApprovalSliceForRecipients[];
}): Promise<string[]> {
  const { workspaceId, actorId, slices } = params;
  if (slices.length === 0) return [];

  const pmLists = await Promise.all(
    slices.map((slice) => getProjectPmUserIds(slice.projectId))
  );

  const sliceCandidates = slices.map((slice, index) => {
    const candidates = new Set<string>();
    if (slice.project.ownerId && slice.project.ownerId !== actorId) {
      candidates.add(slice.project.ownerId);
    }
    for (const pmUserId of pmLists[index]) {
      if (pmUserId !== actorId) candidates.add(pmUserId);
    }
    return candidates;
  });

  const needsPmoFallback = sliceCandidates.some((candidates) => candidates.size === 0);
  const pmoIds = needsPmoFallback
    ? (await getWorkspaceManagerUserIds(workspaceId, "PMO")).filter(
        (id) => id !== actorId
      )
    : [];

  const recipientSet = new Set<string>();
  for (const candidates of sliceCandidates) {
    if (candidates.size > 0) {
      for (const id of candidates) recipientSet.add(id);
    } else {
      for (const id of pmoIds) recipientSet.add(id);
    }
  }
  return Array.from(recipientSet);
}

/**
 * Apply a project-scoped timesheet action inside a transaction and
 * recompute the overall timesheet status.
 */
export async function applyProjectScopedTimesheetActionTx(
  tx: Prisma.TransactionClient,
  params: {
    timesheetId: string;
    sliceId: string;
    projectId: string;
    action: TimesheetActionName;
    actorId: string;
    now: Date;
    comment?: string | null;
    frozenRate: number;
  }
) {
  const { timesheetId, sliceId, projectId, action, actorId, now, comment, frozenRate } = params;
  const trimmedComment = comment?.trim() || null;

  if (action === "APPROVE") {
    // Freeze effective hourly rate at approval time to prevent retroactive AC/CPI drift
    await tx.timesheetEntry.updateMany({
      where: { timesheetId, projectId },
      data: { unitRateSnapshot: frozenRate },
    });
    await tx.timesheetProjectApproval.update({
      where: { id: sliceId },
      data: {
        status: "APPROVED",
        reviewedById: actorId,
        reviewedAt: now,
        reviewComment: trimmedComment,
      },
    });
  } else if (action === "REJECT") {
    await tx.timesheetProjectApproval.update({
      where: { id: sliceId },
      data: {
        status: "REJECTED",
        reviewedById: actorId,
        reviewedAt: now,
        reviewComment: trimmedComment,
      },
    });
  } else if (action === "REOPEN") {
    await tx.timesheetEntry.updateMany({
      where: { timesheetId, projectId },
      data: { unitRateSnapshot: null },
    });
    await tx.timesheetProjectApproval.update({
      where: { id: sliceId },
      data: {
        status: "DRAFT",
        submittedAt: null,
        reviewedById: actorId,
        reviewedAt: now,
        reviewComment: trimmedComment,
      },
    });
  } else if (action === "SUBMIT") {
    await tx.timesheetProjectApproval.update({
      where: { id: sliceId },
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
      where: { id: sliceId },
      data: { status: "DRAFT", submittedAt: null },
    });
  }

  const allSlices = await tx.timesheetProjectApproval.findMany({
    where: { timesheetId },
    select: { status: true },
  });
  const overallStatus = deriveOverallTimesheetStatus(
    allSlices.map((s) => s.status as TimesheetStatus)
  );
  return tx.timesheet.update({
    where: { id: timesheetId },
    data: {
      status: overallStatus,
      ...(action === "APPROVE" || action === "REJECT" || action === "REOPEN"
        ? { reviewedById: actorId, reviewedAt: now, reviewComment: trimmedComment }
        : {}),
      ...(action === "SUBMIT" ? { submittedAt: now } : {}),
    },
    include: timesheetInclude,
  });
}

const ACTION_AUDIT_MAP: Record<TimesheetActionName, string> = {
  APPROVE: "TIMESHEET_APPROVED",
  REJECT: "TIMESHEET_REJECTED",
  REOPEN: "TIMESHEET_REOPENED",
  SUBMIT: "TIMESHEET_SUBMITTED",
  RECALL: "TIMESHEET_RECALLED",
};

export function buildProjectActionGovernanceEvent(params: {
  action: TimesheetActionName;
  workspaceId: string;
  actorId: string;
  updated: { id: string; userName: string };
  projectId: string;
  projectCode: string;
  totalHours: number;
  comment?: string | null;
  weekKey: string;
  frozenRate: number;
  recipientIds: string[];
  auditMeta: TimesheetAuditMeta;
}): GovernanceEventInput {
  const {
    action,
    workspaceId,
    actorId,
    updated,
    projectId,
    projectCode,
    totalHours,
    comment,
    weekKey,
    frozenRate,
    recipientIds,
    auditMeta,
  } = params;
  const trimmedComment = comment?.trim() || null;
  const actionAudit = ACTION_AUDIT_MAP[action];

  return {
    audit: {
      workspaceId,
      actorId,
      action: actionAudit,
      entityType: "TIMESHEET",
      entityId: updated.id,
      entityLabel: `${updated.userName} · ${projectCode} · ${weekKey}`,
      summary:
        action === "APPROVE"
          ? `批准 ${updated.userName} 在项目 ${projectCode} 的周工时（${totalHours}h，固化费率 ¥${frozenRate}/h）`
          : action === "REJECT"
            ? `驳回 ${updated.userName} 在项目 ${projectCode} 的周工时（${totalHours}h）`
            : action === "REOPEN"
              ? `冲红重开 ${updated.userName} 在项目 ${projectCode} 的已批工时（${totalHours}h）：${comment}`
              : action === "SUBMIT"
                ? `${updated.userName} 提交项目 ${projectCode} 周工时（${totalHours}h）`
                : `${updated.userName} 撤回项目 ${projectCode} 待审工时`,
      metadata: {
        projectId,
        projectCode,
        totalHours,
        ...(action === "APPROVE" ? { unitRateSnapshot: frozenRate } : {}),
        comment: trimmedComment,
      },
      ...auditMeta,
    },
    ...(recipientIds.length > 0
      ? {
          notification: {
            recipientIds,
            type: action === "SUBMIT" ? ("TIMESHEET_SUBMITTED" as const) : ("TIMESHEET_REVIEWED" as const),
            title:
              action === "SUBMIT"
                ? `${updated.userName} 提交了项目 ${projectCode} 工时（${totalHours}h）待审批`
                : action === "REOPEN"
                  ? `你在 ${projectCode}（${weekKey} 周）的工时单已冲红重开`
                  : `你在 ${projectCode}（${weekKey} 周）的工时已${action === "APPROVE" ? "批准通过" : "被驳回"}`,
            body: trimmedComment || `工时 ${totalHours}h`,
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
              projectCode,
              action,
              userName: updated.userName,
              totalHours,
            },
          },
        }
      : {}),
  };
}

export function buildWholeWeekSubmitGovernanceEvent(params: {
  workspaceId: string;
  actorId: string;
  updated: { id: string; userName: string; totalHours: number };
  weekKey: string;
  projectCodes: string[];
  projectCount: number;
  recipientIds: string[];
  auditMeta: TimesheetAuditMeta;
}): GovernanceEventInput {
  const {
    workspaceId,
    actorId,
    updated,
    weekKey,
    projectCodes,
    projectCount,
    recipientIds,
    auditMeta,
  } = params;
  return {
    audit: {
      workspaceId,
      actorId,
      action: "TIMESHEET_SUBMITTED",
      entityType: "TIMESHEET",
      entityId: updated.id,
      entityLabel: `${updated.userName} · ${weekKey}`,
      summary: `${updated.userName} 提交 ${projectCount} 个项目的周工时单（共 ${updated.totalHours}h）`,
      metadata: {
        totalHours: updated.totalHours,
        projectCodes,
      },
      ...auditMeta,
    },
    ...(recipientIds.length > 0
      ? {
          notification: {
            recipientIds,
            type: "TIMESHEET_SUBMITTED" as const,
            title: `${updated.userName} 提交了本周项目工时待你审批`,
            body: `周起始日 ${weekKey}，涉及 ${projectCodes.join("、")}。`,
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
        userName: updated.userName,
        weekStart: weekKey,
        totalHours: updated.totalHours,
      },
    },
  };
}