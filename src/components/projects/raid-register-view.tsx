"use client";

import * as React from "react";
import { formatUtcDateKey } from "@/lib/date-key";
import { AlertTriangle, CheckCircle2, GitBranch, Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
  CHANGE_APPROVAL_STATUS_LABELS, CHANGE_APPROVAL_STATUS_STYLES, IMPACT_LABELS, IMPACT_STYLES,
  RAID_STATUS_LABELS, RAID_STATUS_STYLES, RAID_TYPE_LABELS, RAID_TYPE_STYLES,
  type ChangeApprovalStatus, type MemberDTO, type RaidItemDTO, type RaidStatus, type RaidType,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { RaidCreateDialog, RaidEditDrawer } from "@/components/projects/raid-dialogs";

interface RaidRegisterViewProps {
  projectId: string;
  items: RaidItemDTO[];
  members: MemberDTO[];
  currentUserId: string;
  canEdit: boolean;
  canDeleteAny: boolean;
  canManagePortfolio?: boolean;
  isPersonal?: boolean;
  onItemsChange: (items: RaidItemDTO[]) => void;
}

function formatImpactDays(days?: number | null): string | null {
  if (days == null) return null;
  return `${days > 0 ? "+" : ""}${days} 天`;
}

function formatImpactBudget(amount?: number | null): string | null {
  if (amount == null) return null;
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

export function RaidRegisterView({
  projectId, items, members, currentUserId, canEdit, canDeleteAny,
  canManagePortfolio = false, isPersonal = false, onItemsChange,
}: RaidRegisterViewProps) {
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RaidItemDTO | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!feedback) return;
    toast.error(feedback);
    setFeedback(null);
  }, [feedback]);

  const openRiskCount = items.filter((i) => i.type === "RISK" && i.status !== "CLOSED" && i.status !== "RESOLVED").length;
  const openIssueCount = items.filter((i) => i.type === "ISSUE" && i.status !== "CLOSED" && i.status !== "RESOLVED").length;
  const changeCount = items.filter((i) => i.type === "CHANGE").length;
  const decisionCount = items.filter((i) => i.type === "DECISION").length;
  const filtered = items.filter((i) => {
    if (typeFilter !== "ALL" && i.type !== typeFilter) return false;
    if (statusFilter !== "ALL" && i.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs text-[var(--muted-foreground)]">开放风险</p><p className="mt-0.5 text-xl font-bold text-[var(--status-danger)]">{openRiskCount}</p></div><AlertTriangle className="h-5 w-5 text-[var(--status-danger)]" /></CardContent></Card>
        <Card><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs text-[var(--muted-foreground)]">待解问题</p><p className="mt-0.5 text-xl font-bold text-[var(--status-warning)]">{openIssueCount}</p></div><ShieldAlert className="h-5 w-5 text-[var(--status-warning)]" /></CardContent></Card>
        <Card><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs text-[var(--muted-foreground)]">变更请求</p><p className="mt-0.5 text-xl font-bold text-[var(--status-violet)]">{changeCount}</p></div><GitBranch className="h-5 w-5 text-[var(--status-violet)]" /></CardContent></Card>
        <Card><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs text-[var(--muted-foreground)]">已记录决策</p><p className="mt-0.5 text-xl font-bold text-[var(--primary)]">{decisionCount}</p></div><CheckCircle2 className="h-5 w-5 text-[var(--primary)]" /></CardContent></Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="筛选类型" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-9 w-32 text-xs">
            <option value="ALL">全部类型</option>
            {(Object.keys(RAID_TYPE_LABELS) as RaidType[]).map((t) => <option key={t} value={t}>{RAID_TYPE_LABELS[t]}</option>)}
          </Select>
          <Select aria-label="筛选状态" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 w-32 text-xs">
            <option value="ALL">全部状态</option>
            {(Object.keys(RAID_STATUS_LABELS) as RaidStatus[]).map((s) => <option key={s} value={s}>{RAID_STATUS_LABELS[s]}</option>)}
          </Select>
        </div>
        {canEdit ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />新建 RAID 记录
          </Button>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        {filtered.length === 0 ? (
          <EmptyState compact title="暂无符合条件的 RAID 台账记录" description="可调整筛选条件或点击右上角登记风险、假设、问题与依赖。" />
        ) : (
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="w-24 px-4 py-3 font-medium">编号</th>
                <th className="w-20 px-3 py-3 font-medium">类型</th>
                <th className="px-3 py-3 font-medium">标题与应对措施</th>
                <th className="w-20 px-3 py-3 font-medium">严重度</th>
                <th className="w-24 px-3 py-3 font-medium">状态</th>
                <th className="w-24 px-3 py-3 font-medium">负责人</th>
                <th className="w-28 px-4 py-3 text-right font-medium">目标日期</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((item) => {
                const approvalStatus = (item.changeApprovalStatus ?? "DRAFT") as ChangeApprovalStatus;
                const daysText = formatImpactDays(item.impactScheduleDays);
                const budgetText = formatImpactBudget(item.impactBudget);
                return (
                  <tr key={item.id} onClick={() => setEditing(item)} className="cursor-pointer transition-colors hover:bg-[var(--muted)]">
                    <td className="px-4 py-3 font-mono text-xs text-[var(--muted-foreground)]">{item.code}</td>
                    <td className="px-3 py-3">
                      <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", RAID_TYPE_STYLES[item.type])}>
                        {RAID_TYPE_LABELS[item.type]}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-[var(--foreground)]">{item.title}</div>
                      {item.type === "CHANGE" ? (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--muted-foreground)]">
                          <span className={cn("inline-flex rounded-full border px-1.5 py-0.5 font-medium", CHANGE_APPROVAL_STATUS_STYLES[approvalStatus])}>
                            {CHANGE_APPROVAL_STATUS_LABELS[approvalStatus]}
                          </span>
                          {daysText ? <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 tabular-nums">工期 {daysText}</span> : null}
                          {budgetText ? <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 tabular-nums">预算 {budgetText}</span> : null}
                        </div>
                      ) : null}
                      {item.mitigationPlan ? (
                        <div className="mt-0.5 line-clamp-1 text-xs text-[var(--muted-foreground)]">应对：{item.mitigationPlan}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", IMPACT_STYLES[item.severity])}>
                        {IMPACT_LABELS[item.severity]}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", RAID_STATUS_STYLES[item.status])}>
                        {RAID_STATUS_LABELS[item.status]}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--muted-foreground)]">{item.owner?.name.split("·")[0]?.trim() ?? "—"}</td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums text-[var(--muted-foreground)]">
                      {item.dueDate ? formatUtcDateKey(item.dueDate) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <RaidCreateDialog
        open={createOpen}
        projectId={projectId}
        items={items}
        members={members}
        currentUserId={currentUserId}
        onClose={() => setCreateOpen(false)}
        onItemsChange={onItemsChange}
        onError={(message) => setFeedback(message)}
      />
      <RaidEditDrawer
        projectId={projectId}
        item={editing}
        items={items}
        members={members}
        currentUserId={currentUserId}
        canEdit={canEdit}
        canDeleteAny={canDeleteAny}
        canManagePortfolio={canManagePortfolio}
        isPersonal={isPersonal}
        onClose={() => setEditing(null)}
        onItemsChange={onItemsChange}
        onEditingChange={setEditing}
        onError={(message) => setFeedback(message)}
      />
    </div>
  );
}