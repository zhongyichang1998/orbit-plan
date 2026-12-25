"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface AnimatedTabItem<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeTone?: "default" | "danger" | "neutral";
}

interface AnimatedTabsProps<T extends string> {
  items: ReadonlyArray<AnimatedTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  variant?: "pill" | "underline";
  className?: string;
  ariaLabel?: string;
}

export function AnimatedTabs<T extends string>({
  items,
  value,
  onChange,
  variant = "pill",
  className,
  ariaLabel,
}: AnimatedTabsProps<T>) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const btnRefs = React.useRef<Map<T, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = React.useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ready: boolean;
  }>({ left: 0, top: 0, width: 0, height: 0, ready: false });

  const measure = React.useCallback(() => {
    const container = containerRef.current;
    const activeBtn = btnRefs.current.get(value);
    if (!container || !activeBtn) return;

    const cRect = container.getBoundingClientRect();
    const bRect = activeBtn.getBoundingClientRect();
    setIndicator({
      left: bRect.left - cRect.left + container.scrollLeft,
      top: bRect.top - cRect.top,
      width: bRect.width,
      height: bRect.height,
      ready: true,
    });
  }, [value]);

  React.useLayoutEffect(() => {
    measure();
  }, [measure, items]);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const isPill = variant === "pill";

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex max-w-full flex-wrap items-center",
        isPill
          ? "gap-0.5 rounded-xl border border-[var(--border)] bg-[var(--muted)]/75 p-1 backdrop-blur-sm"
          : "w-full gap-1 border-b border-[var(--border)]",
        className
      )}
    >
      {/* Sliding indicator */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute transition-all duration-300",
          indicator.ready ? "opacity-100" : "opacity-0",
          isPill
            ? "rounded-lg border border-[var(--border)] bg-[var(--card-solid)] shadow-[0_2px_8px_rgba(15,36,33,0.06)]"
            : "bottom-0 h-[2.5px] rounded-full bg-[var(--primary)]"
        )}
        style={{
          transitionTimingFunction: "var(--ease-spring)",
          transform: isPill
            ? `translate3d(${indicator.left}px, ${indicator.top}px, 0)`
            : `translate3d(${indicator.left}px, 0, 0)`,
          width: `${indicator.width}px`,
          ...(isPill ? { height: `${indicator.height}px`, top: 0, left: 0 } : { left: 0 }),
        }}
      />

      {items.map((item) => {
        const Icon = item.icon;
        const active = item.value === value;
        const badgeCount = item.badge ?? 0;

        return (
          <button
            key={item.value}
            ref={(el) => {
              if (el) btnRefs.current.set(item.value, el);
              else btnRefs.current.delete(item.value);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              "relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/40",
              isPill
                ? "rounded-lg px-3 py-1.5 text-xs font-medium"
                : "px-4 py-2.5 text-sm font-medium",
              active
                ? "text-[var(--primary)]"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            )}
          >
            {Icon ? (
              <Icon
                className={cn(
                  "shrink-0 transition-transform duration-200",
                  isPill ? "h-3.5 w-3.5" : "h-4 w-4",
                  active && "scale-105"
                )}
              />
            ) : null}
            <span>{item.label}</span>
            {badgeCount > 0 ? (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums transition-colors",
                  item.badgeTone === "danger"
                    ? "bg-rose-100 text-rose-700"
                    : active
                      ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                      : "bg-[var(--card-solid)]/80 text-[var(--muted-foreground)]"
                )}
              >
                {badgeCount}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
