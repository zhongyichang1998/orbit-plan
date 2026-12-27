"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { MotionConfig } from "motion/react";
import { toast } from "sonner";
import {
  Bell,
  Building2,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  Clock,
  FolderKanban,
  Gauge,
  Inbox,
  Keyboard,
  LayoutDashboard,
  LogOut,
  Menu,
  Orbit,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getInitials,
  NOTIFICATION_TYPE_STYLES,
  type AuthContextDTO,
  type NotificationDTO,
  type WorkspaceSummary,
} from "@/types/domain";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ThemeSwitcher, useOrbitTheme } from "@/components/ui/theme-switcher";
import { CommandPalette, type CommandNavItem } from "@/components/ui/command-palette";
import { ShortcutModal } from "@/components/ui/shortcut-modal";

interface AppShellProps {
  auth: AuthContextDTO;
  initialUnreadNotifications?: number;
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = "orbitplan-sidebar-collapsed";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function AppShell({
  auth,
  initialUnreadNotifications = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const tBrand = useTranslations("brand");
  const tNav = useTranslations("nav");
  const tShell = useTranslations("shell");
  const tDomain = useTranslations("domain");
  const { resolvedAppearance, setAppearance } = useOrbitTheme();

  React.useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const [switcherOpen, setSwitcherOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [shortcutOpen, setShortcutOpen] = React.useState(false);
  const [navPulseKey, setNavPulseKey] = React.useState(0);
  const [switchingId, setSwitchingId] = React.useState<string | null>(null);
  const [newWsName, setNewWsName] = React.useState("");
  const [newWsDesc, setNewWsDesc] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  // Notification Drawer State
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadNotifications);
  const [notifFilter, setNotifFilter] = React.useState<"all" | "unread">("all");
  const [notifications, setNotifications] = React.useState<NotificationDTO[]>([]);
  const [notifLoading, setNotifLoading] = React.useState(false);

  const gChordRef = React.useRef<number>(0);
  const isPersonal = auth.activeWorkspace.type === "PERSONAL";

  // Sync dual-space atmosphere (enterprise vs personal)
  React.useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-space", isPersonal ? "personal" : "enterprise");
    return () => {
      root.setAttribute("data-space", "enterprise");
    };
  }, [isPersonal]);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  React.useEffect(() => {
    setUnreadCount(initialUnreadNotifications);
  }, [initialUnreadNotifications, auth.activeWorkspace.id]);

  const triggerRouteBar = React.useCallback(() => setNavPulseKey((k) => k + 1), []);

  // Global keyboard shortcuts (Cmd/Ctrl+K, ?, D, G chords)
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShortcutOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (paletteOpen || createOpen || notifOpen) {
        return;
      }

      if (e.key === "?") {
        e.preventDefault();
        setShortcutOpen((prev) => !prev);
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === "d" && Date.now() - gChordRef.current > 900) {
        const next = resolvedAppearance === "dark" ? "light" : "dark";
        setAppearance(next);
        toast.success(next === "dark" ? tShell("switchedDark") : tShell("switchedLight"));
        return;
      }

      if (lower === "g") {
        gChordRef.current = Date.now();
        return;
      }

      if (Date.now() - gChordRef.current <= 900) {
        gChordRef.current = 0;
        const routes: Record<string, string> = {
          d: "/dashboard",
          p: "/projects",
          o: "/portfolios",
          r: "/resources",
          t: "/timesheets",
          m: "/my-day",
        };
        const targetHref = routes[lower];
        if (targetHref) {
          e.preventDefault();
          triggerRouteBar();
          router.push(targetHref);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    paletteOpen,
    createOpen,
    notifOpen,
    resolvedAppearance,
    setAppearance,
    router,
    triggerRouteBar,
    tShell,
  ]);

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

  const loadNotifications = React.useCallback(async (filter: "all" | "unread") => {
    setNotifLoading(true);
    try {
      const res = await fetch(`/api/v1/notifications?filter=${filter}&limit=30`);
      if (res.ok) {
        const data = (await res.json()) as {
          notifications: NotificationDTO[];
          unreadCount: number;
        };
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      }
    } finally {
      setNotifLoading(false);
    }
  }, []);

  const openNotificationDrawer = () => {
    setNotifOpen(true);
    void loadNotifications(notifFilter);
  };

  const handleNotifFilterChange = (next: "all" | "unread") => {
    setNotifFilter(next);
    void loadNotifications(next);
  };

