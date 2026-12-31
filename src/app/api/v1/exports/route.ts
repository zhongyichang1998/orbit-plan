import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { canManageProject } from "@/lib/project-access";
import {
  ALLOWED_EXPORT_DATASETS,
  buildExportDataset,
  type ExportDataset,
  type ExportFormat,
} from "@/lib/exports";
import { getRequestAuditMeta, recordAuditLog } from "@/lib/governance";
import type { BudgetCategory, BudgetType } from "@/types/domain";

export const dynamic = "force-dynamic";

function buildDownloadResponse(
  body: string,
  filename: string,
  format: ExportFormat
): NextResponse {
  const encodedName = encodeURIComponent(filename);
  const asciiFallback = filename.replace(/[^\x20-\x7E]/g, "_");
  const contentType =
    format === "xls"
      ? "application/vnd.ms-excel; charset=utf-8"
      : "text/csv; charset=utf-8";

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { searchParams } = req.nextUrl;
  const dataset = searchParams.get("dataset")?.trim() || "";
  const requestedFormat: ExportFormat = searchParams.get("format") === "xls" ? "xls" : "csv";
  const projectId = searchParams.get("projectId")?.trim() || "";
  const workspaceId = auth.activeWorkspace.id;
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (!ALLOWED_EXPORT_DATASETS.has(dataset)) {
    return NextResponse.json({ error: "不支持的导出数据集类型" }, { status: 400 });
  }

  if (dataset === "audit-logs" && !auth.permissions.canManagePortfolio) {
    return NextResponse.json(
      { error: "仅 PMO、管理员或所有者可导出审计日志" },
      { status: 403 }
    );
  }

  // AUDIT-P1-08 企业空间导出 RBAC 矩阵：组合/需求/高管报表限 PMO+，财务与综合包限项目管理权限
  const isEnterprise = auth.activeWorkspace.type === "ENTERPRISE";
  if (isEnterprise) {
    const pmoOnlyDatasets: ReadonlySet<string> = new Set(["portfolios", "demands", "ppm-pack"]);
    if (pmoOnlyDatasets.has(dataset) && !auth.permissions.canManagePortfolio) {
      return NextResponse.json(
        { error: "仅 PMO、管理员或所有者可导出该数据集" },
        { status: 403 }
      );
    }
    if (dataset === "finance" || dataset === "project-pack") {
      if (!projectId) {
        return NextResponse.json({ error: "导出该项目数据集请指定 projectId" }, { status: 400 });
      }
      const access = await canManageProject(auth, projectId);
      if (!access.ok) {
        return NextResponse.json(
          { error: "仅 PMO 及以上、项目负责人或项目 PM 可导出该项目财务与综合数据" },
          { status: access.status === 404 ? 404 : 403 }
        );
      }
    }
  }

  const reqMeta = getRequestAuditMeta(req);
  const format: ExportFormat =
    dataset === "project-pack" || dataset === "ppm-pack" ? "xls" : requestedFormat;

  try {
    const result = await buildExportDataset(dataset as ExportDataset, {
      workspaceId,
      workspaceType: auth.activeWorkspace.type,
      userId: auth.user.id,
      canApproveTimesheet: auth.permissions.canApproveTimesheet,
      canManagePortfolio: auth.permissions.canManagePortfolio,
      projectId,
      format,
      dateStamp,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    await recordAuditLog({
      workspaceId,
      actorId: auth.user.id,
      action: "DATA_EXPORTED",
      entityType: "EXPORT",
      entityId: projectId || null,
      entityLabel: result.auditLabel,
      summary: `导出数据集「${result.auditLabel}」（${result.format.toUpperCase()}，约 ${result.rowCount} 行）`,
      metadata: {
        dataset,
        format: result.format,
        rowCount: result.rowCount,
        projectId: projectId || null,
      },
      ...reqMeta,
    });

    return buildDownloadResponse(result.body, result.filename, result.format);
  } catch (error) {
    console.error("Export error:", error);
    return NextResponse.json({ error: "数据导出失败，请稍后重试" }, { status: 500 });
  }
}

export type { BudgetCategory, BudgetType };
