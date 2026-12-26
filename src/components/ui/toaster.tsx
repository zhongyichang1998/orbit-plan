"use client";

import * as React from "react";
import { Toaster } from "sonner";
import { useOrbitTheme } from "@/components/ui/theme-switcher";

export function OrbitToaster() {
  const { resolvedAppearance } = useOrbitTheme();

  return (
    <Toaster
      theme={resolvedAppearance}
      position="bottom-right"
      visibleToasts={3}
      closeButton={false}
      toastOptions={{
        style: {
          background: "var(--card-elevated)",
          color: "var(--foreground)",
          border: "1px solid var(--border-strong)",
          boxShadow: "var(--shadow-float)",
          borderRadius: "14px",
          backdropFilter: "blur(20px)",
          fontSize: "13px",
        },
        classNames: {
          actionButton:
            "!bg-[var(--secondary)] !text-[var(--secondary-foreground)] !border !border-[var(--primary)]/25 !rounded-lg !font-semibold !text-xs",
          cancelButton:
            "!bg-[var(--muted)] !text-[var(--muted-foreground)] !rounded-lg !text-xs",
        },
      }}
    />
  );
}