  const handleMarkAllRead = async () => {
    const res = await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_ALL_READ" }),
    });
    if (res.ok) {
      const data = (await res.json()) as { unreadCount: number };
      setUnreadCount(data.unreadCount);
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        notifFilter === "unread"
          ? []
          : prev.map((n) => ({ ...n, readAt: n.readAt ?? nowIso }))
      );
      toast.success(tShell("notifAllMarkedRead"));
    }
  };

  const handleMarkRead = async (notif: NotificationDTO, navigate = false) => {
    if (!notif.readAt) {
      const res = await fetch(`/api/v1/notifications/${notif.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ read: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as { unreadCount: number };
        setUnreadCount(data.unreadCount);
        setNotifications((prev) =>
          notifFilter === "unread"
            ? prev.filter((item) => item.id !== notif.id)
            : prev.map((item) =>
                item.id === notif.id
                  ? { ...item, readAt: new Date().toISOString() }
                  : item
              )
        );
      }
    }
    if (navigate && notif.linkUrl) {
      setNotifOpen(false);
      triggerRouteBar();
      router.push(notif.linkUrl);
    }
  };

  const handleDeleteNotif = async (id: string) => {
    const res = await fetch(`/api/v1/notifications/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { unreadCount: number };
      setUnreadCount(data.unreadCount);
      setNotifications((prev) => prev.filter((item) => item.id !== id));
      toast.success(tShell("notifDeleted"));
    }
  };

  const navItems: CommandNavItem[] = React.useMemo(
    () =>
      isPersonal
        ? [
            { label: tNav("myDay"), href: "/my-day", icon: Sun, keywords: "todo my day task 今日待办" },
            { label: tNav("inbox"), href: "/inbox", icon: Inbox, keywords: "inbox list 收件箱 待办" },
            { label: tNav("schedule"), href: "/schedule", icon: CalendarDays, keywords: "calendar week 周日程" },
            { label: tNav("personalProjects"), href: "/projects", icon: FolderKanban, keywords: "project wbs 个人项目" },
            { label: tNav("dataAndNotices"), href: "/governance", icon: ShieldCheck, keywords: "export notice 数据 通知" },
            { label: tNav("workspaceSettings"), href: "/settings", icon: Settings, keywords: "setting workspace 空间设置" },
          ]
        : [
            { label: tNav("dashboard"), href: "/dashboard", icon: LayoutDashboard, keywords: "home kpi overview 工作台" },
            { label: tNav("projects"), href: "/projects", icon: FolderKanban, keywords: "project wbs kanban gantt 项目管理" },
            { label: tNav("portfolios"), href: "/portfolios", icon: PieChart, keywords: "portfolio program evm demand 项目组合" },
            { label: tNav("myTasks"), href: "/my-tasks", icon: CheckSquare, keywords: "task assigned 我的任务" },
            { label: tNav("resources"), href: "/resources", icon: Gauge, keywords: "resource capacity heatmap 资源 负载" },
            { label: tNav("timesheets"), href: "/timesheets", icon: Clock, keywords: "timesheet hours approval 工时填报" },
            { label: tNav("governance"), href: "/governance", icon: ShieldCheck, keywords: "audit webhook export csv excel 治理 审计" },
            { label: tNav("members"), href: "/settings/members", icon: Users, keywords: "member rbac role 成员 权限" },
            { label: tNav("workspaceSettings"), href: "/settings", icon: Settings, keywords: "setting workspace 空间设置" },
          ],
    [isPersonal, tNav]
  );

  const activeNavLabel = React.useMemo(() => {
    const matched = navItems.find((item) =>
      item.href === "/settings"
        ? pathname === "/settings"
        : pathname === item.href || pathname.startsWith(`${item.href}/`)
    );
    return matched?.label ?? (pathname.startsWith("/projects/") ? tNav("projectWorkspace") : tNav("workspace"));
  }, [navItems, pathname, tNav]);

  const handleSwitchWorkspace = async (workspace: WorkspaceSummary) => {
    setSwitcherOpen(false);
    setMobileOpen(false);
    if (workspace.id === auth.activeWorkspace.id) return;
    setSwitchingId(workspace.id);
    triggerRouteBar();
    try {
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
    } finally {
      setSwitchingId(null);
    }
  };

  const handleCreateEnterpriseWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/v1/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newWsName,
          description: newWsDesc || null,
          switchToNew: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error ?? tShell("createWorkspaceFailed"));
        return;
      }
      toast.success(tShell("createdWorkspace", { name: newWsName }));
      setCreateOpen(false);
      setNewWsName("");
      setNewWsDesc("");
      triggerRouteBar();
      router.push("/dashboard");
      router.refresh();
    } catch {
      setCreateError(tShell("networkError"));
    } finally {
      setCreating(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const bellButton = (
    <button
      type="button"
      onClick={openNotificationDrawer}
      aria-label={tShell("notifications")}
      title={tShell("notifications")}
      className="group relative flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--card-solid)] text-[var(--muted-foreground)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] active:scale-95"
    >
      <Bell className="h-4 w-4 transition-transform duration-200 group-hover:rotate-6" />
      {unreadCount > 0 ? (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-danger)] px-1 font-mono text-[10px] font-semibold leading-none text-[var(--background)] ring-2 ring-[var(--background)]">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      ) : null}
    </button>
  );

  const renderSidebar = (isMobile = false) => {
    const isNarrow = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col">
        {/* Brand Lockup */}
        <div
          className={cn(
            "flex h-14 items-center border-b border-[var(--border)]",
            isNarrow ? "justify-center px-2" : "justify-between px-4"
          )}
        >
          <Link
            href={isPersonal ? "/my-day" : "/dashboard"}
            onClick={triggerRouteBar}
            className="group flex items-center gap-2.5"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-200 group-hover:scale-105">
              <Orbit className="h-4 w-4" />
            </div>
            {!isNarrow ? (
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-bold tracking-tight text-[var(--foreground)]">
                  {tBrand("name")}
                </div>
                <div className="text-[11px] text-[var(--subtle-foreground)]">
                  {isPersonal ? tShell("personalSpace") : tShell("enterpriseSpace")}
                </div>
              </div>
            ) : null}
          </Link>
          {isMobile ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              onClick={() => setMobileOpen(false)}
              aria-label={tShell("closeSidebar")}
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Workspace Switcher */}
        <div className={cn("relative border-b border-[var(--border)]", isNarrow ? "p-2" : "p-3")}>
          <button
            type="button"
            title={isNarrow ? tShell("switchWorkspaceHint", { name: auth.activeWorkspace.name }) : undefined}
            onClick={() => setSwitcherOpen((prev) => !prev)}
            className={cn(
              "flex w-full items-center rounded-xl border border-[var(--border)] bg-[var(--card-solid)] text-left shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/60",
              isNarrow ? "justify-center p-2" : "justify-between gap-2 px-2.5 py-2"
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)]">
                {isPersonal ? <User className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
              </div>
              {!isNarrow ? (
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {auth.activeWorkspace.name}
                  </div>
                  <div className="truncate text-[11px] text-[var(--subtle-foreground)]">
                    {isPersonal ? tShell("personalWorkspaceLabel") : tDomain(`roles.${auth.role}`)}
                  </div>
                </div>
              ) : null}
            </div>
            {!isNarrow ? (
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 shrink-0 text-[var(--subtle-foreground)] transition-transform duration-200",
                  switcherOpen && "rotate-180 text-[var(--primary)]"
                )}
              />
            ) : null}
          </button>

          {switcherOpen ? (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setSwitcherOpen(false)} />
              <div
                className={cn(
                  "orbit-dropdown-in absolute z-30 rounded-2xl border border-[var(--border-strong)] bg-[var(--card-elevated)] p-1.5 shadow-[var(--shadow-float)] backdrop-blur-2xl",
                  isNarrow
                    ? "left-[calc(100%+8px)] top-2 w-60"
                    : "left-3 right-3 top-[calc(100%-4px)]"
                )}
              >
                <div className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-[var(--subtle-foreground)]">
                  {tShell("switchWorkspace")}
                </div>
                <div className="max-h-56 space-y-0.5 overflow-y-auto">
                  {auth.workspaces.map((ws) => {
                    const active = ws.id === auth.activeWorkspace.id;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        disabled={switchingId === ws.id}
                        onClick={() => handleSwitchWorkspace(ws)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors",
                          active
                            ? "bg-[var(--secondary)] font-semibold text-[var(--secondary-foreground)]"
                            : "text-[var(--foreground)] hover:bg-[var(--muted)]"
                        )}
                      >
                        {ws.type === "PERSONAL" ? (
                          <User className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                        ) : (
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{ws.name}</div>
                          <div className="text-[11px] font-normal text-[var(--subtle-foreground)]">
                            {ws.type === "PERSONAL"
                              ? tShell("personalShort")
                              : tDomain(`roles.${ws.role}`)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 border-t border-[var(--border)] pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      setCreateOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--primary)] transition-colors hover:bg-[var(--secondary)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {tShell("createWorkspaceShort")}
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Navigation */}
        <nav className={cn("flex-1 space-y-0.5 overflow-y-auto py-3.5", isNarrow ? "px-2" : "px-3")}>
          {!isNarrow ? (
            <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[var(--subtle-foreground)]">
              {isPersonal ? tShell("navGroupPersonal") : tShell("navGroupEnterprise")}
            </div>
          ) : null}
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/settings"
                ? pathname === "/settings"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={isNarrow ? item.label : undefined}
                onClick={() => {
                  setMobileOpen(false);
                  if (!active) triggerRouteBar();
                }}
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
                {!isNarrow ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Utility + User Profile */}
        <div className="space-y-2 border-t border-[var(--border)] p-3">
          {!isNarrow ? (
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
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
              onClick={toggleCollapsed}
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
              onClick={() => {
                setMobileOpen(false);
                triggerRouteBar();
              }}
              title={tShell("accountSecurity")}
              className="flex min-w-0 items-center gap-2.5 rounded-lg transition-opacity hover:opacity-80"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[11px] font-semibold text-[var(--primary-foreground)]">
                {getInitials(auth.user.name)}
              </div>
              {!isNarrow ? (
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {auth.user.name}
                  </div>
                  <div className="truncate text-[11px] text-[var(--subtle-foreground)]">
                    {auth.user.email}
                  </div>
                </div>
              ) : null}
            </Link>
            <button
              type="button"
              onClick={handleLogout}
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
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen">
        {/* Top animated progress bar on route/workspace transitions */}
        {navPulseKey > 0 ? <div key={navPulseKey} className="orbit-route-bar" /> : null}

        {/* Desktop Sidebar */}
        <aside
          style={{ transitionTimingFunction: "var(--ease-spring)" }}
          className={cn(
            "hidden shrink-0 border-r border-[var(--border)] bg-[var(--sidebar-bg)] backdrop-blur-xl transition-[width] duration-300 lg:fixed lg:inset-y-0 lg:z-20 lg:block",
            collapsed ? "lg:w-[72px]" : "lg:w-[248px]"
          )}
        >
          {renderSidebar(false)}
        </aside>

        {/* Mobile Drawer */}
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

        {/* Main Content */}
        <div
          style={{ transitionTimingFunction: "var(--ease-spring)" }}
          className={cn(
            "flex min-w-0 flex-1 flex-col transition-[padding] duration-300",
            collapsed ? "lg:pl-[72px]" : "lg:pl-[248px]"
          )}
        >
          {/* Frosted Top Utility Bar */}
          <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--topbar-bg)] px-4 backdrop-blur-2xl sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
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
                onClick={() => setPaletteOpen(true)}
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
                onClick={() => setShortcutOpen(true)}
                aria-label={tShell("shortcuts")}
                title={`${tShell("shortcuts")} (?)`}
                className="hidden h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--card-solid)] text-[var(--muted-foreground)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] sm:inline-flex"
              >
                <Keyboard className="h-4 w-4" />
              </button>
              <ThemeSwitcher compact showDensity className="sm:hidden" />
              <ThemeSwitcher showDensity className="hidden sm:inline-flex" />
              {bellButton}
            </div>
          </header>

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

        {/* Full Action Command Center */}
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          navItems={navItems}
          workspaces={auth.workspaces}
          activeWorkspaceId={auth.activeWorkspace.id}
          onNavigate={(href) => {
            triggerRouteBar();
            router.push(href);
          }}
          onSwitchWorkspace={handleSwitchWorkspace}
          onCreateWorkspace={() => setCreateOpen(true)}
          onOpenShortcuts={() => setShortcutOpen(true)}
        />

        {/* Keyboard Shortcut Cheat Sheet */}
        <ShortcutModal open={shortcutOpen} onClose={() => setShortcutOpen(false)} />

        {/* Notification Center Drawer */}
        <Drawer
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          title={tShell("notifCenterTitle")}
          subtitle={tShell("notifUnreadSummary", {
            workspace: auth.activeWorkspace.name,
            count: unreadCount,
          })}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--muted)] p-[3px] text-xs">
                <button
                  type="button"
                  onClick={() => handleNotifFilterChange("all")}
                  className={cn(
                    "rounded-full px-3 py-1 font-medium transition-all",
                    notifFilter === "all"
                      ? "bg-[var(--pill-active-bg)] text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                      : "text-[var(--muted-foreground)]"
                  )}
                >
                  {tShell("notifFilterAll")}
                </button>
                <button
                  type="button"
                  onClick={() => handleNotifFilterChange("unread")}
                  className={cn(
                    "rounded-full px-3 py-1 font-medium transition-all",
                    notifFilter === "unread"
                      ? "bg-[var(--pill-active-bg)] text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                      : "text-[var(--muted-foreground)]"
                  )}
                >
                  {tShell("notifFilterUnread", { count: unreadCount })}
                </button>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 ? (
                  <Button type="button" variant="outline" size="sm" onClick={handleMarkAllRead}>
                    <CheckCheck className="h-3.5 w-3.5" />
                    {tShell("notifMarkAllRead")}
                  </Button>
                ) : null}
                <Link
                  href="/governance?tab=notifications"
                  onClick={() => setNotifOpen(false)}
                  className="text-xs font-medium text-[var(--primary)] hover:underline"
                >
                  {tShell("viewAll")}
                </Link>
              </div>
            </div>

            {notifLoading ? (
              <div className="space-y-3 py-2">
                <Skeleton className="h-20 w-full rounded-2xl" />
                <Skeleton className="h-20 w-full rounded-2xl" />
                <Skeleton className="h-20 w-full rounded-2xl" />
              </div>
            ) : notifications.length === 0 ? (
              <EmptyState
                compact
                title={
                  notifFilter === "unread"
                    ? tShell("notifEmptyUnreadTitle")
                    : tShell("notifEmptyAllTitle")
                }
                description={
                  notifFilter === "unread"
                    ? tShell("notifEmptyUnreadDesc")
                    : tShell("notifEmptyAllDesc")
                }
              />
            ) : (
              <div className="orbit-stagger space-y-2.5">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={cn(
                      "surface-interactive rounded-2xl border p-3.5",
                      n.readAt
                        ? "border-[var(--border)] bg-[var(--card-solid)]"
                        : "border-[var(--primary)]/25 bg-[var(--secondary)]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          NOTIFICATION_TYPE_STYLES[n.type]
                        )}
                      >
                        {tDomain(`notificationTypes.${n.type}`)}
                      </span>
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-[11px] text-[var(--subtle-foreground)]">
                          {n.createdAt.slice(5, 16).replace("T", " ")}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteNotif(n.id)}
                          aria-label={tShell("notifDelete")}
                          className="rounded-md p-0.5 text-[var(--subtle-foreground)] transition-colors hover:text-[var(--status-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n, Boolean(n.linkUrl))}
                      className="mt-2 block w-full text-left"
                    >
                      <div className="text-xs font-semibold text-[var(--foreground)] hover:text-[var(--primary)]">
                        {!n.readAt ? (
                          <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--status-danger)] align-middle" />
                        ) : null}
                        {n.title}
                      </div>
                      {n.body ? (
                        <p className="mt-1 line-clamp-2 text-xs text-[var(--muted-foreground)]">
                          {n.body}
                        </p>
                      ) : null}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Drawer>

        {/* Create Enterprise Workspace Dialog */}
        <Dialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title={tShell("createWorkspace")}
          description={tShell("createWorkspaceDesc")}
        >
          <form onSubmit={handleCreateEnterpriseWorkspace} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ws-name" className="text-xs font-medium text-[var(--foreground)]">
                {tShell("workspaceNameLabel")}
              </label>
              <Input
                id="ws-name"
                placeholder={tShell("workspaceNamePlaceholder")}
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ws-desc" className="text-xs font-medium text-[var(--foreground)]">
                {tShell("workspaceDescLabel")}
              </label>
              <Textarea
                id="ws-desc"
                placeholder={tShell("workspaceDescPlaceholder")}
                value={newWsDesc}
                onChange={(e) => setNewWsDesc(e.target.value)}
              />
            </div>
            {createError ? (
              <div className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
                {createError}
              </div>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                {tShell("cancel")}
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? tShell("creating") : tShell("createAndSwitch")}
              </Button>
            </div>
          </form>
        </Dialog>
      </div>
    </MotionConfig>
  );
}
