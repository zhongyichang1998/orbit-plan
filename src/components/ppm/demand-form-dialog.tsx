"use client";

import * as React from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import { computeDemandRoiPct, computeDemandWeightedScore } from "@/lib/ppm";
import {
  PRIORITY_LABELS,
  type DemandRequestDTO,
  type DemandRoleEstimateDTO,
  type JobRoleDTO,
  type PortfolioDTO,
  type Priority,
  type ProgramDTO,
  type RoleCapacityForecastDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatCapWarnings } from "@/components/ppm/ppm-formatters";

interface DemandFormDialogProps {
  open: boolean;
  editingDemand: DemandRequestDTO | null;
  portfolios: PortfolioDTO[];
  programs: ProgramDTO[];
  jobRoles: JobRoleDTO[];
  forecastByRoleId: Map<string, RoleCapacityForecastDTO>;
  onClose: () => void;
  onRefreshDemands: () => Promise<void>;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

export function DemandFormDialog({
  open,
  editingDemand,
  portfolios,
  programs,
  jobRoles,
  forecastByRoleId,
  onClose,
  onRefreshDemands,
  onFeedback,
}: DemandFormDialogProps) {
  const [dTitle, setDTitle] = React.useState("");
  const [dDesc, setDDesc] = React.useState("");
  const [dBusinessCase, setDBusinessCase] = React.useState("");
  const [dPriority, setDPriority] = React.useState<Priority>("HIGH");
  const [dPortfolioId, setDPortfolioId] = React.useState(portfolios[0]?.id ?? "");
  const [dProgramId, setDProgramId] = React.useState("");
  const [dBudget, setDBudget] = React.useState("300000");
  const [dBenefit, setDBenefit] = React.useState("650000");
  const [dRoleEstimates, setDRoleEstimates] = React.useState<DemandRoleEstimateDTO[]>([]);
  const [dStrategic, setDStrategic] = React.useState(4);
  const [dValue, setDValue] = React.useState(4);
  const [dUrgency, setDUrgency] = React.useState(3);
  const [dRisk, setDRisk] = React.useState(2);
  const [savingDemand, setSavingDemand] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (editingDemand) {
      setDTitle(editingDemand.title);
      setDDesc(editingDemand.description ?? "");
      setDBusinessCase(editingDemand.businessCase ?? "");
      setDPriority(editingDemand.priority);
      setDPortfolioId(editingDemand.portfolioId ?? "");
      setDProgramId(editingDemand.programId ?? "");
      setDBudget(String(editingDemand.estimatedBudget));
      setDBenefit(String(editingDemand.expectedBenefit));
      setDRoleEstimates(
        Array.isArray(editingDemand.roleEstimates)
          ? editingDemand.roleEstimates.map((r) => ({ ...r }))
          : []
      );
      setDStrategic(editingDemand.strategicScore);
      setDValue(editingDemand.valueScore);
      setDUrgency(editingDemand.urgencyScore);
      setDRisk(editingDemand.riskScore);
    } else {
      setDTitle("");
      setDDesc("");
      setDBusinessCase("");
      setDPriority("HIGH");
      setDPortfolioId(portfolios[0]?.id ?? "");
      setDProgramId("");
      setDBudget("300000");
      setDBenefit("650000");
      setDRoleEstimates([]);
      setDStrategic(4);
      setDValue(4);
      setDUrgency(3);
      setDRisk(2);
    }
  }, [open, editingDemand, portfolios]);

  const liveWeightedScore = computeDemandWeightedScore({
    strategicScore: dStrategic,
    valueScore: dValue,
    urgencyScore: dUrgency,
    riskScore: dRisk,
  });
  const liveRoiPct = computeDemandRoiPct(Number(dBudget), Number(dBenefit));

  const availableDemandPrograms = React.useMemo(() => {
    if (!dPortfolioId) return programs;
    return programs.filter((p) => !p.portfolioId || p.portfolioId === dPortfolioId);
  }, [programs, dPortfolioId]);

  const handleSaveDemand = async (resubmit = false) => {
    setSavingDemand(true);
    onFeedback(null);
    try {
      const cleanedEstimates = dRoleEstimates.filter(
        (r) => r.jobRoleId && Number.isFinite(r.personMonths) && r.personMonths > 0
      );
      const payload = {
        mode: "EDIT" as const,
        title: dTitle,
        description: dDesc || null,
        businessCase: dBusinessCase || null,
        priority: dPriority,
        portfolioId: dPortfolioId || null,
        programId: dProgramId || null,
        estimatedBudget: Number(dBudget),
        expectedBenefit: Number(dBenefit),
        roleEstimates: cleanedEstimates,
        strategicScore: dStrategic,
        valueScore: dValue,
        urgencyScore: dUrgency,
        riskScore: dRisk,
      };
      const url = editingDemand
        ? `/api/v1/ppm/demands/${editingDemand.id}`
        : "/api/v1/ppm/demands";
      const res = await fetch(url, {
        method: editingDemand ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({
          type: "err",
          text: data.error ?? (editingDemand ? "更新需求失败" : "提交需求失败"),
        });
        return;
      }

      const warnText = formatCapWarnings(data.budgetCapWarnings);
      const savedDemand = data.demand as DemandRequestDTO;

      if (resubmit && savedDemand?.id) {
        const subRes = await fetch(`/api/v1/ppm/demands/${savedDemand.id}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "SUBMIT" }),
        });
        const subData = await subRes.json();
        if (!subRes.ok) {
          onClose();
          await onRefreshDemands();
          onFeedback({
            type: "err",
            text: `草稿已保存，但重新提交失败：${subData.error ?? "未知错误"}`,
          });
          return;
        }
      }

      onClose();
      await onRefreshDemands();
      onFeedback({
        type: "ok",
        text: `${editingDemand ? (resubmit ? "已保存并重新提交需求" : "已更新需求") : "已创建立项需求"} ${savedDemand.code}${warnText ? `（预警：${warnText}）` : ""}`,
      });
    } finally {
      setSavingDemand(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editingDemand ? `编辑立项需求（${editingDemand.code}）` : "提交立项需求"}
      description="录入商业论证与发起人自评四维打分，系统实时计算加权优先级得分与 ROI"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSaveDemand(false);
        }}
        className="space-y-4"
      >
        <div className="space-y-1.5">
          <label className="text-xs font-medium">需求标题</label>
          <Input
            value={dTitle}
            onChange={(e) => setDTitle(e.target.value)}
            required
            placeholder="例如：智能风控引擎升级"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">目标项目组合</label>
            <Select
              value={dPortfolioId}
              onChange={(e) => {
                const nextPtf = e.target.value;
                setDPortfolioId(nextPtf);
                const currentPrg = programs.find((p) => p.id === dProgramId);
                if (
                  currentPrg &&
                  nextPtf &&
                  currentPrg.portfolioId &&
                  currentPrg.portfolioId !== nextPtf
                ) {
                  setDProgramId("");
                }
              }}
            >
              <option value="">暂不指定</option>
              {portfolios.map((ptf) => (
                <option key={ptf.id} value={ptf.id}>
                  {ptf.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">目标项目群</label>
            <Select
              value={dProgramId}
              onChange={(e) => {
                const nextPrg = e.target.value;
                setDProgramId(nextPrg);
                const found = programs.find((p) => p.id === nextPrg);
                if (found?.portfolioId) setDPortfolioId(found.portfolioId);
              }}
            >
              <option value="">暂不指定</option>
              {availableDemandPrograms.map((prg) => (
                <option key={prg.id} value={prg.id}>
                  {prg.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">优先级</label>
            <Select value={dPriority} onChange={(e) => setDPriority(e.target.value as Priority)}>
              {(Object.keys(PRIORITY_LABELS) as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">预估预算 (¥)</label>
            <Input
              type="number"
              min={0}
              value={dBudget}
              onChange={(e) => setDBudget(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">预期收益 (¥)</label>
            <Input
              type="number"
              min={0}
              value={dBenefit}
              onChange={(e) => setDBenefit(e.target.value)}
            />
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/55 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--foreground)]">
              发起人自评四维打分（1~5 分，风险越高得分越低）
            </span>
            <span className="font-semibold tabular-nums text-[var(--secondary-foreground)]">
              加权分 {liveWeightedScore} · ROI{" "}
              {liveRoiPct === null ? "—" : `${liveRoiPct >= 0 ? "+" : ""}${liveRoiPct}%`}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              { label: "战略契合 (35%)", val: dStrategic, set: setDStrategic },
              { label: "商业价值 (30%)", val: dValue, set: setDValue },
              { label: "紧迫程度 (20%)", val: dUrgency, set: setDUrgency },
              { label: "实施风险 (15%反向)", val: dRisk, set: setDRisk },
            ].map((s) => (
              <label key={s.label} className="space-y-1">
                <span className="text-[var(--muted-foreground)]">{s.label}</span>
                <Select
                  value={String(s.val)}
                  onChange={(e) => s.set(Number(e.target.value))}
                  className="h-8 text-xs"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} 分
                    </option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
        </div>
        {jobRoles.length > 0 ? (
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/45 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--foreground)]">
                关键岗位预估人月（可选，160h = 1 人月）
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                onClick={() => {
                  const unused = jobRoles.find(
                    (r) => !dRoleEstimates.some((est) => est.jobRoleId === r.id)
                  );
                  setDRoleEstimates((prev) => [
                    ...prev,
                    { jobRoleId: (unused ?? jobRoles[0]).id, personMonths: 1 },
                  ]);
                }}
              >
                <Plus className="h-3 w-3" />
                添加岗位
              </Button>
            </div>
            {dRoleEstimates.length === 0 ? (
              <p className="text-[11px] text-[var(--muted-foreground)]">
                暂未填写岗位投入预估；补充后评审视图将自动并排对比未来 12 周容量余量
              </p>
            ) : (
              <div className="space-y-2">
                {dRoleEstimates.map((est, idx) => {
                  const fc = forecastByRoleId.get(est.jobRoleId);
                  const isShort = fc ? est.personMonths > fc.surplusPersonMonths : false;
                  return (
                    <div key={idx} className="flex flex-wrap items-center gap-2 text-xs">
                      <Select
                        value={est.jobRoleId}
                        onChange={(e) =>
                          setDRoleEstimates((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, jobRoleId: e.target.value } : row
                            )
                          )
                        }
                        className="h-8 min-w-[140px] flex-1 text-xs"
                      >
                        {jobRoles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </Select>
                      <Input
                        type="number"
                        min={0.1}
                        step={0.1}
                        value={est.personMonths}
                        onChange={(e) =>
                          setDRoleEstimates((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, personMonths: Number(e.target.value) }
                                : row
                            )
                          )
                        }
                        className="h-8 w-24 text-xs tabular-nums"
                      />
                      <span className="text-[11px] text-[var(--muted-foreground)]">人月</span>
                      {fc ? (
                        <span
                          className={cn(
                            "rounded-md border px-1.5 py-0.5 text-[10px] font-medium tabular-nums",
                            isShort
                              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                              : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                          )}
                        >
                          12周余 {fc.surplusPersonMonths}
                          {isShort ? " (缺口)" : ""}
                        </span>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                        onClick={() =>
                          setDRoleEstimates((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
        <div className="space-y-1.5">
          <label className="text-xs font-medium">商业论证 / 需求说明</label>
          <Textarea
            value={dBusinessCase}
            onChange={(e) => setDBusinessCase(e.target.value)}
            placeholder="简述背景、收益测算与关键里程碑目标"
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" variant="outline" disabled={savingDemand}>
            {savingDemand ? "保存中…" : editingDemand ? "保存修改" : "保存草稿"}
          </Button>
          <Button
            type="button"
            disabled={savingDemand || !dTitle.trim()}
            onClick={() => void handleSaveDemand(true)}
          >
            <Send className="h-3.5 w-3.5" />
            {savingDemand ? "提交中…" : editingDemand ? "保存并重新提交" : "保存并提交"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
