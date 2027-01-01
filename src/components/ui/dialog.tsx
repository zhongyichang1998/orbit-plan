"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClientPortal } from "@/components/ui/client-portal";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: DialogProps) {
  const [rendered, setRendered] = React.useState(open);
  const [closing, setClosing] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (rendered) {
      setClosing(true);
      const id = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 170);
      return () => window.clearTimeout(id);
    }
  }, [open, rendered]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!rendered) return null;

  return (
    <ClientPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal={closing ? undefined : "true"}
        aria-label={title}
      >
        <div
          className={cn(
            "fixed inset-0 bg-[var(--backdrop-scrim)] backdrop-blur-[6px]",
            closing ? "orbit-backdrop-out" : "orbit-backdrop-in"
          )}
          onClick={onClose}
        />
        <div
          className={cn(
            "relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-[20px] border border-[var(--border-strong)] bg-[var(--card-elevated)] shadow-[var(--shadow-float)] backdrop-blur-2xl",
            closing ? "orbit-dialog-out" : "orbit-dialog-in",
            className
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
            <div className="space-y-0.5">
              <h2 className="text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                {title}
              </h2>
              {description ? (
                <p className="text-xs text-[var(--muted-foreground)]">{description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="rounded-lg p-1.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-y-auto px-6 py-5">{children}</div>
        </div>
      </div>
    </ClientPortal>
  );
}
