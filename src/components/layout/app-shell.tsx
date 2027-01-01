"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { MotionConfig } from "motion/react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { AuthContextDTO, WorkspaceSummary } from "@/types/domain";
import {
  buildNavigation,
  flattenNavGroups,
  resolveRoleIdentity,
  type NavBadges,
  type NavItem,
} from "@/lib/navigation";
import { CommandPalette, type CommandNavItem } from "@/components/ui/command-palette";
import { ClientPortal } from "@/components/ui/client-portal";
import { ShortcutModal } from "@/components/ui/shortcut-modal";
import { useOrbitTheme } from "@/components/ui/theme-switcher";
import { useShellShortcuts } from "@/components/layout/use-shell-shortcuts";
import { SidebarNav, isNavItemActive } from "@/components/layout/sidebar-nav";
import { AppTopbar } from "@/components/layout/app-topbar";
import { WorkspaceCreateDialog } from "@/components/layout/workspace-create-dialog";

interface AppShellProps {
  auth: AuthContextDTO;
  initialUnreadNotifications?: number;
  navBadges?: NavBadges;
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = "orbitplan-sidebar-collapsed";

export function AppShell({
  auth,
  initialUnreadNotifications = 0,
  navBadges,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const tShell = useTranslations("shell");
  const tNav = useTranslations("nav");
  const { resolvedAppearance, setAppearance } = useOrbitTheme();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [shortcutOpen, setShortcutOpen] = React.useState(false);
  const [notifDrawerOpen, setNotifDrawerOpen] = React.useState(false);
  const [navPulseKey, setNavPulseKey] = React.useState(0);

  const isPersonal = auth.activeWorkspace.type === "PERSONAL";
  const { type: workspaceType, role: workspaceRole } = auth.activeWorkspace;

  React.useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  React.useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-space", isPersonal ? "personal" : "enterprise");
    return () => {
      root.setAttribute("data-space", "enterprise");
    };
  }, [isPersonal]);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") setCollapsed(true);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const triggerRouteBar = React.useCallback(() => setNavPulseKey((k) => k + 1), []);

