"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCheck, CheckCircle2, Trash2 } from "lucide-react";
import {
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPE_STYLES,
  type NotificationDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";

export interface ReadinessChecks {
  dbConnected: boolean;
  hasAuthSecret: boolean;
  httpsConfigured: boolean;
  securityHeadersEnabled: boolean;
  webhookLocalBlocked: boolean;
  rateLimitEnabled: boolean;
  defaultLocale: string;
}

interface GovernanceNotificationsTabProps {
  initialNotifications: NotificationDTO[];
  initialUnreadCount: number;
  readiness: ReadinessChecks;
  onUnreadCountChange: (count: number) => void;
}

function fmtDateTime(iso: string): string {
  return iso.slice(0, 19).replace("T", " ");
}

export function GovernanceNotificationsTab({
  initialNotifications,
  initialUnreadCount,
  readiness,
  onUnreadCountChange,
}: GovernanceNotificationsTabProps) {
  const router = useRouter();
  const [notifications, setNotifications] = React.useState(initialNotifications);
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadCount);
  const [notifFilter, setNotifFilter] = React.useState<"all" | "unread">("all");

  const setCount = (count: number) => {
    setUnreadCount(count);
    onUnreadCountChange(count);
  };

  const handleMarkAllRead = async () => {
    const res = await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_ALL_READ" }),
    });
    if (res.ok) {
      const nowIso = new Date().toISOString();
      setCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? nowIso })));
      router.refresh();
    }
  };

  const handleToggleNotifRead = async (n: NotificationDTO) => {
    const nextRead = !n.readAt;
    const res = await fetch(`/api/v1/notifications/${n.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ read: nextRead }),
    });
    if (res.ok) {
      const data = (await res.json()) as { notification: NotificationDTO; unreadCount: number };
      setCount(data.unreadCount);
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? data.notification : item))
      );
      router.refresh();
    }
  };

  const handleDeleteNotif = async (id: string) => {
    const res = await fetch(`/api/v1/notifications/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { unreadCount: number };
      setCount(data.unreadCount);
      setNotifications((prev) => prev.filter((item) => item.id !== id));
      router.refresh();
    }
  };

  const visibleNotifications =
    notifFilter === "unread" ? notifications.filter((n) => !n.readAt) : notifications;

  const checklist = [
    {
      label: "PostgreSQL 数据库连接健康",
      ok: readiness.dbConnected,
      hint: readiness.dbConnected ? "SELECT 1 探测正常" : "数据库连接异常，请核对 DATABASE_URL",
    },
    {
      label: "AUTH_SECRET 强密钥配置",
      ok: readiness.hasAuthSecret,
      hint: readiness.hasAuthSecret
        ? "已设置自定义强密钥（长度 >= 16）"
        : "生产环境请通过 openssl rand -base64 32 设置独立强密钥",
    },
    {
      label: "HTTPS 安全传输与 Secure Cookie",
      ok: readiness.httpsConfigured,
      hint: readiness.httpsConfigured
        ? "已启用 https:// 域名，HttpOnly + Secure Cookie 生效"
        : "当前为本地 HTTP 预览模式；正式上线后配置 https:// 域名即可自动开启 HSTS 与 Secure Cookie",
    },
    {
      label: "HTTP 安全响应头加固",
      ok: readiness.securityHeadersEnabled,
      hint: "已启用 nosniff、SAMEORIGIN、Referrer-Policy、Permissions-Policy",
    },
    {
      label: "Webhook SSRF 出网防护",
      ok: readiness.webhookLocalBlocked,
      hint: readiness.webhookLocalBlocked
        ? "已拦截内网、回环及私有 IP 段回调地址"
        : "当前已通过 ALLOW_LOCAL_WEBHOOKS=1 放行本地调试地址",
    },
    {
      label: "认证接口限流保护",
      ok: readiness.rateLimitEnabled,
      hint: "登录与注册接口已启用固定窗口限流（HTTP 429 + Retry-After）",
    },
  ];

  return (
    <div key="notifications" className="orbit-panel-in grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">站内通知管理</CardTitle>
            <CardDescription>
              未读 {unreadCount} 条 · 涵盖任务指派、工时审批、高优风险与需求立项
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Select
              aria-label="通知筛选"
              value={notifFilter}
              onChange={(e) => setNotifFilter(e.target.value as "all" | "unread")}
              className="h-8 w-24 text-xs"
            >
              <option value="all">全部</option>
              <option value="unread">仅未读</option>
            </Select>
            {unreadCount > 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={handleMarkAllRead}>
                <CheckCheck className="h-3.5 w-3.5" />
                全部已读
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {visibleNotifications.length === 0 ? (
            <EmptyState
              compact
              title="暂无符合条件的站内通知"
              description="跨用户指派、提审或高优风险发生时将自动推送至此处。"
            />
          ) : (
            visibleNotifications.map((n) => (
              <div
                key={n.id}
                className={cn(
                  "flex flex-col gap-2 rounded-xl border p-3.5 sm:flex-row sm:items-start sm:justify-between",
                  n.readAt
                    ? "border-[var(--border)] bg-[var(--card-solid)]"
                    : "border-[var(--primary)]/25 bg-[var(--secondary)]/40"
                )}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium",
                        NOTIFICATION_TYPE_STYLES[n.type]
                      )}
                    >
                      {NOTIFICATION_TYPE_LABELS[n.type]}
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--muted-foreground)]">
                      {fmtDateTime(n.createdAt)}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-[var(--foreground)]">{n.title}</div>
                  {n.body ? (
                    <p className="text-xs text-[var(--muted-foreground)]">{n.body}</p>
                  ) : null}
                  {n.linkUrl ? (
                    <Link
                      href={n.linkUrl}
                      className="inline-block text-xs font-medium text-[var(--primary)] hover:underline"
                    >
                      前往处理 →
                    </Link>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleToggleNotifRead(n)}
                  >
                    {n.readAt ? "标为未读" : "标为已读"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                    onClick={() => void handleDeleteNotif(n.id)}
                    aria-label="删除"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">生产上线就绪体检</CardTitle>
          <CardDescription>仅展示布尔安全状态，不暴露任何环境密钥值</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {checklist.map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-2.5 rounded-lg border border-[var(--border)] p-3"
            >
              {item.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--foreground)]">{item.label}</div>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{item.hint}</p>
              </div>
            </div>
          ))}
          <div className="rounded-lg bg-[var(--muted)] p-3 text-[11px] text-[var(--muted-foreground)]">
            默认语言：<code className="font-mono">{readiness.defaultLocale}</code>
            <br />
            部署指引详见仓库 <code className="font-mono">docs/deployment.md</code>（Vercel + Neon 或 Docker Compose 全栈模式）。
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
