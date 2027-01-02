import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { formatUtcDateKey, validateTimesheetTransition } from "@/lib/timesheet";
import { findFirstClosedWorkDate } from "@/lib/timesheets/close-lock";
import { canApproveProjectTimesheet } from "@/lib/project-access";
import { isProjectTimesheetLocked } from "@/lib/timesheets/schemas";
import type { AuthContextDTO, TimesheetAction, TimesheetStatus } from "@/types/domain";

export const actionSheetInclude = {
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
} as const;

export type ActionSheet = NonNullable<
  Prisma.TimesheetGetPayload<{ include: typeof actionSheetInclude }>
>;
export type ActionError = { ok: false; status: number; error: string };

/** 财务关账锁按明细行 workDate 校验：仅拦截本次操作实际涉及的关账明细。 */
export function buildClosedGate(financialClosedThrough: Date | null) {
  return (scopedEntries: ActionSheet["entries"]): ActionError | null => {
    const closedHit = findFirstClosedWorkDate(scopedEntries, financialClosedThrough);
    if (!closedHit || !financialClosedThrough) return null;
    return {
      ok: false,
      status: 403,
      error: `明细 ${formatUtcDateKey(closedHit)} 处于已财务关账期间（截止 ${formatUtcDateKey(
        financialClosedThrough
      )}），不可提交、审批、撤回或冲红重开`,
    };
  };
}

/** 事务内重读最新工时单；兼容未提供 timesheet.findFirst 的轻量测试桩。 */
export async function reloadActionSheetInTx(
  tx: unknown,
  params: { timesheetId: string; workspaceId: string; fallback: ActionSheet }
): Promise<ActionSheet> {
  const client = tx as {
    timesheet?: { findFirst?: (args: unknown) => Promise<ActionSheet | null> };
  };
  if (typeof client.timesheet?.findFirst !== "function") return params.fallback;
  const fresh = await client.timesheet.findFirst({
    where: { id: params.timesheetId, workspaceId: params.workspaceId },
    include: actionSheetInclude,
  });
  return fresh ?? params.fallback;
}

type TxProjectMemberDelegate = {
  findUnique?: (args: unknown) => Promise<{ role: string | null } | null>;
};

/** 事务内优先复用传入的 tx.projectMember 查询，避免占用第二条数据库连接；缺失时回退 prisma。 */
async function lookupProjectMemberRole(
  tx: unknown,
  projectId: string,
  userId: string
): Promise<string | null> {
  const scoped = (tx as { projectMember?: TxProjectMemberDelegate } | null | undefined)
    ?.projectMember;
  const args = { where: { projectId_userId: { projectId, userId } }, select: { role: true } };
  if (scoped && scoped.findUnique) {
    const membership = await scoped.findUnique(args);
    return membership?.role ?? null;
  }
  const membership = await prisma.projectMember.findUnique(args);
  return membership?.role ?? null;
}

export function createProjectScopedValidator(params: {
  auth: AuthContextDTO;
  action: string;
  comment?: string | null;
  projectId: string;
  financialClosedThrough: Date | null;
}) {
  const { auth, action, comment, projectId, financialClosedThrough } = params;
  const isPmoPlus = auth.permissions.canManagePortfolio;
  const closedGate = buildClosedGate(financialClosedThrough);

  return async (sheet: ActionSheet, tx?: unknown) => {
    const slice = sheet.projectApprovals.find((pa) => pa.projectId === projectId);
    if (!slice) {
      return { ok: false as const, status: 404, error: "未找到该项目的工时审批分片" };
    }
    const gate = closedGate(sheet.entries.filter((e) => e.projectId === projectId));
    if (gate) return gate;
    if (
      (action === "SUBMIT" || action === "APPROVE") &&
      isProjectTimesheetLocked(slice.project.status, auth.activeWorkspace.type)
    ) {
      return {
        ok: false as const,
        status: 400,
        error: `项目「${slice.project.name}」当前状态（${slice.project.status}）不允许${action === "SUBMIT" ? "提交" : "批准入账"}工时`,
      };
    }
    const isProjectOwner = slice.project.ownerId === auth.user.id;
    let projectMemberRole: string | null = null;
    if (auth.activeWorkspace.type === "ENTERPRISE" && !isPmoPlus && !isProjectOwner) {
      projectMemberRole = await lookupProjectMemberRole(tx, projectId, auth.user.id);
    }
    const isOwner = sheet.userId === auth.user.id;
    const canApproveSlice = canApproveProjectTimesheet({
      workspaceType: auth.activeWorkspace.type,
      canApproveTimesheet: auth.permissions.canApproveTimesheet,
      isPmoPlus,
      userId: auth.user.id,
      projectOwnerId: slice.project.ownerId,
      projectMemberRole,
      isSelf: isOwner,
    });
    const transition = validateTimesheetTransition(slice.status as TimesheetStatus, action as TimesheetAction, {
      isOwner,
      canApprove: canApproveSlice,
      canReopen: isPmoPlus,
      totalHours: slice.totalHours,
      comment,
    });
    if (!transition.ok) {
      return { ok: false as const, status: transition.httpStatus, error: transition.error };
    }
    return { ok: true as const, slice, sheetUserId: sheet.userId };
  };
}

export function validateWholeWeekSubmitSheet(params: {
  auth: AuthContextDTO;
  financialClosedThrough: Date | null;
}) {
  const { auth, financialClosedThrough } = params;
  const closedGate = buildClosedGate(financialClosedThrough);

  return (sheet: ActionSheet) => {
    if (sheet.userId !== auth.user.id) {
      return { ok: false as const, status: 403, error: "仅工时本人可提交审批" };
    }
    if (sheet.totalHours <= 0) {
      return { ok: false as const, status: 400, error: "工时总计必须大于 0 才能提交审批" };
    }
    const targetProjects = sheet.projectApprovals.filter(
      (pa) => pa.status === "DRAFT" || pa.status === "REJECTED"
    );
    if (targetProjects.length === 0) {
      return { ok: false as const, status: 400, error: "当前周暂无可提交的草稿或驳回项目工时" };
    }
    const gate = closedGate(
      sheet.entries.filter((e) => targetProjects.some((t) => t.projectId === e.projectId))
    );
    if (gate) return gate;
    for (const slice of targetProjects) {
      if (isProjectTimesheetLocked(slice.project.status, auth.activeWorkspace.type)) {
        return {
          ok: false as const,
          status: 400,
          error: `项目「${slice.project.name}」当前状态（${slice.project.status}）不允许提交工时`,
        };
      }
    }
    return { ok: true as const, targetProjects };
  };
}

export function validateRecallSheet(params: {
  auth: AuthContextDTO;
  financialClosedThrough: Date | null;
}) {
  const { auth, financialClosedThrough } = params;
  const closedGate = buildClosedGate(financialClosedThrough);

  return (sheet: ActionSheet) => {
    if (sheet.userId !== auth.user.id) {
      return { ok: false as const, status: 403, error: "仅工时本人可撤回审批" };
    }
    const submittedSlices = sheet.projectApprovals.filter((pa) => pa.status === "SUBMITTED");
    if (submittedSlices.length === 0) {
      return { ok: false as const, status: 400, error: "仅待审批状态的项目工时可撤回" };
    }
    const gate = closedGate(
      sheet.entries.filter((e) => submittedSlices.some((s) => s.projectId === e.projectId))
    );
    if (gate) return gate;
    return { ok: true as const, submittedSlices };
  };
}
