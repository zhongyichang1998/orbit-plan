"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPE_STYLES,
  ROLE_LABELS,
  type AuthContextDTO,
  type NotificationDTO,
  type WorkspaceSummary,
} from "@/types/domain";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";
import { CommandPalette, type CommandNavItem } from "@/components/ui/command-palette";

interface AppShellProps {
  auth: AuthContextDTO;
  initialUnreadNotifications?: number;
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = "orbitplan-sidebar-collapsed";

export function AppShell({
  auth,
  initialUnreadNotifications = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [switcherOpen, setSwitcherOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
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

  // Global Cmd/Ctrl + K shortcut
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

  const triggerRouteBar = () => setNavPulseKey((k) => k + 1);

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
    }
  };

  const isPersonal = auth.activeWorkspace.type === "PERSONAL";

  const navItems: CommandNavItem[] = React.useMemo(
    () =>
      isPersonal
        ? [
            { label: "今日待办", href: "/my-day", icon: Sun, keywords: "todo my day task" },
            { label: "收件箱与待办", href: "/inbox", icon: Inbox, keywords: "inbox list" },
            { label: "周日程", href: "/schedule", icon: CalendarDays, keywords: "calendar week" },
            { label: "个人项目", href: "/projects", icon: FolderKanban, keywords: "project wbs" },
            { label: "数据与通知", href: "/governance", icon: ShieldCheck, keywords: "export notice" },
            { label: "空间设置", href: "/settings", icon: Settings, keywords: "setting workspace" },
          ]
        : [
            { label: "企业工作台", href: "/dashboard", icon: LayoutDashboard, keywords: "home kpi overview" },
            { label: "项目管理", href: "/projects", icon: FolderKanban, keywords: "project wbs kanban gantt" },
            { label: "项目组合 (PPM)", href: "/portfolios", icon: PieChart, keywords: "portfolio program evm demand" },
            { label: "我的任务", href: "/my-tasks", icon: CheckSquare, keywords: "task assigned" },
            { label: "资源与负载", href: "/resources", icon: Gauge, keywords: "resource capacity heatmap" },
            { label: "工时填报", href: "/timesheets", icon: Clock, keywords: "timesheet hours approval" },
            { label: "治理与审计", href: "/governance", icon: ShieldCheck, keywords: "audit webhook export csv excel" },
            { label: "成员与权限", href: "/settings/members", icon: Users, keywords: "member rbac role" },
            { label: "空间设置", href: "/settings", icon: Settings, keywords: "setting workspace" },
          ],
    [isPersonal]
  );

  const activeNavLabel = React.useMemo(() => {
    const matched = navItems.find((item) =>
      item.href === "/settings"
        ? pathname === "/settings"
        : pathname === item.href || pathname.startsWith(`${item.href}/`)
    );
    return matched?.label ?? (pathname.startsWith("/projects/") ? "项目工作区" : "工作台");
  }, [navItems, pathname]);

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
        setCreateError(data.error ?? "创建失败");
        return;
      }
      setCreateOpen(false);
      setNewWsName("");
      setNewWsDesc("");
      triggerRouteBar();
      router.push("/dashboard");
      router.refresh();
    } catch {
      setCreateError("网络异常，请重试");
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
      aria-label="打开通知中心"
      title="站内通知"
      className="group relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--card-solid)]/80 text-[var(--muted-foreground)] transition-all duration-200 hover:border-[var(--primary)]/30 hover:bg-[var(--secondary)]/60 hover:text-[var(--primary)] active:scale-95"
    >
      <Bell className="h-4 w-4 transition-transform duration-200 group-hover:rotate-12" />
      {unreadCount > 0 ? (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm ring-2 ring-[var(--background)]">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      ) : null}
    </button>
  );

  const renderSidebar = (isMobile = false) => {
    const isNarrow = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col">
        {/* Brand */}
        <div
          className={cn(
            "flex h-16 items-center border-b border-[var(--border)]",
            isNarrow ? "justify-center px-2" : "justify-between px-4"
          )}
        >
          <Link
            href={isPersonal ? "/my-day" : "/dashboard"}
            onClick={triggerRouteBar}
            className="group flex items-center gap-2.5"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-300 group-hover:rotate-12 group-hover:scale-105">
              <Orbit className="h-4.5 w-4.5" />
            </div>
            {!isNarrow ? (
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-tight text-[var(--foreground)]">
                  星轨 OrbitPlan
                </div>
                <div className="text-[10px] font-medium text-[var(--muted-foreground)]">
                  清新全周期工作台
                </div>
              </div>
            ) : null}
          </Link>
          {isMobile ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              onClick={() => setMobileOpen(false)}
              aria-label="关闭侧边栏"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Workspace Switcher */}
        <div className={cn("relative border-b border-[var(--border)]", isNarrow ? "p-2" : "p-3")}>
          <button
            type="button"
            title={isNarrow ? `${auth.activeWorkspace.name}（点击切换）` : undefined}
            onClick={() => setSwitcherOpen((prev) => !prev)}
            className={cn(
              "flex w-full items-center rounded-xl border border-[var(--border)] bg-[var(--card-solid)]/80 text-left transition-all duration-200 hover:border-[var(--primary)]/30 hover:bg-[var(--secondary)]/45",
              isNarrow ? "justify-center p-2" : "justify-between gap-2 px-2.5 py-2"
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                  isPersonal
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                )}
              >
                {isPersonal ? <User className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
              </div>
              {!isNarrow ? (
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {auth.activeWorkspace.name}
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {isPersonal ? "个人空间" : `企业空间 · ${ROLE_LABELS[auth.role]}`}
                  </div>
                </div>
              ) : null}
            </div>
            {!isNarrow ? (
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-[var(--muted-foreground)] transition-transform duration-200",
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
                  "orbit-dropdown-in absolute z-30 rounded-2xl border border-[var(--border-strong)] bg-[var(--card-solid)]/96 p-1.5 shadow-[var(--shadow-float)] backdrop-blur-xl",
                  isNarrow
                    ? "left-[calc(100%+8px)] top-2 w-60"
                    : "left-3 right-3 top-[calc(100%-4px)]"
                )}
              >
                <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                  切换工作空间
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
                            ? "bg-[var(--secondary)] font-medium text-[var(--secondary-foreground)]"
                            : "text-[var(--foreground)] hover:bg-[var(--muted)]/80"
                        )}
                      >
                        {ws.type === "PERSONAL" ? (
                          <User className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{ws.name}</div>
                          <div className="text-[10px] text-[var(--muted-foreground)]">
                            {ws.type === "PERSONAL" ? "个人" : ROLE_LABELS[ws.role]}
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
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--primary)] transition-colors hover:bg-[var(--secondary)]/65"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新建企业空间
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Navigation */}
        <nav className={cn("flex-1 space-y-1 overflow-y-auto py-4", isNarrow ? "px-2" : "px-3")}>
          {!isNarrow ? (
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
              {isPersonal ? "个人工作台" : "企业协作"}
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
                  "group relative flex items-center rounded-xl text-sm font-medium transition-all duration-200",
                  isNarrow ? "justify-center p-2.5" : "gap-2.5 px-2.5 py-2",
                  active
                    ? "bg-[var(--secondary)] text-[var(--secondary-foreground)] shadow-[0_1px_4px_rgba(13,148,136,0.08)]"
                    : "text-[var(--muted-foreground)] hover:translate-x-0.5 hover:bg-[var(--muted)]/85 hover:text-[var(--foreground)]"
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--primary)]"
                  />
                ) : null}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-transform duration-200",
                    active ? "scale-105 text-[var(--primary)]" : "group-hover:scale-105"
                  )}
                />
                {!isNarrow ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="border-t border-[var(--border)] p-3">
          {!isMobile ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              title={isNarrow ? "展开侧边栏" : "收起侧边栏"}
              aria-label={isNarrow ? "展开侧边栏" : "收起侧边栏"}
              className={cn(
                "mb-2 flex w-full items-center rounded-xl text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]",
                isNarrow ? "justify-center p-2" : "gap-2 px-2.5 py-1.5"
              )}
            >
              {isNarrow ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4" />
                  <span>收起侧边栏</span>
                </>
              )}
            </button>
          ) : null}
          <div
            className={cn(
              "flex items-center rounded-xl bg-[var(--muted)]/45",
              isNarrow ? "flex-col gap-2 p-2" : "justify-between gap-2 px-2 py-2"
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-white shadow-sm">
                {getInitials(auth.user.name)}
              </div>
              {!isNarrow ? (
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {auth.user.name}
                  </div>
                  <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                    {auth.user.email}
                  </div>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="退出登录"
              aria-label="退出登录"
              className="rounded-lg p-1.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--card-solid)] hover:text-rose-600"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen">
      {/* Top animated progress bar on route/workspace transitions */}
      {navPulseKey > 0 ? <div key={navPulseKey} className="orbit-route-bar" /> : null}

      {/* Desktop Sidebar */}
      <aside
        style={{ transitionTimingFunction: "var(--ease-spring)" }}
        className={cn(
          "hidden shrink-0 border-r border-[var(--border)] bg-[var(--sidebar-bg)] backdrop-blur-xl transition-[width] duration-300 lg:fixed lg:inset-y-0 lg:z-20 lg:block",
          collapsed ? "lg:w-[72px]" : "lg:w-64"
        )}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="orbit-backdrop-in fixed inset-0 bg-slate-900/25 backdrop-blur-[4px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 h-full w-64 border-r border-[var(--border)] bg-[var(--card-solid)]/96 shadow-[var(--shadow-float)] backdrop-blur-xl">
            {renderSidebar(true)}
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div
        style={{ transitionTimingFunction: "var(--ease-spring)" }}
        className={cn(
          "flex min-w-0 flex-1 flex-col transition-[padding] duration-300",
          collapsed ? "lg:pl-[72px]" : "lg:pl-64"
        )}
      >
        {/* Frosted Top Utility Header (Desktop + Mobile) */}
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--topbar-bg)] px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="打开菜单"
              className="rounded-xl border border-[var(--border)] bg-[var(--card-solid)]/80 p-1.5 text-[var(--foreground)] hover:bg-[var(--muted)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="truncate text-sm font-semibold tracking-tight text-[var(--foreground)]">
                {activeNavLabel}
              </span>
              <span className="hidden rounded-full border border-[var(--border)] bg-[var(--card-solid)]/75 px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] sm:inline-flex">
                {isPersonal ? "个人模式" : auth.activeWorkspace.name}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card-solid)]/80 px-2.5 text-xs text-[var(--muted-foreground)] transition-all duration-200 hover:border-[var(--primary)]/30 hover:bg-[var(--card-solid)] hover:text-[var(--foreground)] sm:px-3"
              aria-label="打开快捷搜索与命令面板"
            >
              <Search className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span className="hidden md:inline">快速跳转…</span>
              <kbd className="hidden rounded border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">
                ⌘K
              </kbd>
            </button>
            <ThemeSwitcher compact className="sm:hidden" />
            <ThemeSwitcher className="hidden sm:inline-flex" />
            {bellButton}
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div key={pathname} className="orbit-page-enter mx-auto w-full max-w-[1440px]">
            {children}
          </div>
        </main>
      </div>

      {/* Global Command Palette */}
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
      />

      {/* Notification Center Drawer */}
      <Drawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title="站内通知中心"
        subtitle={`${auth.activeWorkspace.name} · ${unreadCount} 条未读`}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--muted)]/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => handleNotifFilterChange("all")}
                className={cn(
                  "rounded-lg px-2.5 py-1 font-medium transition-all",
                  notifFilter === "all"
                    ? "bg-[var(--card-solid)] text-[var(--foreground)] shadow-sm"
                    : "text-[var(--muted-foreground)]"
                )}
              >
                全部
              </button>
              <button
                type="button"
                onClick={() => handleNotifFilterChange("unread")}
                className={cn(
                  "rounded-lg px-2.5 py-1 font-medium transition-all",
                  notifFilter === "unread"
                    ? "bg-[var(--card-solid)] text-[var(--foreground)] shadow-sm"
                    : "text-[var(--muted-foreground)]"
                )}
              >
                未读 ({unreadCount})
              </button>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={handleMarkAllRead}>
                  <CheckCheck className="h-3.5 w-3.5" />
                  全部已读
                </Button>
              ) : null}
              <Link
                href="/governance?tab=notifications"
                onClick={() => setNotifOpen(false)}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                查看全部
              </Link>
            </div>
          </div>

          {notifLoading ? (
            <div className="py-12 text-center text-xs text-[var(--muted-foreground)]">
              加载通知中…
            </div>
          ) : notifications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] py-12 text-center text-xs text-[var(--muted-foreground)]">
              {notifFilter === "unread" ? "暂无未读通知" : "暂无站内通知"}
            </div>
          ) : (
            <div className="orbit-stagger space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={cn(
                    "surface-interactive rounded-2xl border p-3.5",
                    n.readAt
                      ? "border-[var(--border)] bg-[var(--card-solid)]/85"
                      : "border-[var(--primary)]/25 bg-[var(--secondary)]/55"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium",
                        NOTIFICATION_TYPE_STYLES[n.type]
                      )}
                    >
                      {NOTIFICATION_TYPE_LABELS[n.type]}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] tabular-nums text-[var(--muted-foreground)]">
                        {n.createdAt.slice(5, 16).replace("T", " ")}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteNotif(n.id)}
                        aria-label="删除通知"
                        className="rounded-md p-0.5 text-[var(--muted-foreground)] hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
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
                        <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-rose-500 align-middle" />
                      ) : null}
                      {n.title}
                    </div>
                    {n.body ? (
                      <p className="mt-1 line-clamp-2 text-[11px] text-[var(--muted-foreground)]">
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
        title="新建企业工作空间"
        description="创建独立的组织空间用于团队项目管理与权限隔离"
      >
        <form onSubmit={handleCreateEnterpriseWorkspace} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="ws-name" className="text-xs font-medium text-[var(--foreground)]">
              企业 / 团队名称
            </label>
            <Input
              id="ws-name"
              placeholder="例如：星河研发中心"
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ws-desc" className="text-xs font-medium text-[var(--foreground)]">
              简介（可选）
            </label>
            <Textarea
              id="ws-desc"
              placeholder="简要说明该空间的业务范围或部门定位"
              value={newWsDesc}
              onChange={(e) => setNewWsDesc(e.target.value)}
            />
          </div>
          {createError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {createError}
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "创建中…" : "创建并切换"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
