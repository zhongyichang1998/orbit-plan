import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  GUIDE_LIFECYCLE_STEPS,
  GUIDE_MATRIX_CELL_LABELS,
  GUIDE_MATRIX_ROLES,
  GUIDE_MATRIX_ROWS,
  type GuideMatrixCellValue,
} from "@/components/guide/guide-data";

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

export function GuideLifecycleAndMatrix() {
  return (
    <>
      <section id="lifecycle" className="scroll-mt-24 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono text-xs font-semibold tracking-[0.14em] text-[var(--primary)]">
            02 / 全周期闭环
          </p>
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)] sm:text-[28px]">
            企业项目全周期 7 步闭环
          </h2>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            从需求立项到终态财务落锁，每一步都标明主责角色、关键入口与系统保护机制。
          </p>
        </div>

        <ol className="relative">
          {GUIDE_LIFECYCLE_STEPS.map((step, index) => (
            <li
              key={step.step}
              className="print-avoid-break grid grid-cols-[36px_minmax(0,1fr)] gap-3 sm:grid-cols-[44px_minmax(0,1fr)] sm:gap-4"
            >
              <div className="flex flex-col items-center">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--primary)]/30 bg-[var(--secondary)] font-mono text-[13px] font-bold text-[var(--secondary-foreground)]">
                  {String(step.step).padStart(2, "0")}
                </span>
                {index < GUIDE_LIFECYCLE_STEPS.length - 1 ? (
                  <span aria-hidden className="mt-1.5 w-px flex-1 bg-[var(--border-strong)]" />
                ) : null}
              </div>
              <div
                className={cn(
                  "rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-sm)] sm:p-5",
                  index < GUIDE_LIFECYCLE_STEPS.length - 1 && "mb-4"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                    <span className="mr-1.5 font-mono text-xs text-[var(--subtle-foreground)]">
                      {String(step.step).padStart(2, "0")}
                    </span>
                    {step.title}
                  </h3>
                  <Badge variant="default">{step.owner}</Badge>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                  {step.detail}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border)] pt-3 text-xs">
                  <Link
                    href={step.href}
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                  >
                    关键入口：{step.entry}
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                  <span className="inline-flex items-center gap-1.5 text-[var(--status-warning)]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    门禁：{step.guard}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="matrix" className="scroll-mt-24 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono text-xs font-semibold tracking-[0.14em] text-[var(--primary)]">
            03 / 权限与治理
          </p>
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)] sm:text-[28px]">
            5 角色权限与治理红线矩阵
          </h2>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            横看角色边界，纵看治理动作。每一项都与现行空间角色与项目级成员角色的代码判定保持一致。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <span>图例：</span>
          {(["allow", "conditional", "deny"] as GuideMatrixCellValue[]).map((value) => (
            <MatrixCell key={value} value={value} />
          ))}
          <span className="text-[var(--subtle-foreground)]">「视条件」以行内说明为准</span>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[760px] border-collapse text-left text-[13px] print:min-w-0 print:text-[11px]">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--muted)]/60">
                <th
                  scope="col"
                  className="px-4 py-3 text-xs font-semibold text-[var(--muted-foreground)] print:px-2"
                >
                  治理动作
                </th>
                {GUIDE_MATRIX_ROLES.map((role) => (
                  <th
                    key={role.key}
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-[var(--foreground)] print:px-1.5"
                  >
                    {role.label}
                    <span className="mt-0.5 block text-[11px] font-normal text-[var(--subtle-foreground)]">
                      {role.sub}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GUIDE_MATRIX_ROWS.map((row) => (
                <tr
                  key={row.action}
                  className="print-avoid-break border-b border-[var(--border)] last:border-b-0"
                >
                  <th
                    scope="row"
                    className="px-4 py-3 align-top font-medium text-[var(--foreground)] print:px-2"
                  >
                    {row.action}
                    <span className="mt-1 block text-[11px] font-normal leading-relaxed text-[var(--muted-foreground)]">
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
          说明：矩阵基于现行空间级角色（OWNER / PMO / PROJECT_MANAGER / MEMBER / VIEWER）与项目级成员角色联合判定；个人空间免除企业级立项门禁、成员隔离、变更审批与基线重设限制。任何角色均受财务关账期、终态财务写锁与严禁自审约束。
        </p>
      </section>
    </>
  );
}