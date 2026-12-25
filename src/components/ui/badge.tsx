import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors duration-200",
  {
    variants: {
      variant: {
        default: "bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--primary)]/20",
        success: "bg-emerald-50/90 text-emerald-700 border border-emerald-200/80",
        warning: "bg-amber-50/90 text-amber-700 border border-amber-200/80",
        danger: "bg-rose-50/90 text-rose-700 border border-rose-200/80",
        neutral: "bg-[var(--muted)]/85 text-[var(--muted-foreground)] border border-[var(--border)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
