"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Download, Orbit, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";
import { cn } from "@/lib/utils";
import { GUIDE_HERO_HIGHLIGHTS, GUIDE_SECTIONS } from "@/components/guide/guide-data";
import { GuideRoleSection } from "@/components/guide/guide-role-section";
import { GuideLifecycleAndMatrix } from "@/components/guide/guide-lifecycle-and-matrix";
import { GuideDemoAndFaq } from "@/components/guide/guide-demo-and-faq";

const TOP_ANCHORS = [
  { href: "#roles", label: "角色指南" },
  { href: "#lifecycle", label: "七步闭环" },
  { href: "#matrix", label: "权限矩阵" },
  { href: "#demo", label: "演示账号" },
];

export function GuideWorkspace() {
  const [activeSection, setActiveSection] = React.useState<string>(GUIDE_SECTIONS[0].id);

  React.useEffect(() => {
    const onScroll = () => {
      let current = GUIDE_SECTIONS[0].id;
      for (const section of GUIDE_SECTIONS) {
        const el = document.getElementById(section.id);
        if (el && el.getBoundingClientRect().top <= 130) current = section.id;
      }
      setActiveSection(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <header className="no-print sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--topbar-bg)] backdrop-blur-2xl print:hidden">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link href="/" className="group flex items-center gap-2.5" aria-label="返回星轨首页">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-300 group-hover:scale-105">
                <Orbit className="h-4 w-4" />
              </span>
              <span className="truncate text-[14px] font-bold tracking-tight text-[var(--foreground)]">
                星轨 · OrbitPlan
              </span>
            </Link>
            <Badge variant="default" className="hidden shrink-0 sm:inline-flex">
              v1.2 使用手册
            </Badge>
          </div>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="页内快捷导航">
            {TOP_ANCHORS.map((anchor) => (
              <a
                key={anchor.href}
                href={anchor.href}
                className="rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
              >
                {anchor.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeSwitcher compact className="sm:hidden" />
            <ThemeSwitcher className="hidden sm:inline-flex" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              aria-label="导出 PDF"
              className="h-9 px-3"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">导出 PDF</span>
            </Button>
            <Link href="/login?demo=owner" className={cn(buttonVariants({ size: "sm" }), "h-9 px-3.5")}>
              立即体验
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-6 sm:pt-10 lg:px-8">
        <section id="overview" className="scroll-mt-24">
          <div className="orbit-fade-up overflow-hidden rounded-[24px] border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">
            <div className="grid gap-8 p-7 sm:p-10 lg:grid-cols-12 lg:gap-10 lg:p-12">
              <div className="space-y-5 lg:col-span-7">
                <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--muted)] px-3 py-1 text-xs font-medium text-[var(--muted-foreground)]">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
                  星轨 · OrbitPlan 产品使用手册 · v1.2
                </span>
                <h1 className="text-[28px] font-bold leading-[1.22] tracking-[-0.028em] text-[var(--foreground)] sm:text-[40px] sm:leading-[1.16]">
                  让老板看见真相，让 PMO 守住红线，让项目经理把计划跑起来
                </h1>
                <p className="max-w-2xl text-[15px] leading-[1.75] text-[var(--muted-foreground)]">
                  一份写给{" "}
                  <strong className="font-semibold text-[var(--foreground)]">老板 / 管理层</strong>、
                  <strong className="font-semibold text-[var(--foreground)]">PMO 总监</strong> 与{" "}
                  <strong className="font-semibold text-[var(--foreground)]">项目经理</strong>{" "}
                  的企业级项目管理与 PPM 治理指南：按角色拆解核心痛点、真实页面路径、落地机制与 5 分钟体验动作，并附 4 个可直接登录的演示账号。
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1 no-print">
                  <a href="#demo" className={cn(buttonVariants({ size: "lg" }), "gap-2")}>
                    分角色体验演示账号
                    <ArrowRight className="h-4 w-4" />
                  </a>
                  <Button variant="outline" size="lg" onClick={() => window.print()}>
                    <Printer className="h-4 w-4 text-[var(--primary)]" />
                    导出 PDF 手册
                  </Button>
                  <Link href="/login?demo=owner" className={cn(buttonVariants({ variant: "ghost", size: "lg" }))}>
                    立即进入系统
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              <div className="grid content-start gap-3 lg:col-span-5">
                {GUIDE_HERO_HIGHLIGHTS.map((item) => (
                  <div
                    key={item.index}
                    className="print-avoid-break rounded-2xl border border-[var(--border)] bg-[var(--muted)]/45 p-4 sm:p-5"
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono text-xs font-bold tracking-widest text-[var(--primary)]">
                        {item.index}
                      </span>
                      <h2 className="text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                        {item.title}
                      </h2>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <nav
          className="no-print -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0 lg:hidden print:hidden"
          aria-label="移动端章节快捷导航"
        >
          {GUIDE_SECTIONS.filter((section) => section.id !== "overview").map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
            >
              {section.label}
            </a>
          ))}
        </nav>

        <div className="mt-8 grid gap-8 lg:mt-12 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10 print:block">
          <aside className="no-print hidden lg:block print:hidden">
            <nav className="sticky top-20 space-y-1" aria-label="手册目录">
              <p className="px-3 pb-2 text-[11px] font-semibold tracking-[0.08em] text-[var(--subtle-foreground)]">
                手册目录
              </p>
              {GUIDE_SECTIONS.map((section) => {
                const active = activeSection === section.id;
                return (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13px] font-medium transition-colors",
                      active
                        ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                        : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full transition-colors",
                        active ? "bg-[var(--primary)]" : "bg-[var(--border-strong)]"
                      )}
                    />
                    {section.label}
                  </a>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0 space-y-14 sm:space-y-16">
            <section id="roles" className="scroll-mt-24">
              <GuideRoleSection />
            </section>
            <GuideLifecycleAndMatrix />
            <GuideDemoAndFaq />
          </div>
        </div>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-5 py-6 text-center text-xs text-[var(--subtle-foreground)] sm:flex-row sm:px-6 sm:text-left">
          <span>星轨 · OrbitPlan · 产品使用手册 v1.2.1</span>
          <span className="no-print">本手册可一键导出 PDF 离线分发；具体功能以 v1.2.0 线上版本为准。</span>
        </div>
      </footer>
    </div>
  );
}