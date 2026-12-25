import * as React from "react";
import { cn } from "@/lib/utils";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-9 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--card-solid)]/90 px-2.5 py-1.5 text-sm text-[var(--foreground)] shadow-[0_1px_2px_rgba(15,36,33,0.02)] transition-all duration-200 hover:border-[var(--primary)]/35 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--ring)]/18 focus-visible:border-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";
