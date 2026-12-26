"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { ApprovalTimesheetItem } from "@/components/timesheets/timesheet-helpers";

interface TimesheetDialogsProps {
  rejectTarget: ApprovalTimesheetItem | null;
  rejectComment: string;
  onRejectCommentChange: (value: string) => void;
  onCloseReject: () => void;
  onConfirmReject: (e: React.FormEvent) => void;
  reopenTarget: ApprovalTimesheetItem | null;
  reopenComment: string;
  onReopenCommentChange: (value: string) => void;
  onCloseReopen: () => void;
  onConfirmReopen: (e: React.FormEvent) => void;
  reviewBusyId: string | null;
}

export function TimesheetDialogs({
  rejectTarget,
  rejectComment,
  onRejectCommentChange,
  onCloseReject,
  onConfirmReject,
  reopenTarget,
  reopenComment,
  onReopenCommentChange,
  onCloseReopen,
  onConfirmReopen,
  reviewBusyId,
}: TimesheetDialogsProps) {
  return (
    <>
      <Dialog
        open={Boolean(rejectTarget)}
        onClose={onCloseReject}
        title="驳回项目工时分片"
        description={
          rejectTarget
            ? `请填写驳回原因，退回给「${rejectTarget.user?.name}」（项目 ${rejectTarget.project.code}）修改后重新提交`
            : undefined
        }
      >
        <form onSubmit={onConfirmReject} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">
              驳回原因（必填）
            </label>
            <Textarea
              placeholder="例如：周三 4 小时未关联具体任务编号，请核对后重新提交。"
              value={rejectComment}
              onChange={(e) => onRejectCommentChange(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onCloseReject}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={!rejectComment.trim() || reviewBusyId === rejectTarget?.id}
              className="bg-[var(--status-danger)] text-[var(--primary-foreground)] hover:opacity-90"
            >
              确认驳回
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(reopenTarget)}
        onClose={onCloseReopen}
        title="冲红重开已批准工时"
        description={
          reopenTarget
            ? `将「${reopenTarget.user?.name}」在「${reopenTarget.project.code}」的 ${reopenTarget.totalHours}h 工时退回草稿，同时清除当前费率快照并记录审计日志`
            : undefined
        }
      >
        <form onSubmit={onConfirmReopen} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">
              冲红原因（必填，写入审计日志）
            </label>
            <Textarea
              placeholder="例如：CAPEX/OPEX 归属填错，需重新拆分后入账。"
              value={reopenComment}
              onChange={(e) => onReopenCommentChange(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onCloseReopen}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={!reopenComment.trim() || reviewBusyId === reopenTarget?.id}
              className="bg-[var(--status-warning)] text-[var(--primary-foreground)] hover:opacity-90"
            >
              确认冲红重开
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
