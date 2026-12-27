"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type OrbitAppearance = "light" | "dark" | "system";
export type ResolvedAppearance = "light" | "dark";
export type OrbitAccentId = "indigo" | "teal" | "copper";
export type OrbitDensity = "balanced" | "compact";

export interface OrbitAccentDef {
  id: OrbitAccentId;
  label: string;
  shortLabel: string;
  description: string;
  lightSwatch: string;
  darkSwatch: string;
}

export const ORBIT_ACCENTS: OrbitAccentDef[] = [
  {
    id: "indigo",
    label: "深空靛蓝",
    shortLabel: "靛蓝",
    description: "精密理性 · 企业级旗舰感",
    lightSwatch: "#434CE6",
    darkSwatch: "#6C76FF",
  },
  {
    id: "teal",
    label: "矿石松青",
    shortLabel: "松青",
    description: "清爽稳健 · 金融级呼吸感",
    lightSwatch: "#0F8B7F",
    darkSwatch: "#24B8A9",
  },
  {
    id: "copper",
    label: "暖铜琥珀",
    shortLabel: "暖铜",
    description: "温润纸感 · 静谧专注风",
    lightSwatch: "#C26536",
    darkSwatch: "#E08354",
  },
];

const APPEARANCE_KEY = "orbitplan-appearance";
const ACCENT_KEY = "orbitplan-accent";
const DENSITY_KEY = "orbitplan-density";
const LEGACY_THEME_KEY = "orbitplan-theme";

function isValidAppearance(v: string | null): v is OrbitAppearance {
  return v === "light" || v === "dark" || v === "system";
}
function isValidAccent(v: string | null): v is OrbitAccentId {
  return v === "indigo" || v === "teal" || v === "copper";
}
function isValidDensity(v: string | null): v is OrbitDensity {
  return v === "balanced" || v === "compact";
}
function migrateLegacyAccent(v: string | null): OrbitAccentId | null {
  if (v === "mint" || v === "sage") return "teal";
  if (v === "azure") return "indigo";
  return null;
}

