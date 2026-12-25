import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { buildExcelXmlWorkbook, stringifyCsv, type ExcelSheet } from "@/lib/csv";
import { getRequestAuditMeta, recordAuditLog } from "@/lib/governance";
import { computeDemandRoiPct } from "@/lib/ppm";
import { loadProjectFinanceBundle, loadWorkspacePpmOverview } from "@/lib/project-finance";
import { compareWbsCodes } from "@/lib/wbs";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  BUDGET_CATEGORY_LABELS,
  BUDGET_TYPE_LABELS,
  DELIVERABLE_STATUS_LABELS,
  DEMAND_STATUS_LABELS,
  EVM_HEALTH_LABELS,
  IMPACT_LABELS,
  PORTFOLIO_STATUS_LABELS,
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  RAG_LABELS,
  RAID_STATUS_LABELS,
  RAID_TYPE_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  TIMESHEET_STATUS_LABELS,
  type BudgetCategory,
  type BudgetType,
  type DeliverableStatus,
  type DemandStatus,
  type ImpactLevel,
  type PortfolioStatus,
  type Priority,
  type ProjectStatus,
  type RagStatus,
  type RaidStatus,
  type RaidType,
  type TaskStatus,
  type TaskType,
  type TimesheetStatus,
} from "@/types/domain";

export const dynamic = "force-dynamic";

