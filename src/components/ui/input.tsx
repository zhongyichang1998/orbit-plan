import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = "text", ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(
      "flex h-9 w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3 py-1.5 text-[13px] text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-all duration-180 placeholder:text-[var(--subtle-foreground)] hover:border-[var(--primary)]/40 focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--ring)]/20 disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";
