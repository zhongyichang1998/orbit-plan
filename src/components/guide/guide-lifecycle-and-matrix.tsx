"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  GUIDE_LIFECYCLE_STEPS,
  GUIDE_MATRIX_CELL_LABELS,
  GUIDE_MATRIX_ROLES,
  GUIDE_MATRIX_ROWS,
  type GuideMatrixCellValue,
} from "@/components/guide/guide-data";
import { GuideSectionHeader } from "@/components/guide/guide-section-header";

const MATRIX_CELL_STYLES: Record<GuideMatrixCellValue, { symbol: string; className: string }> = {
  allow: {
    symbol: "✓",
    className:
      "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
  },
  conditional: {
    symbol: "◐",
    className:
      "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  },
  deny: {
    symbol: "—",
    className:
      "border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral)]",
  },
};

function MatrixCell({ value }: { value: GuideMatrixCellValue }) {
  const style = MATRIX_CELL_STYLES[value];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        style.className
      )}
    >
      <span aria-hidden>{style.symbol}</span>
      {GUIDE_MATRIX_CELL_LABELS[value]}
    </span>
  );
}

export function GuideLifecycleSection() {
  return (
    <section className="space-y-6">
      <GuideSectionHeader
        index="02 / 七步闭环"
        title="企业项目全周期 7 步闭环"
        description="从需求立项到终态落锁，每步只记主责角色与系统保护。"
      />

      <ol className="border-t border-[var(--border)]">
        {GUIDE_LIFECYCLE_STEPS.map((step) => (
          <li
            key={step.step}
            className="print-avoid-break grid grid-cols-[28px_minmax(0,1fr)] gap-3 border-b border-[var(--border)] py-3.5 sm:grid-cols-[36px_minmax(0,1fr)]"
          >
            <span className="pt-0.5 font-mono text-xs font-bold text-[var(--primary)]">
              {String(step.step).padStart(2, "0")}
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="text-sm font-semibold text-[var(--foreground)]">{step.title}</h3>
                <span className="text-xs text-[var(--subtle-foreground)]">{step.owner}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{step.detail}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <Link
                  href={step.href}
                  className="inline-flex items-center gap-1 font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                >
                  {step.entry}
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
                <span className="inline-flex items-center gap-1 text-[var(--status-warning)]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  门禁：{step.guard}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function GuideMatrixSection() {
  const [open, setOpen] = React.useState(false);

  return (
    <section className="space-y-5">
      <GuideSectionHeader
        index="04 / 权限与治理"
        title="6 级角色权限与治理红线矩阵"
        description="横看 6 级角色边界（管理员与所有者同列展示），纵看治理动作，与线上权限判定保持一致。"
      />

      <div className="no-print print:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="guide-matrix-panel"
          onClick={() => setOpen((value) => !value)}
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-left text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
        >
          <span>
            {open
              ? "收起 6 级角色（5 列）× 9 项治理权限矩阵"
              : "展开查看 6 级角色（5 列）× 9 项治理权限矩阵"}
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-[var(--subtle-foreground)] transition-transform duration-200",
              open && "rotate-180"
            )}
          />
        </button>
      </div>

      <div
        id="guide-matrix-panel"
        className={cn("space-y-3 print:block", open ? "block" : "hidden")}
      >
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <span>图例：</span>
          {(["allow", "conditional", "deny"] as GuideMatrixCellValue[]).map((value) => (
            <MatrixCell key={value} value={value} />
          ))}
          <span className="text-[var(--subtle-foreground)]">「视条件」以行内说明为准</span>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--card)]">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm print:min-w-0">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--muted)]/60">
                <th scope="col" className="px-4 py-3 text-xs font-semibold text-[var(--muted-foreground)] print:px-2">
                  治理动作
                </th>
                {GUIDE_MATRIX_ROLES.map((role) => (
                  <th
                    key={role.key}
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-[var(--foreground)] print:px-1.5"
                  >
                    {role.label}
                    <span className="mt-0.5 block text-xs font-normal text-[var(--subtle-foreground)]">
                      {role.sub}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GUIDE_MATRIX_ROWS.map((row) => (
                <tr key={row.action} className="print-avoid-break border-b border-[var(--border)] last:border-b-0">
                  <th scope="row" className="px-4 py-3 align-top font-medium text-[var(--foreground)] print:px-2">
                    {row.action}
                    <span className="mt-1 block text-xs font-normal leading-relaxed text-[var(--muted-foreground)]">
                      {row.hint}
                    </span>
                  </th>
                  {GUIDE_MATRIX_ROLES.map((role) => (
                    <td key={role.key} className="px-3 py-3 align-top print:px-1.5">
                      <MatrixCell value={row.cells[role.key]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-xs leading-relaxed text-[var(--subtle-foreground)]">
          说明：矩阵基于空间级角色与项目级成员角色联合判定（权限相近的 ADMIN 与 OWNER 同列展示）；个人空间免除企业级立项门禁、成员隔离、变更审批与基线重设限制。任何角色均受财务关账期、终态写锁与严禁自审约束。
        </p>
      </div>
    </section>
  );
}
