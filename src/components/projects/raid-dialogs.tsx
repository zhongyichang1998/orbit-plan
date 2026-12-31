"use client";

import * as React from "react";
import { format } from "date-fns";
import { formatUtcDateKey } from "@/lib/date-key";
import { Trash2 } from "lucide-react";
import {
  CHANGE_APPROVAL_STATUS_LABELS, CHANGE_APPROVAL_STATUS_STYLES,
  IMPACT_LABELS, RAID_STATUS_LABELS, RAID_TYPE_LABELS,
  type ChangeApprovalStatus, type ImpactLevel, type MemberDTO, type RaidItemDTO, type RaidStatus, type RaidType,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium">{label}</label>
      {children}
    </div>
  );
}
function parseNullableNumber(raw: string): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}
interface RaidCreateDialogProps {
  open: boolean; projectId: string; items: RaidItemDTO[]; members: MemberDTO[]; currentUserId: string;
  onClose: () => void; onItemsChange: (items: RaidItemDTO[]) => void; onError: (message: string) => void;
}
export function RaidCreateDialog({
  open, projectId, items, members, currentUserId, onClose, onItemsChange, onError,
}: RaidCreateDialogProps) {
  const [newType, setNewType] = React.useState<RaidType>("RISK");
  const [newTitle, setNewTitle] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newSeverity, setNewSeverity] = React.useState<ImpactLevel>("MEDIUM");
  const [newProbability, setNewProbability] = React.useState<string>("MEDIUM");
  const [newPlan, setNewPlan] = React.useState("");
  const [newOwnerId, setNewOwnerId] = React.useState(currentUserId);
  const [newDue, setNewDue] = React.useState("");
  const [newChangeStatus, setNewChangeStatus] = React.useState<"DRAFT" | "SUBMITTED">("DRAFT");
  const [newImpactDays, setNewImpactDays] = React.useState(""); const [newImpactBudget, setNewImpactBudget] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setNewType("RISK"); setNewTitle(""); setNewDesc(""); setNewSeverity("MEDIUM"); setNewProbability("MEDIUM");
    setNewPlan(""); setNewOwnerId(currentUserId); setNewDue(""); setNewChangeStatus("DRAFT");
    setNewImpactDays(""); setNewImpactBudget(""); setSaving(false);
  }, [open, currentUserId]);
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/raid`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: newType, title: newTitle.trim(), description: newDesc.trim() || null, severity: newSeverity,
          probability: newType === "RISK" ? (newProbability as ImpactLevel) : null,
          mitigationPlan: newPlan.trim() || null, ownerId: newOwnerId || null,
          dueDate: newDue ? `${newDue}T00:00:00.000Z` : null,
          ...(newType === "CHANGE" ? {
            changeApprovalStatus: newChangeStatus,
            impactScheduleDays: parseNullableNumber(newImpactDays),
            impactBudget: parseNullableNumber(newImpactBudget),
          } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) { onError(data.error ?? "新增 RAID 记录失败"); return; }
      onItemsChange([data.item as RaidItemDTO, ...items]);
      onClose();
    } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="新建 RAID 台账记录" description="系统将按类型自动分配唯一编号（RSK/ASM/ISS/DEC/CHG）">
      <form onSubmit={handleCreate} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="类型">
            <Select value={newType} onChange={(e) => setNewType(e.target.value as RaidType)}>
              {(Object.keys(RAID_TYPE_LABELS) as RaidType[]).map((t) => <option key={t} value={t}>{RAID_TYPE_LABELS[t]}</option>)}
            </Select>
          </Field>
          <Field label="严重程度">
            <Select value={newSeverity} onChange={(e) => setNewSeverity(e.target.value as ImpactLevel)}>
              {(Object.keys(IMPACT_LABELS) as ImpactLevel[]).map((l) => <option key={l} value={l}>{IMPACT_LABELS[l]}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="标题">
          <Input placeholder="简明描述风险、问题、变更或决策内容" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required />
        </Field>
        <Field label="详细说明">
          <Textarea value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="补充背景、影响范围或触发条件" />
        </Field>
        <Field label="缓解 / 应对措施">
          <Textarea value={newPlan} onChange={(e) => setNewPlan(e.target.value)} placeholder="填写应对方案或升级路径" />
        </Field>
        {newType === "CHANGE" ? (
          <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-3">
            <div className="text-xs font-semibold text-[var(--foreground)]">变更单审批与影响评估</div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="初始状态">
                <Select value={newChangeStatus} onChange={(e) => setNewChangeStatus(e.target.value as "DRAFT" | "SUBMITTED")}>
                  <option value="DRAFT">草稿（DRAFT）</option>
                  <option value="SUBMITTED">立即提交审批（SUBMITTED）</option>
                </Select>
              </Field>
              <Field label="工期影响（天）">
                <Input type="number" step={1} value={newImpactDays} onChange={(e) => setNewImpactDays(e.target.value)} placeholder="例如：5" />
              </Field>
              <Field label="预算影响（元）">
                <Input type="number" step={100} value={newImpactBudget} onChange={(e) => setNewImpactBudget(e.target.value)} placeholder="例如：50000" />
              </Field>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">新建仅支持草稿或已提交审批；批准/驳回、标记已实施需在编辑抽屉中按权限流转。</p>
          </div>
        ) : null}
        <div className="grid grid-cols-3 gap-3">
          {newType === "RISK" ? (
            <Field label="发生概率">
              <Select value={newProbability} onChange={(e) => setNewProbability(e.target.value)}>
                {(Object.keys(IMPACT_LABELS) as ImpactLevel[]).map((l) => <option key={l} value={l}>{IMPACT_LABELS[l]}</option>)}
              </Select>
            </Field>
          ) : null}
          <div className={cn("space-y-1.5", newType !== "RISK" && "col-span-2")}>
            <label className="text-xs font-medium">负责人</label>
            <Select value={newOwnerId} onChange={(e) => setNewOwnerId(e.target.value)}>
              <option value="">未指派</option>
              {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}
            </Select>
          </div>
          <Field label="目标日期"><Input type="date" value={newDue} onChange={(e) => setNewDue(e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving}>{saving ? "提交中…" : "确认创建"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
interface RaidEditDrawerProps {
  projectId: string; item: RaidItemDTO | null; items: RaidItemDTO[]; members: MemberDTO[]; currentUserId: string;
  canEdit: boolean; canDeleteAny: boolean; canManagePortfolio: boolean; isPersonal: boolean;
  onClose: () => void; onItemsChange: (items: RaidItemDTO[]) => void;
  onEditingChange: (item: RaidItemDTO | null) => void; onError: (message: string) => void;
}
export function RaidEditDrawer({
  projectId, item, items, members, currentUserId, canEdit, canDeleteAny, canManagePortfolio, isPersonal,
  onClose, onItemsChange, onEditingChange, onError,
}: RaidEditDrawerProps) {
  const [draft, setDraft] = React.useState<RaidItemDTO | null>(item);
  const [reviewNotesInput, setReviewNotesInput] = React.useState("");
  const [saving, setSaving] = React.useState(false); const [actionSaving, setActionSaving] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setDraft(item);
    setReviewNotesInput(item?.changeReviewNotes ?? "");
    setActionError(null);
  }, [item]);
  const isChange = draft?.type === "CHANGE";
  const approvalStatus = (draft?.changeApprovalStatus ?? "DRAFT") as ChangeApprovalStatus;
  const impactLocked = Boolean(
    draft && isChange && !isPersonal &&
    (approvalStatus === "APPROVED" || approvalStatus === "IMPLEMENTED") && !canManagePortfolio
  );
  const canReviewOutcome = isPersonal || canManagePortfolio;
  const applyUpdated = (updated: RaidItemDTO, keepOpen: boolean) => {
    onItemsChange(items.map((i) => (i.id === updated.id ? updated : i)));
    if (keepOpen) {
      onEditingChange(updated);
      setDraft(updated);
      setReviewNotesInput(updated.changeReviewNotes ?? "");
    } else onClose();
  };

  const handleTransition = async (next: ChangeApprovalStatus, includeNotes: boolean) => {
    if (!draft) return;
    const notes = reviewNotesInput.trim();
    if (next === "REJECTED" && !notes) {
      setActionError("驳回变更单必须填写审批意见");
      return;
    }
    setActionSaving(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/raid/${draft.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          changeApprovalStatus: next,
          ...(includeNotes ? { changeReviewNotes: notes || null } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setActionError(data.error ?? "变更审批状态流转失败"); return; }
      applyUpdated(data.item as RaidItemDTO, true);
    } finally { setActionSaving(false); }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: draft.title.trim(), description: draft.description || null, status: draft.status,
        severity: draft.severity, probability: draft.type === "RISK" ? draft.probability : null,
        mitigationPlan: draft.mitigationPlan || null, ownerId: draft.ownerId || null,
        dueDate: draft.dueDate ? `${formatUtcDateKey(draft.dueDate)}T00:00:00.000Z` : null,
      };
      if (isChange && !impactLocked) {
        payload.impactScheduleDays = draft.impactScheduleDays ?? null;
        payload.impactBudget = draft.impactBudget ?? null;
      }
      const notesChanged = reviewNotesInput.trim() !== (item?.changeReviewNotes ?? "").trim();
      if (isChange && notesChanged && canReviewOutcome) payload.changeReviewNotes = reviewNotesInput.trim() || null;
      const res = await fetch(`/api/v1/projects/${projectId}/raid/${draft.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { onError(data.error ?? "更新记录失败"); return; }
      applyUpdated(data.item as RaidItemDTO, false);
    } finally { setSaving(false); }
  };

  const handleDelete = async (target: RaidItemDTO) => {
    if (!window.confirm(`确定删除 ${target.code}「${target.title}」吗？`)) return;
    const res = await fetch(`/api/v1/projects/${projectId}/raid/${target.id}`, { method: "DELETE" });
    if (res.ok) { onItemsChange(items.filter((i) => i.id !== target.id)); onClose(); }
    else { const data = await res.json(); onError(data.error ?? "删除失败"); }
  };

  return (
    <Drawer open={Boolean(item)} onClose={onClose} title={item ? `${item.code} · ${RAID_TYPE_LABELS[item.type]}` : ""} subtitle="跟踪处理状态、严重度与应对措施">
      {draft ? (
        <form onSubmit={handleSaveEdit} className="space-y-4">
          {isChange ? (
            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--foreground)]">变更审批控制区</span>
                <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", CHANGE_APPROVAL_STATUS_STYLES[approvalStatus])}>
                  {CHANGE_APPROVAL_STATUS_LABELS[approvalStatus]}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--muted-foreground)]">
                <div>审批人：{draft.changeReviewedBy?.name ?? "—"}</div>
                <div>审批时间：{draft.changeReviewedAt ? format(new Date(draft.changeReviewedAt), "yyyy-MM-dd HH:mm") : "—"}</div>
              </div>
              {draft.changeReviewNotes ? (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-[11px] text-[var(--foreground)]">
                  既有审批意见：{draft.changeReviewNotes}
                </div>
              ) : null}
              {canReviewOutcome ? (
                <Field label={approvalStatus === "SUBMITTED" ? "审批意见（批准可选，驳回必填）" : "审批意见（仅 PMO 可主动修改）"}>
                  <Textarea value={reviewNotesInput} onChange={(e) => setReviewNotesInput(e.target.value)} placeholder="填写批准/驳回依据或补充意见" disabled={!canEdit} />
                </Field>
              ) : null}
              {actionError ? (
                <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-2 text-[11px] text-[var(--status-danger)]">{actionError}</div>
              ) : null}
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  {(approvalStatus === "DRAFT" || approvalStatus === "REJECTED") ? (
                    <Button type="button" size="sm" disabled={actionSaving} onClick={() => void handleTransition("SUBMITTED", false)}>提交 PMO 审批</Button>
                  ) : null}
                  {approvalStatus === "SUBMITTED" && canReviewOutcome ? (
                    <>
                      <Button type="button" size="sm" disabled={actionSaving} onClick={() => void handleTransition("APPROVED", true)}>批准变更</Button>
                      <Button type="button" size="sm" variant="destructive" disabled={actionSaving} onClick={() => void handleTransition("REJECTED", true)}>驳回变更</Button>
                    </>
                  ) : null}
                  {approvalStatus === "SUBMITTED" && !canReviewOutcome ? (
                    <span className="text-[11px] text-[var(--muted-foreground)]">待 PMO 及以上角色审批</span>
                  ) : null}
                  {approvalStatus === "APPROVED" ? (
                    <Button type="button" size="sm" disabled={actionSaving} onClick={() => void handleTransition("IMPLEMENTED", false)}>标记已实施</Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          <Field label="标题">
            <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} disabled={!canEdit} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="状态">
              <Select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as RaidStatus })} disabled={!canEdit}>
                {(Object.keys(RAID_STATUS_LABELS) as RaidStatus[]).map((s) => <option key={s} value={s}>{RAID_STATUS_LABELS[s]}</option>)}
              </Select>
            </Field>
            <Field label="严重程度">
              <Select value={draft.severity} onChange={(e) => setDraft({ ...draft, severity: e.target.value as ImpactLevel })} disabled={!canEdit}>
                {(Object.keys(IMPACT_LABELS) as ImpactLevel[]).map((l) => <option key={l} value={l}>{IMPACT_LABELS[l]}</option>)}
              </Select>
            </Field>
          </div>
          {isChange ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="工期影响（天）">
                <Input type="number" step={1} value={draft.impactScheduleDays ?? ""}
                  onChange={(e) => setDraft({ ...draft, impactScheduleDays: parseNullableNumber(e.target.value) })}
                  disabled={!canEdit || impactLocked} readOnly={impactLocked} />
              </Field>
              <Field label="预算影响（元）">
                <Input type="number" step={100} value={draft.impactBudget ?? ""}
                  onChange={(e) => setDraft({ ...draft, impactBudget: parseNullableNumber(e.target.value) })}
                  disabled={!canEdit || impactLocked} readOnly={impactLocked} />
              </Field>
              {impactLocked ? (
                <p className="col-span-2 text-[11px] text-[var(--status-warning)]">
                  已批准或已实施的变更单影响评估仅 PMO 及以上角色可修改，普通保存不会覆盖这两个字段。
                </p>
              ) : null}
            </div>
          ) : null}
          <Field label="详细说明">
            <Textarea value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="缓解 / 应对措施">
            <Textarea value={draft.mitigationPlan ?? ""} onChange={(e) => setDraft({ ...draft, mitigationPlan: e.target.value })} disabled={!canEdit} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="负责人">
              <Select value={draft.ownerId ?? ""} onChange={(e) => setDraft({ ...draft, ownerId: e.target.value || null })} disabled={!canEdit}>
                <option value="">未指派</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}
              </Select>
            </Field>
            <Field label="目标日期">
              <Input type="date" value={draft.dueDate ? formatUtcDateKey(draft.dueDate) : ""}
                onChange={(e) => setDraft({ ...draft, dueDate: e.target.value ? `${e.target.value}T00:00:00.000Z` : null })} disabled={!canEdit} />
            </Field>
          </div>
          <div className="flex items-center justify-between border-t border-[var(--border)] pt-4">
            {(canDeleteAny || draft.ownerId === currentUserId) ? (
              <Button type="button" variant="outline" size="sm" className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]" onClick={() => void handleDelete(draft)}>
                <Trash2 className="h-3.5 w-3.5" />删除
              </Button>
            ) : <span />}
            {canEdit ? (
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>取消</Button>
                <Button type="submit" size="sm" disabled={saving}>{saving ? "保存中…" : "保存"}</Button>
              </div>
            ) : null}
          </div>
        </form>
      ) : null}
    </Drawer>
  );
}
