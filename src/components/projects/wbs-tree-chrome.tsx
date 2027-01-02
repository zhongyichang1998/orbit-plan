"use client";

import * as React from "react";
import Link from "next/link";
import { CornerDownLeft, FileSpreadsheet, ListTree, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function WbsTreeToolbar({
  canEdit,
  onOpenTemplateImport,
  onOpenAiWbs,
}: {
  canEdit: boolean;
  onOpenTemplateImport?: () => void;
  onOpenAiWbs?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5">
      <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
        <ListTree className="h-3.5 w-3.5" />
        <span>行内点击类型图标切换节点类型，↑↓⇥⇤ 调整结构，点击日期/工时可直接编辑</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && onOpenTemplateImport ? (
          <Button type="button" size="sm" className="h-8" onClick={onOpenTemplateImport}>
            <ListTree className="h-3.5 w-3.5" />
            导入模板
          </Button>
        ) : null}
        {canEdit && onOpenAiWbs ? (
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={onOpenAiWbs}>
            <Sparkles className="h-3.5 w-3.5" />
            AI 生成 WBS
          </Button>
        ) : null}
        {canEdit ? (
          <Link
            href="/governance?tab=io"
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3 text-xs font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            CSV 导入
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function WbsInlineCreateFields({
  autoFocus,
  title,
  hours,
  placeholder,
  indentPx,
  onTitleChange,
  onHoursChange,
  onSubmit,
  onCancel,
  onOpenFull,
}: {
  autoFocus?: boolean;
  title: string;
  hours: string;
  placeholder: string;
  indentPx: number;
  onTitleChange: (value: string) => void;
  onHoursChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onOpenFull?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" style={{ paddingLeft: `${indentPx}px` }}>
      <Input
        autoFocus={autoFocus}
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onSubmit();
          } else if (e.key === "Escape") onCancel();
        }}
        placeholder={placeholder}
        className="h-8 min-w-[240px] flex-1 bg-[var(--card-solid)] text-xs"
      />
      <div className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
        <span>工时</span>
        <Input
          type="number"
          min={0}
          step={0.5}
          value={hours}
          onChange={(e) => onHoursChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSubmit();
            } else if (e.key === "Escape") onCancel();
          }}
          className="h-8 w-16 bg-[var(--card-solid)] px-1.5 text-center text-xs tabular-nums"
        />
        <span>h</span>
      </div>
      <Button size="sm" className="h-8 px-2.5 text-xs" disabled={!title.trim()} onClick={onSubmit}>
        <CornerDownLeft className="h-3 w-3" />
        添加
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-8 w-8 p-0 text-[var(--muted-foreground)]"
        onClick={onCancel}
        aria-label="取消快速创建"
      >
        <X className="h-3.5 w-3.5" />
      </Button>
      {onOpenFull ? (
        <button
          type="button"
          onClick={onOpenFull}
          className="text-[11px] text-[var(--primary)] hover:underline"
        >
          完整弹窗
        </button>
      ) : null}
    </div>
  );
}