"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Building2,
  FileText,
  FolderKanban,
  Lightbulb,
  ListChecks,
  RotateCw,
  ShieldAlert,
  CornerDownLeft,
  Keyboard,
  Maximize2,
  Monitor,
  Moon,
  Palette,
  Plus,
  Search,
  Sun,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ORBIT_ACCENTS,
  useOrbitTheme,
  type OrbitAccentId,
  type OrbitAppearance,
} from "@/components/ui/theme-switcher";
import {
  ROLE_LABELS,
  type GlobalSearchItemDTO,
  type WorkspaceSummary,
} from "@/types/domain";

const SEARCH_TYPES = ["project", "task", "demand", "raid", "deliverable"] as const;
const SEARCH_GROUP_LABELS: Record<string, string> = {
  project: "项目",
  task: "任务",
  demand: "需求",
  raid: "风险议题",
  deliverable: "交付物",
};
const SEARCH_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  project: FolderKanban,
  task: ListChecks,
  demand: Lightbulb,
  raid: ShieldAlert,
  deliverable: FileText,
};
const SEARCH_DEBOUNCE_MS = 200;
const SEARCH_MAX_QUERY = 80;

type SearchStatus = "idle" | "loading" | "success" | "error";

function Highlight({ text, term }: { text: string; term: string }) {
  const t = term.trim();
  if (!t) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(t.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-[3px] bg-[var(--primary)]/15 px-0.5 text-[var(--primary)]">
        {text.slice(idx, idx + t.length)}
      </mark>
      {text.slice(idx + t.length)}
    </>
  );
}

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
  onCreateWorkspace?: () => void;
  onOpenShortcuts?: () => void;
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
  code?: string;
  isSearch?: boolean;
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
  onCreateWorkspace,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const {
    appearance,
    resolvedAppearance,
    setAppearance,
    accent,
    setAccent,
    density,
    setDensity,
  } = useOrbitTheme();
  const [rendered, setRendered] = React.useState(open);
  const [closing, setClosing] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const router = useRouter();
  const [searchItems, setSearchItems] = React.useState<GlobalSearchItemDTO[]>([]);
  const [searchStatus, setSearchStatus] = React.useState<SearchStatus>("idle");
  const [retryNonce, setRetryNonce] = React.useState(0);
  const trimmedQuery = query.trim();
  const searchable = trimmedQuery.length >= 1 && trimmedQuery.length <= SEARCH_MAX_QUERY;

  React.useEffect(() => {
    if (!open || !searchable) {
      setSearchItems([]);
      setSearchStatus("idle");
      return;
    }
    setSearchStatus("loading");
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: trimmedQuery,
          types: SEARCH_TYPES.join(","),
          limit: "20",
        });
        const res = await fetch(`/api/v1/search?${params.toString()}`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { items?: GlobalSearchItemDTO[] };
        if (controller.signal.aborted) return;
        setSearchItems(Array.isArray(data.items) ? data.items : []);
        setSearchStatus("success");
      } catch (err) {
        if (controller.signal.aborted || (err as Error)?.name === "AbortError") return;
        setSearchItems([]);
        setSearchStatus("error");
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, searchable, trimmedQuery, retryNonce]);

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
    const appearanceActions: Array<{
      id: OrbitAppearance;
      label: string;
      desc: string;
      icon: React.ComponentType<{ className?: string }>;
      kw: string;
    }> = [
      { id: "light", label: "外观：温润瓷白浅色", desc: "Porcelain Light", icon: Sun, kw: "light 浅色 瓷白 日间" },
      { id: "dark", label: "外观：曜石深色模式", desc: "Obsidian Dark", icon: Moon, kw: "dark 深色 暗黑 曜石 夜间" },
      { id: "system", label: "外观：跟随系统偏好", desc: "System Auto", icon: Monitor, kw: "system auto 跟随系统" },
    ];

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
      ...(onCreateWorkspace
        ? [
            {
              id: "act-create-ws",
              group: "快捷行动",
              label: "新建企业工作空间",
              subtitle: "创建独立的团队协作与治理租户",
              keywords: "create new workspace 新建 企业 空间 租户",
              icon: Plus,
              onSelect: () => {
                onClose();
                onCreateWorkspace();
              },
            },
          ]
        : []),
      {
        id: "act-toggle-density",
        group: "快捷行动",
        label: `切换信息密度（当前：${density === "balanced" ? "优雅平衡" : "高效紧凑"}）`,
        subtitle: "影响工作台表格、甘特图与卡片留白",
        keywords: "density compact balanced 密度 紧凑 优雅 留白",
        icon: Maximize2,
        onSelect: () => {
          const next = density === "balanced" ? "compact" : "balanced";
          setDensity(next);
          toast.success(`信息密度已切换为「${next === "balanced" ? "优雅平衡" : "高效紧凑"}」`);
          onClose();
        },
      },
      ...(onOpenShortcuts
        ? [
            {
              id: "act-shortcuts",
              group: "快捷行动",
              label: "查看键盘快捷键速查表",
              subtitle: "快捷键 ?",
              keywords: "shortcut keyboard help 快捷键 帮助 ?",
              icon: Keyboard,
              onSelect: () => {
                onClose();
                onOpenShortcuts();
              },
            },
          ]
        : []),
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
      ...appearanceActions.map((a) => ({
        id: `app-${a.id}`,
        group: "外观与点缀色",
        label: a.label,
        subtitle: a.desc,
        keywords: a.kw.toLowerCase(),
        icon: a.icon,
        active: appearance === a.id,
        onSelect: () => {
          setAppearance(a.id);
          toast.success(a.label.replace("外观：", "已切换至"));
          onClose();
        },
      })),
      ...ORBIT_ACCENTS.map((item) => ({
        id: `accent-${item.id}`,
        group: "外观与点缀色",
        label: `点缀色：${item.label}`,
        subtitle: item.description,
        keywords: `主题 配色 点缀色 accent ${item.id} ${item.label} ${item.shortLabel}`.toLowerCase(),
        swatch: resolvedAppearance === "dark" ? item.darkSwatch : item.lightSwatch,
        icon: Palette,
        active: accent === (item.id as OrbitAccentId),
        onSelect: () => {
          setAccent(item.id);
          toast.success(`已应用「${item.label}」点缀色`);
          onClose();
        },
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return list;
    const staticMatches = list.filter(
      (entry) =>
        entry.keywords.includes(q) ||
        entry.label.toLowerCase().includes(q) ||
        (entry.subtitle ?? "").toLowerCase().includes(q)
    );
    const searchEntries: PaletteEntry[] = SEARCH_TYPES.flatMap((type) =>
      searchItems
        .filter((item) => item.type === type)
        .map((item) => ({
          id: `search-${item.type}-${item.id}`,
          group: SEARCH_GROUP_LABELS[type],
          label: item.title,
          subtitle: item.subtitle,
          code: item.code,
          keywords: "",
          isSearch: true,
          icon: SEARCH_ICONS[type],
          onSelect: () => {
            onClose();
            router.push(item.url);
          },
        }))
    );
    return [...searchEntries, ...staticMatches];
  }, [
    searchItems,
    router,
    navItems,
    workspaces,
    activeWorkspaceId,
    appearance,
    resolvedAppearance,
    accent,
    density,
    query,
    onClose,
    onNavigate,
    onSwitchWorkspace,
    onCreateWorkspace,
    onOpenShortcuts,
    setAppearance,
    setAccent,
    setDensity,
  ]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query, searchItems]);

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
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[11vh]"
      role="dialog"
      aria-modal="true"
      aria-label="全能行动中心"
    >
      <div
        className={cn(
          "fixed inset-0 bg-[var(--backdrop-scrim)] backdrop-blur-[6px]",
          closing ? "orbit-backdrop-out" : "orbit-backdrop-in"
        )}
        onClick={onClose}
      />
      <div
        className={cn(
          "relative z-10 w-full max-w-xl overflow-hidden rounded-[20px] border border-[var(--border-strong)] bg-[var(--card-elevated)] shadow-[var(--shadow-float)] backdrop-blur-2xl",
          closing ? "orbit-dialog-out" : "orbit-dialog-in"
        )}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索项目、任务、需求、风险、交付物，或执行操作…"
            className="w-full bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--subtle-foreground)] focus:outline-none"
          />
          <kbd className="hidden rounded-md border border-[var(--border-strong)] bg-[var(--card-solid)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="max-h-[56vh] overflow-y-auto p-2">
          {grouped.length === 0 && searchStatus !== "loading" && searchStatus !== "error" ? (
            <div className="py-12 text-center text-xs text-[var(--muted-foreground)]">
              {searchable
                ? `未找到与「${trimmedQuery}」相关的结果`
                : `未找到匹配「${query}」的指令或页面`}
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.name} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-[var(--subtle-foreground)]">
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
                            : "text-[var(--foreground)] hover:bg-[var(--muted)]"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {item.swatch ? (
                            <span
                              className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-[var(--border-strong)]"
                              style={{ backgroundColor: item.swatch }}
                            />
                          ) : Icon ? (
                            <Icon className="h-4 w-4 shrink-0 opacity-80" />
                          ) : null}
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium">
                              {item.isSearch ? (
                                <Highlight text={item.label} term={trimmedQuery} />
                              ) : (
                                item.label
                              )}
                            </div>
                            {item.subtitle ? (
                              <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                                {item.subtitle}
                              </div>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.code ? (
                            <span className="max-w-[9rem] truncate font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                              <Highlight text={item.code} term={trimmedQuery} />
                            </span>
                          ) : null}
                          {item.active ? (
                            <span className="rounded-full bg-[var(--primary)]/15 px-2 py-0.5 text-[11px] font-medium text-[var(--primary)]">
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
          {searchable && searchStatus === "loading" ? (
            <div className="mt-1 space-y-1" aria-busy="true" aria-label="正在搜索">
              <div className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-[var(--subtle-foreground)]">
                搜索中…
              </div>
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-2.5 rounded-xl px-3 py-2">
                  <div className="h-4 w-4 shrink-0 animate-pulse rounded bg-[var(--muted)] motion-reduce:animate-none" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-2/5 animate-pulse rounded bg-[var(--muted)] motion-reduce:animate-none" />
                    <div className="h-2.5 w-3/5 animate-pulse rounded bg-[var(--muted)] motion-reduce:animate-none" />
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {searchable && searchStatus === "error" ? (
            <div
              role="alert"
              className="mt-1 flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-xs text-[var(--muted-foreground)]"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
                搜索失败，请稍后重试
              </span>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
              >
                <RotateCw className="h-3 w-3" />
                重试
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--muted)]/45 px-4 py-2 text-[11px] text-[var(--muted-foreground)]">
          <span>↑↓ 移动 · Enter 打开/执行 · Esc 关闭</span>
          <span className="font-mono">⌘K / ? 快捷键</span>
        </div>
      </div>
    </div>
  );
}
