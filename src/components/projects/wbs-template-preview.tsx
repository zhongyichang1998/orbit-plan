"use client";

import * as React from "react";
import type { Priority, TaskType } from "@/types/domain";
import { cn } from "@/lib/utils";

export interface PreviewNode {
  title: string;
  type: TaskType;
  priority?: Priority;
  estimatedHours: number;
  children?: PreviewNode[];
}

const TYPE_SHORT: Record<TaskType, string> = { PHASE: "阶段", TASK: "任务", MILESTONE: "里程碑" };

export function countPreviewNodes(nodes: PreviewNode[]): number {
  return nodes.reduce((sum, n) => sum + 1 + countPreviewNodes(n.children ?? []), 0);
}

export function TemplatePreviewTree({
  nodes,
  depth = 0,
}: {
  nodes: PreviewNode[];
  depth?: number;
}) {
  return (
    <ul className="space-y-1">
      {nodes.map((node, i) => (
        <li key={`${depth}-${i}-${node.title}`}>
          <div
            className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs hover:bg-[var(--muted)]"
            style={{ paddingLeft: `${depth * 16 + 6}px` }}
          >
            <span
              className={cn(
                "shrink-0 rounded border px-1 py-0.5 text-[10px]",
                node.type === "PHASE"
                  ? "border-[var(--primary)]/25 bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : node.type === "MILESTONE"
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    : "border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]"
              )}
            >
              {TYPE_SHORT[node.type]}
            </span>
            <span className="truncate text-[var(--foreground)]">{node.title}</span>
            <span className="ml-auto shrink-0 tabular-nums text-[10px] text-[var(--subtle-foreground)]">
              {node.estimatedHours}h
            </span>
          </div>
          {node.children && node.children.length > 0 ? (
            <TemplatePreviewTree nodes={node.children} depth={depth + 1} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}