"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type OrbitThemeId = "mint" | "azure" | "sage";

export interface FreshThemeDef {
  id: OrbitThemeId;
  label: string;
  shortLabel: string;
  description: string;
  swatch: string;
  ring: string;
}

export const FRESH_THEMES: FreshThemeDef[] = [
  {
    id: "mint",
    label: "青岚薄荷",
    shortLabel: "薄荷",
    description: "矿石青与清晨薄雾，清爽理智",
    swatch: "#0d9488",
    ring: "rgba(20, 184, 166, 0.35)",
  },
  {
    id: "azure",
    label: "晴空海盐",
    shortLabel: "海盐",
    description: "通透天青与海盐白，轻盈开阔",
    swatch: "#0284c7",
    ring: "rgba(56, 189, 248, 0.35)",
  },
  {
    id: "sage",
    label: "森屿松绿",
    shortLabel: "松绿",
    description: "自然草木与晨曦柔光，舒缓护眼",
    swatch: "#059669",
    ring: "rgba(52, 211, 153, 0.35)",
  },
];

const STORAGE_KEY = "orbitplan-theme";

function isValidTheme(value: string | null): value is OrbitThemeId {
  return value === "mint" || value === "azure" || value === "sage";
}

interface ThemeContextValue {
  theme: OrbitThemeId;
  setTheme: (next: OrbitThemeId) => void;
}

const ThemeContext = React.createContext<ThemeContextValue>({
  theme: "mint",
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<OrbitThemeId>("mint");
  const timerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isValidTheme(saved)) {
        setThemeState(saved);
        document.documentElement.setAttribute("data-theme", saved);
      } else {
        document.documentElement.setAttribute("data-theme", "mint");
      }
    } catch {
      document.documentElement.setAttribute("data-theme", "mint");
    }
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const setTheme = React.useCallback((next: OrbitThemeId) => {
    setThemeState(next);
    const root = document.documentElement;
    root.classList.add("theme-transitioning");
    root.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted contexts
    }
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      root.classList.remove("theme-transitioning");
    }, 320);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useOrbitTheme(): ThemeContextValue {
  return React.useContext(ThemeContext);
}

interface ThemeSwitcherProps {
  compact?: boolean;
  className?: string;
}

export function ThemeSwitcher({ compact = false, className }: ThemeSwitcherProps) {
  const { theme, setTheme } = useOrbitTheme();

  return (
    <div
      role="group"
      aria-label="切换清新配色主题"
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)]/90 p-1 shadow-xs backdrop-blur-sm",
        className
      )}
    >
      {FRESH_THEMES.map((item) => {
        const active = theme === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setTheme(item.id)}
            title={`${item.label} · ${item.description}`}
            aria-label={`切换到${item.label}主题`}
            aria-pressed={active}
            className={cn(
              "group relative inline-flex items-center gap-1.5 rounded-full transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/50",
              compact ? "p-1" : "px-2 py-1 text-[11px] font-medium",
              active
                ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            )}
          >
            <span
              className={cn(
                "block h-3.5 w-3.5 rounded-full transition-transform duration-300",
                active ? "scale-110" : "group-hover:scale-110"
              )}
              style={{
                backgroundColor: item.swatch,
                boxShadow: active ? `0 0 0 3px ${item.ring}` : "inset 0 0 0 1px rgba(255,255,255,0.45)",
              }}
            />
            {!compact ? <span>{item.shortLabel}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
