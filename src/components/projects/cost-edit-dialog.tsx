"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import {
  BUDGET_CATEGORY_LABELS,
  type BudgetCategory,
  type BudgetLineDTO,
  type BudgetType,
  type CostEntryDTO,
  type EvmMetricsDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface CostEditDialogProps {
  projectId: string;
  entry: CostEntryDTO | null;
  budgetLines: BudgetLineDTO[];
  autoLaborCosting: boolean;
  onClose: () => void;
  onSaved: (cost: CostEntryDTO, evm: EvmMetricsDTO | undefined) => void;
}

export function CostEditDialog({
  projectId,
  entry,
  budgetLines,
  autoLaborCosting,
  onClose,
  onSaved,
}: CostEditDialogProps) {
  const [title, setTitle] = React.useState("");
  const [budgetId, setBudgetId] = React.useState("");
  const [type, setType] = React.useState<BudgetType>("OPEX");
  const [category, setCategory] = React.useState<BudgetCategory>("VENDOR");
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState("");
  const [vendor, setVendor] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const laborConflict = Boolean(entry && autoLaborCosting && entry.category === "LABOR");

  React.useEffect(() => {
    if (!entry) return;
    setTitle(entry.title);
    setBudgetId(entry.budgetLineId ?? "");
    setType(entry.type);
    setCategory(autoLaborCosting && entry.category === "LABOR" ? "VENDOR" : entry.category);
    setAmount(String(entry.amount));
    setDate(entry.incurredDate.slice(0, 10));
    setVendor(entry.vendor ?? "");
    setNotes(entry.notes ?? "");
    setError(null);
  }, [entry, autoLaborCosting]);

  const amountNum = Number(amount);
  const amountInvalid = !(amountNum > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entry || amountInvalid) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/finance/costs/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          budgetLineId: budgetId || null,
          title: title.trim(),
          type,
          category,
          amount: amountNum,
          incurredDate: date,
          vendor: vendor.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // 403: financial period closed; 409: autoLaborCosting conflict; 400: validation
        const msg =
          data.error ??
          (res.status === 403
            ? "该费用所在财务期间已关账，禁止修改"
            : res.status === 409
              ? "与工时自动核算人力成本冲突"
              : "更新费用失败");
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success("费用已更新，EVM 指标已实时重算");
      onSaved(data.cost as CostEntryDTO, data.evm as EvmMetricsDTO | undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={entry !== null} onClose={onClose} title="编辑费用记录">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="flex items-start gap-1.5 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        {laborConflict ? (
          <div className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-[11px] text-[var(--status-warning)]">
            该记录原为「人力成本」，项目已开启工时自动核算，请改选其他类别后保存。
          </div>
        ) : null}
        <div className="space-y-1.5">
          <label className="text-xs font-medium">费用摘要</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">关联预算科目（可选）</label>
            <Select value={budgetId} onChange={(e) => setBudgetId(e.target.value)}>
              <option value="">不关联</option>
              {budgetLines.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">发生日期</label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">性质</label>
            <Select value={type} onChange={(e) => setType(e.target.value as BudgetType)}>
              <option value="CAPEX">CAPEX</option>
              <option value="OPEX">OPEX</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">类别</label>
            <Select value={category} onChange={(e) => setCategory(e.target.value as BudgetCategory)}>
              {(Object.keys(BUDGET_CATEGORY_LABELS) as BudgetCategory[])
                .filter((c) => !(autoLaborCosting && c === "LABOR"))
                .map((c) => (
                  <option key={c} value={c}>
                    {BUDGET_CATEGORY_LABELS[c]}
                  </option>
                ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">金额 (¥)</label>
            <Input
              type="number"
              min={0.01}
              step={0.01}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="tabular-nums"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">供应商（可选）</label>
          <Input value={vendor} onChange={(e) => setVendor(e.target.value)} maxLength={120} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">备注（可选）</label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" disabled={saving || amountInvalid || !title.trim()}>
            {saving ? "保存中…" : "保存修改"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
