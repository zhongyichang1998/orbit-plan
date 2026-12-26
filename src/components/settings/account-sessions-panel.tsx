"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import type { SessionDTO } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

function fmt(iso: string, locale: string) {
  return new Date(iso).toLocaleString(locale === "en-US" ? "en-US" : "zh-CN", { hour12: false });
}

export function SessionsPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const locale = useLocale();
  const t = useTranslations("account");
  const [sessions, setSessions] = React.useState<SessionDTO[] | null>(null);
  const [target, setTarget] = React.useState<SessionDTO | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/sessions", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "加载登录会话失败");
        setSessions([]);
        return;
      }
      setSessions(data.sessions ?? []);
    } catch {
      toast.error("网络异常，加载会话失败");
      setSessions([]);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const revoke = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/auth/sessions/${target.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "吊销会话失败");
        return;
      }
      if (target.isCurrent) {
        toast.success("已退出当前设备");
        window.location.href = "/login";
        return;
      }
      toast.success("已退出该设备");
      setTarget(null);
      await load();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("sessionsTitle")}</CardTitle>
        <CardDescription>{t("sessionsDesc")}</CardDescription>
      </CardHeader>
      <CardContent>
        {sessions === null ? (
          <div className="space-y-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : sessions.length === 0 ? (
          <EmptyState compact title={t("noSessions")} description={t("noSessionsDesc")} />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                    {t("loggedInAt")} <span className="tabular-nums">{fmt(s.createdAt, locale)}</span>
                    {s.isCurrent ? <Badge variant="success">{t("currentDevice")}</Badge> : null}
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)]">
                    {t("expiresAt")} <span className="tabular-nums">{fmt(s.expiresAt, locale)}</span>
                  </div>
                </div>
                <Button variant="destructive" size="sm" onClick={() => setTarget(s)}>
                  {s.isCurrent ? t("signOutCurrent") : t("signOutDevice")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <Dialog
        open={target !== null}
        onClose={() => (busy ? undefined : setTarget(null))}
        title={target?.isCurrent ? t("confirmRevokeCurrentTitle") : t("confirmRevokeTitle")}
        description={target?.isCurrent ? t("confirmRevokeCurrentDesc") : t("confirmRevokeDesc")}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setTarget(null)} disabled={busy}>{t("cancel")}</Button>
          <Button variant="destructive" onClick={revoke} disabled={busy}>{busy ? "…" : t("confirm")}</Button>
        </div>
      </Dialog>
    </Card>
  );
}
