"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Check, Copy, Mail, Orbit, Send } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site-config";

const CONTACT_SCENARIOS = [
  "产品在线演示预约",
  "桌面客户端内测申请",
  "企业私有化部署与定制咨询",
] as const;

const FOOTER_PRODUCT_LINKS = [
  { label: "核心能力", href: "#capabilities" },
  { label: "在线体验", href: "#experience" },
  { label: "登录", href: "/login" },
  { label: "注册", href: "/register" },
] as const;

const FOOTER_RESOURCE_LINKS = [
  { label: "下载中心", href: "#resources" },
  { label: "联系我们", href: "#contact" },
] as const;

export function HomeAboutAndFooter() {
  const [copied, setCopied] = React.useState(false);
  const timerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SITE_CONFIG.contactEmail);
      setCopied(true);
      toast.success(`已复制联系邮箱：${SITE_CONFIG.contactEmail}`);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("复制失败，请手动选中邮箱地址复制");
    }
  };

  const mailtoHref = `mailto:${SITE_CONFIG.contactEmail}?subject=${encodeURIComponent(
    `${SITE_CONFIG.productName} 商务合作与产品咨询`
  )}`;

  return (
    <>
      <section id="contact" className="scroll-mt-20 border-t border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-28">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-xs font-medium text-[var(--muted-foreground)] shadow-[var(--shadow-sm)]">
              联系我们
            </span>
            <h2 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-[var(--foreground)] sm:text-4xl">
              关于向晓科技 · 商务合作与产品咨询
            </h2>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2">
            <article className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-7 shadow-[var(--shadow-card)]">
              <h3 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
                关于向晓科技
              </h3>
              <p className="mt-4 text-[13px] leading-[1.8] text-[var(--muted-foreground)]">
                {SITE_CONFIG.companyName}（{SITE_CONFIG.companyNameEn}
                ）专注于企业级项目管理、组织研发效能与经营透明度工具的建设，打造了个人与企业级项目组合管理平台
                {SITE_CONFIG.productName}。
              </p>
              <p className="mt-3 text-[13px] leading-[1.8] text-[var(--muted-foreground)]">
                我们面向成长型与中大型企业提供云端试用、私有化部署与 PMO
                治理落地支持，帮助经营决策层看清投资真相，帮助项目团队把计划稳稳落在轨道上。
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {["企业级 PPM", "PMO 治理落地", "私有化部署", "研发效能"].map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-xs text-[var(--muted-foreground)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </article>

            <article className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-7 shadow-[var(--shadow-card)]">
              <h3 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
                商务合作与产品咨询
              </h3>
              <p className="mt-4 text-[13px] leading-[1.8] text-[var(--muted-foreground)]">
                欢迎通过以下邮箱与我们取得联系，我们会在工作日尽快回复。
              </p>

              <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-4 py-3">
                <div className="text-[11px] font-medium text-[var(--subtle-foreground)]">商务联系邮箱</div>
                <div className="mt-1 break-all font-mono text-[15px] font-semibold text-[var(--foreground)]">
                  {SITE_CONFIG.contactEmail}
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-4 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "已复制" : "复制邮箱"}
                </button>
                <a
                  href={mailtoHref}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all hover:-translate-y-px hover:bg-[var(--primary-hover)]"
                >
                  <Send className="h-3.5 w-3.5" />
                  发送邮件
                </a>
              </div>

              <ul className="mt-6 space-y-2.5 border-t border-[var(--border)] pt-5">
                {CONTACT_SCENARIOS.map((scenario) => (
                  <li
                    key={scenario}
                    className="flex items-center gap-2.5 text-[13px] text-[var(--foreground)]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden />
                    {scenario}
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--border)] bg-[var(--card)]/60">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)]">
                <Orbit className="h-4 w-4" />
              </span>
              <span className="text-[14px] font-bold tracking-tight text-[var(--foreground)]">
                {SITE_CONFIG.productName}
              </span>
            </div>
            <p className="mt-4 max-w-xs text-xs leading-[1.8] text-[var(--muted-foreground)]">
              {SITE_CONFIG.companyName}（{SITE_CONFIG.companyNameEn}
              ）出品 · 贯通总经理投资决策、PMO 治理红线与一线交付的个人与企业级项目组合管理平台。
            </p>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[var(--foreground)]">产品</h4>
            <ul className="mt-4 space-y-2.5">
              {FOOTER_PRODUCT_LINKS.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[var(--foreground)]">下载与资源</h4>
            <ul className="mt-4 space-y-2.5">
              {FOOTER_RESOURCE_LINKS.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              <li className="text-xs text-[var(--subtle-foreground)]">使用手册（筹备中）</li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[var(--foreground)]">联系我们</h4>
            <ul className="mt-4 space-y-2.5">
              <li>
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 break-all font-mono text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
                >
                  <Mail className="h-3 w-3 shrink-0" />
                  {SITE_CONFIG.contactEmail}
                </a>
              </li>
              <li className="text-xs text-[var(--muted-foreground)]">商务合作 · 演示预约 · 私有化部署</li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[var(--border)]">
          <div className="mx-auto max-w-6xl px-5 py-5 text-center text-xs text-[var(--subtle-foreground)] sm:px-6">
            {SITE_CONFIG.copyright}
          </div>
        </div>
      </footer>
    </>
  );
}
