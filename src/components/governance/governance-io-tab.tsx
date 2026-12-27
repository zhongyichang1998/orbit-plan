"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, FileUp } from "lucide-react";
import { WBS_IMPORT_TEMPLATE_CSV, type WbsImportRow } from "@/lib/csv";
import { PROJECT_STATUS_LABELS, type ProjectStatus } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/ui/empty-state";

interface ProjectOption {
  id: string;
  code: string;
  name: string;
  status: string;
}

interface PreviewResponse {
  validCount: number;
  errorCount: number;
  errors: Array<{ rowNumber: number; message: string }>;
  warnings: string[];
  previewRows: Array<WbsImportRow & { assigneeMatched: boolean }>;
}

interface GovernanceIoTabProps {
  projects: ProjectOption[];
  canViewAudit: boolean;
  canEditTask: boolean;
  onFeedback: (msg: { type: "ok" | "err"; text: string } | null) => void;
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

export function GovernanceIoTab({
  projects,
  canViewAudit,
  canEditTask,
  onFeedback,
}: GovernanceIoTabProps) {
  const router = useRouter();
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
      onFeedback({ type: "err", text: "请先选择目标项目并填写或上传 CSV 内容" });
      return;
    }
    onFeedback(null);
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
        onFeedback({ type: "err", text: data.error ?? "预览校验失败" });
        return;
      }
      setPreviewResult(data as PreviewResponse);
    } finally {
      setImportBusy(false);
    }
  };

  const handleImportCommit = async () => {
    if (!importProjectId || !importCsvText.trim()) return;
    onFeedback(null);
    setImportBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${importProjectId}/tasks/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: importCsvText, mode: "commit" }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: "err", text: data.error ?? "导入失败" });
        return;
      }
      setImportedInfo({
        projectId: importProjectId,
        count: data.importedCount,
        progress: data.projectProgress,
      });
      setPreviewResult(null);
      onFeedback({
        type: "ok",
        text: `成功导入 ${data.importedCount} 个 WBS 节点，项目整体进度已重算为 ${data.projectProgress}%`,
      });
      router.refresh();
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div key="io" className="orbit-panel-in space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">工作空间级数据导出</CardTitle>
            <CardDescription>
              CSV 默认带 UTF-8 BOM 并防 Excel 公式注入；.xls 支持多工作表
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {[
              { key: "projects", name: "项目列表总表", desc: "编号、组合归属、状态、健康度与整体进度" },
              { key: "timesheets", name: "工时填报与审批明细", desc: "按自然周导出的项目工时与审批意见" },
              { key: "portfolios", name: "项目组合汇总 (PPM)", desc: "BAC/EV/AC/CPI/SPI 与高优风险汇总" },
              { key: "demands", name: "需求立项池与打分", desc: "预算、预期收益、ROI% 与四维加权得分" },
              ...(canViewAudit
                ? [
                    {
                      key: "audit-logs",
                      name: "全链路操作审计日志",
                      desc: "最多导出最近 1000 条安全审计事件",
                    },
                  ]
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
                    className="rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--status-success)] hover:bg-[var(--status-success-bg)]"
                  >
                    Excel
                  </a>
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--primary)]/25 bg-[var(--secondary)]/40 px-3.5 py-3">
              <div>
                <div className="text-xs font-semibold text-[var(--foreground)]">
                  PPM 高管综合报表 (.xls)
                </div>
                <div className="text-[11px] text-[var(--secondary-foreground)]/80">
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
            <CardDescription>
              选择目标项目导出 WBS、RAID、财务台账或四合一 Excel 工作簿
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {projects.length === 0 ? (
              <EmptyState
                compact
                title="当前空间暂无项目"
                description="创建项目后即可在此导出单项目治理包。"
              />
            ) : (
              <>
                <Select
                  aria-label="选择导出项目"
                  value={exportProjectId}
                  onChange={(e) => setExportProjectId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}（
                      {PROJECT_STATUS_LABELS[p.status as ProjectStatus] ?? p.status}）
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
                          className="rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--status-success)] hover:bg-[var(--status-success-bg)]"
                        >
                          Excel
                        </a>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--primary)]/25 bg-[var(--secondary)]/40 px-3.5 py-3">
                  <div>
                    <div className="text-xs font-semibold text-[var(--foreground)]">
                      项目综合治理包 (.xls)
                    </div>
                    <div className="text-[11px] text-[var(--secondary-foreground)]/80">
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
                  <Button type="button" disabled={importBusy} onClick={handleImportCommit}>
                    {importBusy ? "导入中…" : `第二步：确认导入 ${previewResult.validCount} 个节点`}
                  </Button>
                ) : null}
                {importedInfo ? (
                  <Link
                    href={`/projects/${importedInfo.projectId}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--status-success-bg)] px-3 py-1.5 text-xs font-medium text-[var(--status-success)] hover:bg-[var(--status-success-bg)]"
                  >
                    已导入 {importedInfo.count} 项，查看项目 →
                  </Link>
                ) : null}
              </div>

              {previewResult ? (
                <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant={previewResult.errorCount > 0 ? "danger" : "success"}>
                      有效 {previewResult.validCount} 行 / 错误 {previewResult.errorCount} 行
                    </Badge>
                    {previewResult.warnings.length > 0 ? (
                      <Badge variant="warning">提示 {previewResult.warnings.length} 条</Badge>
                    ) : null}
                  </div>

                  {previewResult.errors.length > 0 ? (
                    <ul className="space-y-1 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger)]">
                      {previewResult.errors.map((err, i) => (
                        <li key={i}>
                          第 {err.rowNumber} 行：{err.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {previewResult.warnings.length > 0 ? (
                    <ul className="space-y-1 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]">
                      {previewResult.warnings.map((w, i) => (
                        <li key={i}>• {w}</li>
                      ))}
                    </ul>
                  ) : null}

                  {previewResult.previewRows.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--card-solid)]">
                      <table className="w-full min-w-[680px] text-left text-xs">
                        <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]">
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
                                  <span
                                    className={
                                      row.assigneeMatched ? "text-[var(--status-success)]" : "text-[var(--status-warning)]"
                                    }
                                  >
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
  );
}
