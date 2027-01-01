import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PLAN_FULLSCREEN_TABS,
  decideFocusKeyAction,
  hasOpenModalDialog,
  isPlanFullscreenTab,
  resolveFullscreenEntryTab,
} from "@/components/projects/use-project-focus-keys";

function readSource(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

function readRule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `未找到 CSS 规则 ${selector}`).not.toBeNull();
  return match![1];
}

const ENTER_SELECTORS = [
  ".orbit-page-enter",
  ".orbit-panel-in",
  ".orbit-fade-up",
  ".orbit-stagger > *",
  ".orbit-dialog-in",
  ".orbit-drawer-in",
  ".orbit-dropdown-in",
  ".orbit-check-pop",
];

const EXIT_SELECTORS = [".orbit-backdrop-out", ".orbit-dialog-out", ".orbit-drawer-out"];

describe("CSS 包含块防回归：进场动画释放 transform，退场动画保留 both", () => {
  const css = readSource("../../app/globals.css");

  it.each(ENTER_SELECTORS)("%s 使用 backwards（非 both / forwards）", (selector) => {
    const body = readRule(css, selector);
    expect(body).toMatch(/animation:[^;]*\bbackwards\b/);
    expect(body).not.toMatch(/\b(both|forwards)\b/);
  });

  it.each(EXIT_SELECTORS)("%s 退场动画保留 both", (selector) => {
    const body = readRule(css, selector);
    expect(body).toMatch(/animation:[^;]*\bboth\b/);
    expect(body).not.toMatch(/\bbackwards\b/);
  });
});

describe("Portal 防回归：浮层直挂 body，侧栏切换器不再依赖 fixed 遮罩", () => {
  it.each([
    ["../../components/ui/drawer.tsx", /<ClientPortal>[\s\S]*role="dialog"/],
    ["../../components/ui/dialog.tsx", /<ClientPortal>[\s\S]*role="dialog"/],
    ["../../components/projects/project-workspace.tsx", /<ClientPortal>[\s\S]*fixed inset-0 z-40/],
    ["../../components/layout/app-shell.tsx", /<ClientPortal>[\s\S]*<CommandPalette/],
  ])("%s 接入 ClientPortal", (path, pattern) => {
    const source = readSource(path);
    expect(source).toContain("ClientPortal");
    expect(source).toMatch(pattern);
  });

  it("drawer/dialog 退场期移除 aria-modal 以避免 Esc 粘滞", () => {
    for (const path of ["../../components/ui/drawer.tsx", "../../components/ui/dialog.tsx"]) {
      const source = readSource(path);
      expect(source).toContain('aria-modal={closing ? undefined : "true"}');
    }
  });

  it("workspace-switcher 移除被侧栏困住的 fixed inset-0 遮罩并改为外点/Esc 关闭", () => {
    const source = readSource("../../components/layout/workspace-switcher.tsx");
    expect(source).not.toContain("fixed inset-0");
    expect(source).toContain("pointerdown");
    expect(source).toContain("Escape");
    expect(source).toContain("containerRef");
  });
});

describe("全屏快捷键纯函数：Tab 判定", () => {
  it("仅 wbs / kanban / gantt 视为排期 Tab", () => {
    expect([...PLAN_FULLSCREEN_TABS].sort()).toEqual(["gantt", "kanban", "wbs"]);
    for (const tab of ["wbs", "kanban", "gantt"]) {
      expect(isPlanFullscreenTab(tab)).toBe(true);
    }
    for (const tab of ["finance", "raid", "deliverables", "reports", "overview"]) {
      expect(isPlanFullscreenTab(tab)).toBe(false);
    }
  });

  it("resolveFullscreenEntryTab 非排期 Tab 回落 wbs，排期 Tab 原样返回", () => {
    expect(resolveFullscreenEntryTab("finance")).toBe("wbs");
    expect(resolveFullscreenEntryTab("raid")).toBe("wbs");
    expect(resolveFullscreenEntryTab("deliverables")).toBe("wbs");
    expect(resolveFullscreenEntryTab("reports")).toBe("wbs");
    expect(resolveFullscreenEntryTab("gantt")).toBe("gantt");
    expect(resolveFullscreenEntryTab("wbs")).toBe("wbs");
    expect(resolveFullscreenEntryTab("kanban")).toBe("kanban");
  });
});

