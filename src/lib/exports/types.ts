import { buildExcelXmlWorkbook, stringifyCsv, type ExcelSheet } from "@/lib/csv";

export type ExportFormat = "csv" | "xls";

export type ExportDataset =
  | "projects"
  | "wbs"
  | "raid"
  | "timesheets"
  | "portfolios"
  | "demands"
  | "finance"
  | "audit-logs"
  | "project-pack"
  | "ppm-pack";

export const ALLOWED_EXPORT_DATASETS: ReadonlySet<string> = new Set<ExportDataset>([
  "projects",
  "wbs",
  "raid",
  "timesheets",
  "portfolios",
  "demands",
  "finance",
  "audit-logs",
  "project-pack",
  "ppm-pack",
]);

export interface ExportContext {
  workspaceId: string;
  workspaceType: "PERSONAL" | "ENTERPRISE";
  userId: string;
  canApproveTimesheet: boolean;
  canManagePortfolio: boolean;
  projectId: string;
  format: ExportFormat;
  dateStamp: string;
}

export type ExportBuildResult =
  | {
      ok: true;
      body: string;
      filename: string;
      format: ExportFormat;
      auditLabel: string;
      rowCount: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export function fmtExportDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const dt = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(dt.getTime()) ? "" : dt.toISOString().slice(0, 10);
}

export function serializeSingleSheet(sheet: ExcelSheet, format: ExportFormat): string {
  return format === "xls"
    ? buildExcelXmlWorkbook([sheet])
    : stringifyCsv(sheet.headers, sheet.rows);
}
