"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CalendarDays,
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
  PieChart,
  Plus,
  Settings,
  Sun,
  User,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getInitials,
  ROLE_LABELS,
  type AuthContextDTO,
  type WorkspaceSummary,
} from "@/types/domain";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface AppShellProps {
  auth: AuthContextDTO;
  children: React.ReactNode;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function AppShell({ auth, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [switcherOpen, setSwitcherOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [switchingId, setSwitchingId] = React.useState<string | null>(null);
  const [newWsName, setNewWsName] = React.useState("");
  const [newWsDesc, setNewWsDesc] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const isPersonal = auth.activeWorkspace.type === "PERSONAL";

  const navItems: NavItem[] = isPersonal
    ? [
        { label: "今日待办", href: "/my-day", icon: Sun },
        { label: "收件箱与待办", href: "/inbox", icon: Inbox },
        { label: "周日程", href: "/schedule", icon: CalendarDays },
        { label: "个人项目", href: "/projects", icon: FolderKanban },
        { label: "空间设置", href: "/settings", icon: Settings },
      ]
    : [
        { label: "企业工作台", href: "/dashboard", icon: LayoutDashboard },
        { label: "项目管理", href: "/projects", icon: FolderKanban },
        { label: "项目组合 (PPM)", href: "/portfolios", icon: PieChart },
        { label: "我的任务", href: "/my-tasks", icon: CheckSquare },
        { label: "资源与负载", href: "/resources", icon: Gauge },
        { label: "工时填报", href: "/timesheets", icon: Clock },
        { label: "成员与权限", href: "/settings/members", icon: Users },
        { label: "空间设置", href: "/settings", icon: Settings },
      ];

  const handleSwitchWorkspace = async (workspace: WorkspaceSummary) => {
    setSwitcherOpen(false);
    setMobileOpen(false);
    if (workspace.id === auth.activeWorkspace.id) return;
    setSwitchingId(workspace.id);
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

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
        <Link href={isPersonal ? "/my-day" : "/dashboard"} className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
            <Orbit className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
            星轨 OrbitPlan
          </span>
        </Link>
        <button
          type="button"
          className="rounded-md p-1 text-[var(--muted-foreground)] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="关闭侧边栏"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Workspace Switcher */}
      <div className="relative border-b border-[var(--border)] p-3">
        <button
          type="button"
          onClick={() => setSwitcherOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--muted)]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <div
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                isPersonal
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-indigo-50 text-indigo-700"
              )}
            >
              {isPersonal ? <User className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                {auth.activeWorkspace.name}
              </div>
              <div className="text-[11px] text-[var(--muted-foreground)]">
                {isPersonal ? "个人空间" : `企业空间 · ${ROLE_LABELS[auth.role]}`}
              </div>
            </div>
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
        </button>

        {switcherOpen ? (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setSwitcherOpen(false)} />
            <div className="absolute left-3 right-3 top-[calc(100%-4px)] z-30 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-lg">
              <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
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
                        "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs transition-colors",
                        active
                          ? "bg-[var(--secondary)] font-medium text-[var(--secondary-foreground)]"
                          : "text-[var(--foreground)] hover:bg-[var(--muted)]"
                      )}
                    >
                      {ws.type === "PERSONAL" ? (
                        <User className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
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
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--secondary)]/60"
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
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <div className="px-2 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
          {isPersonal ? "个人工作台" : "企业协作"}
        </div>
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
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : "text-slate-600 hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        {!isPersonal ? (
          <div className="mt-6 border-t border-[var(--border)] pt-4">
            <div className="px-2 pb-2 text-[10px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              后续规划模块
            </div>
            <div className="space-y-1 px-2">
              {[
                { name: "审计日志与导出", phase: "P5" },
              ].map((planned) => (
                <div
                  key={planned.name}
                  className="flex items-center justify-between rounded-md px-1.5 py-1 text-xs text-[var(--muted-foreground)]"
                >
                  <span className="truncate">{planned.name}</span>
                  <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[10px] font-medium">
                    {planned.phase}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </nav>

      {/* User Footer */}
      <div className="border-t border-[var(--border)] p-3">
        <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
              {getInitials(auth.user.name)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                {auth.user.name}
              </div>
              <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                {auth.user.email}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="退出登录"
            aria-label="退出登录"
            className="rounded-md p-1.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-rose-600"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--background)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border)] bg-[var(--card)] lg:fixed lg:inset-y-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 h-full w-64 border-r border-[var(--border)] bg-[var(--card)] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-[var(--border)] bg-[var(--card)]/95 px-4 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="打开菜单"
            className="rounded-md p-1.5 text-[var(--foreground)] hover:bg-[var(--muted)]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate text-sm font-semibold text-[var(--foreground)]">
            {auth.activeWorkspace.name}
          </span>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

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
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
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
