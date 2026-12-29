"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Compass, LogIn, ShieldCheck, Target, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { findDemoAccount } from "@/lib/demo-accounts";
import { GUIDE_MEMBER_CARD, GUIDE_ROLES, type GuideRole } from "@/components/guide/guide-data";

const ROLE_ICONS: Record<GuideRole["id"], React.ComponentType<{ className?: string }>> = {
  boss: Compass,
  pmo: ShieldCheck,
  pm: Target,
};

const SUBHEADING = "text-xs font-semibold tracking-[0.08em] text-[var(--subtle-foreground)]";

function RoleDetail({ role, printMode = false }: { role: GuideRole; printMode?: boolean }) {
  const Icon = ROLE_ICONS[role.id];
  const demoAccount = findDemoAccount(role.demoKey);

  return (
    <div className="print-avoid-break rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-card)] sm:p-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--secondary)] text-[var(--primary)]">
              <Icon className="h-4 w-4" />
            </span>
            <Badge variant="default">{role.tabLabel}</Badge>
            <span className="text-xs text-[var(--subtle-foreground)]">{role.demoLead}</span>
          </div>
          <h3 className="text-xl font-bold tracking-[-0.015em] text-[var(--foreground)] sm:text-[22px]">
            {role.title}
          </h3>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--muted-foreground)]">
            {role.subtitle}
          </p>
        </div>
        {printMode ? null : (
          <Link href={`/login?demo=${role.demoKey}`} className={cn(buttonVariants({ size: "sm" }), "no-print shrink-0")}>
            <LogIn className="h-3.5 w-3.5" />
            以该角色体验
          </Link>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h4 className={SUBHEADING}>核心痛点</h4>
          <ul className="space-y-2">
            {role.painPoints.map((point) => (
              <li key={point} className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--foreground)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3">
          <h4 className={SUBHEADING}>必看页面与真实路径</h4>
          <ul className="space-y-2">
            {role.mustSee.map((link) => (
              <li key={link.label} className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <Link
                    href={link.href}
                    className="text-[13px] font-semibold text-[var(--foreground)] underline-offset-2 transition-colors hover:text-[var(--primary)] hover:underline"
                  >
                    {link.label}
                  </Link>
                  <span className="font-mono text-[11px] text-[var(--subtle-foreground)]">{link.href}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">{link.hint}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-6 space-y-3">
        <h4 className={SUBHEADING}>落地关键机制</h4>
        <div className="grid gap-3 md:grid-cols-2">
          {role.mechanisms.map((mechanism) => (
            <div
              key={mechanism.title}
              className="print-avoid-break rounded-xl border border-[var(--border)] bg-[var(--background)]/60 p-3.5"
            >
              <Badge variant="neutral">{mechanism.tag}</Badge>
              <div className="mt-2 text-[13px] font-semibold text-[var(--foreground)]">
                {mechanism.title}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                {mechanism.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 space-y-3">
        <h4 className={SUBHEADING}>5 分钟体验动作</h4>
        <ol className="space-y-2">
          {role.steps.map((step, index) => (
            <li key={step} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--foreground)]">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--secondary)] font-mono text-[11px] font-bold text-[var(--secondary-foreground)]">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>

      {printMode ? (
        <p className="mt-5 border-t border-[var(--border)] pt-3 text-xs text-[var(--subtle-foreground)]">
          体验账号：{demoAccount.name} · {demoAccount.roleLabel}（{demoAccount.email}，密码{" "}
          {demoAccount.password}）
        </p>
      ) : null}
    </div>
  );
}

function MemberSpaceCard() {
  return (
    <div className="print-avoid-break rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">执行成员 · 补充卡</Badge>
          <h3 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
            {GUIDE_MEMBER_CARD.title}
          </h3>
        </div>
        <Link href="/login?demo=dev" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "no-print shrink-0")}>
          <UserRound className="h-3.5 w-3.5" />
          以成员身份体验
        </Link>
      </div>
      <p className="mt-3 max-w-4xl text-[13px] leading-relaxed text-[var(--muted-foreground)]">
        {GUIDE_MEMBER_CARD.summary}
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {GUIDE_MEMBER_CARD.points.map((point) => (
          <Link
            key={point.href}
            href={point.href}
            className="group rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-3 py-2.5 transition-colors hover:border-[var(--border-strong)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[var(--foreground)] transition-colors group-hover:text-[var(--primary)]">
                {point.label}
              </span>
              <span className="font-mono text-[11px] text-[var(--subtle-foreground)]">{point.href}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">{point.hint}</p>
          </Link>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-[var(--subtle-foreground)]">{GUIDE_MEMBER_CARD.footnote}</p>
    </div>
  );
}

export function GuideRoleSection() {
  const [activeRoleId, setActiveRoleId] = React.useState<GuideRole["id"]>("boss");
  const activeRole = GUIDE_ROLES.find((role) => role.id === activeRoleId) ?? GUIDE_ROLES[0];

  return (
    <div className="space-y-6">
      <div className="max-w-2xl space-y-2">
        <p className="font-mono text-xs font-semibold tracking-[0.14em] text-[var(--primary)]">
          01 / 角色指南
        </p>
        <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)] sm:text-[28px]">
          三类核心角色指南
        </h2>
        <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
          同一套系统，三种视角。选择你的角色，查看核心痛点、必看页面、落地机制与 5 分钟体验动作。
        </p>
      </div>

      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div
          role="tablist"
          aria-label="选择角色"
          className="inline-flex w-full flex-wrap items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] p-1 sm:w-auto"
        >
          {GUIDE_ROLES.map((role) => {
            const Icon = ROLE_ICONS[role.id];
            const active = role.id === activeRoleId;
            return (
              <button
                key={role.id}
                type="button"
                role="tab"
                id={`guide-role-tab-${role.id}`}
                aria-selected={active}
                aria-controls="guide-role-panel"
                onClick={() => setActiveRoleId(role.id)}
                className={cn(
                  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-all sm:flex-none",
                  active
                    ? "bg-[var(--pill-active-bg)] text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {role.tabLabel}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-[var(--subtle-foreground)]">
          导出 PDF 时自动包含全部三类角色指南
        </span>
      </div>

      <div id="guide-role-panel" role="tabpanel" aria-labelledby={`guide-role-tab-${activeRole.id}`} className="print:hidden">
        <RoleDetail role={activeRole} />
      </div>

      <div className="hidden space-y-5 print:block">
        {GUIDE_ROLES.map((role, index) => (
          <div key={role.id} className="space-y-2">
            <p className="font-mono text-xs font-semibold text-[var(--primary)]">
              角色 {index + 1} / {GUIDE_ROLES.length}
            </p>
            <RoleDetail role={role} printMode />
          </div>
        ))}
      </div>

      <MemberSpaceCard />
    </div>
  );
}