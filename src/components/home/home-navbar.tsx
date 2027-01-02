"use client";

import Link from "next/link";
import { ArrowRight, Orbit } from "lucide-react";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";
import { SITE_CONFIG } from "@/lib/site-config";

interface HomeNavbarProps {
  workspaceHref: string | null;
  signedInUserName: string | null;
}

const NAV_ITEMS = [
  { label: "核心能力", href: "#capabilities" },
  { label: "在线体验", href: "#experience" },
  { label: "下载与资源", href: "#resources" },
  { label: "联系我们", href: "#contact" },
] as const;

export function HomeNavbar({ workspaceHref, signedInUserName }: HomeNavbarProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--topbar-bg)] backdrop-blur-2xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-5 sm:px-6">
        <Link href="/" className="group flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-300 group-hover:scale-105">
            <Orbit className="h-4 w-4" />
          </span>
          <span className="truncate text-[14px] font-bold tracking-tight text-[var(--foreground)]">
            {SITE_CONFIG.productName}
          </span>
          <span className="hidden h-4 w-px bg-[var(--border-strong)] sm:inline-block" aria-hidden />
          <span className="hidden text-xs font-medium text-[var(--muted-foreground)] sm:inline">
            {SITE_CONFIG.companyName}
          </span>
        </Link>

        <nav aria-label="官网导航" className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-[10px] px-3 py-1.5 text-[13px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {signedInUserName ? (
            <span className="hidden text-xs text-[var(--muted-foreground)] xl:inline">
              你好，{signedInUserName}
            </span>
          ) : null}
          <ThemeSwitcher compact className="sm:hidden" />
          <ThemeSwitcher className="hidden sm:inline-flex" />
          {workspaceHref ? (
            <Link
              href={workspaceHref}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all hover:-translate-y-px hover:bg-[var(--primary-hover)]"
            >
              进入工作台
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex h-9 items-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)] sm:px-3.5"
              >
                登录
              </Link>
              <a
                href="#experience"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--primary)] px-3.5 text-[13px] font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all hover:-translate-y-px hover:bg-[var(--primary-hover)] sm:px-4"
              >
                立即体验
              </a>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
