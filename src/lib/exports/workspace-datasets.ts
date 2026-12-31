import { prisma } from "@/lib/db";
import { buildExcelXmlWorkbook, type ExcelSheet } from "@/lib/csv";
import { computeDemandRoiPct } from "@/lib/ppm";
import { loadWorkspacePpmOverview } from "@/lib/project-finance";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  DEMAND_STATUS_LABELS,
  EVM_HEALTH_LABELS,
  PORTFOLIO_STATUS_LABELS,
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  TIMESHEET_STATUS_LABELS,
  type DemandStatus,
  type PortfolioStatus,
  type Priority,
  type TimesheetStatus,
} from "@/types/domain";
import {
  fmtExportDate,
  serializeSingleSheet,
  type ExportBuildResult,
  type ExportContext,
} from "@/lib/exports/types";

export async function buildTimesheetsExport(ctx: ExportContext): Promise<ExportBuildResult> {
  const isEnterprise = ctx.workspaceType === "ENTERPRISE";
  // PMO+（或 PERSONAL 空间的审批人）可导全空间；企业空间非 PMO 的工时审批人
  // 仅可导本人填报 + 本人负责项目（ownerId === userId 或 ProjectMember(role="PM")）的明细行
  const scopeAll = ctx.canApproveTimesheet && (!isEnterprise || ctx.canManagePortfolio);
  let managedProjectIds: string[] | null = null;
  if (isEnterprise && ctx.canApproveTimesheet && !ctx.canManagePortfolio) {
    const managed = await prisma.project.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        OR: [
          { ownerId: ctx.userId },
          { projectMembers: { some: { userId: ctx.userId, role: "PM" } } },
        ],
      },
      select: { id: true },
    });
    managedProjectIds = managed.map((p) => p.id);
  }
  const scopeApprover = managedProjectIds !== null;
  const managedIdSet = new Set(managedProjectIds ?? []);

  const sheets = await prisma.timesheet.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      ...(scopeAll
        ? {}
        : scopeApprover
          ? {
              OR: [
                { userId: ctx.userId },
                { entries: { some: { projectId: { in: managedProjectIds ?? [] } } } },
              ],
            }
          : { userId: ctx.userId }),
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
    // 逐行过滤：同一张跨项目周单只导出可授权范围内的明细行，防止泄露其他项目工时
    const isOwnSheet = ts.userId === ctx.userId;
    const entries =
      scopeAll || isOwnSheet
        ? ts.entries
        : ts.entries.filter((e) => managedIdSet.has(e.projectId));
    if (entries.length === 0) {
      if (!scopeAll && !isOwnSheet) continue;
      rows.push([
        fmtExportDate(ts.weekStart),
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
      // P1 修复：非本人/非全量范围时，「周总工时」仅汇总当前可见明细行，
      // 防止审批人用「总工时 − 可见行之和」反推被隐藏项目的工时总量
      const displayTotalHours =
        scopeAll || isOwnSheet
          ? ts.totalHours
          : Math.round(entries.reduce((sum, item) => sum + item.hours, 0) * 10) / 10;
      for (const e of entries) {
        rows.push([
          fmtExportDate(ts.weekStart),
          ts.user.name,
          ts.user.email,
          TIMESHEET_STATUS_LABELS[ts.status as TimesheetStatus] ?? ts.status,
          displayTotalHours,
          e.project.code,
          e.task ? `${e.task.wbsCode} ${e.task.title}` : "",
          fmtExportDate(e.workDate),
          e.hours,
          e.billable ? "是" : "否",
          ts.reviewedBy?.name ?? "",
        ]);
      }
    }
  }
  return {
    ok: true,
    body: serializeSingleSheet({ name: "工时审批台账", headers, rows }, ctx.format),
    filename: `orbitplan-timesheets-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: "工时填报与审批明细",
    rowCount: rows.length,
  };
}

export async function buildPortfoliosExport(ctx: ExportContext): Promise<ExportBuildResult> {
  const overview = await loadWorkspacePpmOverview(ctx.workspaceId);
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
  return {
    ok: true,
    body: serializeSingleSheet({ name: "项目组合汇总", headers, rows }, ctx.format),
    filename: `orbitplan-portfolios-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: "项目组合汇总",
    rowCount: rows.length,
  };
}

export async function buildDemandsExport(ctx: ExportContext): Promise<ExportBuildResult> {
  const demands = await prisma.demandRequest.findMany({
    where: { workspaceId: ctx.workspaceId },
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
  return {
    ok: true,
    body: serializeSingleSheet({ name: "需求立项池", headers, rows }, ctx.format),
    filename: `orbitplan-demands-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: "需求立项池",
    rowCount: rows.length,
  };
}

export async function buildAuditLogsExport(ctx: ExportContext): Promise<ExportBuildResult> {
  const logs = await prisma.auditLog.findMany({
    where: { workspaceId: ctx.workspaceId },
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
  return {
    ok: true,
    body: serializeSingleSheet({ name: "审计日志", headers, rows }, ctx.format),
    filename: `orbitplan-audit-logs-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: "审计日志",
    rowCount: rows.length,
  };
}

export async function buildPpmPackExport(ctx: ExportContext): Promise<ExportBuildResult> {
  // 纵深防御：组合综合包仅限 PMO+（与 /api/v1/exports RBAC 矩阵口径一致）
  if (ctx.workspaceType === "ENTERPRISE" && !ctx.canManagePortfolio) {
    return { ok: false, status: 403, error: "仅 PMO、管理员或所有者可导出组合综合包" };
  }
  const [overview, demands, timesheets] = await Promise.all([
    loadWorkspacePpmOverview(ctx.workspaceId),
    prisma.demandRequest.findMany({
      where: { workspaceId: ctx.workspaceId },
      include: {
        requester: { select: { name: true } },
        portfolio: { select: { name: true } },
      },
      orderBy: [{ weightedScore: "desc" }],
    }),
    prisma.timesheet.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        ...(ctx.canApproveTimesheet ? {} : { userId: ctx.userId }),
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
      headers: [
        "组合编号",
        "组合名称",
        "状态",
        "项目群数",
        "项目数",
        "进度(%)",
        "BAC",
        "EV",
        "AC",
        "CPI",
        "SPI",
        "健康度",
      ],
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
      headers: [
        "项目编号",
        "项目名称",
        "状态",
        "进度(%)",
        "BAC",
        "PV",
        "EV",
        "AC",
        "CPI",
        "SPI",
        "EAC",
        "健康度",
      ],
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
        fmtExportDate(ts.weekStart),
        ts.user.name,
        TIMESHEET_STATUS_LABELS[ts.status as TimesheetStatus] ?? ts.status,
        ts.totalHours,
        ts.reviewedBy?.name ?? "",
        fmtExportDate(ts.submittedAt),
        ts.reviewComment ?? "",
      ]),
    },
  ];

  const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0);
  return {
    ok: true,
    body: buildExcelXmlWorkbook(sheets),
    filename: `orbitplan-ppm-pack-${ctx.dateStamp}.xls`,
    format: "xls",
    auditLabel: "PPM 高管综合报表",
    rowCount: totalRows,
  };
}
