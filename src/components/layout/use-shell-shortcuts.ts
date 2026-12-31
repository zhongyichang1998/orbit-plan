"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

interface ShellShortcutOptions {
  paletteOpen: boolean;
  createOpen: boolean;
  notifDrawerOpen: boolean;
  resolvedAppearance: "light" | "dark";
  setAppearance: (next: "light" | "dark") => void;
  setPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShortcutOpen: React.Dispatch<React.SetStateAction<boolean>>;
  triggerRouteBar: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

const CHORD_ROUTES: Record<string, string> = {
  d: "/dashboard",
  p: "/projects",
  o: "/portfolios",
  r: "/resources",
  t: "/timesheets",
  m: "/my-day",
};

export function useShellShortcuts({
  paletteOpen,
  createOpen,
  notifDrawerOpen,
  resolvedAppearance,
  setAppearance,
  setPaletteOpen,
  setShortcutOpen,
  triggerRouteBar,
}: ShellShortcutOptions): void {
  const router = useRouter();
  const tShell = useTranslations("shell");
  const gChordRef = React.useRef<number>(0);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShortcutOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (paletteOpen || createOpen || notifDrawerOpen) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutOpen((prev) => !prev);
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === "d" && Date.now() - gChordRef.current > 900) {
        const next = resolvedAppearance === "dark" ? "light" : "dark";
        setAppearance(next);
        toast.success(next === "dark" ? tShell("switchedDark") : tShell("switchedLight"));
        return;
      }
      if (lower === "g") {
        gChordRef.current = Date.now();
        return;
      }
      if (Date.now() - gChordRef.current <= 900) {
        gChordRef.current = 0;
        const targetHref = CHORD_ROUTES[lower];
        if (targetHref) {
          e.preventDefault();
          triggerRouteBar();
          router.push(targetHref);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    paletteOpen,
    createOpen,
    notifDrawerOpen,
    resolvedAppearance,
    setAppearance,
    setPaletteOpen,
    setShortcutOpen,
    triggerRouteBar,
    router,
    tShell,
  ]);
}
