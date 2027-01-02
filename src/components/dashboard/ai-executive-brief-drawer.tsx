"use client";

import * as React from "react";
import { AlertTriangle, ClipboardCopy, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { EVM_HEALTH_LABELS } from "@/types/domain";
import { AI_ENGINE_LABELS, type AiBriefPerspective, type AiExecutiveBriefResponse } from "@/lib/ai/types";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { formatWan } from "@/components/dashboard/dashboard-types";

interface AiExecutiveBriefDrawerProps {
  open: boolean;
  onClose: () => void;
  perspective: AiBriefPerspective;
  workspaceName: string;
  todayUtcKey: string;
}

function buildFactPills(brief: AiExecutiveBriefResponse): string[] {
  const f = brief.facts;
  return [
    `在途项目 ${f.activeProjectCount} 个`,
    `待拍板需求 ${f.pendingDemandCount} 项 · ${formatWan(f.pendingDemandBudget)}`,
    `BAC ${formatWan(f.totalBac)}`,
    `AC ${formatWan(f.totalAc)}`,
    `AC′ ${formatWan(f.totalAcWithPending)}（+${formatWan(f.pendingAcDelta)}）`,
    `CPI ${f.overallCpi.toFixed(2)} · ${EVM_HEALTH_LABELS[f.overallHealth]}`,
    `止损复核 ${f.killListCount} 项`,
    `待批变更 ${f.pendingChangeCount} 项`,
    `待审工时 ${f.pendingTimesheetCount} 项`,
    `缺估算 ${f.missingEstimateProjectCount} 项目`,
    `缺基线 ${f.missingBaselineProjectCount} 项目`,
    `超帽组合 ${f.overBudgetPortfolioCount} 个`,
    `平均负载 ${f.avgUtilizationPct}%`,
    `超载 ${f.overloadedResourceCount} 人`,
    `高危 RAID ${f.openHighRaidCount} 项`,
    `逾期里程碑 ${f.overdueMilestoneCount} 项`,
  ];
}

export function AiExecutiveBriefDrawer({
  open, onClose, perspective, workspaceName, todayUtcKey,
}: AiExecutiveBriefDrawerProps) {
  const [brief, setBrief] = React.useState<AiExecutiveBriefResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const reqSeqRef = React.useRef(0);

  const fetchBrief = React.useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/ai/executive-brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perspective }),
      });
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) {
        setError((data as { error?: string }).error ?? "生成简报失败，请稍后重试");
        setBrief(null);
        return;
      }
      setBrief(data as AiExecutiveBriefResponse);
    } catch {
      if (seq !== reqSeqRef.current) return;
      setError("网络异常，请稍后重试");
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [perspective]);

  React.useEffect(() => {
    if (!open) {
      reqSeqRef.current += 1;
      return;
    }
    setBrief(null);
    void fetchBrief();
  }, [open, fetchBrief]);

  const handleCopyMarkdown = async () => {
    if (!brief) return;
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("clipboard_unavailable");
      }
      await navigator.clipboard.writeText(brief.markdown);
      toast.success("已复制 Markdown 简报，可直接粘贴到飞书或微信");
    } catch {
      toast.error("复制失败，请检查浏览器剪贴板权限后重试");
    }
  };

  const title = perspective === "investor" ? "AI 经营简报" : "AI 治理简报";
  const perspectiveLabel = perspective === "investor" ? "总经理 / 投资人视角" : "PMO 总监视角";

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      subtitle={`${workspaceName} · 实时数据日期 ${todayUtcKey}`}
      className="max-w-xl"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {loading && !brief ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] px-4 py-12 text-xs text-[var(--muted-foreground)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
              正在基于实时经营事实生成简报，请稍候…
            </div>
          ) : null}

          {error && !brief ? (
            <div className="space-y-3 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-4 text-xs text-[var(--status-danger)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {error}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => void fetchBrief()} disabled={loading}>
                <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
                重试
              </Button>
            </div>
          ) : null}

          {brief ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 font-medium text-[var(--foreground)]">
                  <Sparkles className="h-3 w-3 text-[var(--primary)]" />
                  {perspectiveLabel}
                </span>
                <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--card-solid)] px-2.5 py-1 font-medium text-[var(--muted-foreground)]">
                  {AI_ENGINE_LABELS[brief.engine]}
                </span>
                <span className="text-[var(--subtle-foreground)]">
                  生成于 {brief.generatedAt.slice(0, 16).replace("T", " ")} UTC
                </span>
              </div>

              {brief.fallbackReason ? (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/60 px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
                  {brief.fallbackReason}
                </div>
              ) : null}

              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)] p-4 shadow-[var(--shadow-sm)]">
                <div className="mb-1 text-[11px] font-medium text-[var(--subtle-foreground)]">核心结论</div>
                <p className="text-sm font-semibold leading-relaxed text-[var(--foreground)]">{brief.headline}</p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--subtle-foreground)]">实时事实锚点</div>
                <div className="flex flex-wrap gap-1.5">
                  {buildFactPills(brief).map((pill) => (
                    <span
                      key={pill}
                      className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--muted)]/60 px-2.5 py-1 text-[11px] tabular-nums text-[var(--muted-foreground)]"
                    >
                      {pill}
                    </span>
                  ))}
                </div>
              </div>

              {brief.sections.map((section) => (
                <div
                  key={section.key}
                  className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card-solid)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-[var(--foreground)]">{section.title}</h3>
                    <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--muted-foreground)]">
                      {section.badge}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{section.summary}</p>
                  {section.bullets.length > 0 ? (
                    <ul className="space-y-1 text-xs leading-relaxed text-[var(--foreground)]">
                      {section.bullets.map((bullet, index) => (
                        <li key={`${section.key}-${index}`} className="break-words">
                          {bullet}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))}

              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/35 p-4">
                <div className="text-[13px] font-semibold text-[var(--foreground)]">行动清单</div>
                <ol className="space-y-1.5 text-xs leading-relaxed text-[var(--foreground)]">
                  {brief.actionItems.map((item, index) => (
                    <li key={`action-${index}`} className="flex gap-2">
                      <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[10px] font-semibold text-[var(--primary-foreground)]">
                        {index + 1}
                      </span>
                      <span className="break-words">{item}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--border)] px-6 py-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchBrief()}
            disabled={loading}
          >
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            {loading ? "生成中…" : "重新生成"}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleCopyMarkdown()}
            disabled={!brief || loading}
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            复制 Markdown
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
