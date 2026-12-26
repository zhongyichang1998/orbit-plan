import * as React from "react";
import { cn } from "@/lib/utils";

const CHEVRON_BG =
  "bg-[length:14px_14px] bg-[position:right_0.65rem_center] bg-no-repeat bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%237A8190' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-9 w-full appearance-none rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] py-1.5 pl-3 pr-8 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-all duration-180 hover:border-[var(--primary)]/40 focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--ring)]/20 disabled:cursor-not-allowed disabled:opacity-50",
      CHEVRON_BG,
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";
