"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CraftSelectOption {
  value: string;
  label: string;
  meta?: string;
  disabled?: boolean;
}

interface CraftSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: ReadonlyArray<CraftSelectOption>;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export function CraftSelect({
  value,
  onValueChange,
  options,
  placeholder = "请选择…",
  className,
  ariaLabel,
  disabled = false,
}: CraftSelectProps) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger
        aria-label={ariaLabel}
        className={cn(
          "inline-flex h-9 w-full items-center justify-between gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] outline-none transition-colors hover:border-[var(--primary)]/40 focus-visible:border-[var(--primary)] focus-visible:ring-3 focus-visible:ring-[var(--ring)]/20 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <span className="truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--subtle-foreground)]" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className="orbit-dropdown-in z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--card-elevated)] p-1 shadow-[var(--shadow-float)] backdrop-blur-2xl"
        >
          <SelectPrimitive.Viewport>
            {options.map((opt) => (
              <SelectPrimitive.Item
                key={opt.value}
                value={opt.value}
                disabled={opt.disabled}
                className="relative flex cursor-pointer select-none items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-[13px] text-[var(--foreground)] outline-none transition-colors data-[disabled]:pointer-events-none data-[highlighted]:bg-[var(--muted)] data-[state=checked]:bg-[var(--secondary)] data-[state=checked]:font-semibold data-[state=checked]:text-[var(--secondary-foreground)] data-[disabled]:opacity-40"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                  </SelectPrimitive.ItemIndicator>
                  <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                </span>
                {opt.meta ? (
                  <span className="shrink-0 font-mono text-xs text-[var(--subtle-foreground)]">
                    {opt.meta}
                  </span>
                ) : null}
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
