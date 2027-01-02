"use client";

import {
  GanttChartSquare,
  KanbanSquare,
  ListTree,
  Network,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { ProjectDTO } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { WorkspaceTab } from "@/components/projects/project-workspace-header";

interface ProjectFocusBarProps {
  project: ProjectDTO;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  showCriticalPath: boolean;
  onToggleCriticalPath: () => void;
  canEditTask: boolean;
  onOpenTemplateImport: () => void;
  onOpenAiWbs?: () => void;
  onOpenCreateTask: () => void;
  onExitFullscreen: () => void;
}

const VIEW_ITEMS: Array<{ value: WorkspaceTab; label: string; icon: typeof ListTree }> = [
  { value: "wbs", label: "WBS", icon: ListTree },
  { value: "kanban", label: "看板", icon: KanbanSquare },
  { value: "gantt", label: "甘特", icon: GanttChartSquare },
];

/**
 * 全屏专注模式顶部极简单行工具条（44–48px）：
 * 项目编号与名称 + WBS/看板/甘特快切胶囊 + 关键路径开关 / 模板导入 / 新建任务 / 退出全屏。
 */
export function ProjectFocusBar({
  project,
  activeTab,
  onTabChange,
  showCriticalPath,
  onToggleCriticalPath,
  canEditTask,
  onOpenTemplateImport,
  onOpenAiWbs,
  onOpenCreateTask,
  onExitFullscreen,
}: ProjectFocusBarProps) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--card)] px-3">
      <span className="shrink-0 rounded-md bg-[var(--muted)] px-2 py-0.5 font-mono text-xs text-[var(--muted-foreground)]">
        {project.code}
      </span>
      <span className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
        {project.name}
      </span>

      <div className="ml-2 inline-flex shrink-0 items-center rounded-full border border-[var(--border)] bg-[var(--muted)] p-0.5">
        {VIEW_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => onTabChange(item.value)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "bg-[var(--card)] text-[var(--foreground)] shadow-sm"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              <Icon className="h-3 w-3" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={showCriticalPath ? "default" : "outline"}
          className="h-8 text-xs"
          onClick={onToggleCriticalPath}
          title="切换关键路径高亮"
        >
          <Network className="h-3.5 w-3.5" />
          关键路径
        </Button>
        {canEditTask ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={onOpenTemplateImport}
          >
            模板导入
          </Button>
        ) : null}
        {canEditTask && onOpenAiWbs ? (
          <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={onOpenAiWbs}>
            <Sparkles className="h-3.5 w-3.5" />
            AI 生成
          </Button>
        ) : null}
        {canEditTask ? (
          <Button type="button" size="sm" className="h-8 text-xs" onClick={onOpenCreateTask}>
            <Plus className="h-3.5 w-3.5" />
            新建任务
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 text-xs"
          onClick={onExitFullscreen}
          title="退出全屏专注（Esc）"
        >
          <X className="h-3.5 w-3.5" />
          退出全屏
        </Button>
      </div>
    </div>
  );
}
