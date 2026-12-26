import * as React from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--muted)]/35 text-center",
        compact ? "px-5 py-9" : "px-6 py-12",
        className
      )}
    >
      <svg
        width={compact ? 68 : 88}
        height={compact ? 54 : 68}
        viewBox="0 0 88 68"
        fill="none"
        aria-hidden="true"
        className="mb-3"
      >
        <ellipse
          cx="44"
          cy="36"
          rx="34"
          ry="11.5"
          transform="rotate(-14 44 36)"
          stroke="var(--primary)"
          strokeWidth="1.5"
          strokeOpacity="0.55"
        />
        <circle
          cx="44"
          cy="36"
          r="9.5"
          fill="var(--secondary)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle cx="69" cy="23.5" r="3.2" fill="var(--primary)" />
        <circle cx="19.5" cy="44" r="2.2" fill="var(--subtle-foreground)" fillOpacity="0.65" />
      </svg>
      <div className="text-sm font-semibold text-[var(--foreground)]">{title}</div>
      {description ? (
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--muted-foreground)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
