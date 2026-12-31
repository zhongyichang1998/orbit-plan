"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Compass, LogIn, ShieldCheck, Target } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { findDemoAccount } from "@/lib/demo-accounts";
import { GUIDE_MEMBER_CARD, GUIDE_ROLES, type GuideRole } from "@/components/guide/guide-data";
import { GuideSectionHeader } from "@/components/guide/guide-section-header";

const ROLE_ICONS: Record<GuideRole["id"], React.ComponentType<{ className?: string }>> = {
  investor: Compass,
  pmo: ShieldCheck,
  pm: Target,
};

const SUBHEADING = "text-xs font-semibold tracking-[0.08em] text-[var(--subtle-foreground)]";

function RoleDetail({ role, printMode = false }: { role: GuideRole; printMode?: boolean }) {
  const Icon = ROLE_ICONS[role.id];
  const demoAccount = findDemoAccount(role.demoKey);

  return (
    <div className="print-avoid-break rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)] sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--subtle-foreground)]">
            <Icon className="h-4 w-4 text-[var(--primary)]" />
            <span className="font-semibold text-[var(--primary)]">{role.tabLabel}</span>
            <span aria-hidden>·</span>
            <span>{role.demoLead}</span>
          </div>
          <h3 className="text-xl font-bold tracking-[-0.015em] text-[var(--foreground)]">
            {role.title}
          </h3>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--muted-foreground)]">
            {role.subtitle}
          </p>
        </div>
        {printMode ? null : (
          <Link
            href={`/login?demo=${role.demoKey}`}
            className={cn(buttonVariants({ size: "sm" }), "no-print shrink-0 text-sm")}
          >
            <LogIn className="h-3.5 w-3.5" />
            以该角色体验
          </Link>
        )}
      </div>

      <div className="mt-6 grid gap-6 border-t border-[var(--border)] pt-6 md:grid-cols-2">
        <div className="space-y-3">
          <h4 className={SUBHEADING}>核心痛点</h4>
          <ul className="space-y-2">
            {role.painPoints.map((point) => (
              <li
                key={point}
                className="flex items-start gap-2 text-sm leading-relaxed text-[var(--foreground)]"
              >
                <span
                  aria-hidden
                  className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--status-warning)]"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3">
          <h4 className={SUBHEADING}>核心价值</h4>
          <ul className="space-y-3">
            {role.values.map((value) => (
              <li key={value.tag} className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--foreground)]">{value.tag}</p>
                <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{value.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-6 space-y-3 border-t border-[var(--border)] pt-6">
        <h4 className={SUBHEADING}>3 步快速体验</h4>
        <ol className="space-y-3">
          {role.steps.map((step, index) => (
            <li
              key={step.text}
              className="grid grid-cols-[20px_minmax(0,1fr)] items-start gap-3 text-sm leading-relaxed"
            >
              <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--secondary)] font-mono text-xs font-bold text-[var(--secondary-foreground)]">
                {index + 1}
              </span>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <span className="text-[var(--foreground)]">{step.text}</span>
                <Link
                  href={step.href}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                >
                  {step.entry}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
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

function MemberStrip() {
  return (
    <div className="print-avoid-break rounded-2xl border border-[var(--border)] px-5 py-4 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {GUIDE_MEMBER_CARD.title}
          </h3>
          <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
            {GUIDE_MEMBER_CARD.summary}
          </p>
        </div>
        <Link
          href="/login?demo=dev"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "no-print shrink-0 text-sm")}
        >
          以成员身份体验
        </Link>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] pt-3">
        {GUIDE_MEMBER_CARD.points.map((point) => (
          <Link
            key={point.href}
            href={point.href}
            className="text-sm text-[var(--foreground)] underline-offset-2 transition-colors hover:text-[var(--primary)] hover:underline"
          >
            {point.label}
          </Link>
        ))}
        <span className="text-xs text-[var(--subtle-foreground)]">{GUIDE_MEMBER_CARD.footnote}</span>
      </div>
    </div>
  );
}

export function GuideRoleSection() {
  const [activeRoleId, setActiveRoleId] = React.useState<GuideRole["id"]>("investor");
  const activeRole = GUIDE_ROLES.find((role) => role.id === activeRoleId) ?? GUIDE_ROLES[0];

  return (
    <div className="space-y-6">
      <GuideSectionHeader
        index="01 / 角色指南"
        title="三层角色，各看重点"
        description="同一套系统三种视角：投资人看回报，PMO 守红线，PM 跑交付。"
      />

      <div className="no-print flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between print:hidden">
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
                  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-sm transition-all sm:flex-none",
                  active
                    ? "bg-[var(--pill-active-bg)] font-medium text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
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
          导出 PDF 时自动展开全部三类角色指南
        </span>
      </div>

      <div
        id="guide-role-panel"
        role="tabpanel"
        aria-labelledby={`guide-role-tab-${activeRole.id}`}
        className="print:hidden"
      >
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

      <MemberStrip />
    </div>
  );
}
