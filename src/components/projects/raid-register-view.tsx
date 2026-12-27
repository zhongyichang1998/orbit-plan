"use client";

import * as React from "react";
import { format } from "date-fns";
import { AlertTriangle, CheckCircle2, GitBranch, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  IMPACT_LABELS,
  IMPACT_STYLES,
  RAID_STATUS_LABELS,
  RAID_STATUS_STYLES,
  RAID_TYPE_LABELS,
  RAID_TYPE_STYLES,
  type ImpactLevel,
  type MemberDTO,
  type RaidItemDTO,
  type RaidStatus,
  type RaidType,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface RaidRegisterViewProps {
  projectId: string;
  items: RaidItemDTO[];
  members: MemberDTO[];
  currentUserId: string;
  canEdit: boolean;
  canDeleteAny: boolean;
  onItemsChange: (items: RaidItemDTO[]) => void;
}

export function RaidRegisterView({
  projectId,
  items,
  members,
  currentUserId,
  canEdit,
  canDeleteAny,
  onItemsChange,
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

  // Create form state
  const [newType, setNewType] = React.useState<RaidType>("RISK");
  const [newTitle, setNewTitle] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newSeverity, setNewSeverity] = React.useState<ImpactLevel>("MEDIUM");
  const [newProbability, setNewProbability] = React.useState<string>("MEDIUM");
  const [newPlan, setNewPlan] = React.useState("");
  const [newOwnerId, setNewOwnerId] = React.useState(currentUserId);
  const [newDue, setNewDue] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const openRiskCount = items.filter(
    (i) => i.type === "RISK" && i.status !== "CLOSED" && i.status !== "RESOLVED"
  ).length;
  const openIssueCount = items.filter(
    (i) => i.type === "ISSUE" && i.status !== "CLOSED" && i.status !== "RESOLVED"
  ).length;
  const changeCount = items.filter((i) => i.type === "CHANGE").length;
  const decisionCount = items.filter((i) => i.type === "DECISION").length;

  const filtered = items.filter((i) => {
    if (typeFilter !== "ALL" && i.type !== typeFilter) return false;
    if (statusFilter !== "ALL" && i.status !== statusFilter) return false;
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/raid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: newType,
          title: newTitle.trim(),
          description: newDesc.trim() || null,
          severity: newSeverity,
          probability: newType === "RISK" ? (newProbability as ImpactLevel) : null,
          mitigationPlan: newPlan.trim() || null,
          ownerId: newOwnerId || null,
          dueDate: newDue ? `${newDue}T00:00:00.000Z` : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error ?? "新增 RAID 记录失败");
        return;
      }
      onItemsChange([data.item as RaidItemDTO, ...items]);
      setCreateOpen(false);
      setNewTitle("");
      setNewDesc("");
      setNewPlan("");
      setNewDue("");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/raid/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editing.title.trim(),
          description: editing.description || null,
          status: editing.status,
          severity: editing.severity,
          probability: editing.type === "RISK" ? editing.probability : null,
          mitigationPlan: editing.mitigationPlan || null,
          ownerId: editing.ownerId || null,
          dueDate: editing.dueDate
            ? `${format(new Date(editing.dueDate), "yyyy-MM-dd")}T00:00:00.000Z`
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error ?? "更新记录失败");
        return;
      }
      const updated = data.item as RaidItemDTO;
      onItemsChange(items.map((i) => (i.id === updated.id ? updated : i)));
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: RaidItemDTO) => {
    if (!window.confirm(`确定删除 ${item.code}「${item.title}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${projectId}/raid/${item.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onItemsChange(items.filter((i) => i.id !== item.id));
      if (editing?.id === item.id) setEditing(null);
    } else {
      const data = await res.json();
      setFeedback(data.error ?? "删除失败");
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary Counters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">开放风险</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--status-danger)]">{openRiskCount}</p>
            </div>
            <AlertTriangle className="h-5 w-5 text-[var(--status-danger)]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">待解问题</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--status-warning)]">{openIssueCount}</p>
            </div>
            <ShieldAlert className="h-5 w-5 text-[var(--status-warning)]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">变更请求</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--status-violet)]">{changeCount}</p>
            </div>
            <GitBranch className="h-5 w-5 text-[var(--status-violet)]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">已记录决策</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--primary)]">{decisionCount}</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-[var(--primary)]" />
          </CardContent>
        </Card>
      </div>

      {/* Filters & Action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="筛选类型"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 w-32 text-xs"
          >
            <option value="ALL">全部类型</option>
            {(Object.keys(RAID_TYPE_LABELS) as RaidType[]).map((t) => (
              <option key={t} value={t}>
                {RAID_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="筛选状态"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 w-32 text-xs"
          >
            <option value="ALL">全部状态</option>
            {(Object.keys(RAID_STATUS_LABELS) as RaidStatus[]).map((s) => (
              <option key={s} value={s}>
                {RAID_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </div>

        {canEdit ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            新建 RAID 记录
          </Button>
        ) : null}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        {filtered.length === 0 ? (
          <EmptyState
            compact
            title="暂无符合条件的 RAID 台账记录"
            description="可调整筛选条件或点击右上角登记风险、假设、问题与依赖。"
          />
        ) : (
          <table className="w-full min-w-[820px] text-left text-sm">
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
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => setEditing(item)}
                  className="cursor-pointer transition-colors hover:bg-[var(--muted)]"
                >
                  <td className="px-4 py-3 font-mono text-xs text-[var(--muted-foreground)]">
                    {item.code}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        RAID_TYPE_STYLES[item.type]
                      )}
                    >
                      {RAID_TYPE_LABELS[item.type]}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-[var(--foreground)]">{item.title}</div>
                    {item.mitigationPlan ? (
                      <div className="mt-0.5 line-clamp-1 text-xs text-[var(--muted-foreground)]">
                        应对：{item.mitigationPlan}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        IMPACT_STYLES[item.severity]
                      )}
                    >
                      {IMPACT_LABELS[item.severity]}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        RAID_STATUS_STYLES[item.status]
                      )}
                    >
                      {RAID_STATUS_LABELS[item.status]}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--muted-foreground)]">
                    {item.owner?.name.split("·")[0]?.trim() ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-right text-xs tabular-nums text-[var(--muted-foreground)]">
                    {item.dueDate ? format(new Date(item.dueDate), "yyyy-MM-dd") : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建 RAID 台账记录"
        description="系统将按类型自动分配唯一编号（RSK/ASM/ISS/DEC/CHG）"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">类型</label>
              <Select value={newType} onChange={(e) => setNewType(e.target.value as RaidType)}>
                {(Object.keys(RAID_TYPE_LABELS) as RaidType[]).map((t) => (
                  <option key={t} value={t}>
                    {RAID_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">严重程度</label>
              <Select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value as ImpactLevel)}
              >
                {(Object.keys(IMPACT_LABELS) as ImpactLevel[]).map((l) => (
                  <option key={l} value={l}>
                    {IMPACT_LABELS[l]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">标题</label>
            <Input
              placeholder="简明描述风险、问题、变更或决策内容"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">详细说明</label>
            <Textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="补充背景、影响范围或触发条件"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">缓解 / 应对措施</label>
            <Textarea
              value={newPlan}
              onChange={(e) => setNewPlan(e.target.value)}
              placeholder="填写应对方案或升级路径"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            {newType === "RISK" ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium">发生概率</label>
                <Select
                  value={newProbability}
                  onChange={(e) => setNewProbability(e.target.value)}
                >
                  {(Object.keys(IMPACT_LABELS) as ImpactLevel[]).map((l) => (
                    <option key={l} value={l}>
                      {IMPACT_LABELS[l]}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div className={cn("space-y-1.5", newType !== "RISK" && "col-span-2")}>
              <label className="text-xs font-medium">负责人</label>
              <Select value={newOwnerId} onChange={(e) => setNewOwnerId(e.target.value)}>
                <option value="">未指派</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">目标日期</label>
              <Input type="date" value={newDue} onChange={(e) => setNewDue(e.target.value)} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "提交中…" : "确认创建"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Edit Drawer */}
      <Drawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `${editing.code} · ${RAID_TYPE_LABELS[editing.type]}` : ""}
        subtitle="跟踪处理状态、严重度与应对措施"
      >
        {editing ? (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">标题</label>
              <Input
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                disabled={!canEdit}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">状态</label>
                <Select
                  value={editing.status}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as RaidStatus })
                  }
                  disabled={!canEdit}
                >
                  {(Object.keys(RAID_STATUS_LABELS) as RaidStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {RAID_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">严重程度</label>
                <Select
                  value={editing.severity}
                  onChange={(e) =>
                    setEditing({ ...editing, severity: e.target.value as ImpactLevel })
                  }
                  disabled={!canEdit}
                >
                  {(Object.keys(IMPACT_LABELS) as ImpactLevel[]).map((l) => (
                    <option key={l} value={l}>
                      {IMPACT_LABELS[l]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">详细说明</label>
              <Textarea
                value={editing.description ?? ""}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                disabled={!canEdit}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">缓解 / 应对措施</label>
              <Textarea
                value={editing.mitigationPlan ?? ""}
                onChange={(e) => setEditing({ ...editing, mitigationPlan: e.target.value })}
                disabled={!canEdit}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">负责人</label>
                <Select
                  value={editing.ownerId ?? ""}
                  onChange={(e) => setEditing({ ...editing, ownerId: e.target.value || null })}
                  disabled={!canEdit}
                >
                  <option value="">未指派</option>
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.user.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">目标日期</label>
                <Input
                  type="date"
                  value={editing.dueDate ? format(new Date(editing.dueDate), "yyyy-MM-dd") : ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      dueDate: e.target.value ? `${e.target.value}T00:00:00.000Z` : null,
                    })
                  }
                  disabled={!canEdit}
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border)] pt-4">
              {canDeleteAny || editing.ownerId === currentUserId ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                  onClick={() => handleDelete(editing)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除
                </Button>
              ) : (
                <span />
              )}
              {canEdit ? (
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                    取消
                  </Button>
                  <Button type="submit" size="sm" disabled={saving}>
                    {saving ? "保存中…" : "保存"}
                  </Button>
                </div>
              ) : null}
            </div>
          </form>
        ) : null}
      </Drawer>
    </div>
  );
}
