"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ShieldCheck, Sparkles } from "lucide-react";

interface HomeHeroPreviewProps {
  workspaceHref: string | null;
  signedInUserName: string | null;
}

type PreviewViewKey = "owner" | "pmo" | "wbs";

const PREVIEW_TABS: ReadonlyArray<{ key: PreviewViewKey; label: string }> = [
  { key: "owner", label: "总经理决策台 · 孙晓戈" },
  { key: "pmo", label: "PMO 治理中枢 · 钟益昌" },
  { key: "wbs", label: "WBS 全屏专注 · 张博源" },
];

const OWNER_DECISIONS = [
  { step: "决策一 · 投不投", value: "2 项待拍板", detail: "待批预算池 ¥67.0万", tone: "warning" },
  { step: "决策二 · 投多少", value: "CPI 1.36", detail: "AC ¥57.2万 / AC′ ¥60.6万", tone: "success" },
  { step: "决策三 · 是否接着投", value: "1 项止损复核", detail: "含待批口径触发熔断阈值复核", tone: "danger" },
] as const;

const OWNER_TONE_CLASS: Record<(typeof OWNER_DECISIONS)[number]["tone"], string> = {
  warning: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  success: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
  danger: "bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
};

const PMO_METRICS = [
  { label: "待审需求", value: "2", hint: "需求池待评审" },
  { label: "待批变更", value: "1", hint: "范围 / 工期 / 预算" },
  { label: "待审工时", value: "2", hint: "按项目分片审批" },
  { label: "超载冲突", value: "2", hint: "资源负载预警" },
] as const;

const PMO_REDLINES = [
  { name: "立项门禁", detail: "需求评审通过方可转正式项目" },
  { name: "预算帽特批", detail: "超帽须 PMO 及以上特批留痕" },
  { name: "冻结基线与变更审批", detail: "影响字段仅经已批变更单调整" },
  { name: "结项三项清零", detail: "未完成任务 / 待审工时 / 费用" },
  { name: "终态写锁", detail: "结项与终止项目禁止任何写入" },
] as const;

const WBS_ROWS = [
  { level: 0, code: "1.1", title: "架构设计与服务拆分", owner: "张博源", pct: 72, critical: true },
  { level: 1, code: "1.1.1", title: "订单服务容器化改造", owner: "张乾", pct: 85, critical: true },
  { level: 1, code: "1.1.2", title: "支付网关双活接入", owner: "张乾", pct: 54, critical: false },
  { level: 0, code: "1.2", title: "数据迁移与验证", owner: "张博源", pct: 41, critical: false },
] as const;

function OwnerPreview() {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        {OWNER_DECISIONS.map((item) => (
          <div
            key={item.step}
            className="rounded-xl border border-[var(--border)] bg-[var(--card-solid)] p-4 shadow-[var(--shadow-sm)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--muted-foreground)]">{item.step}</span>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  item.tone === "success"
                    ? "bg-[var(--status-success)]"
                    : item.tone === "danger"
                      ? "bg-[var(--status-danger)]"
                      : "bg-[var(--status-warning)]"
                }`}
              />
            </div>
            <div className="mt-3 font-mono text-xl font-bold tabular-nums tracking-tight text-[var(--foreground)]">
              {item.value}
            </div>
            <div
              className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${OWNER_TONE_CLASS[item.tone]}`}
            >
              {item.detail}
            </div>
          </div>
        ))}
      </div>
      <p className="text-center text-xs text-[var(--subtle-foreground)]">
        演示企业实时口径缩影 · 登录后在投资决策台查看完整组合明细与止损清单
      </p>
    </div>
  );
}

