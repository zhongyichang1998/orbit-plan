"use client";

import * as React from "react";

interface ProjectFocusKeysOptions {
  /** 是否处于全屏专注模式 */
  enabled: boolean;
  /** 切换全屏（快捷键 F） */
  onToggle: () => void;
  /** 退出全屏（快捷键 Escape） */
  onExit: () => void;
  /** 存在打开中的弹窗/抽屉时禁止 Escape 误退全屏 */
  exitBlocked: () => boolean;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
}

/**
 * 全屏专注模式键盘快捷键（AUDIT-专家痛点 1）：
 * - 非表单焦点下按 f/F 切换全屏（忽略 Ctrl/Meta/Alt 组合键）；
 * - Escape 仅在无打开弹窗时退出全屏；
 * - 全屏期间锁定 body 滚动，退出或卸载时恢复。
 */
export function useProjectFocusKeys({
  enabled,
  onToggle,
  onExit,
  exitBlocked,
}: ProjectFocusKeysOptions): void {
  React.useEffect(() => {
    if (!enabled) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [enabled]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") {
        if (enabled && !exitBlocked()) {
          event.preventDefault();
          onExit();
        }
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        onToggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, onToggle, onExit, exitBlocked]);
}
