"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import {
  BUDGET_CATEGORY_LABELS, BUDGET_TYPE_LABELS, CHANGE_APPROVAL_STATUS_LABELS,
  type BudgetCategory, type BudgetLineDTO, type BudgetType, type ChangeApprovalStatus,
  type EvmMetricsDTO, type RaidItemDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/components/projects/finance-evm-cards";
import { buildBudgetSubmitPayload } from "@/lib/finance-ui-helpers";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium">{label}</label>
      {children}
    </div>
  );
}

interface BudgetDialogProps {
  open: boolean;
  projectId: string;
  editingBudget: BudgetLineDTO | null;
  changeRaidItems: RaidItemDTO[];
  isEnterprise: boolean;
  onClose: () => void;
  onError: (message: string) => void;
  onSaved: (message: string, capWarnings: string[]) => Promise<void> | void;
}

export function BudgetDialog({
  open, projectId, editingBudget, changeRaidItems, isEnterprise, onClose, onError, onSaved,
}: BudgetDialogProps) {
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<BudgetType>("OPEX");
  const [category, setCategory] = React.useState<BudgetCategory>("LABOR");
  const [amount, setAmount] = React.useState("100000");
  const [changeRaidId, setChangeRaidId] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [capWarningsPending, setCapWarningsPending] = React.useState<string[]>([]);
  const [capOverrideReason, setCapOverrideReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(editingBudget?.name ?? "");
    setType(editingBudget?.type ?? "OPEX");
    setCategory(editingBudget?.category ?? "LABOR");
    setAmount(editingBudget ? String(editingBudget.plannedAmount) : "100000");
    setChangeRaidId(editingBudget?.changeRaidItemId ?? "");
    setNotes(editingBudget?.notes ?? "");
    setCapWarningsPending([]);
    setCapOverrideReason("");
    setSaving(false);
  }, [open, editingBudget]);

  const changeOptions = changeRaidItems.filter((r) => r.type === "CHANGE");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editingBudget
        ? `/api/v1/projects/${projectId}/finance/budgets/${editingBudget.id}`
        : `/api/v1/projects/${projectId}/finance/budgets`;
      const res = await fetch(url, {
        method: editingBudget ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBudgetSubmitPayload({
          name, type, category, plannedAmount: Number(amount), changeRaidId, notes,
          budgetCapOverrideReason: capOverrideReason, editingBudget,
        })),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
          setCapWarningsPending(Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : []);
          return;
        }
        onError(data.error ?? "保存预算科目失败");
        return;
      }
      const warnings = Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : [];
      await onSaved(editingBudget ? "预算科目已更新" : "已新增预算科目", warnings);
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title={editingBudget ? "编辑预算科目" : "新增预算科目"}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="科目名称">
          <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="例如：云服务器与带宽采购" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="支出性质">
            <Select value={type} onChange={(e) => setType(e.target.value as BudgetType)}>
              {(Object.keys(BUDGET_TYPE_LABELS) as BudgetType[]).map((t) => <option key={t} value={t}>{BUDGET_TYPE_LABELS[t]}</option>)}
            </Select>
          </Field>
          <Field label="费用类别">
            <Select value={category} onChange={(e) => setCategory(e.target.value as BudgetCategory)}>
              {(Object.keys(BUDGET_CATEGORY_LABELS) as BudgetCategory[]).map((c) => <option key={c} value={c}>{BUDGET_CATEGORY_LABELS[c]}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="计划预算金额 (CNY)">
          <Input type="number" min={0} step={100} value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        {changeOptions.length > 0 ? (
          <div className="space-y-1.5">
            <label className="text-xs font-medium">关联变更单（CHANGE RAID，推荐）</label>
            <Select value={changeRaidId} onChange={(e) => setChangeRaidId(e.target.value)}>
              <option value="">不关联变更单</option>
              {changeOptions.map((item) => {
                const status = (item.changeApprovalStatus ?? "DRAFT") as ChangeApprovalStatus;
                const approved = status === "APPROVED" || status === "IMPLEMENTED";
                const blocked = isEnterprise && !approved && editingBudget?.changeRaidItemId !== item.id;
                return (
                  <option key={item.id} value={item.id} disabled={blocked}>
                    {item.code} · {item.title} [{CHANGE_APPROVAL_STATUS_LABELS[status] ?? status}]
                    {isEnterprise && !approved ? " · 需 PMO 批准后方可关联" : ""}
                  </option>
                );
              })}
            </Select>
            {isEnterprise ? (
              <p className="text-[11px] text-[var(--muted-foreground)]">
                仅已批准（APPROVED）或已实施（IMPLEMENTED）的变更单可关联；历史已绑定的未批变更单保留可选项。
              </p>
            ) : null}
          </div>
        ) : null}
        <Field label="备注（可选）"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {capWarningsPending.length > 0 ? (
          <div className="space-y-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>触发预算帽超限预警，需填写特批理由后二次确认</span>
            </div>
            <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
              {capWarningsPending.map((w, idx) => <li key={idx}>{w}</li>)}
            </ul>
            <Textarea value={capOverrideReason} onChange={(e) => setCapOverrideReason(e.target.value)} placeholder="必填：说明本次超预算帽的特批依据（将写入审计日志）" required />
          </div>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving || (capWarningsPending.length > 0 && !capOverrideReason.trim())}>
            {saving ? "保存中…" : capWarningsPending.length > 0 ? "确认超帽特批保存" : "保存"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

interface CostDialogProps {
  open: boolean;
  projectId: string;
  budgetLines: BudgetLineDTO[];
  autoLaborCosting: boolean;
  onClose: () => void;
  onError: (message: string) => void;
  onSaved: (message: string) => Promise<void> | void;
}

export function CostDialog({
  open, projectId, budgetLines, autoLaborCosting, onClose, onError, onSaved,
}: CostDialogProps) {
  const [title, setTitle] = React.useState("");
  const [budgetId, setBudgetId] = React.useState("");
  const [type, setType] = React.useState<BudgetType>("OPEX");
  const [category, setCategory] = React.useState<BudgetCategory>("VENDOR");
  const [amount, setAmount] = React.useState("25000");
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [vendor, setVendor] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setTitle(""); setBudgetId(""); setType("OPEX"); setCategory("VENDOR"); setAmount("25000");
    setDate(new Date().toISOString().slice(0, 10)); setVendor(""); setNotes(""); setSaving(false);
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/finance/costs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title, budgetLineId: budgetId || null, type, category, amount: Number(amount),
          incurredDate: date, vendor: vendor || null, notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) { onError(data.error ?? "录入费用失败"); return; }
      await onSaved("费用已入账，EVM 指标已实时重算");
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title="录入实际费用">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="费用摘要">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="例如：压测集群月度账单" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="关联预算科目（可选）">
            <Select value={budgetId} onChange={(e) => setBudgetId(e.target.value)}>
              <option value="">不关联</option>
              {budgetLines.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label="发生日期">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="性质">
            <Select value={type} onChange={(e) => setType(e.target.value as BudgetType)}>
              <option value="CAPEX">CAPEX</option>
              <option value="OPEX">OPEX</option>
            </Select>
          </Field>
          <Field label="类别">
            <Select value={category} onChange={(e) => setCategory(e.target.value as BudgetCategory)}>
              {(Object.keys(BUDGET_CATEGORY_LABELS) as BudgetCategory[])
                .filter((c) => !(autoLaborCosting && c === "LABOR"))
                .map((c) => <option key={c} value={c}>{BUDGET_CATEGORY_LABELS[c]}</option>)}
            </Select>
          </Field>
          <Field label="金额 (¥)">
            <Input type="number" min={0.01} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Field>
        </div>
        {autoLaborCosting ? (
          <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-2 text-[11px] text-[var(--status-success)]">
            当前项目已开启工时自动核算人力成本，已屏蔽手工「人力成本 (LABOR)」入账以防双计；外包费用请选择「外包/供应商」。
          </div>
        ) : null}
        <Field label="供应商（可选）"><Input value={vendor} onChange={(e) => setVendor(e.target.value)} /></Field>
        <Field label="备注（可选）"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving}>{saving ? "保存中…" : "确认入账"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

interface SnapshotDialogProps {
  open: boolean;
  projectId: string;
  evm: EvmMetricsDTO;
  onClose: () => void;
  onError: (message: string) => void;
  onSaved: (message: string) => Promise<void> | void;
}

export function SnapshotDialog({
  open, projectId, evm, onClose, onError, onSaved,
}: SnapshotDialogProps) {
  const [label, setLabel] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setLabel(`快照 ${new Date().toISOString().slice(5, 10)}`);
    setNotes("");
    setSaving(false);
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/finance/evm-snapshots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, notes: notes || null }),
      });
      const data = await res.json();
      if (!res.ok) { onError(data.error ?? "固化快照失败"); return; }
      await onSaved("已固化当前 EVM 快照");
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title="固化当前 EVM 快照">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="快照标签">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} required placeholder="例如：W52 周快照" />
        </Field>
        <div className="rounded-lg bg-[var(--muted)] p-3 text-xs tabular-nums text-[var(--foreground)]">
          将保存当前指标：BAC {formatMoney(evm.bac)} · PV {formatMoney(evm.pv)} · EV {formatMoney(evm.ev)} · AC {formatMoney(evm.ac)} · CPI {evm.cpi.toFixed(2)} · SPI {evm.spi.toFixed(2)}
        </div>
        <Field label="说明（可选）"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving}>{saving ? "保存中…" : "保存快照"}</Button>
        </div>
      </form>
    </Dialog>
  );
}