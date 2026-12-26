"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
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
  const [enforceDemandIntake, setEnforceDemandIntake] = React.useState(
    auth.activeWorkspace.enforceDemandIntake ?? true
  );
  const [financialClosedThrough, setFinancialClosedThrough] = React.useState(
    auth.activeWorkspace.financialClosedThrough
      ? auth.activeWorkspace.financialClosedThrough.slice(0, 10)
      : ""
  );
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const canManage = auth.permissions.canManageWorkspace;
  const isEnterprise = auth.activeWorkspace.type === "ENTERPRISE";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/workspaces/${auth.activeWorkspace.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          ...(isEnterprise
            ? {
                enforceDemandIntake,
                financialClosedThrough: financialClosedThrough.trim() || null,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "保存失败" });
        return;
      }
      setFeedback({ type: "ok", text: "空间设置与治理门禁已更新" });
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
          管理当前工作空间基本信息、立项治理门禁、财务关账锁与账号身份摘要
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">基本资料</CardTitle>
            <CardDescription>
              空间类型：{isEnterprise ? "企业空间（ENTERPRISE）" : "个人空间（PERSONAL）"} · Slug：
              <code className="ml-1 rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-xs">
                {auth.activeWorkspace.slug}
              </code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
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
          </CardContent>
        </Card>

        {isEnterprise ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
                治理与财务关账设置
              </CardTitle>
              <CardDescription>控制立项审批门禁与工时财务月度关账锁定日期</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 p-3.5">
                <input
                  type="checkbox"
                  checked={enforceDemandIntake}
                  disabled={!canManage}
                  onChange={(e) => setEnforceDemandIntake(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <div>
                  <div className="text-sm font-medium text-[var(--foreground)]">
                    启用立项需求门禁（enforceDemandIntake）
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    开启后，普通项目经理不可绕过需求池直接新建或激活「进行中」项目；须通过需求池审批转立项或由 PMO 及以上角色操作。
                  </p>
                </div>
              </label>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">
                  财务月度关账截止日（留空表示不锁定）
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="date"
                    value={financialClosedThrough}
                    disabled={!canManage}
                    onChange={(e) => setFinancialClosedThrough(e.target.value)}
                    className="w-52"
                  />
                  {canManage && financialClosedThrough ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setFinancialClosedThrough("")}
                    >
                      解除关账锁
                    </Button>
                  ) : null}
                </div>
                <p className="text-xs text-[var(--muted-foreground)]">
                  该日期及之前的工时单将全面禁止修改、提交、审批与冲红重开，保障已结算月份财务数据不可篡改。
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}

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
            仅管理员或所有者可编辑工作空间设置与治理门禁。
          </p>
        )}
      </form>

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
