"use client";

import * as React from "react";
import {
  PORTFOLIO_STATUS_LABELS,
  RAG_LABELS,
  type MemberDTO,
  type PortfolioDTO,
  type PortfolioStatus,
  type ProgramDTO,
  type RagStatus,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface PortfolioEntityDialogsProps {
  ptfModalOpen: boolean;
  editingPtf: PortfolioDTO | null;
  onClosePtfModal: () => void;
  prgModalOpen: boolean;
  editingPrg: ProgramDTO | null;
  onClosePrgModal: () => void;
  portfolios: PortfolioDTO[];
  members: MemberDTO[];
  currentUserId: string;
  onRefreshPpmLists: () => Promise<void>;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

export function PortfolioEntityDialogs({
  ptfModalOpen,
  editingPtf,
  onClosePtfModal,
  prgModalOpen,
  editingPrg,
  onClosePrgModal,
  portfolios,
  members,
  currentUserId,
  onRefreshPpmLists,
  onFeedback,
}: PortfolioEntityDialogsProps) {
  // Portfolio form state
  const [ptfCode, setPtfCode] = React.useState("");
  const [ptfName, setPtfName] = React.useState("");
  const [ptfTheme, setPtfTheme] = React.useState("");
  const [ptfYear, setPtfYear] = React.useState("2026");
  const [ptfCap, setPtfCap] = React.useState("2000000");
  const [ptfRag, setPtfRag] = React.useState<RagStatus>("GREEN");
  const [ptfRagOverrideReason, setPtfRagOverrideReason] = React.useState("");
  const [ptfStatus, setPtfStatus] = React.useState<PortfolioStatus>("ACTIVE");
  const [ptfOwnerId, setPtfOwnerId] = React.useState(currentUserId);
  const [ptfDesc, setPtfDesc] = React.useState("");
  const [savingPtf, setSavingPtf] = React.useState(false);

  // Program form state
  const [prgCode, setPrgCode] = React.useState("");
  const [prgName, setPrgName] = React.useState("");
  const [prgPortfolioId, setPrgPortfolioId] = React.useState("");
  const [prgCap, setPrgCap] = React.useState("1000000");
  const [prgRag, setPrgRag] = React.useState<RagStatus>("GREEN");
  const [prgRagOverrideReason, setPrgRagOverrideReason] = React.useState("");
  const [prgStatus, setPrgStatus] = React.useState<PortfolioStatus>("ACTIVE");
  const [prgManagerId, setPrgManagerId] = React.useState(currentUserId);
  const [prgDesc, setPrgDesc] = React.useState("");
  const [savingPrg, setSavingPrg] = React.useState(false);

  React.useEffect(() => {
    if (!ptfModalOpen) return;
    setPtfCode(editingPtf?.code ?? "");
    setPtfName(editingPtf?.name ?? "");
    setPtfTheme(editingPtf?.strategicTheme ?? "");
    setPtfYear(String(editingPtf?.fiscalYear ?? 2026));
    setPtfCap(String(editingPtf?.budgetCap ?? 2000000));
    setPtfRag(editingPtf?.ragStatus ?? "GREEN");
    setPtfRagOverrideReason(editingPtf?.ragOverrideReason ?? "");
    setPtfStatus(editingPtf?.status ?? "ACTIVE");
    setPtfOwnerId(editingPtf?.ownerId ?? currentUserId);
    setPtfDesc(editingPtf?.description ?? "");
  }, [ptfModalOpen, editingPtf, currentUserId]);

  React.useEffect(() => {
    if (!prgModalOpen) return;
    setPrgCode(editingPrg?.code ?? "");
    setPrgName(editingPrg?.name ?? "");
    setPrgPortfolioId(editingPrg?.portfolioId ?? portfolios[0]?.id ?? "");
    setPrgCap(String(editingPrg?.budgetCap ?? 1000000));
    setPrgRag(editingPrg?.ragStatus ?? "GREEN");
    setPrgRagOverrideReason(editingPrg?.ragOverrideReason ?? "");
    setPrgStatus(editingPrg?.status ?? "ACTIVE");
    setPrgManagerId(editingPrg?.managerId ?? currentUserId);
    setPrgDesc(editingPrg?.description ?? "");
  }, [prgModalOpen, editingPrg, portfolios, currentUserId]);

  const handleSavePtf = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPtf(true);
    onFeedback(null);
    try {
      const url = editingPtf
        ? `/api/v1/ppm/portfolios/${editingPtf.id}`
        : "/api/v1/ppm/portfolios";
      const res = await fetch(url, {
        method: editingPtf ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingPtf ? {} : { code: ptfCode }),
          name: ptfName,
          strategicTheme: ptfTheme || null,
          fiscalYear: Number(ptfYear),
          budgetCap: Number(ptfCap),
          ragStatus: ptfRag,
          ragOverrideReason: ptfRagOverrideReason.trim() || null,
          status: ptfStatus,
          ownerId: ptfOwnerId || null,
          description: ptfDesc || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: "err", text: data.error ?? "保存组合失败" });
        return;
      }
      onClosePtfModal();
      await onRefreshPpmLists();
      onFeedback({ type: "ok", text: editingPtf ? "项目组合已更新" : "已新建项目组合" });
    } finally {
      setSavingPtf(false);
    }
  };

  const handleSavePrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrg(true);
    onFeedback(null);
    try {
      const url = editingPrg
        ? `/api/v1/ppm/programs/${editingPrg.id}`
        : "/api/v1/ppm/programs";
      const res = await fetch(url, {
        method: editingPrg ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingPrg ? {} : { code: prgCode }),
          name: prgName,
          portfolioId: prgPortfolioId || null,
          budgetCap: Number(prgCap),
          ragStatus: prgRag,
          ragOverrideReason: prgRagOverrideReason.trim() || null,
          status: prgStatus,
          managerId: prgManagerId || null,
          description: prgDesc || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: "err", text: data.error ?? "保存项目群失败" });
        return;
      }
      onClosePrgModal();
      await onRefreshPpmLists();
      onFeedback({ type: "ok", text: editingPrg ? "项目群已更新" : "已新建项目群" });
    } finally {
      setSavingPrg(false);
    }
  };

  return (
    <>
      <Dialog
        open={ptfModalOpen}
        onClose={onClosePtfModal}
        title={editingPtf ? "编辑项目组合" : "新建项目组合"}
      >
        <form onSubmit={handleSavePtf} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">组合编号</label>
              <Input
                value={ptfCode}
                disabled={Boolean(editingPtf)}
                onChange={(e) => setPtfCode(e.target.value)}
                required
                placeholder="PTF-2026-NEW"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">财年</label>
              <Input
                type="number"
                min={2020}
                max={2100}
                value={ptfYear}
                onChange={(e) => setPtfYear(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">组合名称</label>
            <Input value={ptfName} onChange={(e) => setPtfName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">战略主题</label>
              <Input value={ptfTheme} onChange={(e) => setPtfTheme(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">预算上限 (¥)</label>
              <Input
                type="number"
                min={0}
                value={ptfCap}
                onChange={(e) => setPtfCap(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">状态</label>
              <Select
                value={ptfStatus}
                onChange={(e) => setPtfStatus(e.target.value as PortfolioStatus)}
              >
                {(Object.keys(PORTFOLIO_STATUS_LABELS) as PortfolioStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {PORTFOLIO_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">人工健康灯</label>
              <Select value={ptfRag} onChange={(e) => setPtfRag(e.target.value as RagStatus)}>
                {(Object.keys(RAG_LABELS) as RagStatus[]).map((r) => (
                  <option key={r} value={r}>
                    {RAG_LABELS[r]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">负责人</label>
              <Select value={ptfOwnerId} onChange={(e) => setPtfOwnerId(e.target.value)}>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">人工覆盖健康灯说明（选填）</label>
            <Input
              value={ptfRagOverrideReason}
              onChange={(e) => setPtfRagOverrideReason(e.target.value)}
              placeholder="留空则按子项目最差灯号与综合 CPI/SPI 自动派生"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">描述</label>
            <Textarea value={ptfDesc} onChange={(e) => setPtfDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClosePtfModal}>
              取消
            </Button>
            <Button type="submit" disabled={savingPtf}>
              {savingPtf ? "保存中…" : "保存"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={prgModalOpen}
        onClose={onClosePrgModal}
        title={editingPrg ? "编辑项目群" : "新建项目群"}
      >
        <form onSubmit={handleSavePrg} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">项目群编号</label>
              <Input
                value={prgCode}
                disabled={Boolean(editingPrg)}
                onChange={(e) => setPrgCode(e.target.value)}
                required
                placeholder="PRG-2026-NEW"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">所属组合</label>
              <Select
                value={prgPortfolioId}
                onChange={(e) => setPrgPortfolioId(e.target.value)}
              >
                <option value="">暂不绑定</option>
                {portfolios.map((ptf) => (
                  <option key={ptf.id} value={ptf.id}>
                    {ptf.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">项目群名称</label>
            <Input value={prgName} onChange={(e) => setPrgName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">预算上限 (¥)</label>
              <Input
                type="number"
                min={0}
                value={prgCap}
                onChange={(e) => setPrgCap(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">状态</label>
              <Select
                value={prgStatus}
                onChange={(e) => setPrgStatus(e.target.value as PortfolioStatus)}
              >
                {(Object.keys(PORTFOLIO_STATUS_LABELS) as PortfolioStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {PORTFOLIO_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">人工健康灯</label>
              <Select value={prgRag} onChange={(e) => setPrgRag(e.target.value as RagStatus)}>
                {(Object.keys(RAG_LABELS) as RagStatus[]).map((r) => (
                  <option key={r} value={r}>
                    {RAG_LABELS[r]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">人工覆盖健康灯说明（选填）</label>
            <Input
              value={prgRagOverrideReason}
              onChange={(e) => setPrgRagOverrideReason(e.target.value)}
              placeholder="留空则按子项目最差灯号与综合 CPI/SPI 自动派生"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">群经理</label>
            <Select value={prgManagerId} onChange={(e) => setPrgManagerId(e.target.value)}>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.user.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">描述</label>
            <Textarea value={prgDesc} onChange={(e) => setPrgDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClosePrgModal}>
              取消
            </Button>
            <Button type="submit" disabled={savingPrg}>
              {savingPrg ? "保存中…" : "保存"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
