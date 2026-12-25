"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ROLE_LABELS, type AuthContextDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface WorkspaceSettingsClientProps {
  auth: AuthContextDTO;
}

export function WorkspaceSettingsClient({ auth }: WorkspaceSettingsClientProps) {
  const router = useRouter();
  const [name, setName] = React.useState(auth.activeWorkspace.name);
  const [description, setDescription] = React.useState(auth.activeWorkspace.description ?? "");
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const canManage = auth.permissions.canManageWorkspace;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/workspaces/${auth.activeWorkspace.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "保存失败" });
        return;
      }
      setFeedback({ type: "ok", text: "空间信息已更新" });
      router.refresh();
    } catch {
      setFeedback({ type: "err", text: "网络异常，请重试" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">空间设置</h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          管理当前工作空间基本信息与当前账号身份摘要
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">基本资料</CardTitle>
          <CardDescription>
            空间类型：{auth.activeWorkspace.type === "PERSONAL" ? "个人空间（PERSONAL）" : "企业空间（ENTERPRISE）"} · Slug：
            <code className="ml-1 rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-xs">
              {auth.activeWorkspace.slug}
            </code>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">工作空间名称</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canManage}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">简介</label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!canManage}
                placeholder="填写工作空间用途与目标说明"
              />
            </div>
            {feedback ? (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  feedback.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {feedback.text}
              </div>
            ) : null}
            {canManage ? (
              <div className="flex justify-end">
                <Button type="submit" disabled={saving}>
                  {saving ? "保存中…" : "保存更改"}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-[var(--muted-foreground)]">
                仅管理员或所有者可编辑工作空间设置。
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">当前登录账号</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-lg bg-[var(--muted)]/60 p-3">
            <div className="text-xs text-[var(--muted-foreground)]">姓名</div>
            <div className="mt-1 font-medium text-[var(--foreground)]">{auth.user.name}</div>
          </div>
          <div className="rounded-lg bg-[var(--muted)]/60 p-3">
            <div className="text-xs text-[var(--muted-foreground)]">邮箱</div>
            <div className="mt-1 truncate font-medium text-[var(--foreground)]">{auth.user.email}</div>
          </div>
          <div className="rounded-lg bg-[var(--muted)]/60 p-3">
            <div className="text-xs text-[var(--muted-foreground)]">当前空间角色</div>
            <div className="mt-1 font-medium text-[var(--foreground)]">{ROLE_LABELS[auth.role]}</div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
