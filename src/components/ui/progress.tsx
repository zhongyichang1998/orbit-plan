import * as React from "react";
import { cn } from "@/lib/utils";

interface ProgressProps {
  value: number;
  className?: string;
  barClassName?: string;
}

export function Progress({ value, className, barClassName }: ProgressProps) {
  const clamped = Math.min(100, Math.max(0, Math.round(value)));
  return (
    <div
      className={cn("h-2.5 w-full overflow-hidden rounded-full bg-[var(--muted)]", className)}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          "h-full rounded-full transition-all duration-500",
          clamped === 100
            ? "bg-gradient-to-r from-emerald-500 to-teal-400"
            : "bg-gradient-to-r from-[var(--primary)] to-[var(--ring)]",
          barClassName
        )}
        style={{ width: `${clamped}%`, transitionTimingFunction: "var(--ease-spring)" }}
      />
    </div>
  );
}
