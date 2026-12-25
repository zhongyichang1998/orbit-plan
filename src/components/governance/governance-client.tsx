"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FileUp,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";
import { WBS_IMPORT_TEMPLATE_CSV, type WbsImportRow } from "@/lib/csv";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPE_STYLES,
  PROJECT_STATUS_LABELS,
  WEBHOOK_DELIVERY_STATUS_LABELS,
  WEBHOOK_DELIVERY_STATUS_STYLES,
  type AuditLogDTO,
  type NotificationDTO,
  type ProjectStatus,
  type WebhookDeliveryDTO,
  type WebhookEndpointDTO,
  type WebhookEventDef,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type GovernanceTab = "audit" | "io" | "webhooks" | "notifications";

interface ProjectOption {
  id: string;
  code: string;
  name: string;
  status: string;
}

interface ReadinessChecks {
  dbConnected: boolean;
  hasAuthSecret: boolean;
  httpsConfigured: boolean;
  securityHeadersEnabled: boolean;
  webhookLocalBlocked: boolean;
  rateLimitEnabled: boolean;
  defaultLocale: string;
}

interface GovernanceClientProps {
  workspaceName: string;
  workspaceType: "PERSONAL" | "ENTERPRISE";
  canViewAudit: boolean;
  canManageWebhooks: boolean;
  canEditTask: boolean;
  projects: ProjectOption[];
  initialNotifications: NotificationDTO[];
  initialUnreadCount: number;
  initialAuditLogs: AuditLogDTO[];
  initialAuditTotal: number;
  initialAuditSummary: {
    totalCount: number;
    last24hCount: number;
    uniqueActorsCount: number;
  };
  initialEndpoints: WebhookEndpointDTO[];
  initialDeliveries: WebhookDeliveryDTO[];
  eventCatalog: WebhookEventDef[];
  readiness: ReadinessChecks;
}

interface PreviewResponse {
  validCount: number;
  errorCount: number;
  errors: Array<{ rowNumber: number; message: string }>;
  warnings: string[];
  previewRows: Array<WbsImportRow & { assigneeMatched: boolean }>;
}

const HMAC_SAMPLE = `import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyOrbitPlanSignature(rawBody, secret, headers) {
  const ts = headers["x-orbitplan-timestamp"];
  const sig = headers["x-orbitplan-signature"];
  const expected = "sha256=" + createHmac("sha256", secret).update(\`\${ts}.\${rawBody}\`).digest("hex");
  return timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}`;

function fmtDateTime(iso: string): string {
  return iso.slice(0, 19).replace("T", " ");
}