describe("全屏快捷键纯函数：decideFocusKeyAction 矩阵", () => {
  const base = {
    enabled: false,
    canEnter: true,
    hasModifier: false,
    isTyping: false,
    modalOpen: false,
  };

  it("排期 Tab 下 f/F 进入全屏，已全屏时退出", () => {
    for (const tab of ["wbs", "kanban", "gantt"]) {
      for (const key of ["f", "F"]) {
        expect(
          decideFocusKeyAction({ ...base, key, enabled: false, canEnter: isPlanFullscreenTab(tab) })
        ).toBe("enter");
        expect(
          decideFocusKeyAction({ ...base, key, enabled: true, canEnter: isPlanFullscreenTab(tab) })
        ).toBe("exit");
      }
    }
  });

  it("非排期 Tab 下 f/F 返回 none，不误进全屏", () => {
    for (const tab of ["finance", "raid", "deliverables", "reports"]) {
      for (const key of ["f", "F"]) {
        expect(
          decideFocusKeyAction({ ...base, key, enabled: false, canEnter: isPlanFullscreenTab(tab) })
        ).toBe("none");
      }
    }
  });

  it("modalOpen 为 true 时 f/F 与 Escape 均返回 none（含全局 ⌘K / ? / 通知抽屉）", () => {
    for (const key of ["f", "F"]) {
      expect(decideFocusKeyAction({ ...base, key, canEnter: true, modalOpen: true })).toBe("none");
      expect(decideFocusKeyAction({ ...base, key, enabled: true, modalOpen: true })).toBe("none");
    }
    expect(decideFocusKeyAction({ ...base, key: "Escape", enabled: true, modalOpen: true })).toBe("none");
  });

  it("输入态或带 Ctrl/Meta/Alt 修饰键时返回 none", () => {
    for (const key of ["f", "F"]) {
      expect(decideFocusKeyAction({ ...base, key, canEnter: true, isTyping: true })).toBe("none");
      expect(decideFocusKeyAction({ ...base, key, canEnter: true, hasModifier: true })).toBe("none");
      expect(decideFocusKeyAction({ ...base, key, enabled: true, hasModifier: true })).toBe("none");
    }
    expect(decideFocusKeyAction({ ...base, key: "Escape", enabled: true, hasModifier: true })).toBe("none");
  });

  it("Escape 仅在已全屏且无弹窗时退出", () => {
    expect(decideFocusKeyAction({ ...base, key: "Escape", enabled: true })).toBe("exit");
    expect(decideFocusKeyAction({ ...base, key: "Escape", enabled: false })).toBe("none");
    expect(decideFocusKeyAction({ ...base, key: "Escape", enabled: true, modalOpen: true })).toBe("none");
  });

  it("其它按键返回 none", () => {
    expect(decideFocusKeyAction({ ...base, key: "Enter", canEnter: true })).toBe("none");
    expect(decideFocusKeyAction({ ...base, key: "g", canEnter: true })).toBe("none");
  });
});

describe("hasOpenModalDialog：检测 [role=dialog][aria-modal=true]", () => {
  it("存在打开态模态框时返回 true", () => {
    const root = {
      querySelector: (selector: string) =>
        selector === '[role="dialog"][aria-modal="true"]' ? {} : null,
    } as unknown as ParentNode;
    expect(hasOpenModalDialog(root)).toBe(true);
  });

  it("无模态框或 root 为空时返回 false", () => {
    const root = { querySelector: () => null } as unknown as ParentNode;
    expect(hasOpenModalDialog(root)).toBe(false);
    expect(hasOpenModalDialog(null)).toBe(false);
    expect(hasOpenModalDialog()).toBe(false);
  });
});
