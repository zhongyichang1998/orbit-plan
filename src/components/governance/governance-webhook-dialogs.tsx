"use client";

import * as React from "react";
import { Check, CheckCircle2, Copy, RefreshCw, Send, XCircle } from "lucide-react";
import {
  WEBHOOK_DELIVERY_STATUS_LABELS,
  type WebhookDeliveryDTO,
  type WebhookEndpointDTO,
  type WebhookEventDef,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const HMAC_SAMPLE = `import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyOrbitPlanSignature(rawBody, secret, headers) {
  const ts = headers["x-orbitplan-timestamp"];
  const sig = headers["x-orbitplan-signature"];
  const expected = "sha256=" + createHmac("sha256", secret).update(\`\${ts}.\${rawBody}\`).digest("hex");
  return timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}`;

export interface WebhookTestResult {
  delivery: WebhookDeliveryDTO;
  signaturePreview: string;
  timestamp: string;
}

interface GovernanceWebhookDialogsProps {
  whDialogOpen: boolean;
  editingEndpoint: WebhookEndpointDTO | null;
  onCloseWhDialog: () => void;
  eventCatalog: WebhookEventDef[];
  revealedSecret: { endpointName: string; secret: string } | null;
  onCloseSecret: () => void;
  testTarget: WebhookEndpointDTO | null;
  onCloseTest: () => void;
  onEndpointSaved: (endpoint: WebhookEndpointDTO, isEdit: boolean, plainSecret?: string) => void;
  onTestDelivered: (delivery: WebhookDeliveryDTO) => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

export function GovernanceWebhookDialogs({
  whDialogOpen,
  editingEndpoint,
  onCloseWhDialog,
  eventCatalog,
  revealedSecret,
  onCloseSecret,
  testTarget,
  onCloseTest,
  onEndpointSaved,
  onTestDelivered,
  onFeedback,
}: GovernanceWebhookDialogsProps) {
  const [whName, setWhName] = React.useState("");
  const [whUrl, setWhUrl] = React.useState("");
  const [whDesc, setWhDesc] = React.useState("");
  const [whEvents, setWhEvents] = React.useState<string[]>(["project.created", "raid.critical"]);
  const [whActive, setWhActive] = React.useState(true);
  const [whSaving, setWhSaving] = React.useState(false);

  const [copiedSecret, setCopiedSecret] = React.useState(false);
  const [testBusy, setTestBusy] = React.useState(false);
  const [testResult, setTestResult] = React.useState<WebhookTestResult | null>(null);

  React.useEffect(() => {
    if (!whDialogOpen) return;
    if (editingEndpoint) {
      setWhName(editingEndpoint.name);
      setWhUrl(editingEndpoint.url);
      setWhDesc(editingEndpoint.description ?? "");
      setWhEvents(editingEndpoint.events);
      setWhActive(editingEndpoint.active);
    } else {
      setWhName("");
      setWhUrl("");
      setWhDesc("");
      setWhEvents(["project.created", "raid.critical"]);
      setWhActive(true);
    }
  }, [whDialogOpen, editingEndpoint]);

  React.useEffect(() => {
    if (revealedSecret) setCopiedSecret(false);
  }, [revealedSecret]);

  React.useEffect(() => {
    if (testTarget) setTestResult(null);
  }, [testTarget]);

  const toggleWhEvent = (event: string) => {
    setWhEvents((prev) =>
      prev.includes(event) ? prev.filter((item) => item !== event) : [...prev, event]
    );
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);
    setWhSaving(true);
    try {
      const url = editingEndpoint ? `/api/v1/webhooks/${editingEndpoint.id}` : "/api/v1/webhooks";
      const method = editingEndpoint ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: whName.trim(),
          url: whUrl.trim(),
          description: whDesc.trim() || null,
          events: whEvents,
          active: whActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: "err", text: data.error ?? "保存 Webhook 失败" });
        return;
      }
      const saved = data.endpoint as WebhookEndpointDTO;
      onEndpointSaved(saved, Boolean(editingEndpoint), data.plainSecret as string | undefined);
      onCloseWhDialog();
      onFeedback({
        type: "ok",
        text: editingEndpoint ? "Webhook 配置已更新" : "Webhook 端点已创建",
      });
    } finally {
      setWhSaving(false);
    }
  };

  const handleRunWebhookTest = async (dryRun: boolean) => {
    if (!testTarget) return;
    setTestBusy(true);
    setTestResult(null);
    try {
      const res = await fetch(`/api/v1/webhooks/${testTarget.id}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: "err", text: data.error ?? "测试推送失败" });
        return;
      }
      setTestResult(data);
      onTestDelivered(data.delivery as WebhookDeliveryDTO);
    } finally {
      setTestBusy(false);
    }
  };

  return (
    <>
      <Dialog
        open={whDialogOpen}
        onClose={onCloseWhDialog}
        title={editingEndpoint ? "编辑 Webhook 端点" : "新建 Webhook 端点"}
        description="回调地址须为公网 HTTPS（本地调试需设置 ALLOW_LOCAL_WEBHOOKS=1）"
      >
        <form onSubmit={handleSaveWebhook} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">端点名称</label>
            <Input
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder="例如：飞书 PMO 告警群"
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">回调 URL</label>
            <Input
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              placeholder="https://your-service.example.com/webhooks/orbitplan"
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">说明（可选）</label>
            <Input
              value={whDesc}
              onChange={(e) => setWhDesc(e.target.value)}
              placeholder="记录用途与负责团队"
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium">订阅事件（至少选择 1 项）</label>
            <div className="grid max-h-48 gap-1.5 overflow-y-auto rounded-lg border border-[var(--border)] p-2.5 sm:grid-cols-2">
              {eventCatalog.map((def) => {
                const checked = whEvents.includes(def.event);
                return (
                  <label
                    key={def.event}
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-xs",
                      checked
                        ? "bg-[var(--secondary)]/70 text-[var(--foreground)]"
                        : "hover:bg-[var(--muted)]"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleWhEvent(def.event)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="font-medium">{def.label}</div>
                      <div className="font-mono text-[10px] text-[var(--muted-foreground)]">
                        {def.event}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={whActive}
              onChange={(e) => setWhActive(e.target.checked)}
            />
            立即启用该端点
          </label>
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
            <Button type="button" variant="outline" onClick={onCloseWhDialog}>
              取消
            </Button>
            <Button type="submit" disabled={whSaving || whEvents.length === 0}>
              {whSaving ? "保存中…" : "保存端点"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(revealedSecret)}
        onClose={onCloseSecret}
        title="保存 Webhook 签名密钥"
        description="该明文密钥仅在此处展示一次，请立即复制到目标接收服务用于 HMAC-SHA256 验签"
      >
        {revealedSecret ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-xs text-[var(--status-warning)]">
                {revealedSecret.secret}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(revealedSecret.secret);
                  setCopiedSecret(true);
                }}
              >
                {copiedSecret ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedSecret ? "已复制" : "复制"}
              </Button>
            </div>
            <div>
              <div className="mb-1 text-xs font-medium">Node.js 验签示例：</div>
              <pre className="overflow-x-auto rounded-lg bg-[var(--muted-hover)] p-3 font-mono text-[11px] text-[var(--muted-foreground)]">
                {HMAC_SAMPLE}
              </pre>
            </div>
            <div className="flex justify-end">
              <Button type="button" onClick={onCloseSecret}>
                我已安全保存
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(testTarget)}
        onClose={onCloseTest}
        title={`测试 Webhook：${testTarget?.name ?? ""}`}
        description="支持无副作用的演练模拟（生成合法签名载荷但不发外网请求）或真实 HTTP POST 推送"
      >
        {testTarget ? (
          <div className="space-y-4">
            <div className="break-all rounded-lg bg-[var(--muted)]/60 p-3 font-mono text-xs">
              {testTarget.url}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={testBusy}
                onClick={() => void handleRunWebhookTest(true)}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", testBusy && "animate-spin")} />
                模拟演练 (Dry-Run)
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={testBusy}
                onClick={() => void handleRunWebhookTest(false)}
              >
                <Send className="h-3.5 w-3.5" />
                发送真实请求
              </Button>
            </div>
            {testResult ? (
              <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)] p-3 text-xs">
                <div className="flex items-center gap-2 font-medium">
                  {testResult.delivery.status === "FAILED" ? (
                    <XCircle className="h-4 w-4 text-[var(--status-danger)]" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-[var(--status-success)]" />
                  )}
                  <span>
                    状态：{WEBHOOK_DELIVERY_STATUS_LABELS[testResult.delivery.status]}
                    {testResult.delivery.statusCode
                      ? ` (HTTP ${testResult.delivery.statusCode})`
                      : ""}
                  </span>
                </div>
                <div className="break-all font-mono text-[10px] text-[var(--muted-foreground)]">
                  X-OrbitPlan-Timestamp: {testResult.timestamp}
                  <br />
                  X-OrbitPlan-Signature: {testResult.signaturePreview}
                </div>
                {testResult.delivery.errorMessage || testResult.delivery.responseSnippet ? (
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {testResult.delivery.errorMessage || testResult.delivery.responseSnippet}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
