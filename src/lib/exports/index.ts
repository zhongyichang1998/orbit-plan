import {
  buildFinanceExport,
  buildProjectPackExport,
  buildProjectsExport,
  buildRaidExport,
  buildWbsExport,
} from "@/lib/exports/project-datasets";
import {
  buildAuditLogsExport,
  buildDemandsExport,
  buildPortfoliosExport,
  buildPpmPackExport,
  buildTimesheetsExport,
} from "@/lib/exports/workspace-datasets";
import type { ExportBuildResult, ExportContext, ExportDataset } from "@/lib/exports/types";

export {
  ALLOWED_EXPORT_DATASETS,
  fmtExportDate,
  serializeSingleSheet,
  type ExportBuildResult,
  type ExportContext,
  type ExportDataset,
  type ExportFormat,
} from "@/lib/exports/types";

const DATASET_BUILDERS: Record<ExportDataset, (ctx: ExportContext) => Promise<ExportBuildResult>> =
  {
    projects: buildProjectsExport,
    wbs: buildWbsExport,
    raid: buildRaidExport,
    finance: buildFinanceExport,
    "project-pack": buildProjectPackExport,
    timesheets: buildTimesheetsExport,
    portfolios: buildPortfoliosExport,
    demands: buildDemandsExport,
    "audit-logs": buildAuditLogsExport,
    "ppm-pack": buildPpmPackExport,
  };

export function buildExportDataset(
  dataset: ExportDataset,
  ctx: ExportContext
): Promise<ExportBuildResult> {
  return DATASET_BUILDERS[dataset](ctx);
}
