"use client";

import * as React from "react";
import { KeyRound, Lock, Plus, Send, Trash2 } from "lucide-react";
import {
  WEBHOOK_DELIVERY_STATUS_LABELS,
  WEBHOOK_DELIVERY_STATUS_STYLES,
  type WebhookDeliveryDTO,
  type WebhookEndpointDTO,
  type WebhookEventDef,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { GovernanceWebhookDialogs } from "@/components/governance/governance-webhook-dialogs";

interface GovernanceWebhooksTabProps {
  canManageWebhooks: boolean;
  initialEndpoints: WebhookEndpointDTO[];
  initialDeliveries: WebhookDeliveryDTO[];
  eventCatalog: WebhookEventDef[];
  onEndpointsCountChange: (count: number) => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

function fmtDateTime(iso: string): string {
  return iso.slice(0, 19).replace("T", " ");
}

export function GovernanceWebhooksTab({
  canManageWebhooks,
  initialEndpoints,
  initialDeliveries,
  eventCatalog,
  onEndpointsCountChange,
  onFeedback,
}: GovernanceWebhooksTabProps) {
  const [endpoints, setEndpoints] = React.useState(initialEndpoints);
  const [deliveries, setDeliveries] = React.useState(initialDeliveries);
  const [whDialogOpen, setWhDialogOpen] = React.useState(false);
  const [editingEndpoint, setEditingEndpoint] = React.useState<WebhookEndpointDTO | null>(null);
  const [revealedSecret, setRevealedSecret] = React.useState<{
    endpointName: string;
    secret: string;
  } | null>(null);
  const [testTarget, setTestTarget] = React.useState<WebhookEndpointDTO | null>(null);

  const updateEndpoints = (updater: (prev: WebhookEndpointDTO[]) => WebhookEndpointDTO[]) => {
    setEndpoints((prev) => {
      const next = updater(prev);
      onEndpointsCountChange(next.length);
      return next;
    });
  };

  const handleToggleWebhookActive = async (ep: WebhookEndpointDTO) => {
    const res = await fetch(`/api/v1/webhooks/${ep.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !ep.active }),
    });
    const data = await res.json();
    if (!res.ok) {
      onFeedback({ type: "err", text: data.error ?? "切换状态失败" });
      return;
    }
    updateEndpoints((prev) =>
      prev.map((item) => (item.id === ep.id ? (data.endpoint as WebhookEndpointDTO) : item))
    );
  };

  const handleRotateSecret = async (ep: WebhookEndpointDTO) => {
    if (!window.confirm(`确定轮换「${ep.name}」的签名密钥吗？旧密钥将立即失效。`)) return;
    const res = await fetch(`/api/v1/webhooks/${ep.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rotateSecret: true }),
    });
    const data = await res.json();
    if (!res.ok) {
      onFeedback({ type: "err", text: data.error ?? "轮换密钥失败" });
      return;
    }
    updateEndpoints((prev) =>
      prev.map((item) => (item.id === ep.id ? (data.endpoint as WebhookEndpointDTO) : item))
    );
    if (data.plainSecret) {
      setRevealedSecret({ endpointName: ep.name, secret: data.plainSecret as string });
    }
  };

  const handleDeleteWebhook = async (ep: WebhookEndpointDTO) => {
    if (!window.confirm(`确定删除 Webhook 端点「${ep.name}」及其投递日志吗？`)) return;
    const res = await fetch(`/api/v1/webhooks/${ep.id}`, { method: "DELETE" });
    if (res.ok) {
      updateEndpoints((prev) => prev.filter((item) => item.id !== ep.id));
      setDeliveries((prev) => prev.filter((item) => item.endpointId !== ep.id));
      onFeedback({ type: "ok", text: `已删除 Webhook「${ep.name}」` });
    }
  };

  if (!canManageWebhooks) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-2 py-16 text-center">
          <Lock className="h-8 w-8 text-[var(--muted-foreground)]" />
          <div className="text-sm font-semibold text-[var(--foreground)]">需要管理员或所有者权限</div>
          <p className="max-w-md text-xs text-[var(--muted-foreground)]">
            Webhook 出站集成涉及签名密钥与外部回调地址配置，仅对管理员及所有者开放。
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Webhook 回调端点</CardTitle>
            <CardDescription>
              通过 HMAC-SHA256 签名向飞书、企微、钉钉或内部 ERP 推送治理事件，已内置 SSRF 安全拦截
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditingEndpoint(null);
              setWhDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            新建端点
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {endpoints.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border)] py-10 text-center text-xs text-[var(--muted-foreground)]">
              尚未配置 Webhook 端点
            </div>
          ) : (
            endpoints.map((ep) => (
              <div
                key={ep.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--foreground)]">
                        {ep.name}
                      </span>
                      <Badge variant={ep.active ? "success" : "neutral"}>
                        {ep.active ? "已启用" : "已停用"}
                      </Badge>
                      {ep.lastStatusCode ? (
                        <Badge variant={ep.lastStatusCode < 300 ? "success" : "danger"}>
                          上次 HTTP {ep.lastStatusCode}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="truncate font-mono text-xs text-[var(--muted-foreground)]">
                      {ep.url}
                    </div>
                    {ep.description ? (
                      <p className="text-xs text-[var(--muted-foreground)]">{ep.description}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {ep.events.map((ev) => (
                        <span
                          key={ev}
                          className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--foreground)]"
                        >
                          {ev}
                        </span>
                      ))}
                      <span className="ml-2 font-mono text-[10px] text-[var(--muted-foreground)]">
                        密钥：{ep.secretPreview}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setTestTarget(ep)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      测试
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleToggleWebhookActive(ep)}
                    >
                      {ep.active ? "停用" : "启用"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleRotateSecret(ep)}
                      title="轮换签名密钥"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingEndpoint(ep);
                        setWhDialogOpen(true);
                      }}
                    >
                      编辑
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                      onClick={() => void handleDeleteWebhook(ep)}
                      aria-label="删除端点"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">近期投递日志</CardTitle>
          <CardDescription>展示最近 30 条事件推送与演练记录</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-y border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-2.5 font-medium">时间 (UTC)</th>
                <th className="px-3 py-2.5 font-medium">端点</th>
                <th className="px-3 py-2.5 font-medium">事件</th>
                <th className="px-3 py-2.5 font-medium">状态</th>
                <th className="px-3 py-2.5 font-medium">耗时</th>
                <th className="px-4 py-2.5 font-medium">响应/说明</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {deliveries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4">
                    <EmptyState
                      compact
                      title="暂无投递日志"
                      description="触发事件或发送测试请求后将在此记录投递状态。"
                    />
                  </td>
                </tr>
              ) : (
                deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono tabular-nums text-[var(--muted-foreground)]">
                      {fmtDateTime(d.createdAt)}
                    </td>
                    <td className="px-3 py-2.5 font-medium">{d.endpoint?.name ?? "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{d.event}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium",
                          WEBHOOK_DELIVERY_STATUS_STYLES[d.status]
                        )}
                      >
                        {WEBHOOK_DELIVERY_STATUS_LABELS[d.status]}
                        {d.statusCode ? ` · ${d.statusCode}` : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[var(--muted-foreground)]">
                      {d.durationMs ?? 0} ms
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-[var(--muted-foreground)]">
                      {d.errorMessage || d.responseSnippet || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <GovernanceWebhookDialogs
        whDialogOpen={whDialogOpen}
        editingEndpoint={editingEndpoint}
        onCloseWhDialog={() => setWhDialogOpen(false)}
        eventCatalog={eventCatalog}
        revealedSecret={revealedSecret}
        onCloseSecret={() => setRevealedSecret(null)}
        testTarget={testTarget}
        onCloseTest={() => setTestTarget(null)}
        onEndpointSaved={(saved, isEdit, plainSecret) => {
          updateEndpoints((prev) =>
            isEdit ? prev.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...prev]
          );
          if (plainSecret) {
            setRevealedSecret({ endpointName: saved.name, secret: plainSecret });
          }
        }}
        onTestDelivered={(delivery) =>
          setDeliveries((prev) => [delivery, ...prev.slice(0, 29)])
        }
        onFeedback={onFeedback}
      />
    </div>
  );
}
