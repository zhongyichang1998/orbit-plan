"use client";

import * as React from "react";
import { format } from "date-fns";
import type { MemberDTO, Priority, TaskType, WbsTaskDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface TaskCreateDialogProps {
  open: boolean;
  projectId: string;
  tasks: WbsTaskDTO[];
  members: MemberDTO[];
  currentUserId: string;
  createParentId: string;
  onClose: () => void;
  onApplyServerTaskResult: (data: { tasks?: WbsTaskDTO[]; projectProgress?: number }) => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

export function TaskCreateDialog({
  open, projectId, tasks, members, currentUserId, createParentId, onClose, onApplyServerTaskResult, onFeedback,
}: TaskCreateDialogProps) {
  const [newParentId, setNewParentId] = React.useState("");
  const [newTitle, setNewTitle] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newType, setNewType] = React.useState<TaskType>("TASK");
  const [newPriority, setNewPriority] = React.useState<Priority>("MEDIUM");
  const [newAssigneeId, setNewAssigneeId] = React.useState(currentUserId);
  const [newStart, setNewStart] = React.useState(() => format(new Date(), "yyyy-MM-dd"));
  const [newEnd, setNewEnd] = React.useState(() => format(new Date(Date.now() + 86400000 * 5), "yyyy-MM-dd"));
  const [newHours, setNewHours] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setNewParentId(createParentId);
    setNewTitle(""); setNewDesc("");
    setNewType(createParentId ? "TASK" : "PHASE");
    setNewPriority("MEDIUM"); setNewAssigneeId(currentUserId);
    setNewStart(format(new Date(), "yyyy-MM-dd"));
    setNewEnd(format(new Date(Date.now() + 86400000 * 5), "yyyy-MM-dd"));
    setNewHours("");
    setCreating(false);
  }, [open, createParentId, currentUserId]);

  const parentOptions = tasks.filter((t) => t.type !== "MILESTONE");

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    onFeedback(null);
    try {
      const rawHours = newHours.trim();
      const parsedHours = rawHours === "" ? null : Number.parseFloat(rawHours);
      const estimatedHours = parsedHours !== null && Number.isFinite(parsedHours) && parsedHours >= 0 ? parsedHours : null;
      const res = await fetch(`/api/v1/projects/${projectId}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: newParentId || null,
          title: newTitle.trim(),
          description: newDesc.trim() || null,
          type: newType,
          priority: newPriority,
          assigneeId: newAssigneeId || null,
          startDate: newStart ? `${newStart}T00:00:00.000Z` : null,
          endDate: newType === "MILESTONE"
            ? (newStart ? `${newStart}T00:00:00.000Z` : null)
            : (newEnd ? `${newEnd}T00:00:00.000Z` : null),
          estimatedHours,
        }),
      });
      const data = await res.json();
      if (!res.ok) { onFeedback({ type: "err", text: data.error ?? "创建任务失败" }); return; }
      onApplyServerTaskResult(data);
      onClose();
    } finally { setCreating(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title={newParentId ? "新增子任务" : "新建 WBS 节点"} description="保存后系统会自动重排 WBS 编号并汇总父级进度与工期">
      <form onSubmit={handleCreateTask} className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--foreground)]">名称</label>
          <Input placeholder="例如：完成接口联调与回归测试" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">节点类型</label>
            <Select value={newType} onChange={(e) => setNewType(e.target.value as TaskType)}>
              <option value="PHASE">阶段（PHASE）</option>
              <option value="TASK">任务（TASK）</option>
              <option value="MILESTONE">里程碑（MILESTONE）</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">父级节点</label>
            <Select value={newParentId} onChange={(e) => setNewParentId(e.target.value)}>
              <option value="">（根级节点）</option>
              {parentOptions.map((t) => <option key={t.id} value={t.id}>{t.wbsCode} · {t.title}</option>)}
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">优先级</label>
            <Select value={newPriority} onChange={(e) => setNewPriority(e.target.value as Priority)}>
              <option value="URGENT">紧急</option>
              <option value="HIGH">高</option>
              <option value="MEDIUM">中</option>
              <option value="LOW">低</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">负责人</label>
            <Select value={newAssigneeId} onChange={(e) => setNewAssigneeId(e.target.value)}>
              <option value="">未指派</option>
              {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">预估工时</label>
            <Input type="number" min={0} step={0.5} value={newHours} onChange={(e) => setNewHours(e.target.value)} placeholder="留空表示待估算" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">{newType === "MILESTONE" ? "里程碑日期" : "计划开始"}</label>
            <Input type="date" value={newStart} onChange={(e) => setNewStart(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">计划结束</label>
            <Input type="date" value={newType === "MILESTONE" ? newStart : newEnd} disabled={newType === "MILESTONE"} onChange={(e) => setNewEnd(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--foreground)]">说明（可选）</label>
          <Textarea placeholder="补充任务目标与交付标准" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" disabled={creating}>{creating ? "创建中…" : "确认创建"}</Button>
        </div>
      </form>
    </Dialog>
  );
}