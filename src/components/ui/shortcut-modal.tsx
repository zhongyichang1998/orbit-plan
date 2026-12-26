"use client";

import * as React from "react";
import { Dialog } from "@/components/ui/dialog";

interface ShortcutModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ label: string; keys: string[] }> = [
  { label: "全能行动中心", keys: ["⌘", "K"] },
  { label: "切换瓷白 / 曜石", keys: ["D"] },
  { label: "快捷键速查表", keys: ["?"] },
  { label: "关闭浮层与抽屉", keys: ["Esc"] },
  { label: "前往企业工作台", keys: ["G", "D"] },
  { label: "前往项目管理", keys: ["G", "P"] },
  { label: "前往项目组合 (PPM)", keys: ["G", "O"] },
  { label: "前往资源与负载", keys: ["G", "R"] },
  { label: "前往工时填报", keys: ["G", "T"] },
  { label: "前往今日待办", keys: ["G", "M"] },
];

export function ShortcutModal({ open, onClose }: ShortcutModalProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="键盘快捷键速查"
      description="在任意非输入状态下按以下键位即可快速调度"
      className="max-w-md"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {SHORTCUTS.map((item) => (
          <div
            key={item.label}
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/45 px-3 py-2"
          >
            <span className="truncate text-xs font-medium text-[var(--foreground)]">
              {item.label}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {item.keys.map((k) => (
                <kbd
                  key={k}
                  className="inline-flex min-w-[22px] items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--card-solid)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)] shadow-[var(--shadow-sm)]"
                >
                  {k}
                </kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
