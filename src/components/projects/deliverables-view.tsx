"use client";

import * as React from "react";
import { formatUtcDateKey } from "@/lib/date-key";
import { CheckCircle2, ExternalLink, FileCheck2, Plus, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  DELIVERABLE_STATUS_LABELS,
  DELIVERABLE_STATUS_STYLES,
  type DeliverableDTO,
  type DeliverableStatus,
  type MemberDTO,
  type WbsTaskDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface DeliverablesViewProps {
  projectId: string;
  deliverables: DeliverableDTO[];
  tasks: WbsTaskDTO[];
  members: MemberDTO[];
  currentUserId: string;
  canEdit: boolean;
  canApprove: boolean;
  onDeliverablesChange: (items: DeliverableDTO[]) => void;
}

export function DeliverablesView({
  projectId,
  deliverables,
  tasks,
  members,
  currentUserId,
  canEdit,
  canApprove,
  onDeliverablesChange,
}: DeliverablesViewProps) {
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("架构文档");
  const [version, setVersion] = React.useState("v1.0");
  const [taskId, setTaskId] = React.useState("");
  const [ownerId, setOwnerId] = React.useState(currentUserId);
  const [dueDate, setDueDate] = React.useState("");
  const [artifactUrl, setArtifactUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!feedback) return;
    toast.error(feedback);
    setFeedback(null);
  }, [feedback]);

  const approvedCount = deliverables.filter((d) => d.status === "APPROVED").length;
  const submittedCount = deliverables.filter((d) => d.status === "SUBMITTED").length;
  const activeCount = deliverables.filter((d) => d.status === "IN_PROGRESS").length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/deliverables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          category: category.trim() || "文档",
          version: version.trim() || "v1.0",
          taskId: taskId || null,
          ownerId: ownerId || null,
          dueDate: dueDate ? `${dueDate}T00:00:00.000Z` : null,
          artifactUrl: artifactUrl.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error ?? "创建交付物失败");
        return;
      }
      onDeliverablesChange([data.deliverable as DeliverableDTO, ...deliverables]);
      setCreateOpen(false);
      setName("");
      setTaskId("");
      setDueDate("");
      setArtifactUrl("");
      setNotes("");
    } finally {
      setSaving(false);
    }
  };

  const handleStatus = async (id: string, status: DeliverableStatus) => {
    setFeedback(null);
    const res = await fetch(`/api/v1/projects/${projectId}/deliverables/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error ?? "状态更新失败");
      return;
    }
    const updated = data.deliverable as DeliverableDTO;
    onDeliverablesChange(deliverables.map((d) => (d.id === id ? updated : d)));
  };

  const handleDelete = async (item: DeliverableDTO) => {
    if (!window.confirm(`确定删除交付物「${item.name}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${projectId}/deliverables/${item.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onDeliverablesChange(deliverables.filter((d) => d.id !== item.id));
    } else {
      const data = await res.json();
      setFeedback(data.error ?? "删除失败");
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">总交付物</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--foreground)]">{deliverables.length}</p>
            </div>
            <FileCheck2 className="h-5 w-5 text-[var(--primary)]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-foreground)]">已批准</p>
            <p className="mt-0.5 text-xl font-bold text-[var(--status-success)]">{approvedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-foreground)]">待评审</p>
            <p className="mt-0.5 text-xl font-bold text-[var(--status-warning)]">{submittedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-foreground)]">编制中</p>
            <p className="mt-0.5 text-xl font-bold text-[var(--status-info)]">{activeCount}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--muted-foreground)]">
          将关键交付物关联至 WBS 节点，支持提交评审与项目经理审批闭环
        </p>
        {canEdit ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            新增交付物
          </Button>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        {deliverables.length === 0 ? (
          <EmptyState
            compact
            title="暂无交付物清单"
            description="点击右上角「新增交付物」建立验收基线。"
          />
        ) : (
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-3 font-medium">交付物名称</th>
                <th className="w-24 px-3 py-3 font-medium">分类 / 版本</th>
                <th className="w-40 px-3 py-3 font-medium">关联 WBS</th>
                <th className="w-24 px-3 py-3 font-medium">负责人</th>
                <th className="w-24 px-3 py-3 font-medium">计划日期</th>
                <th className="w-24 px-3 py-3 font-medium">状态</th>
                <th className="w-40 px-4 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {deliverables.map((item) => (
                <tr key={item.id} className="hover:bg-[var(--muted)]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                      <span>{item.name}</span>
                      {item.artifactUrl ? (
                        <a
                          href={item.artifactUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[var(--primary)] hover:opacity-80"
                          title="打开附件链接"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </div>
                    {item.notes ? (
                      <div className="mt-0.5 line-clamp-1 text-xs text-[var(--muted-foreground)]">
                        {item.notes}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--muted-foreground)]">
                    <div>{item.category}</div>
                    <div className="font-mono text-[11px]">{item.version}</div>
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--muted-foreground)]">
                    {item.task ? `${item.task.wbsCode} · ${item.task.title}` : "未关联"}
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--muted-foreground)]">
                    {item.owner?.name.split("·")[0]?.trim() ?? "—"}
                  </td>
                  <td className="px-3 py-3 text-xs tabular-nums text-[var(--muted-foreground)]">
                    {item.dueDate ? formatUtcDateKey(item.dueDate) : "—"}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        DELIVERABLE_STATUS_STYLES[item.status]
                      )}
                    >
                      {DELIVERABLE_STATUS_LABELS[item.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {canEdit &&
                      (item.status === "NOT_STARTED" ||
                        item.status === "IN_PROGRESS" ||
                        item.status === "REJECTED") ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => handleStatus(item.id, "SUBMITTED")}
                        >
                          提交评审
                        </Button>
                      ) : null}
                      {canApprove && item.status === "SUBMITTED" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStatus(item.id, "APPROVED")}
                            title="批准交付物"
                            className="rounded-md p-1 text-[var(--status-success)] hover:bg-[var(--status-success-bg)]"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatus(item.id, "REJECTED")}
                            title="驳回"
                            className="rounded-md p-1 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </>
                      ) : null}
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          title="删除"
                          className="rounded-md p-1 text-[var(--subtle-foreground)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新增交付物"
        description="登记项目阶段验收所需的文档、代码包或测试报告"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">交付物名称</label>
            <Input
              placeholder="例如：系统上线验收报告"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">分类</label>
              <Input value={category} onChange={(e) => setCategory(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">版本号</label>
              <Input value={version} onChange={(e) => setVersion(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">关联 WBS 节点（可选）</label>
            <Select value={taskId} onChange={(e) => setTaskId(e.target.value)}>
              <option value="">不关联具体任务</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.wbsCode} · {t.title}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">负责人</label>
              <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">未指派</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">计划交付日期</label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">外部文档链接（可选）</label>
            <Input
              type="url"
              placeholder="https://..."
              value={artifactUrl}
              onChange={(e) => setArtifactUrl(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">备注</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "保存中…" : "确认创建"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
