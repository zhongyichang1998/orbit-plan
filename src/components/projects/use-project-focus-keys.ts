"use client";

import * as React from "react";

export const PLAN_FULLSCREEN_TABS = new Set(["wbs", "kanban", "gantt"]);

export function isPlanFullscreenTab(tab: string): boolean {
  return PLAN_FULLSCREEN_TABS.has(tab);
}

/** 非排期 Tab 进入全屏时统一回落到 WBS，避免顶部胶囊无一高亮 */
export function resolveFullscreenEntryTab<T extends string>(activeTab: T): T | "wbs" {
  return isPlanFullscreenTab(activeTab) ? activeTab : "wbs";
}

/** 任一模态弹窗/抽屉（含全局 ⌘K / ? / 通知抽屉）打开时，不响应全屏快捷键 */
export function hasOpenModalDialog(
  root: ParentNode | null = typeof document !== "undefined" ? document : null
): boolean {
  return Boolean(root?.querySelector('[role="dialog"][aria-modal="true"]'));
}

export interface FocusKeyActionInput {
  key: string;
  enabled: boolean;
  canEnter: boolean;
  hasModifier: boolean;
  isTyping: boolean;
  modalOpen: boolean;
}

export type FocusKeyAction = "enter" | "exit" | "none";

export function decideFocusKeyAction({
  key,
  enabled,
  canEnter,
  hasModifier,
  isTyping,
  modalOpen,
}: FocusKeyActionInput): FocusKeyAction {
  if (hasModifier) return "none";
  if (key === "Escape") {
    return enabled && !modalOpen ? "exit" : "none";
  }
  if (isTyping || modalOpen) return "none";
  if (key === "f" || key === "F") {
    if (enabled) return "exit";
    if (canEnter) return "enter";
  }
  return "none";
}

interface ProjectFocusKeysOptions {
  /** 是否处于全屏专注模式 */
  enabled: boolean;
  /** 当前 Tab 是否允许通过 F 进入全屏（仅 wbs / kanban / gantt） */
  canEnter?: boolean;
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
 * - 非表单焦点下按 f/F 切换全屏（忽略 Ctrl/Meta/Alt 组合键，仅排期 Tab 可进入）；
 * - 弹窗/抽屉（含全局壳层弹窗）打开时屏蔽 f/F 与 Escape；
 * - Escape 仅在无打开弹窗时退出全屏；
 * - 全屏期间锁定 body 滚动，退出或卸载时恢复。
 */
export function useProjectFocusKeys({
  enabled,
  canEnter = true,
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
      const modalOpen = exitBlocked() || hasOpenModalDialog();
      const action = decideFocusKeyAction({
        key: event.key,
        enabled,
        canEnter,
        hasModifier: event.ctrlKey || event.metaKey || event.altKey,
        isTyping: isTypingTarget(event.target),
        modalOpen,
      });
      if (action === "none") return;
      event.preventDefault();
      if (action === "exit" && event.key === "Escape") {
        onExit();
        return;
      }
      onToggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, canEnter, onToggle, onExit, exitBlocked]);
}
