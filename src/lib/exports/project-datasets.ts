import { prisma } from "@/lib/db";
import { buildExcelXmlWorkbook, type ExcelSheet } from "@/lib/csv";
import { loadProjectFinanceBundle } from "@/lib/project-finance";
import { compareWbsCodes } from "@/lib/wbs";
import {
  BUDGET_CATEGORY_LABELS,
  BUDGET_TYPE_LABELS,
  DELIVERABLE_STATUS_LABELS,
  IMPACT_LABELS,
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  RAG_LABELS,
  RAID_STATUS_LABELS,
  RAID_TYPE_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  type DeliverableStatus,
  type ImpactLevel,
  type Priority,
  type ProjectStatus,
  type RagStatus,
  type RaidStatus,
  type RaidType,
  type TaskStatus,
  type TaskType,
} from "@/types/domain";
import {
  fmtExportDate,
  serializeSingleSheet,
  type ExportBuildResult,
  type ExportContext,
} from "@/lib/exports/types";

export async function buildProjectsExport(ctx: ExportContext): Promise<ExportBuildResult> {
  const projects = await prisma.project.findMany({
    where: { workspaceId: ctx.workspaceId },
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
    fmtExportDate(p.startDate),
    fmtExportDate(p.endDate),
    p.progress,
    p._count.tasks,
  ]);
  return {
    ok: true,
    body: serializeSingleSheet({ name: "项目列表", headers, rows }, ctx.format),
    filename: `orbitplan-projects-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: "项目列表",
    rowCount: rows.length,
  };
}

export async function buildWbsExport(ctx: ExportContext): Promise<ExportBuildResult> {
  if (!ctx.projectId) {
    return { ok: false, status: 400, error: "导出 WBS 任务请指定 projectId" };
  }
  const project = await prisma.project.findFirst({
    where: { id: ctx.projectId, workspaceId: ctx.workspaceId },
    select: { id: true, code: true, name: true },
  });
  if (!project) {
    return { ok: false, status: 404, error: "项目不存在或无权访问" };
  }
  const tasks = await prisma.wbsTask.findMany({
    where: { projectId: ctx.projectId },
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
    fmtExportDate(t.startDate),
    fmtExportDate(t.endDate),
    t.estimatedHours ?? 0,
    t.progress,
    t.description ?? "",
  ]);
  return {
    ok: true,
    body: serializeSingleSheet({ name: "WBS任务清单", headers, rows }, ctx.format),
    filename: `orbitplan-${project.code}-wbs-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: `${project.code} WBS`,
    rowCount: rows.length,
  };
}

