"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Activity, Bell, FileSpreadsheet, ShieldCheck, Webhook } from "lucide-react";
import type {
  AuditLogDTO,
  NotificationDTO,
  WebhookDeliveryDTO,
  WebhookEndpointDTO,
  WebhookEventDef,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import {
  GovernanceAuditTab,
  type AuditSummaryState,
} from "@/components/governance/governance-audit-tab";
import { GovernanceIoTab } from "@/components/governance/governance-io-tab";
import { GovernanceWebhooksTab } from "@/components/governance/governance-webhooks-tab";
import {
  GovernanceNotificationsTab,
  type ReadinessChecks,
} from "@/components/governance/governance-notifications-tab";

type GovernanceTab = "audit" | "io" | "webhooks" | "notifications";

interface ProjectOption {
  id: string;
  code: string;
  name: string;
  status: string;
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
  initialAuditSummary: AuditSummaryState;
  initialEndpoints: WebhookEndpointDTO[];
  initialDeliveries: WebhookDeliveryDTO[];
  eventCatalog: WebhookEventDef[];
  readiness: ReadinessChecks;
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
  const [auditTotalCount, setAuditTotalCount] = React.useState(initialAuditSummary.totalCount);
  const [endpointsCount, setEndpointsCount] = React.useState(initialEndpoints.length);
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadCount);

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

      <AnimatedTabs<GovernanceTab>
        variant="underline"
        ariaLabel="治理中心标签切换"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          {
            value: "audit",
            label: "审计日志",
            icon: Activity,
            badge: canViewAudit ? auditTotalCount : 0,
          },
          { value: "io", label: "导入导出中心", icon: FileSpreadsheet },
          {
            value: "webhooks",
            label: "Webhook 集成",
            icon: Webhook,
            badge: canManageWebhooks ? endpointsCount : 0,
          },
          {
            value: "notifications",
            label: "通知与上线体检",
            icon: Bell,
            badge: unreadCount,
            badgeTone: "danger",
          },
        ]}
      />

      {activeTab === "audit" ? (
        <GovernanceAuditTab
          canViewAudit={canViewAudit}
          initialAuditLogs={initialAuditLogs}
          initialAuditTotal={initialAuditTotal}
          initialAuditSummary={initialAuditSummary}
          onSummaryChange={(summary) => setAuditTotalCount(summary.totalCount)}
          onFeedback={setFeedback}
        />
      ) : null}

      {activeTab === "io" ? (
        <GovernanceIoTab
          projects={projects}
          canViewAudit={canViewAudit}
          canEditTask={canEditTask}
          onFeedback={setFeedback}
        />
      ) : null}

      {activeTab === "webhooks" ? (
        <GovernanceWebhooksTab
          canManageWebhooks={canManageWebhooks}
          initialEndpoints={initialEndpoints}
          initialDeliveries={initialDeliveries}
          eventCatalog={eventCatalog}
          onEndpointsCountChange={setEndpointsCount}
          onFeedback={setFeedback}
        />
      ) : null}

      {activeTab === "notifications" ? (
        <GovernanceNotificationsTab
          initialNotifications={initialNotifications}
          initialUnreadCount={initialUnreadCount}
          readiness={readiness}
          onUnreadCountChange={setUnreadCount}
        />
      ) : null}
    </div>
  );
}
