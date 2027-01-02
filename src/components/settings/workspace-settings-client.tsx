"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RotateCcw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { ROLE_LABELS, type AuthContextDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface WorkspaceSettingsClientProps {
  auth: AuthContextDTO;
}

// 与 src/lib/demo-reset.ts 的 DEMO_WORKSPACE_SLUGS 保持一致；
// 客户端仅用于决定是否展示入口，真正的删除门禁在服务端路由做双重校验。
const DEMO_SANDBOX_SLUGS = ["demo-personal", "orbit-tech-demo"] as const;

export function WorkspaceSettingsClient({ auth }: WorkspaceSettingsClientProps) {
  const router = useRouter();
  const t = useTranslations("settings");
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
  const [resetDialogOpen, setResetDialogOpen] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

  const canManage = auth.permissions.canManageWorkspace;
  const isEnterprise = auth.activeWorkspace.type === "ENTERPRISE";
  const canResetDemoSandbox =
    auth.role === "OWNER" &&
    (DEMO_SANDBOX_SLUGS as readonly string[]).includes(auth.activeWorkspace.slug);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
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
        toast.error(data.error ?? "保存失败");
        return;
      }
      toast.success(t("saved"));
      router.refresh();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemoSandbox = async () => {
    setResetting(true);
    try {
      const res = await fetch(`/api/v1/workspaces/${auth.activeWorkspace.id}/reset-demo`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (!res.ok) {
        toast.error(typeof data.error === "string" ? data.error : "重置失败，请稍后重试");
        return;
      }
      toast.success("演示沙箱已还原为初始状态");
      setResetDialogOpen(false);
      router.refresh();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">{t("title")}</h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">{t("subtitle")}</p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("basicInfo")}</CardTitle>
            <CardDescription>
              空间类型：{isEnterprise ? "企业空间（ENTERPRISE）" : "个人空间（PERSONAL）"} · Slug：
              <code className="ml-1 rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-xs">
                {auth.activeWorkspace.slug}
              </code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">{t("workspaceName")}</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canManage}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">{t("description")}</label>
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
                {t("governanceTitle")}
              </CardTitle>
              <CardDescription>{t("governanceDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 p-3.5">
                <input
                  type="checkbox"
                  checked={enforceDemandIntake}
                  disabled={!canManage}
                  onChange={(e) => setEnforceDemandIntake(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)]"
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
                    className="w-52 tabular-nums"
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
                  该日期及之前的工时单与手工费用将全面禁止新增、修改、删除、提交、审批与冲红重开，保障已结算月份财务数据不可篡改。
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {canManage ? (
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? t("saving") : t("saveChanges")}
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

      {canResetDemoSandbox ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <RotateCcw className="h-4 w-4 text-[var(--primary)]" />
              演示沙箱维护
            </CardTitle>
            <CardDescription>
              当前为向晓科技演示沙箱空间，系统每天凌晨自动还原初始数据；你也可以随时手动一键重置（不会影响任何真实注册空间）。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="outline" onClick={() => setResetDialogOpen(true)}>
              <RotateCcw className="h-4 w-4" />
              一键重置演示数据
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Dialog
        open={resetDialogOpen}
        onClose={() => !resetting && setResetDialogOpen(false)}
        title="确认重置演示数据？"
        description="该操作不可撤销，但只影响演示沙箱空间"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted-foreground)]">
            将清空当前演示空间内所有试玩改动并重新播种初始数据（孙晓戈 / 钟益昌 / 张博源 /
            张乾）。真实注册空间与你的登录态不受影响。是否继续？
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setResetDialogOpen(false)} disabled={resetting}>
              取消
            </Button>
            <Button type="button" onClick={handleResetDemoSandbox} disabled={resetting}>
              {resetting ? "重置中…" : "确认重置"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