const ALLOWED_DATASETS = new Set([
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

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const dt = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(dt.getTime()) ? "" : dt.toISOString().slice(0, 10);
}

function buildDownloadResponse(
  body: string,
  filename: string,
  format: "csv" | "xls"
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
  const requestedFormat = searchParams.get("format") === "xls" ? "xls" : "csv";
  const projectId = searchParams.get("projectId")?.trim() || "";
  const workspaceId = auth.activeWorkspace.id;
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (!ALLOWED_DATASETS.has(dataset)) {
    return NextResponse.json({ error: "不支持的导出数据集类型" }, { status: 400 });
  }

  if (dataset === "audit-logs" && !auth.permissions.canManagePortfolio) {
    return NextResponse.json(
      { error: "仅 PMO、管理员或所有者可导出审计日志" },
      { status: 403 }
    );
  }

  const reqMeta = getRequestAuditMeta(req);
  const format: "csv" | "xls" =
    dataset === "project-pack" || dataset === "ppm-pack" ? "xls" : requestedFormat;

  const logExport = async (label: string, rowCount: number) => {
    await recordAuditLog({
      workspaceId,
      actorId: auth.user.id,
      action: "DATA_EXPORTED",
      entityType: "EXPORT",
      entityId: projectId || null,
      entityLabel: label,
      summary: `导出数据集「${label}」（${format.toUpperCase()}，约 ${rowCount} 行）`,
      metadata: { dataset, format, rowCount, projectId: projectId || null },
      ...reqMeta,
    });
  };

  try {
    if (dataset === "projects") {
      const projects = await prisma.project.findMany({
        where: { workspaceId },
        include: {
          owner: { select: { name: true, email: true } },
          portfolio: { select: { name: true } },
          program: { select: { name: true } },
          _count: { select: { tasks: true } },
        },
        orderBy: [{ updatedAt: "desc" }],
      });
      const headers = [
        "项目编号",
        "项目名称",
        "所属组合",
        "所属项目群",
        "状态",
        "健康度",
        "优先级",
        "负责人",
        "开始日期",
        "结束日期",
        "进度(%)",
        "WBS节点数",
      ];
      const rows = projects.map((p) => [
        p.code,
        p.name,
        p.portfolio?.name ?? "",
        p.program?.name ?? "",
        PROJECT_STATUS_LABELS[p.status as ProjectStatus] ?? p.status,
        RAG_LABELS[p.ragStatus as RagStatus] ?? p.ragStatus,
        PRIORITY_LABELS[p.priority as Priority] ?? p.priority,
        p.owner?.name ?? "",
        fmtDate(p.startDate),
        fmtDate(p.endDate),
        p.progress,
        p._count.tasks,
      ]);
      await logExport("项目列表", rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "项目列表", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(body, `orbitplan-projects-${dateStamp}.${format}`, format);
    }

    if (dataset === "wbs") {
      if (!projectId) {
        return NextResponse.json({ error: "导出 WBS 任务请指定 projectId" }, { status: 400 });
      }
      const project = await prisma.project.findFirst({
        where: { id: projectId, workspaceId },
        select: { id: true, code: true, name: true },
      });
      if (!project) {
        return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
      }
      const tasks = await prisma.wbsTask.findMany({
        where: { projectId },
        include: { assignee: { select: { name: true, email: true } } },
      });
      tasks.sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode));
      const headers = [
        "WBS编号",
        "任务名称",
        "节点类型",
        "状态",
        "优先级",
        "负责人",
        "负责人邮箱",
        "开始日期",
        "结束日期",
        "预估工时",
        "进度(%)",
        "描述",
      ];
      const rows = tasks.map((t) => [
        t.wbsCode,
        t.title,
        TASK_TYPE_LABELS[t.type as TaskType] ?? t.type,
        TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status,
        PRIORITY_LABELS[t.priority as Priority] ?? t.priority,
        t.assignee?.name ?? "",
        t.assignee?.email ?? "",
        fmtDate(t.startDate),
        fmtDate(t.endDate),
        t.estimatedHours ?? 0,
        t.progress,
        t.description ?? "",
      ]);
      await logExport(`${project.code} WBS`, rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "WBS任务清单", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(
        body,
        `orbitplan-${project.code}-wbs-${dateStamp}.${format}`,
        format
      );
    }

    if (dataset === "raid") {
      if (!projectId) {
        return NextResponse.json({ error: "导出 RAID 台账请指定 projectId" }, { status: 400 });
      }
      const project = await prisma.project.findFirst({
        where: { id: projectId, workspaceId },
        select: { id: true, code: true },
      });
      if (!project) {
        return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
      }
      const items = await prisma.raidItem.findMany({
        where: { projectId },
        include: { owner: { select: { name: true } } },
        orderBy: [{ createdAt: "desc" }],
      });
      const headers = [
        "编号",
        "类型",
        "标题",
        "状态",
        "严重程度",
        "发生概率",
        "负责人",
        "到期日",
        "应对措施",
      ];
      const rows = items.map((i) => [
        i.code,
        RAID_TYPE_LABELS[i.type as RaidType] ?? i.type,
        i.title,
        RAID_STATUS_LABELS[i.status as RaidStatus] ?? i.status,
        IMPACT_LABELS[i.severity as ImpactLevel] ?? i.severity,
        i.probability ? (IMPACT_LABELS[i.probability as ImpactLevel] ?? i.probability) : "",
        i.owner?.name ?? "",
        fmtDate(i.dueDate),
        i.mitigationPlan ?? "",
      ]);
      await logExport(`${project.code} RAID`, rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "RAID台账", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(
        body,
        `orbitplan-${project.code}-raid-${dateStamp}.${format}`,
        format
      );
    }

    if (dataset === "finance") {
      if (!projectId) {
        return NextResponse.json({ error: "导出财务明细请指定 projectId" }, { status: 400 });
      }
      const project = await prisma.project.findFirst({
        where: { id: projectId, workspaceId },
        select: { id: true, code: true, name: true, startDate: true, endDate: true, progress: true },
      });
      if (!project) {
        return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
      }
      const bundle = await loadProjectFinanceBundle(workspaceId, project.id);
      if (!bundle) {
        return NextResponse.json({ error: "项目财务数据不存在" }, { status: 404 });
      }
      const headers = ["记录类别", "名称/说明", "支出性质", "费用科目", "金额(CNY)", "日期/备注", "供应商/来源"];
      const rows: Array<Array<unknown>> = [
        ...bundle.budgetLines.map((b) => [
          "预算行",
          b.name,
          BUDGET_TYPE_LABELS[b.type],
          BUDGET_CATEGORY_LABELS[b.category],
          b.plannedAmount,
          b.notes ?? "",
          "预算基线",
        ]),
        ...bundle.costEntries.map((c) => [
          "实际支出",
          c.title,
          BUDGET_TYPE_LABELS[c.type],
          BUDGET_CATEGORY_LABELS[c.category],
          c.amount,
          fmtDate(c.incurredDate),
          c.vendor ?? "",
        ]),
        [
          "工时联动成本",
          "已批准工时折算人力成本",
          BUDGET_TYPE_LABELS.OPEX,
          BUDGET_CATEGORY_LABELS.LABOR,
          bundle.evm.approvedLaborCost,
          `待审预估 ¥${Math.round(bundle.evm.pendingLaborCost)}`,
          "Phase 3 工时审批",
        ],
      ];
      await logExport(`${project.code} 财务台账`, rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "预算与成本台账", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(
        body,
        `orbitplan-${project.code}-finance-${dateStamp}.${format}`,
        format
      );
    }

    if (dataset === "timesheets") {
      const sheets = await prisma.timesheet.findMany({
        where: {
          workspaceId,
          ...(auth.permissions.canApproveTimesheet ? {} : { userId: auth.user.id }),
        },
        include: {
          user: { select: { name: true, email: true } },
          reviewedBy: { select: { name: true } },
          entries: {
            include: {
              project: { select: { code: true, name: true } },
              task: { select: { wbsCode: true, title: true } },
            },
            orderBy: [{ workDate: "asc" }],
          },
        },
        orderBy: [{ weekStart: "desc" }],
        take: 200,
      });
      const headers = [
        "自然周周一",
        "填报人",
        "邮箱",
        "审批状态",
        "周总工时(h)",
        "项目编号",
        "任务",
        "工作日期",
        "工时(h)",
        "是否可计费",
        "审批人",
      ];
      const rows: Array<Array<unknown>> = [];
      for (const ts of sheets) {
        if (ts.entries.length === 0) {
          rows.push([
            fmtDate(ts.weekStart),
            ts.user.name,
            ts.user.email,
            TIMESHEET_STATUS_LABELS[ts.status as TimesheetStatus] ?? ts.status,
            ts.totalHours,
            "",
            "",
            "",
            0,
            "",
            ts.reviewedBy?.name ?? "",
          ]);
        } else {
          for (const e of ts.entries) {
            rows.push([
              fmtDate(ts.weekStart),
              ts.user.name,
              ts.user.email,
              TIMESHEET_STATUS_LABELS[ts.status as TimesheetStatus] ?? ts.status,
              ts.totalHours,
              e.project.code,
              e.task ? `${e.task.wbsCode} ${e.task.title}` : "",
              fmtDate(e.workDate),
              e.hours,
              e.billable ? "是" : "否",
              ts.reviewedBy?.name ?? "",
            ]);
          }
        }
      }
      await logExport("工时填报与审批明细", rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "工时审批台账", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(body, `orbitplan-timesheets-${dateStamp}.${format}`, format);
    }

    if (dataset === "portfolios") {
      const overview = await loadWorkspacePpmOverview(workspaceId);
      const headers = [
        "组合编号",
        "组合名称",
        "状态",
        "项目群数",
        "项目数",
        "平均进度(%)",
        "BAC预算",
        "EV挣值",
        "AC实际",
        "CPI",
        "SPI",
        "EVM健康度",
        "高优RAID",
      ];
      const rows = overview.summary.portfolios.map((r) => [
        r.portfolio.code,
        r.portfolio.name,
        PORTFOLIO_STATUS_LABELS[r.portfolio.status as PortfolioStatus] ?? r.portfolio.status,
        r.programCount,
        r.projectCount,
        r.avgProgress,
        r.bac,
        r.ev,
        r.ac,
        r.cpi,
        r.spi,
        EVM_HEALTH_LABELS[r.health],
        r.highRaidCount,
      ]);
      await logExport("项目组合汇总", rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "项目组合汇总", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(body, `orbitplan-portfolios-${dateStamp}.${format}`, format);
    }

    if (dataset === "demands") {
      const demands = await prisma.demandRequest.findMany({
        where: { workspaceId },
        include: {
          requester: { select: { name: true } },
          portfolio: { select: { name: true } },
        },
        orderBy: [{ weightedScore: "desc" }],
      });
      const headers = [
        "需求编号",
        "标题",
        "所属组合",
        "状态",
        "优先级",
        "申请人",
        "预估预算",
        "预期收益",
        "ROI(%)",
        "加权得分",
      ];
      const rows = demands.map((d) => [
        d.code,
        d.title,
        d.portfolio?.name ?? "",
        DEMAND_STATUS_LABELS[d.status as DemandStatus] ?? d.status,
        PRIORITY_LABELS[d.priority as Priority] ?? d.priority,
        d.requester?.name ?? "",
        d.estimatedBudget,
        d.expectedBenefit,
        computeDemandRoiPct(d.estimatedBudget, d.expectedBenefit),
        d.weightedScore,
      ]);
      await logExport("需求立项池", rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "需求立项池", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(body, `orbitplan-demands-${dateStamp}.${format}`, format);
    }

    if (dataset === "audit-logs") {
      const logs = await prisma.auditLog.findMany({
        where: { workspaceId },
        include: { actor: { select: { name: true, email: true } } },
        orderBy: [{ createdAt: "desc" }],
        take: 1000,
      });
      const headers = ["时间", "操作人", "邮箱", "模块", "动作", "对象标识", "摘要说明", "来源IP"];
      const rows = logs.map((l) => [
        l.createdAt.toISOString(),
        l.actor?.name ?? "系统",
        l.actor?.email ?? "",
        AUDIT_ENTITY_LABELS[l.entityType] ?? l.entityType,
        AUDIT_ACTION_LABELS[l.action] ?? l.action,
        l.entityLabel ?? "",
        l.summary,
        l.ipAddress ?? "",
      ]);
      await logExport("审计日志", rows.length);
      const body =
        format === "xls"
          ? buildExcelXmlWorkbook([{ name: "审计日志", headers, rows }])
          : stringifyCsv(headers, rows);
      return buildDownloadResponse(body, `orbitplan-audit-logs-${dateStamp}.${format}`, format);
    }

    if (dataset === "project-pack") {
      if (!projectId) {
        return NextResponse.json({ error: "导出项目综合包请指定 projectId" }, { status: 400 });
      }
      const project = await prisma.project.findFirst({
        where: { id: projectId, workspaceId },
        select: { id: true, code: true, name: true, startDate: true, endDate: true, progress: true },
      });
      if (!project) {
        return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
      }

      const [tasks, raidItems, deliverables, reports, financeBundle] = await Promise.all([
        prisma.wbsTask.findMany({
          where: { projectId },
          include: { assignee: { select: { name: true, email: true } } },
        }),
        prisma.raidItem.findMany({
          where: { projectId },
          include: { owner: { select: { name: true } } },
          orderBy: [{ createdAt: "desc" }],
        }),
        prisma.deliverable.findMany({
          where: { projectId },
          include: { owner: { select: { name: true } } },
          orderBy: [{ createdAt: "desc" }],
        }),
        prisma.statusReport.findMany({
          where: { projectId },
          include: { author: { select: { name: true } } },
          orderBy: [{ reportDate: "desc" }],
        }),
        loadProjectFinanceBundle(workspaceId, project.id),
      ]);
      if (!financeBundle) {
        return NextResponse.json({ error: "项目财务数据不存在" }, { status: 404 });
      }

      tasks.sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode));

      const sheets: ExcelSheet[] = [
        {
          name: "WBS任务清单",
          headers: ["WBS编号", "任务名称", "类型", "状态", "优先级", "负责人", "开始日期", "结束日期", "预估工时", "进度(%)"],
          rows: tasks.map((t) => [
            t.wbsCode,
            t.title,
            TASK_TYPE_LABELS[t.type as TaskType] ?? t.type,
            TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status,
            PRIORITY_LABELS[t.priority as Priority] ?? t.priority,
            t.assignee?.name ?? "",
            fmtDate(t.startDate),
            fmtDate(t.endDate),
            t.estimatedHours ?? 0,
            t.progress,
          ]),
        },
        {
          name: "RAID台账",
          headers: ["编号", "类型", "标题", "状态", "严重程度", "负责人", "到期日", "应对措施"],
          rows: raidItems.map((i) => [
            i.code,
            RAID_TYPE_LABELS[i.type as RaidType] ?? i.type,
            i.title,
            RAID_STATUS_LABELS[i.status as RaidStatus] ?? i.status,
            IMPACT_LABELS[i.severity as ImpactLevel] ?? i.severity,
            i.owner?.name ?? "",
            fmtDate(i.dueDate),
            i.mitigationPlan ?? "",
          ]),
        },
        {
          name: "交付物与周报",
          headers: ["分类", "名称/周期", "版本/健康度", "状态/进度", "负责人/作者", "日期", "摘要/备注"],
          rows: [
            ...deliverables.map((d) => [
              "交付物",
              d.name,
              d.version,
              DELIVERABLE_STATUS_LABELS[d.status as DeliverableStatus] ?? d.status,
              d.owner?.name ?? "",
              fmtDate(d.dueDate),
              d.notes ?? "",
            ]),
            ...reports.map((r) => [
              "周报",
              r.periodLabel,
              RAG_LABELS[r.overallRag as RagStatus] ?? r.overallRag,
              `${r.progressSnapshot}%`,
              r.author?.name ?? "",
              fmtDate(r.reportDate),
              r.summary,
            ]),
          ],
        },
        {
          name: "预算与成本台账",
          headers: ["类别", "名称", "性质", "科目", "金额(CNY)", "日期/备注", "来源/供应商"],
          rows: [
            ...financeBundle.budgetLines.map((b) => [
              "预算行",
              b.name,
              BUDGET_TYPE_LABELS[b.type],
              BUDGET_CATEGORY_LABELS[b.category],
              b.plannedAmount,
              b.notes ?? "",
              "预算基线",
            ]),
            ...financeBundle.costEntries.map((c) => [
              "费用支出",
              c.title,
              BUDGET_TYPE_LABELS[c.type],
              BUDGET_CATEGORY_LABELS[c.category],
              c.amount,
              fmtDate(c.incurredDate),
              c.vendor ?? "",
            ]),
            [
              "工时联动成本",
              "已审批工时折算",
              BUDGET_TYPE_LABELS.OPEX,
              BUDGET_CATEGORY_LABELS.LABOR,
              financeBundle.evm.approvedLaborCost,
              `BAC=${financeBundle.evm.bac} / CPI=${financeBundle.evm.cpi} / SPI=${financeBundle.evm.spi}`,
              "Phase 3 工时审批",
            ],
          ],
        },
      ];

      const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0);
      await logExport(`${project.code} 综合治理包`, totalRows);
      return buildDownloadResponse(
        buildExcelXmlWorkbook(sheets),
        `orbitplan-${project.code}-pack-${dateStamp}.xls`,
        "xls"
      );
    }

    // dataset === "ppm-pack"
    const [overview, demands, timesheets] = await Promise.all([
      loadWorkspacePpmOverview(workspaceId),
      prisma.demandRequest.findMany({
        where: { workspaceId },
        include: {
          requester: { select: { name: true } },
          portfolio: { select: { name: true } },
        },
        orderBy: [{ weightedScore: "desc" }],
      }),
      prisma.timesheet.findMany({
        where: {
          workspaceId,
          ...(auth.permissions.canApproveTimesheet ? {} : { userId: auth.user.id }),
        },
        include: {
          user: { select: { name: true } },
          reviewedBy: { select: { name: true } },
        },
        orderBy: [{ weekStart: "desc" }],
        take: 200,
      }),
    ]);

    const sheets: ExcelSheet[] = [
      {
        name: "项目组合汇总",
        headers: ["组合编号", "组合名称", "状态", "项目群数", "项目数", "进度(%)", "BAC", "EV", "AC", "CPI", "SPI", "健康度"],
        rows: overview.summary.portfolios.map((r) => [
          r.portfolio.code,
          r.portfolio.name,
          PORTFOLIO_STATUS_LABELS[r.portfolio.status as PortfolioStatus] ?? r.portfolio.status,
          r.programCount,
          r.projectCount,
          r.avgProgress,
          r.bac,
          r.ev,
          r.ac,
          r.cpi,
          r.spi,
          EVM_HEALTH_LABELS[r.health],
        ]),
      },
      {
        name: "项目EVM绩效",
        headers: ["项目编号", "项目名称", "状态", "进度(%)", "BAC", "PV", "EV", "AC", "CPI", "SPI", "EAC", "健康度"],
        rows: overview.projectFinancials.map((pf) => [
          pf.project.code,
          pf.project.name,
          PROJECT_STATUS_LABELS[pf.project.status],
          pf.project.progress,
          pf.evm.bac,
          pf.evm.pv,
          pf.evm.ev,
          pf.evm.ac,
          pf.evm.cpi,
          pf.evm.spi,
          pf.evm.eac,
          EVM_HEALTH_LABELS[pf.evm.health],
        ]),
      },
      {
        name: "需求立项池",
        headers: ["需求编号", "标题", "组合", "状态", "优先级", "申请人", "预算", "收益", "ROI(%)", "得分"],
        rows: demands.map((d) => [
          d.code,
          d.title,
          d.portfolio?.name ?? "",
          DEMAND_STATUS_LABELS[d.status as DemandStatus] ?? d.status,
          PRIORITY_LABELS[d.priority as Priority] ?? d.priority,
          d.requester?.name ?? "",
          d.estimatedBudget,
          d.expectedBenefit,
          computeDemandRoiPct(d.estimatedBudget, d.expectedBenefit),
          d.weightedScore,
        ]),
      },
      {
        name: "工时审批台账",
        headers: ["周起始日", "填报人", "状态", "总工时(h)", "审批人", "提交日期", "审批意见"],
        rows: timesheets.map((ts) => [
          fmtDate(ts.weekStart),
          ts.user.name,
          TIMESHEET_STATUS_LABELS[ts.status as TimesheetStatus] ?? ts.status,
          ts.totalHours,
          ts.reviewedBy?.name ?? "",
          fmtDate(ts.submittedAt),
          ts.reviewComment ?? "",
        ]),
      },
    ];

    const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0);
    await logExport("PPM 高管综合报表", totalRows);
    return buildDownloadResponse(
      buildExcelXmlWorkbook(sheets),
      `orbitplan-ppm-pack-${dateStamp}.xls`,
      "xls"
    );
  } catch (error) {
    console.error("Export error:", error);
    return NextResponse.json({ error: "数据导出失败，请稍后重试" }, { status: 500 });
  }
}

export type { BudgetCategory, BudgetType };
