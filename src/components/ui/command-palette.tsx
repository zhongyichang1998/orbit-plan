"use client";

import * as React from "react";
import { Building2, CornerDownLeft, Palette, Search, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { FRESH_THEMES, useOrbitTheme, type OrbitThemeId } from "@/components/ui/theme-switcher";
import { ROLE_LABELS, type WorkspaceSummary } from "@/types/domain";

export interface CommandNavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords?: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navItems: CommandNavItem[];
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string;
  onNavigate: (href: string) => void;
  onSwitchWorkspace: (workspace: WorkspaceSummary) => void;
}

interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  keywords: string;
  swatch?: string;
  icon?: React.ComponentType<{ className?: string }>;
  active?: boolean;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  navItems,
  workspaces,
  activeWorkspaceId,
  onNavigate,
  onSwitchWorkspace,
}: CommandPaletteProps) {
  const { theme, setTheme } = useOrbitTheme();
  const [rendered, setRendered] = React.useState(open);
  const [closing, setClosing] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      setQuery("");
      setActiveIndex(0);
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
    if (rendered) {
      setClosing(true);
      const id = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 170);
      return () => window.clearTimeout(id);
    }
  }, [open, rendered]);

  const entries = React.useMemo<PaletteEntry[]>(() => {
    const list: PaletteEntry[] = [
      ...navItems.map((item) => ({
        id: `nav-${item.href}`,
        group: "快速跳转",
        label: item.label,
        subtitle: item.href,
        keywords: `${item.label} ${item.href} ${item.keywords ?? ""}`.toLowerCase(),
        icon: item.icon,
        onSelect: () => {
          onClose();
          onNavigate(item.href);
        },
      })),
      ...workspaces.map((ws) => ({
        id: `ws-${ws.id}`,
        group: "切换工作空间",
        label: ws.name,
        subtitle: ws.type === "PERSONAL" ? "个人空间" : `企业空间 · ${ROLE_LABELS[ws.role]}`,
        keywords: `${ws.name} ${ws.slug} ${ws.type === "PERSONAL" ? "个人 personal" : "企业 enterprise"}`.toLowerCase(),
        icon: ws.type === "PERSONAL" ? User : Building2,
        active: ws.id === activeWorkspaceId,
        onSelect: () => {
          onClose();
          onSwitchWorkspace(ws);
        },
      })),
      ...FRESH_THEMES.map((t) => ({
        id: `theme-${t.id}`,
        group: "清新配色主题",
        label: `主题：${t.label}`,
        subtitle: t.description,
        keywords: `主题 配色 theme ${t.id} ${t.label} ${t.shortLabel} ${t.description}`.toLowerCase(),
        swatch: t.swatch,
        icon: Palette,
        active: theme === (t.id as OrbitThemeId),
        onSelect: () => {
          setTheme(t.id);
          onClose();
        },
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (entry) =>
        entry.keywords.includes(q) ||
        entry.label.toLowerCase().includes(q) ||
        (entry.subtitle ?? "").toLowerCase().includes(q)
    );
  }, [navItems, workspaces, activeWorkspaceId, theme, query, onClose, onNavigate, onSwitchWorkspace, setTheme]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (entries.length === 0 ? 0 : (prev + 1) % entries.length));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          entries.length === 0 ? 0 : (prev - 1 + entries.length) % entries.length
        );
      } else if (e.key === "Enter" && entries[activeIndex]) {
        e.preventDefault();
        entries[activeIndex].onSelect();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, entries, activeIndex, onClose]);

  if (!rendered) return null;

  const grouped: Array<{ name: string; items: Array<PaletteEntry & { flatIndex: number }> }> = [];
  entries.forEach((entry, flatIndex) => {
    let group = grouped.find((g) => g.name === entry.group);
    if (!group) {
      group = { name: entry.group, items: [] };
      grouped.push(group);
    }
    group.items.push({ ...entry, flatIndex });
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="快捷命令面板"
    >
      <div
        className={cn(
          "fixed inset-0 bg-slate-900/20 backdrop-blur-[6px]",
          closing ? "orbit-backdrop-out" : "orbit-backdrop-in"
        )}
        onClick={onClose}
      />
      <div
        className={cn(
          "relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--card-solid)]/95 shadow-[var(--shadow-float)] backdrop-blur-xl",
          closing ? "orbit-dialog-out" : "orbit-dialog-in"
        )}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索页面、切换工作空间或清新配色主题…"
            className="w-full bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
          />
          <kbd className="hidden rounded-md border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted-foreground)] sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="max-h-[56vh] overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--muted-foreground)]">
              未找到匹配「{query}」的指令或页面
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.name} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                  {group.name}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const selected = item.flatIndex === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(item.flatIndex)}
                        onClick={item.onSelect}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors duration-150",
                          selected
                            ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                            : "text-[var(--foreground)] hover:bg-[var(--muted)]/80"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {item.swatch ? (
                            <span
                              className="h-4 w-4 shrink-0 rounded-full ring-2 ring-white/80"
                              style={{ backgroundColor: item.swatch }}
                            />
                          ) : Icon ? (
                            <Icon className="h-4 w-4 shrink-0 opacity-80" />
                          ) : null}
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium">{item.label}</div>
                            {item.subtitle ? (
                              <div className="truncate text-[11px] opacity-70">{item.subtitle}</div>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.active ? (
                            <span className="rounded-full bg-[var(--primary)]/12 px-2 py-0.5 text-[10px] font-medium text-[var(--primary)]">
                              当前
                            </span>
                          ) : null}
                          {selected ? (
                            <CornerDownLeft className="h-3.5 w-3.5 opacity-60" />
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--muted)]/40 px-4 py-2 text-[11px] text-[var(--muted-foreground)]">
          <span>↑↓ 选择 · Enter 执行 · Esc 关闭</span>
          <span>⌘K / Ctrl+K 随时唤醒</span>
        </div>
      </div>
    </div>
  );
}