function getSystemAppearance(): ResolvedAppearance {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

interface ThemeContextValue {
  appearance: OrbitAppearance;
  resolvedAppearance: ResolvedAppearance;
  setAppearance: (next: OrbitAppearance) => void;
  accent: OrbitAccentId;
  setAccent: (next: OrbitAccentId) => void;
  density: OrbitDensity;
  setDensity: (next: OrbitDensity) => void;
}

const ThemeContext = React.createContext<ThemeContextValue>({
  appearance: "light",
  resolvedAppearance: "light",
  setAppearance: () => {},
  accent: "indigo",
  setAccent: () => {},
  density: "balanced",
  setDensity: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [appearance, setAppearanceState] = React.useState<OrbitAppearance>("light");
  const [resolvedAppearance, setResolvedAppearance] =
    React.useState<ResolvedAppearance>("light");
  const [accent, setAccentState] = React.useState<OrbitAccentId>("indigo");
  const [density, setDensityState] = React.useState<OrbitDensity>("balanced");
  const transitionTimerRef = React.useRef<number | null>(null);

  const pulseThemeTransition = React.useCallback(() => {
    const root = document.documentElement;
    root.classList.add("theme-transitioning");
    if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = window.setTimeout(() => {
      root.classList.remove("theme-transitioning");
    }, 280);
  }, []);

  React.useEffect(() => {
    try {
      const savedAppearance = window.localStorage.getItem(APPEARANCE_KEY);
      const nextAppearance: OrbitAppearance = isValidAppearance(savedAppearance)
        ? savedAppearance
        : "light";
      const nextResolved: ResolvedAppearance =
        nextAppearance === "system" ? getSystemAppearance() : nextAppearance;

      const savedAccent = window.localStorage.getItem(ACCENT_KEY);
      const nextAccent: OrbitAccentId = isValidAccent(savedAccent)
        ? savedAccent
        : (migrateLegacyAccent(window.localStorage.getItem(LEGACY_THEME_KEY)) ?? "indigo");

      const savedDensity = window.localStorage.getItem(DENSITY_KEY);
      const nextDensity: OrbitDensity = isValidDensity(savedDensity) ? savedDensity : "balanced";

      setAppearanceState(nextAppearance);
      setResolvedAppearance(nextResolved);
      setAccentState(nextAccent);
      setDensityState(nextDensity);

      const root = document.documentElement;
      root.setAttribute("data-appearance", nextResolved);
      root.setAttribute("data-accent", nextAccent);
      root.setAttribute("data-density", nextDensity);
    } catch {
      const root = document.documentElement;
      root.setAttribute("data-appearance", "light");
      root.setAttribute("data-accent", "indigo");
      root.setAttribute("data-density", "balanced");
    }

    return () => {
      if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    if (appearance !== "system" || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const next: ResolvedAppearance = mq.matches ? "dark" : "light";
      setResolvedAppearance(next);
      document.documentElement.setAttribute("data-appearance", next);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [appearance]);

  const setAppearance = React.useCallback(
    (next: OrbitAppearance) => {
      pulseThemeTransition();
      const resolved: ResolvedAppearance = next === "system" ? getSystemAppearance() : next;
      setAppearanceState(next);
      setResolvedAppearance(resolved);
      document.documentElement.setAttribute("data-appearance", resolved);
      try {
        window.localStorage.setItem(APPEARANCE_KEY, next);
      } catch {
        // Ignore storage errors
      }
    },
    [pulseThemeTransition]
  );

  const setAccent = React.useCallback(
    (next: OrbitAccentId) => {
      pulseThemeTransition();
      setAccentState(next);
      document.documentElement.setAttribute("data-accent", next);
      try {
        window.localStorage.setItem(ACCENT_KEY, next);
      } catch {
        // Ignore storage errors
      }
    },
    [pulseThemeTransition]
  );

  const setDensity = React.useCallback((next: OrbitDensity) => {
    setDensityState(next);
    document.documentElement.setAttribute("data-density", next);
    try {
      window.localStorage.setItem(DENSITY_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = React.useMemo(
    () => ({
      appearance,
      resolvedAppearance,
      setAppearance,
      accent,
      setAccent,
      density,
      setDensity,
    }),
    [appearance, resolvedAppearance, setAppearance, accent, setAccent, density, setDensity]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useOrbitTheme(): ThemeContextValue {
  return React.useContext(ThemeContext);
}

interface ThemeSwitcherProps {
  compact?: boolean;
  showDensity?: boolean;
  className?: string;
}

export function ThemeSwitcher({
  compact = false,
  showDensity = false,
  className,
}: ThemeSwitcherProps) {
  const t = useTranslations("theme");
  const { appearance, resolvedAppearance, setAppearance, accent, setAccent, density, setDensity } =
    useOrbitTheme();

  const currentAccent = ORBIT_ACCENTS.find((a) => a.id === accent) ?? ORBIT_ACCENTS[0];
  const activeSwatch =
    resolvedAppearance === "dark" ? currentAccent.darkSwatch : currentAccent.lightSwatch;

  const appearanceOptions: Array<{
    id: OrbitAppearance;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "light", label: t("appearances.light"), icon: Sun },
    { id: "dark", label: t("appearances.dark"), icon: Moon },
    { id: "system", label: t("appearances.system"), icon: Monitor },
  ];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("triggerAriaLabel")}
          title={t("triggerTitle")}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--card-solid)] text-xs font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/40",
            compact ? "w-9 justify-center px-0" : "px-2.5",
            className
          )}
        >
          {resolvedAppearance === "dark" ? (
            <Moon className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
          ) : (
            <Sun className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
          )}
          {!compact ? (
            <>
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full ring-1 ring-[var(--border-strong)]"
                style={{ backgroundColor: activeSwatch }}
              />
              <span className="text-[var(--muted-foreground)]">
                {t(`accents.${currentAccent.id}.shortLabel`)}
              </span>
            </>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[264px] space-y-3.5 p-3.5">
        {/* Appearance */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[var(--muted-foreground)]">
            {t("appearanceTitle")}
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] p-[3px]">
            {appearanceOptions.map((opt) => {
              const Icon = opt.icon;
              const active = appearance === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAppearance(opt.id)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1 rounded-full py-1.5 text-xs font-medium transition-all",
                    active
                      ? "bg-[var(--pill-active-bg)] text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  )}
                >
                  <Icon className="h-3 w-3" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Accent Swatches */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[var(--muted-foreground)]">
            {t("accentTitle")}
          </div>
          <div className="space-y-1">
            {ORBIT_ACCENTS.map((item) => {
              const active = accent === item.id;
              const swatchColor =
                resolvedAppearance === "dark" ? item.darkSwatch : item.lightSwatch;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAccent(item.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors",
                    active
                      ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                      : "text-[var(--foreground)] hover:bg-[var(--muted)]"
                  )}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-[var(--border-strong)]"
                    style={{ backgroundColor: swatchColor }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold leading-tight">
                      {t(`accents.${item.id}.label`)}
                    </div>
                    <div className="truncate text-[11px] opacity-75">
                      {t(`accents.${item.id}.description`)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Density */}
        {showDensity ? (
          <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
            <div className="text-xs font-medium text-[var(--muted-foreground)]">
              {t("densityTitle")}
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] p-[3px]">
              {(
                [
                  { id: "balanced", label: t("densities.balanced") },
                  { id: "compact", label: t("densities.compact") },
                ] as const
              ).map((item) => {
                const active = density === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDensity(item.id)}
                    className={cn(
                      "rounded-full py-1.5 text-xs font-medium transition-all",
                      active
                        ? "bg-[var(--pill-active-bg)] text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