function downloadTextFile(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function GovernanceClient({
  workspaceName,
  workspaceType,
  canViewAudit,
  canManageWebhooks,
  canEditTask,
  projects,
  initialNotifications,
  initialUnreadCount,
  initialAuditLogs,
  initialAuditTotal,
  initialAuditSummary,
  initialEndpoints,
  initialDeliveries,
  eventCatalog,
  readiness,
}: GovernanceClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const defaultTab: GovernanceTab =
    initialTabParam === "io" ||
    initialTabParam === "webhooks" ||
    initialTabParam === "notifications" ||
    initialTabParam === "audit"
      ? initialTabParam
      : canViewAudit
        ? "audit"
        : "io";

  const [activeTab, setActiveTab] = React.useState<GovernanceTab>(defaultTab);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Audit Log State
  const [auditLogs, setAuditLogs] = React.useState(initialAuditLogs);
  const [auditTotal, setAuditTotal] = React.useState(initialAuditTotal);
  const [auditSummary, setAuditSummary] = React.useState(initialAuditSummary);
  const [auditPage, setAuditPage] = React.useState(1);
  const [auditEntity, setAuditEntity] = React.useState("");
  const [auditSearch, setAuditSearch] = React.useState("");
  const [auditLoading, setAuditLoading] = React.useState(false);
  const [expandedAuditId, setExpandedAuditId] = React.useState<string | null>(null);

  // Import/Export State
  const [exportProjectId, setExportProjectId] = React.useState(projects[0]?.id ?? "");
  const [importProjectId, setImportProjectId] = React.useState(projects[0]?.id ?? "");
  const [importCsvText, setImportCsvText] = React.useState("");
  const [previewResult, setPreviewResult] = React.useState<PreviewResponse | null>(null);
  const [importBusy, setImportBusy] = React.useState(false);
  const [importedInfo, setImportedInfo] = React.useState<{
    projectId: string;
    count: number;
    progress: number;
  } | null>(null);

  // Webhook State
  const [endpoints, setEndpoints] = React.useState(initialEndpoints);
  const [deliveries, setDeliveries] = React.useState(initialDeliveries);
  const [whDialogOpen, setWhDialogOpen] = React.useState(false);
  const [editingWhId, setEditingWhId] = React.useState<string | null>(null);
  const [whName, setWhName] = React.useState("");
  const [whUrl, setWhUrl] = React.useState("");
  const [whDesc, setWhDesc] = React.useState("");
  const [whEvents, setWhEvents] = React.useState<string[]>(["project.created", "raid.critical"]);
  const [whActive, setWhActive] = React.useState(true);
  const [whSaving, setWhSaving] = React.useState(false);
  const [revealedSecret, setRevealedSecret] = React.useState<{
    endpointName: string;
    secret: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = React.useState(false);
  const [testTarget, setTestTarget] = React.useState<WebhookEndpointDTO | null>(null);
  const [testBusy, setTestBusy] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{
    delivery: WebhookDeliveryDTO;
    signaturePreview: string;
    timestamp: string;
  } | null>(null);

  // Notification State
  const [notifications, setNotifications] = React.useState(initialNotifications);
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadCount);
  const [notifFilter, setNotifFilter] = React.useState<"all" | "unread">("all");

  const fetchAuditLogs = async (nextPage = 1, entity = auditEntity, search = auditSearch) => {
    if (!canViewAudit) return;
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({ page: String(nextPage), pageSize: "25" });
      if (entity) params.set("entityType", entity);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/v1/audit-logs?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "加载审计日志失败" });
        return;
      }
      setAuditLogs(data.logs);
      setAuditTotal(data.total);
      setAuditSummary(data.summary);
      setAuditPage(nextPage);
    } finally {
      setAuditLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportCsvText(String(reader.result ?? ""));
      setPreviewResult(null);
      setImportedInfo(null);
    };
    reader.readAsText(file, "utf-8");
  };

  const handleImportPreview = async () => {
    if (!importProjectId || !importCsvText.trim()) {
      setFeedback({ type: "err", text: "请先选择目标项目并填写或上传 CSV 内容" });
      return;
    }
    setFeedback(null);
    setImportedInfo(null);
    setImportBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${importProjectId}/tasks/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: importCsvText, mode: "preview" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "预览校验失败" });
        return;
      }
      setPreviewResult(data as PreviewResponse);
    } finally {
      setImportBusy(false);
    }
  };

  const handleImportCommit = async () => {
    if (!importProjectId || !importCsvText.trim()) return;
    setFeedback(null);
    setImportBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${importProjectId}/tasks/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: importCsvText, mode: "commit" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "导入失败" });
        return;
      }
      setImportedInfo({
        projectId: importProjectId,
        count: data.importedCount,
        progress: data.projectProgress,
      });
      setPreviewResult(null);
      setFeedback({
        type: "ok",
        text: `成功导入 ${data.importedCount} 个 WBS 节点，项目整体进度已重算为 ${data.projectProgress}%`,
      });
      router.refresh();
    } finally {
      setImportBusy(false);
    }
  };

  const openCreateWebhook = () => {
    setEditingWhId(null);
    setWhName("");
    setWhUrl("");
    setWhDesc("");
    setWhEvents(["project.created", "raid.critical"]);
    setWhActive(true);
    setWhDialogOpen(true);
  };

  const openEditWebhook = (ep: WebhookEndpointDTO) => {
    setEditingWhId(ep.id);
    setWhName(ep.name);
    setWhUrl(ep.url);
    setWhDesc(ep.description ?? "");
    setWhEvents(ep.events);
    setWhActive(ep.active);
    setWhDialogOpen(true);
  };

  const toggleWhEvent = (event: string) => {
    setWhEvents((prev) =>
      prev.includes(event) ? prev.filter((item) => item !== event) : [...prev, event]
    );
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setWhSaving(true);
    try {
      const url = editingWhId ? `/api/v1/webhooks/${editingWhId}` : "/api/v1/webhooks";
      const method = editingWhId ? "PATCH" : "POST";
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
        setFeedback({ type: "err", text: data.error ?? "保存 Webhook 失败" });
        return;
      }
      const saved = data.endpoint as WebhookEndpointDTO;
      setEndpoints((prev) =>
        editingWhId ? prev.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...prev]
      );
      setWhDialogOpen(false);
      if (data.plainSecret) {
        setRevealedSecret({ endpointName: saved.name, secret: data.plainSecret as string });
        setCopiedSecret(false);
      }
      setFeedback({ type: "ok", text: editingWhId ? "Webhook 配置已更新" : "Webhook 端点已创建" });
    } finally {
      setWhSaving(false);
    }
  };

  const handleToggleWebhookActive = async (ep: WebhookEndpointDTO) => {
    const res = await fetch(`/api/v1/webhooks/${ep.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !ep.active }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: data.error ?? "切换状态失败" });
      return;
    }
    setEndpoints((prev) =>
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
      setFeedback({ type: "err", text: data.error ?? "轮换密钥失败" });
      return;
    }
    setEndpoints((prev) =>
      prev.map((item) => (item.id === ep.id ? (data.endpoint as WebhookEndpointDTO) : item))
    );
    if (data.plainSecret) {
      setRevealedSecret({ endpointName: ep.name, secret: data.plainSecret as string });
      setCopiedSecret(false);
    }
  };

  const handleDeleteWebhook = async (ep: WebhookEndpointDTO) => {
    if (!window.confirm(`确定删除 Webhook 端点「${ep.name}」及其投递日志吗？`)) return;
    const res = await fetch(`/api/v1/webhooks/${ep.id}`, { method: "DELETE" });
    if (res.ok) {
      setEndpoints((prev) => prev.filter((item) => item.id !== ep.id));
      setDeliveries((prev) => prev.filter((item) => item.endpointId !== ep.id));
      setFeedback({ type: "ok", text: `已删除 Webhook「${ep.name}」` });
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
        setFeedback({ type: "err", text: data.error ?? "测试推送失败" });
        return;
      }
      setTestResult(data);
      setDeliveries((prev) => [data.delivery as WebhookDeliveryDTO, ...prev.slice(0, 29)]);
    } finally {
      setTestBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    const res = await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_ALL_READ" }),
    });
    if (res.ok) {
      const nowIso = new Date().toISOString();
      setUnreadCount(0);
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
      setUnreadCount(data.unreadCount);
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
      setUnreadCount(data.unreadCount);
      setNotifications((prev) => prev.filter((item) => item.id !== id));
      router.refresh();
    }
  };

  const visibleNotifications =
    notifFilter === "unread" ? notifications.filter((n) => !n.readAt) : notifications;

  const totalPages = Math.max(1, Math.ceil(auditTotal / 25));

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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--foreground)]">
            <ShieldCheck className="h-6 w-6 text-[var(--primary)]" />
            治理、审计与生态中心
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {workspaceName}（{workspaceType === "PERSONAL" ? "个人空间" : "企业空间"}）· 全链路操作审计、CSV/Excel 导入导出、HMAC Webhook 集成与上线体检
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/v1/exports?dataset=ppm-pack&format=xls"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--muted)]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            导出综合报表 (.xls)
          </a>
        </div>
      </div>

      {feedback ? (
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs",
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
          )}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            关闭
          </button>
        </div>
      ) : null}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[var(--border)]">
        {(
          [
            { id: "audit", label: "审计日志", icon: Activity, badge: canViewAudit ? auditSummary.totalCount : 0 },
            { id: "io", label: "导入导出中心", icon: FileSpreadsheet, badge: 0 },
            { id: "webhooks", label: "Webhook 集成", icon: Webhook, badge: canManageWebhooks ? endpoints.length : 0 },
            { id: "notifications", label: "通知与上线体检", icon: Bell, badge: unreadCount },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "border-[var(--primary)] text-[var(--primary)]"
                  : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.badge > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                    tab.id === "notifications"
                      ? "bg-rose-100 text-rose-700"
                      : "bg-[var(--muted)] text-[var(--muted-foreground)]"
                  )}
                >
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: AUDIT LOGS */}
      {activeTab === "audit" ? (
        !canViewAudit ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <Lock className="h-8 w-8 text-[var(--muted-foreground)]" />
              <div className="text-sm font-semibold text-[var(--foreground)]">需要 PMO 或管理员权限</div>
              <p className="max-w-md text-xs text-[var(--muted-foreground)]">
                全链路操作审计日志涉及成员权限、成本与立项审批记录，仅对 PMO、管理员及所有者开放查阅与导出。
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Card>
                <CardContent className="p-4">
                  <div className="text-xs text-[var(--muted-foreground)]">累计审计事件</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums">{auditSummary.totalCount}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-xs text-[var(--muted-foreground)]">近 24 小时事件</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-indigo-600">
                    {auditSummary.last24hCount}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-xs text-[var(--muted-foreground)]">涉及操作人数</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
                    {auditSummary.uniqueActorsCount}
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <CardTitle className="text-base">操作审计时间线</CardTitle>
                    <CardDescription>记录项目变更、基线锁定、工时审批、需求立项、成员调整与数据导出</CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      aria-label="筛选模块"
                      value={auditEntity}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAuditEntity(val);
                        void fetchAuditLogs(1, val, auditSearch);
                      }}
                      className="h-9 w-36 text-xs"
                    >
                      <option value="">全部模块</option>
                      {Object.entries(AUDIT_ENTITY_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </Select>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void fetchAuditLogs(1, auditEntity, auditSearch);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                        <Input
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          placeholder="搜索摘要或对象编号"
                          className="h-9 w-48 pl-8 text-xs"
                        />
                      </div>
                      <Button type="submit" variant="outline" size="sm" className="h-9">
                        筛选
                      </Button>
                    </form>
                    <a
                      href="/api/v1/exports?dataset=audit-logs&format=csv"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-medium hover:bg-[var(--muted)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      导出 CSV
                    </a>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="border-y border-[var(--border)] bg-slate-50/70 text-[var(--muted-foreground)]">
                    <tr>
                      <th className="w-8 px-4 py-2.5" />
                      <th className="px-3 py-2.5 font-medium">时间 (UTC)</th>
                      <th className="px-3 py-2.5 font-medium">操作人</th>
                      <th className="px-3 py-2.5 font-medium">模块</th>
                      <th className="px-3 py-2.5 font-medium">动作</th>
                      <th className="px-3 py-2.5 font-medium">对象</th>
                      <th className="px-4 py-2.5 font-medium">摘要</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {auditLoading ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[var(--muted-foreground)]">
                          查询审计日志中…
                        </td>
                      </tr>
                    ) : auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[var(--muted-foreground)]">
                          当前筛选条件下暂无审计记录
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => {
                        const expanded = expandedAuditId === log.id;
                        return (
                          <React.Fragment key={log.id}>
                            <tr className="hover:bg-slate-50/60">
                              <td className="px-4 py-2.5">
                                {log.metadata ? (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedAuditId(expanded ? null : log.id)}
                                    aria-label="展开详情"
                                    className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
                                  >
                                    {expanded ? (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-[var(--muted-foreground)]">
                                {fmtDateTime(log.createdAt)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[var(--foreground)]">
                                {log.actor?.name ?? "系统"}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5">
                                <Badge variant="neutral">
                                  {AUDIT_ENTITY_LABELS[log.entityType] ?? log.entityType}
                                </Badge>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                                {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-indigo-700">
                                {log.entityLabel ?? "—"}
                              </td>
                              <td className="px-4 py-2.5 text-[var(--foreground)]">{log.summary}</td>
                            </tr>
                            {expanded && log.metadata ? (
                              <tr className="bg-slate-50/80">
                                <td colSpan={7} className="px-10 py-3">
                                  <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                                    <span>来源 IP：{log.ipAddress ?? "—"}</span>
                                    {log.userAgent ? <span className="truncate max-w-md">UA：{log.userAgent}</span> : null}
                                  </div>
                                  <pre className="mt-2 overflow-x-auto rounded-lg border border-[var(--border)] bg-white p-2.5 font-mono text-[11px] text-slate-700">
                                    {JSON.stringify(log.metadata, null, 2)}
                                  </pre>
                                </td>
                              </tr>
                            ) : null}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
                <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3 text-xs text-[var(--muted-foreground)]">
                  <span>
                    共 {auditTotal} 条记录 · 第 {auditPage} / {totalPages} 页
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={auditPage <= 1 || auditLoading}
                      onClick={() => void fetchAuditLogs(auditPage - 1)}
                    >
                      上一页
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={auditPage >= totalPages || auditLoading}
                      onClick={() => void fetchAuditLogs(auditPage + 1)}
                    >
                      下一页
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )
      ) : null}

      {/* TAB 2: IMPORT / EXPORT */}
      {activeTab === "io" ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">工作空间级数据导出</CardTitle>
                <CardDescription>CSV 默认带 UTF-8 BOM 并防 Excel 公式注入；.xls 支持多工作表</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {[
                  { key: "projects", name: "项目列表总表", desc: "编号、组合归属、状态、健康度与整体进度" },
                  { key: "timesheets", name: "工时填报与审批明细", desc: "按自然周导出的项目工时与审批意见" },
                  { key: "portfolios", name: "项目组合汇总 (PPM)", desc: "BAC/EV/AC/CPI/SPI 与高优风险汇总" },
                  { key: "demands", name: "需求立项池与打分", desc: "预算、预期收益、ROI% 与四维加权得分" },
                  ...(canViewAudit
                    ? [{ key: "audit-logs", name: "全链路操作审计日志", desc: "最多导出最近 1000 条安全审计事件" }]
                    : []),
                ].map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--foreground)]">{item.name}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">{item.desc}</div>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <a
                        href={`/api/v1/exports?dataset=${item.key}&format=csv`}
                        className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--muted)]"
                      >
                        CSV
                      </a>
                      <a
                        href={`/api/v1/exports?dataset=${item.key}&format=xls`}
                        className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        Excel
                      </a>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50/40 px-3.5 py-3">
                  <div>
                    <div className="text-xs font-semibold text-indigo-900">PPM 高管综合报表 (.xls)</div>
                    <div className="text-[11px] text-indigo-700/80">
                      打包 4 个工作表：组合汇总 / 项目 EVM / 需求池 / 工时台账
                    </div>
                  </div>
                  <a
                    href="/api/v1/exports?dataset=ppm-pack&format=xls"
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    一键下载
                  </a>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">单项目治理包导出</CardTitle>
                <CardDescription>选择目标项目导出 WBS、RAID、财务台账或四合一 Excel 工作簿</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {projects.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                    当前空间暂无项目
                  </div>
                ) : (
                  <>
                    <Select
                      aria-label="选择导出项目"
                      value={exportProjectId}
                      onChange={(e) => setExportProjectId(e.target.value)}
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} · {p.name}（{PROJECT_STATUS_LABELS[p.status as ProjectStatus] ?? p.status}）
                        </option>
                      ))}
                    </Select>

                    <div className="space-y-2">
                      {[
                        { key: "wbs", name: "WBS 任务清单" },
                        { key: "raid", name: "RAID 风险与问题台账" },
                        { key: "finance", name: "预算、支出与人力成本台账" },
                      ].map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3.5 py-2"
                        >
                          <span className="text-xs font-medium">{item.name}</span>
                          <div className="flex gap-1.5">
                            <a
                              href={`/api/v1/exports?dataset=${item.key}&format=csv&projectId=${exportProjectId}`}
                              className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--muted)]"
                            >
                              CSV
                            </a>
                            <a
                              href={`/api/v1/exports?dataset=${item.key}&format=xls&projectId=${exportProjectId}`}
                              className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                            >
                              Excel
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50/40 px-3.5 py-3">
                      <div>
                        <div className="text-xs font-semibold text-indigo-900">项目综合治理包 (.xls)</div>
                        <div className="text-[11px] text-indigo-700/80">
                          包含 4 个工作表：WBS / RAID / 交付物与周报 / 财务台账
                        </div>
                      </div>
                      <a
                        href={`/api/v1/exports?dataset=project-pack&format=xls&projectId=${exportProjectId}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" />
                        打包下载
                      </a>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* WBS CSV Import Wizard */}
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileUp className="h-4 w-4 text-[var(--primary)]" />
                    WBS CSV 批量导入向导
                  </CardTitle>
                  <CardDescription>
                    支持中英文表头别名与层级编号（如 1、1.1、1.1.2）自动挂接父子关系；追加至项目现有任务之后，不覆盖历史数据
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => downloadTextFile(WBS_IMPORT_TEMPLATE_CSV, "orbitplan-wbs-template.csv")}
                >
                  <Download className="h-3.5 w-3.5" />
                  下载标准模板
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {!canEditTask ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  当前只读角色无权执行 WBS 批量导入。
                </p>
              ) : projects.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  请先在「项目管理」中创建目标项目。
                </p>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium">目标项目</label>
                      <Select
                        value={importProjectId}
                        onChange={(e) => {
                          setImportProjectId(e.target.value);
                          setPreviewResult(null);
                          setImportedInfo(null);
                        }}
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code} · {p.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium">上传 CSV 文件（UTF-8）</label>
                      <Input
                        type="file"
                        accept=".csv,text/csv"
                        onChange={handleFileUpload}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium">或直接粘贴 CSV 内容</label>
                      <button
                        type="button"
                        onClick={() => {
                          setImportCsvText(WBS_IMPORT_TEMPLATE_CSV.replace(/^\uFEFF/, ""));
                          setPreviewResult(null);
                        }}
                        className="text-[11px] font-medium text-[var(--primary)] hover:underline"
                      >
                        填入示例数据
                      </button>
                    </div>
                    <Textarea
                      rows={5}
                      value={importCsvText}
                      onChange={(e) => {
                        setImportCsvText(e.target.value);
                        setPreviewResult(null);
                      }}
                      placeholder="WBS编号,任务名称,节点类型,状态,优先级,开始日期,结束日期,预估工时,进度,负责人邮箱,描述"
                      className="font-mono text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={importBusy || !importCsvText.trim()}
                      onClick={handleImportPreview}
                    >
                      {importBusy ? "校验中…" : "第一步：校验并预览"}
                    </Button>
                    {previewResult && previewResult.errorCount === 0 && previewResult.validCount > 0 ? (
                      <Button
                        type="button"
                        disabled={importBusy}
                        onClick={handleImportCommit}
                      >
                        {importBusy ? "导入中…" : `第二步：确认导入 ${previewResult.validCount} 个节点`}
                      </Button>
                    ) : null}
                    {importedInfo ? (
                      <Link
                        href={`/projects/${importedInfo.projectId}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        已导入 {importedInfo.count} 项，查看项目 →
                      </Link>
                    ) : null}
                  </div>

                  {previewResult ? (
                    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-slate-50/50 p-4">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant={previewResult.errorCount > 0 ? "danger" : "success"}>
                          有效 {previewResult.validCount} 行 / 错误 {previewResult.errorCount} 行
                        </Badge>
                        {previewResult.warnings.length > 0 ? (
                          <Badge variant="warning">提示 {previewResult.warnings.length} 条</Badge>
                        ) : null}
                      </div>

                      {previewResult.errors.length > 0 ? (
                        <ul className="space-y-1 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                          {previewResult.errors.map((err, i) => (
                            <li key={i}>
                              第 {err.rowNumber} 行：{err.message}
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      {previewResult.warnings.length > 0 ? (
                        <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                          {previewResult.warnings.map((w, i) => (
                            <li key={i}>• {w}</li>
                          ))}
                        </ul>
                      ) : null}

                      {previewResult.previewRows.length > 0 ? (
                        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-white">
                          <table className="w-full min-w-[680px] text-left text-xs">
                            <thead className="border-b border-[var(--border)] bg-slate-50 text-[var(--muted-foreground)]">
                              <tr>
                                <th className="px-3 py-2">WBS</th>
                                <th className="px-3 py-2">父级</th>
                                <th className="px-3 py-2">任务名称</th>
                                <th className="px-3 py-2">类型</th>
                                <th className="px-3 py-2">状态</th>
                                <th className="px-3 py-2">工时</th>
                                <th className="px-3 py-2">负责人邮箱</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                              {previewResult.previewRows.slice(0, 20).map((row) => (
                                <tr key={row.wbsCode}>
                                  <td className="px-3 py-1.5 font-mono">{row.wbsCode}</td>
                                  <td className="px-3 py-1.5 font-mono text-[var(--muted-foreground)]">
                                    {row.parentWbsCode ?? "根级"}
                                  </td>
                                  <td className="px-3 py-1.5 font-medium">{row.title}</td>
                                  <td className="px-3 py-1.5">{row.type}</td>
                                  <td className="px-3 py-1.5">{row.status}</td>
                                  <td className="px-3 py-1.5 tabular-nums">{row.estimatedHours}h</td>
                                  <td className="px-3 py-1.5">
                                    {row.assigneeEmail ? (
                                      <span className={row.assigneeMatched ? "text-emerald-700" : "text-amber-700"}>
                                        {row.assigneeEmail}
                                        {row.assigneeMatched ? "" : "（默认回落）"}
                                      </span>
                                    ) : (
                                      "默认操作人"
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 3: WEBHOOKS */}
      {activeTab === "webhooks" ? (
        !canManageWebhooks ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <Lock className="h-8 w-8 text-[var(--muted-foreground)]" />
              <div className="text-sm font-semibold text-[var(--foreground)]">需要管理员或所有者权限</div>
              <p className="max-w-md text-xs text-[var(--muted-foreground)]">
                Webhook 出站集成涉及签名密钥与外部回调地址配置，仅对管理员及所有者开放。
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Webhook 回调端点</CardTitle>
                  <CardDescription>
                    通过 HMAC-SHA256 签名向飞书、企微、钉钉或内部 ERP 推送治理事件，已内置 SSRF 安全拦截
                  </CardDescription>
                </div>
                <Button type="button" size="sm" onClick={openCreateWebhook}>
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
                                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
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
                            onClick={() => {
                              setTestTarget(ep);
                              setTestResult(null);
                            }}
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
                            onClick={() => openEditWebhook(ep)}
                          >
                            编辑
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="text-rose-600 hover:bg-rose-50"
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
                  <thead className="border-y border-[var(--border)] bg-slate-50/70 text-[var(--muted-foreground)]">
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
                        <td colSpan={6} className="py-10 text-center text-[var(--muted-foreground)]">
                          暂无投递日志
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
          </div>
        )
      ) : null}

      {/* TAB 4: NOTIFICATIONS & LAUNCH READINESS */}
      {activeTab === "notifications" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">站内通知管理</CardTitle>
                <CardDescription>未读 {unreadCount} 条 · 涵盖任务指派、工时审批、高优风险与需求立项</CardDescription>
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
                <div className="py-12 text-center text-xs text-[var(--muted-foreground)]">
                  暂无符合条件的站内通知
                </div>
              ) : (
                visibleNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={cn(
                      "flex flex-col gap-2 rounded-xl border p-3.5 sm:flex-row sm:items-start sm:justify-between",
                      n.readAt ? "border-[var(--border)] bg-white" : "border-indigo-200 bg-indigo-50/40"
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
                        className="text-rose-600 hover:bg-rose-50"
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
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--foreground)]">{item.label}</div>
                    <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{item.hint}</p>
                  </div>
                </div>
              ))}
              <div className="rounded-lg bg-slate-50 p-3 text-[11px] text-[var(--muted-foreground)]">
                默认语言：<code className="font-mono">{readiness.defaultLocale}</code>
                <br />
                部署指引详见仓库 <code className="font-mono">docs/deployment.md</code>（Vercel + Neon 或 Docker Compose 全栈模式）。
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Create/Edit Webhook Dialog */}
      <Dialog
        open={whDialogOpen}
        onClose={() => setWhDialogOpen(false)}
        title={editingWhId ? "编辑 Webhook 端点" : "新建 Webhook 端点"}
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
                      checked ? "bg-indigo-50/70 text-indigo-900" : "hover:bg-[var(--muted)]"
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
            <Button type="button" variant="outline" onClick={() => setWhDialogOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={whSaving || whEvents.length === 0}>
              {whSaving ? "保存中…" : "保存端点"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* One-time Secret Reveal Dialog */}
      <Dialog
        open={Boolean(revealedSecret)}
        onClose={() => setRevealedSecret(null)}
        title="保存 Webhook 签名密钥"
        description="该明文密钥仅在此处展示一次，请立即复制到目标接收服务用于 HMAC-SHA256 验签"
      >
        {revealedSecret ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-xs text-amber-950">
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
                {copiedSecret ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedSecret ? "已复制" : "复制"}
              </Button>
            </div>
            <div>
              <div className="mb-1 text-xs font-medium">Node.js 验签示例：</div>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                {HMAC_SAMPLE}
              </pre>
            </div>
            <div className="flex justify-end">
              <Button type="button" onClick={() => setRevealedSecret(null)}>
                我已安全保存
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Test Webhook Dialog */}
      <Dialog
        open={Boolean(testTarget)}
        onClose={() => setTestTarget(null)}
        title={`测试 Webhook：${testTarget?.name ?? ""}`}
        description="支持无副作用的演练模拟（生成合法签名载荷但不发外网请求）或真实 HTTP POST 推送"
      >
        {testTarget ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-[var(--muted)]/60 p-3 font-mono text-xs break-all">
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
              <div className="space-y-2 rounded-lg border border-[var(--border)] bg-slate-50 p-3 text-xs">
                <div className="flex items-center gap-2 font-medium">
                  {testResult.delivery.status === "FAILED" ? (
                    <XCircle className="h-4 w-4 text-rose-600" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  )}
                  <span>
                    状态：{WEBHOOK_DELIVERY_STATUS_LABELS[testResult.delivery.status]}
                    {testResult.delivery.statusCode ? ` (HTTP ${testResult.delivery.statusCode})` : ""}
                  </span>
                </div>
                <div className="break-all font-mono text-[10px] text-slate-600">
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
    </div>
  );
}
