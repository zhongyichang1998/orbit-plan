"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Download, Orbit, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";
import { cn } from "@/lib/utils";
import { GUIDE_HERO_HIGHLIGHTS, GUIDE_SECTIONS } from "@/components/guide/guide-data";
import { GuideRoleSection } from "@/components/guide/guide-role-section";
import { GuideLifecycleSection, GuideMatrixSection } from "@/components/guide/guide-lifecycle-and-matrix";
import { GuideDemoSection, GuideFaqSection } from "@/components/guide/guide-demo-and-faq";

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
          <Link href="/" className="group flex min-w-0 items-center gap-2.5" aria-label="返回星轨首页">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-300 group-hover:scale-105">
              <Orbit className="h-4 w-4" />
            </span>
            <span className="truncate text-sm font-bold tracking-tight text-[var(--foreground)]">
              星轨 · OrbitPlan
            </span>
            <span className="hidden text-xs text-[var(--subtle-foreground)] sm:inline">产品指南</span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="页内快捷导航">
            {GUIDE_SECTIONS.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="rounded-[10px] px-2.5 py-1.5 text-sm text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
              >
                {section.label}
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
              className="h-9 px-3 text-sm"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">导出 PDF</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        <section id="overview" className="scroll-mt-24 border-b border-[var(--border)] pb-10">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-semibold tracking-[0.1em] text-[var(--primary)]">
              星轨 · OrbitPlan 产品指南
            </p>
            <h1 className="text-2xl font-bold leading-[1.25] tracking-[-0.025em] text-[var(--foreground)] sm:text-[32px] sm:leading-[1.2]">
              投资人看清回报，PMO 守住红线，PM 把计划跑起来
            </h1>
            <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
              写给{" "}
              <strong className="font-semibold text-[var(--foreground)]">投资人 / 经营决策层</strong>、
              <strong className="font-semibold text-[var(--foreground)]">PMO 总监</strong> 与{" "}
              <strong className="font-semibold text-[var(--foreground)]">项目经理 PM</strong>{" "}
              的三层视角产品指南：30 秒扫完核心价值，演示账号一键登录，支持导出 PDF 离线传阅。
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 no-print">
              <a href="#roles" className={cn(buttonVariants({ size: "lg" }), "gap-2")}>
                分角色体验
                <ArrowRight className="h-4 w-4" />
              </a>
              <Button variant="outline" size="lg" onClick={() => window.print()}>
                <Printer className="h-4 w-4 text-[var(--primary)]" />
                导出 PDF
              </Button>
            </div>
          </div>

          <div className="mt-8 grid gap-5 border-t border-[var(--border)] pt-6 sm:grid-cols-3">
            {GUIDE_HERO_HIGHLIGHTS.map((item) => (
              <div key={item.index} className="space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--primary)]">{item.index}</span>
                  <p className="text-sm font-semibold text-[var(--foreground)]">{item.title}</p>
                </div>
                <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <nav
          className="no-print -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0 lg:hidden print:hidden"
          aria-label="移动端章节快捷导航"
        >
          {GUIDE_SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
            >
              {section.label}
            </a>
          ))}
        </nav>

        <div className="mt-10 grid gap-10 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12 print:block">
          <aside className="no-print hidden lg:block print:hidden">
            <nav className="sticky top-20 space-y-1" aria-label="手册目录">
              <p className="px-3 pb-2 text-xs font-semibold tracking-[0.08em] text-[var(--subtle-foreground)]">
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
                      "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm transition-colors",
                      active
                        ? "bg-[var(--secondary)] font-medium text-[var(--secondary-foreground)]"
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

          <div className="min-w-0 space-y-16">
            <section id="roles" className="scroll-mt-24">
              <GuideRoleSection />
            </section>
            <section id="lifecycle" className="scroll-mt-24">
              <GuideLifecycleSection />
            </section>
            <section id="demo" className="scroll-mt-24">
              <GuideDemoSection />
            </section>
            <section id="matrix" className="scroll-mt-24 space-y-12">
              <GuideMatrixSection />
              <GuideFaqSection />
            </section>
          </div>
        </div>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-5 py-6 text-center text-xs text-[var(--subtle-foreground)] sm:flex-row sm:px-6 sm:text-left">
          <span>星轨 · OrbitPlan · 产品指南 v1.3</span>
          <span className="no-print">本手册支持一键导出 PDF 离线分发。</span>
        </div>
      </footer>
    </div>
  );
}
