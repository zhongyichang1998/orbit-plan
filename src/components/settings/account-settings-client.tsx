"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { AuthUser } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SessionsPanel } from "./account-sessions-panel";

export interface AccountSettingsClientProps {
  user: AuthUser;
}

const labelCls = "mb-1.5 block text-xs font-medium text-[var(--muted-foreground)]";

function ProfileSection({ user }: AccountSettingsClientProps) {
  const router = useRouter();
  const t = useTranslations("account");
  const [name, setName] = React.useState(user.name);
  const [avatarUrl, setAvatarUrl] = React.useState(user.avatarUrl ?? "");
  const [locale, setLocale] = React.useState(user.locale === "en-US" ? "en-US" : "zh-CN");
  const [saving, setSaving] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      toast.error("姓名长度需在 1–60 个字符之间");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, avatarUrl: avatarUrl.trim() || null, locale }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "更新个人资料失败");
        return;
      }
      toast.success(t("profileSaved"));
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("profileTitle")}</CardTitle>
        <CardDescription>{t("profileEmailHint", { email: user.email })}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="acc-name">{t("name")}</label>
            <Input id="acc-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="acc-locale">{t("language")}</label>
            <Select id="acc-locale" value={locale} onChange={(e) => setLocale(e.target.value)}>
              <option value="zh-CN">简体中文</option>
              <option value="en-US">English</option>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="acc-avatar">{t("avatarUrl")}</label>
            <Input
              id="acc-avatar"
              value={avatarUrl}
              maxLength={500}
              placeholder="https://example.com/avatar.png"
              onChange={(e) => setAvatarUrl(e.target.value)}
            />
          </div>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={saving}>{saving ? t("saving") : t("saveProfile")}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function PasswordSection({
  mustChange,
  onPasswordChanged,
}: {
  mustChange: boolean;
  onPasswordChanged: () => void;
}) {
  const router = useRouter();
  const t = useTranslations("account");
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [revoke, setRevoke] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8 || next.length > 128) {
      toast.error("新密码长度需在 8–128 位之间");
      return;
    }
    if (next !== confirm) {
      toast.error("两次输入的新密码不一致");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next, revokeOtherSessions: revoke }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const fallback =
          res.status === 401 ? "当前密码不正确" : res.status === 429 ? "尝试过于频繁，请稍后再试" : res.status === 400 ? "参数校验失败" : "修改密码失败";
        toast.error(data.error ?? fallback);
        return;
      }
      const revoked = Number(data.revokedCount ?? 0);
      toast.success(revoked > 0 ? t("passwordChangedRevoked", { count: revoked }) : t("passwordChanged"));
      setCurrent("");
      setNext("");
      setConfirm("");
      setRevoke(false);
      onPasswordChanged();
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("passwordTitle")}</CardTitle>
        <CardDescription>
          {mustChange ? t("passwordFirstLoginDesc") : t("passwordDesc")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="pw-current">{t("currentPassword")}</label>
            <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="pw-new">{t("newPassword")}</label>
            <Input id="pw-new" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="pw-confirm">{t("confirmPassword")}</label>
            <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-[var(--foreground)] sm:col-span-2">
            <input
              type="checkbox"
              checked={revoke}
              onChange={(e) => setRevoke(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)]"
            />
            <span>{t("revokeOtherSessions")}</span>
          </label>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={saving}>{saving ? t("submitting") : t("updatePassword")}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function AccountSettingsClient({ user }: AccountSettingsClientProps) {
  const t = useTranslations("account");
  const [sessionRefreshKey, setSessionRefreshKey] = React.useState(0);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">{t("title")}</h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">{t("subtitle")}</p>
      </div>
      {user.mustChangePassword ? (
        <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning)]">
          {t("mustChangeBanner")}
        </div>
      ) : null}
      <ProfileSection user={user} />
      <PasswordSection
        mustChange={Boolean(user.mustChangePassword)}
        onPasswordChanged={() => setSessionRefreshKey((k) => k + 1)}
      />
      <SessionsPanel refreshKey={sessionRefreshKey} />
    </div>
  );
}