export async function buildRaidExport(ctx: ExportContext): Promise<ExportBuildResult> {
  if (!ctx.projectId) {
    return { ok: false, status: 400, error: "导出 RAID 台账请指定 projectId" };
  }
  const project = await prisma.project.findFirst({
    where: { id: ctx.projectId, workspaceId: ctx.workspaceId },
    select: { id: true, code: true },
  });
  if (!project) {
    return { ok: false, status: 404, error: "项目不存在或无权访问" };
  }
  const items = await prisma.raidItem.findMany({
    where: { projectId: ctx.projectId },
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
    fmtExportDate(i.dueDate),
    i.mitigationPlan ?? "",
  ]);
  return {
    ok: true,
    body: serializeSingleSheet({ name: "RAID台账", headers, rows }, ctx.format),
    filename: `orbitplan-${project.code}-raid-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: `${project.code} RAID`,
    rowCount: rows.length,
  };
}

export async function buildFinanceExport(ctx: ExportContext): Promise<ExportBuildResult> {
  if (!ctx.projectId) {
    return { ok: false, status: 400, error: "导出财务明细请指定 projectId" };
  }
  const project = await prisma.project.findFirst({
    where: { id: ctx.projectId, workspaceId: ctx.workspaceId },
    select: {
      id: true,
      code: true,
      name: true,
      startDate: true,
      endDate: true,
      progress: true,
      autoLaborCosting: true,
    },
  });
  if (!project) {
    return { ok: false, status: 404, error: "项目不存在或无权访问" };
  }
  const bundle = await loadProjectFinanceBundle(ctx.workspaceId, project.id);
  if (!bundle) {
    return { ok: false, status: 404, error: "项目财务数据不存在" };
  }
  const headers = [
    "记录类别",
    "名称/说明",
    "支出性质",
    "费用科目",
    "金额(CNY)",
    "日期/备注",
    "供应商/来源",
  ];
  // AUDIT-P1-08：工时联动成本按 CAPEX / OPEX 拆行（金额为 0 的类型跳过），不再硬编码 OPEX
  const autoLaborNote = project.autoLaborCosting ? "" : "（未计入自动核算）";
  const laborNote = `待审预估 ¥${Math.round(bundle.evm.pendingLaborCost)}${autoLaborNote}`;
  const capexLaborCost = bundle.evm.approvedCapexLaborCost ?? 0;
  const opexLaborCost = bundle.evm.approvedOpexLaborCost ?? 0;
  const laborRows: Array<Array<unknown>> = [];
  if (capexLaborCost > 0) {
    laborRows.push([
      "工时联动成本",
      "已批准工时折算人力成本",
      BUDGET_TYPE_LABELS.CAPEX,
      BUDGET_CATEGORY_LABELS.LABOR,
      capexLaborCost,
      laborNote,
      "Phase 3 工时审批",
    ]);
  }
  if (opexLaborCost > 0) {
    laborRows.push([
      "工时联动成本",
      "已批准工时折算人力成本",
      BUDGET_TYPE_LABELS.OPEX,
      BUDGET_CATEGORY_LABELS.LABOR,
      opexLaborCost,
      laborNote,
      "Phase 3 工时审批",
    ]);
  }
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
      fmtExportDate(c.incurredDate),
      c.vendor ?? "",
    ]),
    ...laborRows,
  ];
  return {
    ok: true,
    body: serializeSingleSheet({ name: "预算与成本台账", headers, rows }, ctx.format),
    filename: `orbitplan-${project.code}-finance-${ctx.dateStamp}.${ctx.format}`,
    format: ctx.format,
    auditLabel: `${project.code} 财务台账`,
    rowCount: rows.length,
  };
}

export async function buildProjectPackExport(ctx: ExportContext): Promise<ExportBuildResult> {
  if (!ctx.projectId) {
    return { ok: false, status: 400, error: "导出项目综合包请指定 projectId" };
  }
  const project = await prisma.project.findFirst({
    where: { id: ctx.projectId, workspaceId: ctx.workspaceId },
    select: {
      id: true,
      code: true,
      name: true,
      startDate: true,
      endDate: true,
      progress: true,
      autoLaborCosting: true,
    },
  });
  if (!project) {
    return { ok: false, status: 404, error: "项目不存在或无权访问" };
  }

  const [tasks, raidItems, deliverables, reports, financeBundle] = await Promise.all([
    prisma.wbsTask.findMany({
      where: { projectId: ctx.projectId },
      include: { assignee: { select: { name: true, email: true } } },
    }),
    prisma.raidItem.findMany({
      where: { projectId: ctx.projectId },
      include: { owner: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.deliverable.findMany({
      where: { projectId: ctx.projectId },
      include: { owner: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.statusReport.findMany({
      where: { projectId: ctx.projectId },
      include: { author: { select: { name: true } } },
      orderBy: [{ reportDate: "desc" }],
    }),
    loadProjectFinanceBundle(ctx.workspaceId, project.id),
  ]);
  if (!financeBundle) {
    return { ok: false, status: 404, error: "项目财务数据不存在" };
  }

  tasks.sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode));

  // AUDIT-P1-08：工时联动成本按 CAPEX / OPEX 拆行（金额为 0 的类型跳过）
  const autoLaborNote = project.autoLaborCosting ? "" : "（未计入自动核算）";
  const packLaborNote = `BAC=${financeBundle.evm.bac} / CPI=${financeBundle.evm.cpi} / SPI=${financeBundle.evm.spi}${autoLaborNote}`;
  const packCapexLaborCost = financeBundle.evm.approvedCapexLaborCost ?? 0;
  const packOpexLaborCost = financeBundle.evm.approvedOpexLaborCost ?? 0;
  const packLaborRows: Array<Array<unknown>> = [];
  if (packCapexLaborCost > 0) {
    packLaborRows.push([
      "工时联动成本",
      "已审批工时折算",
      BUDGET_TYPE_LABELS.CAPEX,
      BUDGET_CATEGORY_LABELS.LABOR,
      packCapexLaborCost,
      packLaborNote,
      "Phase 3 工时审批",
    ]);
  }
  if (packOpexLaborCost > 0) {
    packLaborRows.push([
      "工时联动成本",
      "已审批工时折算",
      BUDGET_TYPE_LABELS.OPEX,
      BUDGET_CATEGORY_LABELS.LABOR,
      packOpexLaborCost,
      packLaborNote,
      "Phase 3 工时审批",
    ]);
  }

  const sheets: ExcelSheet[] = [
    {
      name: "WBS任务清单",
      headers: [
        "WBS编号",
        "任务名称",
        "类型",
        "状态",
        "优先级",
        "负责人",
        "开始日期",
        "结束日期",
        "预估工时",
        "进度(%)",
      ],
      rows: tasks.map((t) => [
        t.wbsCode,
        t.title,
        TASK_TYPE_LABELS[t.type as TaskType] ?? t.type,
        TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status,
        PRIORITY_LABELS[t.priority as Priority] ?? t.priority,
        t.assignee?.name ?? "",
        fmtExportDate(t.startDate),
        fmtExportDate(t.endDate),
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
        fmtExportDate(i.dueDate),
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
          fmtExportDate(d.dueDate),
          d.notes ?? "",
        ]),
        ...reports.map((r) => [
          "周报",
          r.periodLabel,
          RAG_LABELS[r.overallRag as RagStatus] ?? r.overallRag,
          `${r.progressSnapshot}%`,
          r.author?.name ?? "",
          fmtExportDate(r.reportDate),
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
          fmtExportDate(c.incurredDate),
          c.vendor ?? "",
        ]),
        ...packLaborRows,
      ],
    },
  ];

  const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0);
  return {
    ok: true,
    body: buildExcelXmlWorkbook(sheets),
    filename: `orbitplan-${project.code}-pack-${ctx.dateStamp}.xls`,
    format: "xls",
    auditLabel: `${project.code} 综合治理包`,
    rowCount: totalRows,
  };
}