function PmoPreview() {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {PMO_METRICS.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-[var(--border)] bg-[var(--card-solid)] p-3.5 shadow-[var(--shadow-sm)]"
          >
            <div className="text-xs text-[var(--muted-foreground)]">{metric.label}</div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[var(--foreground)]">
              {metric.value}
            </div>
            <div className="mt-1 text-[11px] text-[var(--subtle-foreground)]">{metric.hint}</div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card-solid)] p-4 shadow-[var(--shadow-sm)]">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--primary)]" />
          五道系统硬红线 · 实时校验
        </div>
        <ul className="mt-3 space-y-2">
          {PMO_REDLINES.map((line) => (
            <li key={line.name} className="flex items-center justify-between gap-3 text-[13px]">
              <span className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                <span className="truncate font-medium text-[var(--foreground)]">{line.name}</span>
                <span className="hidden truncate text-xs text-[var(--subtle-foreground)] sm:inline">
                  {line.detail}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-[var(--status-success)]">已校验</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function WbsPreview() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card-solid)] px-4 py-2.5 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono font-semibold text-[var(--foreground)]">PRJ-2026-001</span>
          <span className="h-3.5 w-px bg-[var(--border-strong)]" aria-hidden />
          <span className="font-medium text-[var(--muted-foreground)]">WBS / 看板 / 甘特</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-danger)]">
            关键路径
          </span>
        </div>
        <span className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
          F 全屏专注
        </span>
      </div>
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card-solid)] shadow-[var(--shadow-sm)]">
        <div className="grid grid-cols-[1fr_auto] gap-3 border-b border-[var(--border)] px-4 py-2 text-[11px] font-medium text-[var(--subtle-foreground)] sm:grid-cols-[1fr_80px_120px]">
          <span>任务</span>
          <span className="hidden sm:block">负责人</span>
          <span className="text-right">进度</span>
        </div>
        {WBS_ROWS.map((row) => (
          <div
            key={row.code}
            className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-[var(--border)] px-4 py-2.5 text-[13px] last:border-b-0 sm:grid-cols-[1fr_80px_120px]"
            style={{ paddingLeft: `${16 + row.level * 18}px` }}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="font-mono text-[11px] text-[var(--subtle-foreground)]">{row.code}</span>
              <span className="truncate font-medium text-[var(--foreground)]">{row.title}</span>
              {row.critical ? (
                <span className="hidden shrink-0 font-mono text-[11px] text-[var(--status-danger)] md:inline">
                  关键
                </span>
              ) : null}
            </span>
            <span className="hidden text-xs text-[var(--muted-foreground)] sm:block">{row.owner}</span>
            <span className="flex items-center justify-end gap-2">
              <span className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--border-strong)]/60 sm:w-16">
                <span
                  className="block h-full rounded-full bg-[var(--primary)]"
                  style={{ width: `${row.pct}%` }}
                />
              </span>
              <span className="w-8 text-right font-mono text-xs tabular-nums text-[var(--foreground)]">
                {row.pct}%
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomeHeroPreview({ workspaceHref, signedInUserName }: HomeHeroPreviewProps) {
  const [activeView, setActiveView] = React.useState<PreviewViewKey>("owner");
  const primaryCtaClass =
    "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-6 text-sm font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--primary-hover)] active:scale-[0.98]";
  const secondaryCtaClass =
    "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)] px-6 text-sm font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--muted)]";

  return (
    <section className="orbit-fade-up mx-auto max-w-6xl px-5 pb-16 pt-20 text-center sm:px-6 sm:pb-24 sm:pt-28">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] shadow-[var(--shadow-sm)]">
        <Sparkles className="h-3 w-3 text-[var(--primary)]" />
        向晓科技 · 企业级项目与组合管理平台
      </span>
      <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold leading-[1.12] tracking-[-0.035em] text-[var(--foreground)] sm:text-[52px]">
        让经营看见真相，让项目按轨运行
      </h1>
      <p className="mx-auto mt-5 max-w-2xl text-[15px] leading-[1.7] text-[var(--muted-foreground)] sm:text-base">
        向晓科技打造的下一代个人与企业级项目组合管理（PPM）平台。贯通总经理投资决策、PMO
        五道治理红线与项目经理全屏排期。
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        {workspaceHref ? (
          <Link href={workspaceHref} className={primaryCtaClass}>
            {signedInUserName ? `${signedInUserName}，立即在线体验` : "立即在线体验"}
            <ArrowRight className="h-4 w-4" />
          </Link>
        ) : (
          <a href="#experience" className={primaryCtaClass}>
            立即在线体验
            <ArrowRight className="h-4 w-4" />
          </a>
        )}
        <a href="#contact" className={secondaryCtaClass}>
          预约演示与联系
        </a>
      </div>

      <div className="mx-auto mt-14 max-w-5xl text-left">
        <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-float)]">
          <div className="flex items-center gap-3 border-b border-[var(--border)] bg-[var(--muted)]/60 px-4 py-2.5">
            <div className="flex shrink-0 items-center gap-1.5" aria-hidden>
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-danger)]/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-warning)]/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-success)]/70" />
            </div>
            <div className="mx-auto flex h-6 min-w-0 max-w-[240px] flex-1 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--card-solid)] px-3 text-[11px] text-[var(--muted-foreground)]">
              <span className="truncate font-mono">www.orbitplan.live · 向晓科技</span>
            </div>
            <span className="w-12 shrink-0" aria-hidden />
          </div>

          <div className="border-b border-[var(--border)] px-4 py-3">
            <div
              role="tablist"
              aria-label="产品视角切换"
              className="mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] p-1"
            >
              {PREVIEW_TABS.map((tab) => {
                const active = tab.key === activeView;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveView(tab.key)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                      active
                        ? "bg-[var(--card-solid)] text-[var(--foreground)] shadow-[var(--shadow-sm)]"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-h-[240px] bg-[var(--background)]/40 p-4 sm:p-6">
            {activeView === "owner" ? <OwnerPreview /> : null}
            {activeView === "pmo" ? <PmoPreview /> : null}
            {activeView === "wbs" ? <WbsPreview /> : null}
          </div>
        </div>
      </div>
    </section>
  );
}
