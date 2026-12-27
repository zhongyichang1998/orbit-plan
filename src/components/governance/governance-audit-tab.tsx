"use client";

import * as React from "react";
import { ChevronDown, ChevronRight, Download, Lock, Search } from "lucide-react";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  type AuditLogDTO,
} from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

export interface AuditSummaryState {
  totalCount: number;
  last24hCount: number;
  uniqueActorsCount: number;
}

interface GovernanceAuditTabProps {
  canViewAudit: boolean;
  initialAuditLogs: AuditLogDTO[];
  initialAuditTotal: number;
  initialAuditSummary: AuditSummaryState;
  onSummaryChange: (summary: AuditSummaryState) => void;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
}

function fmtDateTime(iso: string): string {
  return iso.slice(0, 19).replace("T", " ");
}

export function GovernanceAuditTab({
  canViewAudit,
  initialAuditLogs,
  initialAuditTotal,
  initialAuditSummary,
  onSummaryChange,
  onFeedback,
}: GovernanceAuditTabProps) {
  const [auditLogs, setAuditLogs] = React.useState(initialAuditLogs);
  const [auditTotal, setAuditTotal] = React.useState(initialAuditTotal);
  const [auditSummary, setAuditSummary] = React.useState(initialAuditSummary);
  const [auditPage, setAuditPage] = React.useState(1);
  const [auditEntity, setAuditEntity] = React.useState("");
  const [auditSearch, setAuditSearch] = React.useState("");
  const [auditLoading, setAuditLoading] = React.useState(false);
  const [expandedAuditId, setExpandedAuditId] = React.useState<string | null>(null);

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
        onFeedback({ type: "err", text: data.error ?? "加载审计日志失败" });
        return;
      }
      setAuditLogs(data.logs);
      setAuditTotal(data.total);
      setAuditSummary(data.summary);
      onSummaryChange(data.summary);
      setAuditPage(nextPage);
    } finally {
      setAuditLoading(false);
    }
  };

  if (!canViewAudit) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-2 py-16 text-center">
          <Lock className="h-8 w-8 text-[var(--muted-foreground)]" />
          <div className="text-sm font-semibold text-[var(--foreground)]">需要 PMO 或管理员权限</div>
          <p className="max-w-md text-xs text-[var(--muted-foreground)]">
            全链路操作审计日志涉及成员权限、成本与立项审批记录，仅对 PMO、管理员及所有者开放查阅与导出。
          </p>
        </CardContent>
      </Card>
    );
  }

  const totalPages = Math.max(1, Math.ceil(auditTotal / 25));

  return (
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
            <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--primary)]">
              {auditSummary.last24hCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--muted-foreground)]">涉及操作人数</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--status-success)]">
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
              <CardDescription>
                记录项目变更、基线锁定、工时审批、需求立项、成员调整与数据导出
              </CardDescription>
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
            <thead className="border-y border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]">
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
                  <td colSpan={7} className="p-4">
                    <div className="space-y-2">
                      <Skeleton className="h-8 w-full" />
                      <Skeleton className="h-8 w-full" />
                      <Skeleton className="h-8 w-full" />
                    </div>
                  </td>
                </tr>
              ) : auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-4">
                    <EmptyState
                      compact
                      title="暂无审计记录"
                      description="当前筛选条件下没有匹配的操作日志。"
                    />
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => {
                  const expanded = expandedAuditId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                      <tr className="hover:bg-[var(--muted)]/50">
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
                        <td className="whitespace-nowrap px-3 py-2.5 text-[var(--foreground)]">
                          {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[var(--secondary-foreground)]">
                          {log.entityLabel ?? "—"}
                        </td>
                        <td className="px-4 py-2.5 text-[var(--foreground)]">{log.summary}</td>
                      </tr>
                      {expanded && log.metadata ? (
                        <tr className="bg-[var(--muted)]">
                          <td colSpan={7} className="px-10 py-3">
                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                              <span>来源 IP：{log.ipAddress ?? "—"}</span>
                              {log.userAgent ? (
                                <span className="max-w-md truncate">UA：{log.userAgent}</span>
                              ) : null}
                            </div>
                            <pre className="mt-2 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--card-solid)] p-2.5 font-mono text-[11px] text-[var(--foreground)]">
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
  );
}
