"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, Copy, LogIn } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DEMO_ACCOUNTS, type DemoAccount } from "@/lib/demo-accounts";
import { GUIDE_FAQ } from "@/components/guide/guide-data";

function CopyField({
  label,
  value,
  ariaLabel,
  onCopy,
}: {
  label: string;
  value: string;
  ariaLabel: string;
  onCopy: (text: string, label: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="shrink-0 text-[var(--muted-foreground)]">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2">
        <code className="truncate font-mono text-xs text-[var(--foreground)]">{value}</code>
        <button
          type="button"
          aria-label={ariaLabel}
          onClick={() => onCopy(value, label)}
          className="no-print inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--card-solid)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
        >
          <Copy className="h-3 w-3" />
          复制
        </button>
      </dd>
    </div>
  );
}

function DemoAccountCard({
  account,
  onCopy,
}: {
  account: DemoAccount;
  onCopy: (text: string, label: string) => void;
}) {
  return (
    <div className="print-avoid-break flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
              {account.name}
            </h3>
            <Badge variant="default">{account.roleLabel}</Badge>
            {account.hasPersonalSpace ? <Badge variant="info">个人 + 企业双空间</Badge> : null}
          </div>
          <p className="mt-2 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
            {account.summary}
          </p>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-[var(--subtle-foreground)]">
          {account.roleCode}
        </span>
      </div>

      <dl className="mt-4 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 p-3">
        <CopyField
          label="邮箱"
          value={account.email}
          ariaLabel={`复制${account.name}的演示邮箱`}
          onCopy={onCopy}
        />
        <CopyField
          label="密码"
          value={account.password}
          ariaLabel={`复制${account.name}的演示密码`}
          onCopy={onCopy}
        />
      </dl>

      <Link
        href={account.loginHref}
        className={cn(buttonVariants({ size: "sm" }), "no-print mt-4 w-full")}
      >
        <LogIn className="h-3.5 w-3.5" />
        以此身份登录体验
      </Link>
    </div>
  );
}

export function GuideDemoAndFaq() {
  const [openFaqIndex, setOpenFaqIndex] = React.useState<number | null>(0);

  const handleCopy = React.useCallback(async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`已复制${label}：${text}`);
    } catch {
      toast.error("复制失败，请手动选中文本复制");
    }
  }, []);

  return (
    <>
      <section id="demo" className="scroll-mt-24 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono text-xs font-semibold tracking-[0.14em] text-[var(--primary)]">
            04 / 演示账号
          </p>
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)] sm:text-[28px]">
            4 个分角色演示账号，一键体验
          </h2>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            无需注册：复制账号密码登录，或直接点击「以此身份登录体验」，登录页会自动预填对应角色并给出提示。
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {DEMO_ACCOUNTS.map((account) => (
            <DemoAccountCard key={account.key} account={account} onCopy={handleCopy} />
          ))}
        </div>
      </section>

      <section id="faq" className="scroll-mt-24 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono text-xs font-semibold tracking-[0.14em] text-[var(--primary)]">
            05 / 高频问答
          </p>
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--foreground)] sm:text-[28px]">
            5 个高频问题，一次说清
          </h2>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            屏幕阅读时可点击展开或收起；导出 PDF 时会自动展开全部问答，便于离线传阅。
          </p>
        </div>

        <div className="space-y-3">
          {GUIDE_FAQ.map((item, index) => {
            const open = openFaqIndex === index;
            const panelId = `guide-faq-panel-${index}`;
            const triggerId = `guide-faq-trigger-${index}`;
            return (
              <div
                key={item.question}
                className="print-avoid-break overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-sm)]"
              >
                <h3>
                  <button
                    type="button"
                    id={triggerId}
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setOpenFaqIndex(open ? null : index)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[14px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]/50"
                  >
                    <span className="flex items-start gap-2.5">
                      <span className="mt-0.5 font-mono text-xs text-[var(--primary)]">
                        Q{index + 1}
                      </span>
                      <span>{item.question}</span>
                    </span>
                    <ChevronDown
                      className={cn(
                        "no-print h-4 w-4 shrink-0 text-[var(--subtle-foreground)] transition-transform duration-200",
                        open && "rotate-180"
                      )}
                    />
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  className={cn(
                    "border-t border-[var(--border)] px-5 py-4 text-[13px] leading-[1.75] text-[var(--muted-foreground)] print:block",
                    open ? "block" : "hidden"
                  )}
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}