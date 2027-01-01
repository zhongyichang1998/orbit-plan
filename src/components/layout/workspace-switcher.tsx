"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Building2, ChevronDown, Plus, User } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuthContextDTO, WorkspaceSummary } from "@/types/domain";

interface WorkspaceSwitcherProps {
  auth: AuthContextDTO;
  isNarrow: boolean;
  isPersonal: boolean;
  onBeforeNavigate: () => void;
  onCloseMobile: () => void;
  onRequestCreate: () => void;
}

export function WorkspaceSwitcher({
  auth,
  isNarrow,
  isPersonal,
  onBeforeNavigate,
  onCloseMobile,
  onRequestCreate,
}: WorkspaceSwitcherProps) {
  const router = useRouter();
  const tShell = useTranslations("shell");
  const tDomain = useTranslations("domain");
  const [switcherOpen, setSwitcherOpen] = React.useState(false);
  const [switchingId, setSwitchingId] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!switcherOpen) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSwitcherOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [switcherOpen]);

  const handleSwitchWorkspace = async (workspace: WorkspaceSummary) => {
    setSwitcherOpen(false);
    onCloseMobile();
    if (workspace.id === auth.activeWorkspace.id) return;
    setSwitchingId(workspace.id);
    onBeforeNavigate();
    try {
      const res = await fetch("/api/v1/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: workspace.id }),
      });
      if (res.ok) {
        toast.success(tShell("switchedWorkspace", { name: workspace.name }));
        router.push(workspace.type === "PERSONAL" ? "/my-day" : "/dashboard");
        router.refresh();
      }
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <div ref={containerRef} className={cn("relative border-b border-[var(--border)]", isNarrow ? "p-2" : "p-3")}>
      <button
        type="button"
        title={isNarrow ? tShell("switchWorkspaceHint", { name: auth.activeWorkspace.name }) : undefined}
        onClick={() => setSwitcherOpen((prev) => !prev)}
        className={cn(
          "flex w-full items-center rounded-xl border border-[var(--border)] bg-[var(--card-solid)] text-left shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)]/60",
          isNarrow ? "justify-center p-2" : "justify-between gap-2 px-2.5 py-2"
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)]">
            {isPersonal ? <User className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
          </div>
          {!isNarrow ? (
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                {auth.activeWorkspace.name}
              </div>
              <div className="truncate text-[11px] text-[var(--subtle-foreground)]">
                {isPersonal ? tShell("personalWorkspaceLabel") : tDomain(`roles.${auth.role}`)}
              </div>
            </div>
          ) : null}
        </div>
        {!isNarrow ? (
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-[var(--subtle-foreground)] transition-transform duration-200",
              switcherOpen && "rotate-180 text-[var(--primary)]"
            )}
          />
        ) : null}
      </button>

      {switcherOpen ? (
        <div
          className={cn(
            "orbit-dropdown-in absolute z-30 rounded-2xl border border-[var(--border-strong)] bg-[var(--card-elevated)] p-1.5 shadow-[var(--shadow-float)] backdrop-blur-2xl",
            isNarrow
              ? "left-[calc(100%+8px)] top-2 w-60"
              : "left-3 right-3 top-[calc(100%-4px)]"
          )}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-[var(--subtle-foreground)]">
            {tShell("switchWorkspace")}
          </div>
          <div className="max-h-56 space-y-0.5 overflow-y-auto">
            {auth.workspaces.map((ws) => {
              const active = ws.id === auth.activeWorkspace.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  disabled={switchingId === ws.id}
                  onClick={() => handleSwitchWorkspace(ws)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors",
                    active
                      ? "bg-[var(--secondary)] font-semibold text-[var(--secondary-foreground)]"
                      : "text-[var(--foreground)] hover:bg-[var(--muted)]"
                  )}
                >
                  {ws.type === "PERSONAL" ? (
                    <User className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                  ) : (
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{ws.name}</div>
                    <div className="text-[11px] font-normal text-[var(--subtle-foreground)]">
                      {ws.type === "PERSONAL" ? tShell("personalShort") : tDomain(`roles.${ws.role}`)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="mt-1 border-t border-[var(--border)] pt-1">
            <button
              type="button"
              onClick={() => {
                setSwitcherOpen(false);
                onRequestCreate();
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--primary)] transition-colors hover:bg-[var(--secondary)]"
            >
              <Plus className="h-3.5 w-3.5" />
              {tShell("createWorkspaceShort")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
