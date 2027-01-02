"use client";

import Link from "next/link";
import {
  ArrowRight,
  Bell,
  BookOpen,
  Download,
  Globe,
  Laptop,
  Monitor,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DEMO_ACCOUNTS, type DemoAccount } from "@/lib/demo-accounts";
import { SITE_CONFIG, type SiteDownloadKey } from "@/lib/site-config";

interface HomeDemoAndDownloadsProps {
  workspaceHref: string | null;
}

const ROLE_BADGE_VARIANT: Record<DemoAccount["roleCode"], "default" | "info" | "neutral"> = {
  OWNER: "default",
  PMO: "info",
  PROJECT_MANAGER: "neutral",
  MEMBER: "neutral",
};

const DOWNLOAD_ICONS: Record<SiteDownloadKey, LucideIcon> = {
  web: Globe,
  macos: Laptop,
  windows: Monitor,
};

const PRIMARY_BTN =
  "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all hover:-translate-y-px hover:bg-[var(--primary-hover)]";
const SECONDARY_BTN =
  "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-4 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]";

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-xs font-medium text-[var(--muted-foreground)] shadow-[var(--shadow-sm)]">
        {eyebrow}
      </span>
      <h2 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-[var(--foreground)] sm:text-4xl">
        {title}
      </h2>
      <p className="mx-auto mt-4 max-w-xl text-[15px] leading-[1.7] text-[var(--muted-foreground)]">
        {description}
      </p>
    </div>
  );
}

export function HomeDemoAndDownloads({ workspaceHref }: HomeDemoAndDownloadsProps) {
  return (
    <>
      <section id="experience" className="scroll-mt-20 border-t border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-28">
          <SectionHeading
            eyebrow="在线体验"
            title="向晓科技四角色在线沙箱"
            description="不必先注册，直接以总经理、PMO 总监、项目经理或研发工程师的身份进入演示企业，感受同一套平台在不同岗位下的关注重点。"
          />

          <div className="orbit-stagger mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {DEMO_ACCOUNTS.map((account) => (
              <article
                key={account.key}
                className="surface-interactive flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={ROLE_BADGE_VARIANT[account.roleCode]}>{account.roleLabel}</Badge>
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" aria-hidden />
                </div>
                <h3 className="mt-4 text-lg font-semibold tracking-tight text-[var(--foreground)]">
                  {account.name}
                </h3>
                <p className="mt-2 flex-1 text-[13px] leading-[1.7] text-[var(--muted-foreground)]">
                  {account.summary}
                </p>
                <Link href={account.loginHref} className={`${SECONDARY_BTN} mt-5`}>
                  以该角色体验
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </article>
            ))}
          </div>

          <p className="mt-6 text-center text-xs leading-relaxed text-[var(--subtle-foreground)]">
            向晓科技演示企业已内置完整业务数据，点击任意角色自动预填登录，免注册即可体验。
          </p>
        </div>
      </section>

      <section id="resources" className="scroll-mt-20 border-t border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-28">
          <SectionHeading
            eyebrow="下载与资源"
            title="下载中心与产品手册"
            description="Web 浏览器版现已开放使用；桌面端客户端正在打磨中，欢迎通过邮件订阅发布通知。"
          />

          <div className="orbit-stagger mt-12 grid gap-4 md:grid-cols-3">
            {SITE_CONFIG.downloads.map((item) => {
              const Icon = DOWNLOAD_ICONS[item.key];
              const available = item.status === "available";
              return (
                <article
                  key={item.key}
                  className="surface-interactive flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--primary)]">
                      <Icon className="h-5 w-5" />
                    </span>
                    {available ? (
                      <Badge variant="success">现已开放</Badge>
                    ) : (
                      <Badge variant="neutral">即将开放下载</Badge>
                    )}
                  </div>
                  <h3 className="mt-5 text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                    {item.label}
                  </h3>
                  <p className="mt-1.5 flex-1 text-[13px] text-[var(--muted-foreground)]">
                    {item.subtitle}
                  </p>

                  {available ? (
                    <Link href={workspaceHref ?? item.href ?? "/login"} className={`${PRIMARY_BTN} mt-5`}>
                      打开网页版
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : item.href ? (
                    <a href={item.href} className={`${PRIMARY_BTN} mt-5`}>
                      <Download className="h-3.5 w-3.5" />
                      立即下载
                    </a>
                  ) : (
                    <a href="#contact" className={`${SECONDARY_BTN} mt-5`}>
                      <Bell className="h-3.5 w-3.5" />
                      邮件订阅发布通知
                    </a>
                  )}
                </article>
              );
            })}
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-4 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--muted)] text-[var(--muted-foreground)]">
                <BookOpen className="h-4 w-4" />
              </span>
              {SITE_CONFIG.showPublicGuide ? (
                <div>
                  <div className="text-[13px] font-semibold text-[var(--foreground)]">
                    《星轨产品使用手册》
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    完整版已上线，可在线阅读或导出 PDF 离线分发
                  </div>
                </div>
              ) : (
                <div className="text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                  <span className="font-semibold text-[var(--foreground)]">《星轨产品使用手册》</span>
                  {" · "}完整版将随产品全周期功能定稿后同步上线（筹备中）
                </div>
              )}
            </div>
            {SITE_CONFIG.showPublicGuide ? (
              <Link
                href="/guide"
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-4 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
              >
                查看完整使用手册
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <Badge variant="neutral" className="w-fit shrink-0">
                筹备中
              </Badge>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