  useShellShortcuts({
    paletteOpen,
    createOpen,
    notifDrawerOpen,
    resolvedAppearance,
    setAppearance,
    setPaletteOpen,
    setShortcutOpen,
    triggerRouteBar,
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const groups = React.useMemo(
    () =>
      buildNavigation({
        workspaceType,
        role: workspaceRole,
        permissions: auth.permissions,
        navBadges,
      }),
    [workspaceType, workspaceRole, auth.permissions, navBadges]
  );
  const identity = React.useMemo(
    () => resolveRoleIdentity(workspaceType, workspaceRole),
    [workspaceType, workspaceRole]
  );
  const flatItems = React.useMemo(() => flattenNavGroups(groups), [groups]);
  const resolveLabel = React.useCallback(
    (item: NavItem) => (item.labelKey ? tNav(item.labelKey) : item.label),
    [tNav]
  );
  const commandNavItems: CommandNavItem[] = React.useMemo(
    () =>
      flatItems.map((item) => ({
        label: resolveLabel(item),
        href: item.href,
        icon: item.icon,
        keywords: item.keywords,
      })),
    [flatItems, resolveLabel]
  );

  const activeNavLabel = React.useMemo(() => {
    const matched = flatItems.find((item) => isNavItemActive(pathname, item.href));
    if (matched) return resolveLabel(matched);
    if (pathname.startsWith("/projects/")) return tNav("projectWorkspace");
    const fallbackEntries: Array<[string, string]> = [
      ["/settings/members", "members"],
      ["/portfolios", "portfolios"],
      ["/governance", "governance"],
      ["/resources", "resources"],
    ];
    const fallback = fallbackEntries.find(([prefix]) => pathname.startsWith(prefix));
    return fallback ? tNav(fallback[1]) : tNav("workspace");
  }, [flatItems, pathname, resolveLabel, tNav]);

  const handleNavigate = (href: string, active: boolean) => {
    setMobileOpen(false);
    if (!active) triggerRouteBar();
  };

  const handleLogout = async () => {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const handleSwitchWorkspaceFromPalette = async (workspace: WorkspaceSummary) => {
    if (workspace.id === auth.activeWorkspace.id) return;
    triggerRouteBar();
    const res = await fetch("/api/v1/workspaces/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId: workspace.id }),
    });
    if (res.ok) {
      toast.success(tShell("switchedWorkspace", { name: workspace.name }));
      router.push(workspace.type === "PERSONAL" ? "/my-day" : "/dashboard");
      router.refresh();
    }
  };

  const renderSidebar = (isMobile: boolean) => {
    const isNarrow = !isMobile && collapsed;
    return (
      <SidebarNav
        auth={auth}
        groups={groups}
        identity={identity}
        pathname={pathname}
        isPersonal={isPersonal}
        isNarrow={isNarrow}
        isMobile={isMobile}
        onRequestCreate={() => setCreateOpen(true)}
        onBeforeNavigate={triggerRouteBar}
        onNavigate={handleNavigate}
        onOpenPalette={() => setPaletteOpen(true)}
        onToggleCollapsed={toggleCollapsed}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={handleLogout}
      />
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen">
        {navPulseKey > 0 ? <div key={navPulseKey} className="orbit-route-bar" /> : null}

        <aside
          style={{ transitionTimingFunction: "var(--ease-spring)" }}
          className={cn(
            "hidden shrink-0 border-r border-[var(--border)] bg-[var(--sidebar-bg)] backdrop-blur-xl transition-[width] duration-300 lg:fixed lg:inset-y-0 lg:z-20 lg:block",
            collapsed ? "lg:w-[72px]" : "lg:w-[248px]"
          )}
        >
          {renderSidebar(false)}
        </aside>

        {mobileOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="orbit-backdrop-in fixed inset-0 bg-[var(--backdrop-scrim)] backdrop-blur-[4px]"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-50 h-full w-[248px] border-r border-[var(--border)] bg-[var(--card-elevated)] shadow-[var(--shadow-float)] backdrop-blur-2xl">
              {renderSidebar(true)}
            </aside>
          </div>
        ) : null}

        <div
          style={{ transitionTimingFunction: "var(--ease-spring)" }}
          className={cn(
            "flex min-w-0 flex-1 flex-col transition-[padding] duration-300",
            collapsed ? "lg:pl-[72px]" : "lg:pl-[248px]"
          )}
        >
          <AppTopbar
            auth={auth}
            activeNavLabel={activeNavLabel}
            isPersonal={isPersonal}
            initialUnreadNotifications={initialUnreadNotifications}
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenShortcuts={() => setShortcutOpen(true)}
            onOpenMobileMenu={() => setMobileOpen(true)}
            notificationOpen={notifDrawerOpen}
            onNotificationOpenChange={setNotifDrawerOpen}
            onBeforeNavigate={triggerRouteBar}
          />

          {auth.user.mustChangePassword && pathname !== "/settings" ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2.5 text-[13px] text-[var(--status-warning)] sm:px-6 lg:px-8"
            >
              <span>{tShell("mustChangePasswordBanner")}</span>
              <Link href="/settings?tab=account" className="font-semibold underline underline-offset-2">
                {tShell("changeNow")}
              </Link>
            </div>
          ) : null}

          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <div key={pathname} className="orbit-page-enter mx-auto w-full max-w-[1440px]">
              {children}
            </div>
          </main>
        </div>

        <ClientPortal>
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            navItems={commandNavItems}
            workspaces={auth.workspaces}
            activeWorkspaceId={auth.activeWorkspace.id}
            onNavigate={(href) => {
              triggerRouteBar();
              router.push(href);
            }}
            onSwitchWorkspace={handleSwitchWorkspaceFromPalette}
            onCreateWorkspace={() => setCreateOpen(true)}
            onOpenShortcuts={() => setShortcutOpen(true)}
          />
        </ClientPortal>

        <ShortcutModal open={shortcutOpen} onClose={() => setShortcutOpen(false)} />

        <WorkspaceCreateDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onBeforeNavigate={triggerRouteBar}
        />
      </div>
    </MotionConfig>
  );
}
