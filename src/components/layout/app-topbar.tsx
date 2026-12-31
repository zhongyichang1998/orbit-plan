"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Keyboard, Menu, Search } from "lucide-react";
import type { AuthContextDTO } from "@/types/domain";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";
import { NotificationCenter } from "@/components/layout/notification-center";

interface AppTopbarProps {
  auth: AuthContextDTO;
  activeNavLabel: string;
  isPersonal: boolean;
  initialUnreadNotifications: number;
  notificationOpen: boolean;
  onNotificationOpenChange: (open: boolean) => void;
  onOpenPalette: () => void;
  onOpenShortcuts: () => void;
  onOpenMobileMenu: () => void;
  onBeforeNavigate: () => void;
}

export function AppTopbar({
  auth,
  activeNavLabel,
  isPersonal,
  initialUnreadNotifications,
  notificationOpen,
  onNotificationOpenChange,
  onOpenPalette,
  onOpenShortcuts,
  onOpenMobileMenu,
  onBeforeNavigate,
}: AppTopbarProps) {
  const tShell = useTranslations("shell");

  return (
    <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--topbar-bg)] px-4 backdrop-blur-2xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label={tShell("openMenu")}
          className="rounded-[10px] border border-[var(--border)] bg-[var(--card-solid)] p-1.5 text-[var(--foreground)] hover:bg-[var(--muted)] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-[13.5px] font-semibold tracking-tight text-[var(--foreground)]">
            {activeNavLabel}
          </span>
          <span className="hidden rounded-full border border-[var(--border)] bg-[var(--muted)]/70 px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] sm:inline-flex">
            {isPersonal ? tShell("personalMode") : auth.activeWorkspace.name}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenPalette}
          className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--card-solid)] px-2.5 text-xs text-[var(--muted-foreground)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] sm:px-3"
          aria-label={tShell("searchPlaceholder")}
        >
          <Search className="h-3.5 w-3.5 text-[var(--primary)]" />
          <span className="hidden md:inline">{tShell("searchPlaceholder")}</span>
          <kbd className="hidden rounded border border-[var(--border-strong)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] leading-none sm:inline-block">
            ⌘K
          </kbd>
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label={tShell("shortcuts")}
          title={`${tShell("shortcuts")} (?)`}
          className="hidden h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--card-solid)] text-[var(--muted-foreground)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] sm:inline-flex"
        >
          <Keyboard className="h-4 w-4" />
        </button>
        <ThemeSwitcher compact showDensity className="sm:hidden" />
        <ThemeSwitcher showDensity className="hidden sm:inline-flex" />
        <NotificationCenter
          auth={auth}
          initialUnreadNotifications={initialUnreadNotifications}
          open={notificationOpen}
          onOpenChange={onNotificationOpenChange}
          onBeforeNavigate={onBeforeNavigate}
        />
      </div>
    </header>
  );
}
