"use client";

import * as React from "react";
import { FileText } from "lucide-react";
import { buildTemplateTasks, type WbsPlanTemplateKey } from "@/lib/project-templates";
import type { WbsTaskDTO } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  TemplatePreviewTree,
  countPreviewNodes,
  type PreviewNode,
} from "@/components/projects/wbs-template-preview";

export interface ProjectCloneOption {
  id: string;
  code: string;
  name: string;
  taskCount: number;
  totalTaskCount: number;
}

const TEMPLATE_OPTIONS: Array<{
  key: WbsPlanTemplateKey;
  label: string;
  description: string;
}> = [
  {
    key: "STANDARD_5_PHASE",
    label: "五阶段标准模板",
    description: "立项规划 → 需求设计 → 开发实现 → 测试验收 → 上线收尾（含关键里程碑）",
  },
  {
    key: "WATERFALL",
    label: "瀑布实施模板",
    description: "启动与需求冻结、架构设计研发、系统测试验收上线",
  },
  {
    key: "AGILE",
    label: "敏捷研发模板",
    description: "规划与需求梳理、Sprint 开发联调、评审发布与复盘",
  },
];

function MountParentSelect({
  value,
  onChange,
  tasks,
}: {
  value: string;
  onChange: (value: string) => void;
  tasks: WbsTaskDTO[];
}) {
  const mountable = tasks.filter((t) => t.type !== "MILESTONE");
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 text-xs"
    >
      <option value="">追加到项目根目录末尾</option>
      {mountable.map((t) => (
        <option key={t.id} value={t.id}>
          {t.wbsCode} · {t.title}
        </option>
      ))}
    </Select>
  );
}

export function BuiltinTemplatePanel({
  templateKey,
  onTemplateChange,
  baseDate,
  onBaseDateChange,
  mountParentId,
  onMountParentChange,
  tasks,
}: {
  templateKey: WbsPlanTemplateKey;
  onTemplateChange: (key: WbsPlanTemplateKey) => void;
  baseDate: string;
  onBaseDateChange: (value: string) => void;
  mountParentId: string;
  onMountParentChange: (value: string) => void;
  tasks: WbsTaskDTO[];
}) {
  const previewNodes = React.useMemo<PreviewNode[]>(() => {
    try {
      const anchor = new Date(`${baseDate}T00:00:00.000Z`);
      if (Number.isNaN(anchor.getTime())) return [];
      return buildTemplateTasks(templateKey, anchor) as PreviewNode[];
    } catch {
      return [];
    }
  }, [templateKey, baseDate]);

  return (
    <>
      <div className="space-y-2">
        <label className="text-xs font-medium text-[var(--muted-foreground)]">选择模板</label>
        <div className="grid gap-2">
          {TEMPLATE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => onTemplateChange(opt.key)}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition-colors",
                templateKey === opt.key
                  ? "border-[var(--primary)] bg-[var(--secondary)]/50"
                  : "border-[var(--border)] hover:bg-[var(--muted)]"
              )}
            >
              <div className="text-xs font-semibold text-[var(--foreground)]">{opt.label}</div>
              <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                {opt.description}
              </div>
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">开始日期</label>
          <Input
            type="date"
            value={baseDate}
            onChange={(e) => onBaseDateChange(e.target.value)}
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">挂载位置</label>
          <MountParentSelect value={mountParentId} onChange={onMountParentChange} tasks={tasks} />
        </div>
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground)]">
            <FileText className="h-3.5 w-3.5" />
            结构预览
          </span>
          <span className="tabular-nums">共 {countPreviewNodes(previewNodes)} 个节点</span>
        </div>
        <div className="max-h-56 overflow-y-auto">
          {previewNodes.length > 0 ? (
            <TemplatePreviewTree nodes={previewNodes} />
          ) : (
            <p className="py-3 text-center text-xs text-[var(--muted-foreground)]">
              请选择开始日期以预览模板结构
            </p>
          )}
        </div>
      </div>
    </>
  );
}

export function ProjectClonePanel({
  projects,
  projectsLoading,
  sourceProjectId,
  onSourceProjectChange,
  baseDate,
  onBaseDateChange,
  mountParentId,
  onMountParentChange,
  tasks,
}: {
  projects: ProjectCloneOption[];
  projectsLoading: boolean;
  sourceProjectId: string;
  onSourceProjectChange: (value: string) => void;
  baseDate: string;
  onBaseDateChange: (value: string) => void;
  mountParentId: string;
  onMountParentChange: (value: string) => void;
  tasks: WbsTaskDTO[];
}) {
  const selectedProject = projects.find((p) => p.id === sourceProjectId) ?? null;
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-[var(--muted-foreground)]">源项目</label>
        <Select
          value={sourceProjectId}
          onChange={(e) => onSourceProjectChange(e.target.value)}
          disabled={projectsLoading}
          className="h-9 text-xs"
        >
          <option value="">
            {projectsLoading
              ? "加载同空间项目…"
              : projects.length === 0
                ? "当前空间暂无可复制的其他项目"
                : "请选择要复制的项目"}
          </option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.name}（{p.totalTaskCount} 个节点）
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            基准开始日期（按源计划相对偏移）
          </label>
          <Input
            type="date"
            value={baseDate}
            onChange={(e) => onBaseDateChange(e.target.value)}
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">挂载位置</label>
          <MountParentSelect value={mountParentId} onChange={onMountParentChange} tasks={tasks} />
        </div>
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 p-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[var(--muted-foreground)]">预计复制节点数</span>
          <span className="font-semibold tabular-nums text-[var(--foreground)]">
            {selectedProject ? selectedProject.totalTaskCount : 0} 个
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
          仅复制 WBS 层级、标题、节点类型、优先级、估算工时与相对日期偏移；不复制进度、状态、负责人、实际工时与交付物。
        </p>
      </div>
    </div>
  );
}