"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogOut, Orbit, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { getInitials, type AuthContextDTO } from "@/types/domain";
import type { NavGroup, RoleIdentityMeta } from "@/lib/navigation";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";

interface SidebarNavProps {
  auth: AuthContextDTO; groups: NavGroup[]; identity: RoleIdentityMeta; pathname: string;
  isPersonal: boolean; isNarrow: boolean; isMobile: boolean;
  onRequestCreate: () => void; onBeforeNavigate: () => void;
  onNavigate: (href: string, active: boolean) => void; onOpenPalette: () => void;
  onToggleCollapsed: () => void; onCloseMobile: () => void; onLogout: () => void;
}

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/settings") return pathname === "/settings";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav(props: SidebarNavProps) {
  const {
    auth, groups, identity, pathname, isPersonal, isNarrow, isMobile,
    onRequestCreate, onBeforeNavigate, onNavigate, onOpenPalette,
    onToggleCollapsed, onCloseMobile, onLogout,
  } = props;
  const tBrand = useTranslations("brand");
  const tNav = useTranslations("nav");
  const tShell = useTranslations("shell");

  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 items-center border-b border-[var(--border)]", isNarrow ? "justify-center px-2" : "justify-between px-4")}>
        <Link
          href={isPersonal ? "/my-day" : "/dashboard"}
          onClick={onBeforeNavigate}
          className="group flex items-center gap-2.5"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-200 group-hover:scale-105">
            <Orbit className="h-4 w-4" />
          </div>
          {!isNarrow ? (
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-bold tracking-tight text-[var(--foreground)]">{tBrand("name")}</div>
              <div className="text-[11px] text-[var(--subtle-foreground)]">{isPersonal ? tShell("personalSpace") : tShell("enterpriseSpace")}</div>
            </div>
          ) : null}
        </Link>
        {isMobile ? (
          <button
            type="button"
            className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
            onClick={onCloseMobile}
            aria-label={tShell("closeSidebar")}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <WorkspaceSwitcher
        auth={auth}
        isNarrow={isNarrow}
        isPersonal={isPersonal}
        onBeforeNavigate={onBeforeNavigate}
        onRequestCreate={onRequestCreate}
        onCloseMobile={onCloseMobile}
      />

      {!isPersonal ? (
        isNarrow ? (
          <div className="mt-2 flex justify-center" title={`${identity.label} · ${identity.tagline}`}>
            <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
          </div>
        ) : (
          <div className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/55 px-2.5 py-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold text-[var(--secondary-foreground)]">
                {identity.label}
              </div>
              <div className="truncate text-[10px] text-[var(--subtle-foreground)]">{identity.tagline}</div>
            </div>
          </div>
        )
      ) : null}

      <nav className={cn("flex-1 space-y-3 overflow-y-auto py-3.5", isNarrow ? "px-2" : "px-3")}>
        {groups.map((group, groupIndex) => (
          <div key={group.groupLabelKey ?? group.groupLabel} className="space-y-0.5">
            {!isNarrow ? (
              <div className="px-2.5 pb-1 text-[11px] font-medium text-[var(--subtle-foreground)]">
                {group.groupLabelKey ? tShell(group.groupLabelKey) : group.groupLabel}
              </div>
            ) : groupIndex > 0 ? (
              <div className="mx-2 my-1 border-t border-[var(--border)]" />
            ) : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(pathname, item.href);
              const label = item.labelKey ? tNav(item.labelKey) : item.label;
              const badge =
                item.badgeCount && item.badgeCount > 0
                  ? item.badgeCount > 99
                    ? "99+"
                    : String(item.badgeCount)
                  : null;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  title={isNarrow ? `${label}${badge ? ` (${badge})` : ""}` : undefined}
                  aria-current={active ? "page" : undefined}
                  onClick={() => onNavigate(item.href, active)}
                  className={cn(
                    "group relative flex items-center rounded-[10px] text-[13px] font-medium transition-colors duration-150",
                    isNarrow ? "justify-center p-2.5" : "gap-2.5 px-2.5 py-2",
                    active
                      ? "bg-[var(--secondary)] font-semibold text-[var(--primary)]"
                      : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-colors",
                      active ? "text-[var(--primary)]" : "opacity-80 group-hover:opacity-100"
                    )}
                  />
                  {!isNarrow ? <span className="min-w-0 flex-1 truncate">{label}</span> : null}
                  {badge ? (
                    <span
                      className={cn(
                        "flex items-center justify-center rounded-full bg-[var(--status-danger)] font-mono text-[10px] font-semibold leading-none text-[var(--background)]",
                        isNarrow ? "absolute -right-0.5 -top-0.5 h-4 min-w-4 px-1" : "h-4 min-w-4 shrink-0 px-1.5"
                      )}
                    >
                      {badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="space-y-2 border-t border-[var(--border)] p-3">
        {!isNarrow ? (
          <button
            type="button"
            onClick={onOpenPalette}
            className="flex h-9 w-full items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--muted)]/55 px-2.5 text-xs text-[var(--subtle-foreground)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" />
              {tShell("searchOrAction")}
            </span>
            <kbd className="rounded border border-[var(--border-strong)] bg-[var(--card-solid)] px-1.5 py-0.5 font-mono text-[10px] leading-none text-[var(--muted-foreground)]">
              ⌘K
            </kbd>
          </button>
        ) : null}

        {!isMobile ? (
          <button
            type="button"
            onClick={onToggleCollapsed}
            title={isNarrow ? tShell("expandSidebar") : tShell("collapseSidebar")}
            aria-label={isNarrow ? tShell("expandSidebar") : tShell("collapseSidebar")}
            className={cn(
              "flex w-full items-center rounded-[10px] text-xs font-medium text-[var(--subtle-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]",
              isNarrow ? "justify-center p-2" : "gap-2 px-2.5 py-1.5"
            )}
          >
            {isNarrow ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
                <span>{tShell("collapseSidebar")}</span>
              </>
            )}
          </button>
        ) : null}

        <div
          className={cn(
            "flex items-center rounded-xl border border-[var(--border)] bg-[var(--muted)]/45",
            isNarrow ? "flex-col gap-2 p-2" : "justify-between gap-2 px-2 py-2"
          )}
        >
          <Link
            href="/settings?tab=account"
            onClick={onBeforeNavigate}
            title={tShell("accountSecurity")}
            className="flex min-w-0 items-center gap-2.5 rounded-lg transition-opacity hover:opacity-80"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[11px] font-semibold text-[var(--primary-foreground)]">
              {getInitials(auth.user.name)}
            </div>
            {!isNarrow ? (
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[var(--foreground)]">{auth.user.name}</div>
                <div className="truncate text-[11px] text-[var(--subtle-foreground)]">{auth.user.email}</div>
              </div>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={onLogout}
            title={tShell("signOut")}
            aria-label={tShell("signOut")}
            className="rounded-lg p-1.5 text-[var(--subtle-foreground)] transition-colors hover:bg-[var(--card-solid)] hover:text-[var(--status-danger)]"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
