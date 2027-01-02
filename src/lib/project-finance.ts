import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import { computeProjectEvm, computeProjectLaborCosts } from "@/lib/evm";
import { dedupeWeeklyAutoSnapshots, formatAutoWeeklySnapshotLabel } from "@/lib/evm-snapshot-utils";
import { computePortfolioRollups, evaluateKillCriteria } from "@/lib/ppm";
import { selectTrueLeafTasks } from "@/lib/project-governance";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
import { formatUtcDateKey, normalizeWeekStart } from "@/lib/timesheet";
import {
  serializeBudgetLine,
  serializeCostEntry,
  serializeDemandRequest,
  serializeEvmSnapshot,
  serializePortfolio,
  serializeProgram,
  serializeProject,
} from "@/lib/serializers";
import type {
  BudgetCategory,
  BudgetLineDTO,
  BudgetType,
  CostEntryDTO,
  DemandRequestDTO,
  EvmMetricsDTO,
  EvmSnapshotDTO,
  ExecutiveSummaryDTO,
  PortfolioDTO,
  ProgramDTO,
  ProjectFinancialSummaryDTO,
  ProjectStatus,
  TimesheetStatus,
} from "@/types/domain";

export interface ProjectFinanceBundle {
  budgetLines: BudgetLineDTO[];
  costEntries: CostEntryDTO[];
  evmSnapshots: EvmSnapshotDTO[];
  evm: EvmMetricsDTO;
}

export function selectLeafBaselineTasks<
  T extends {
    wbsCode: string;
    isLeaf?: boolean | null;
  },
>(snapshots: T[]): T[] {
  if (snapshots.some((s) => typeof s.isLeaf === "boolean")) {
    return snapshots.filter((s) => s.isLeaf === true);
  }
  const codes = snapshots.map((s) => s.wbsCode);
  return snapshots.filter(
    (s) => !codes.some((other) => other !== s.wbsCode && other.startsWith(`${s.wbsCode}.`))
  );
}

export async function loadWorkspaceRateMap(workspaceId: string): Promise<Map<string, number>> {
  const profiles = await prisma.resourceProfile.findMany({
    where: { workspaceId },
    select: {
      userId: true,
      hourlyRateOverride: true,
      jobRole: { select: { hourlyRate: true } },
    },
  });
  const map = new Map<string, number>();
  for (const p of profiles) {
    map.set(
      p.userId,
      getEffectiveHourlyRate({
        hourlyRateOverride: p.hourlyRateOverride,
        jobRole: p.jobRole,
      })
    );
  }
  return map;
}

/**
 * Enforce strict `program.portfolioId === project.portfolioId` consistency.
 * Auto-fills portfolioId from program.portfolioId when omitted.
 */
export async function validateProgramPortfolioHierarchy(
  workspaceId: string,
  portfolioId: string | null | undefined,
  programId: string | null | undefined
): Promise<
  | { ok: true; portfolioId: string | null; programId: string | null }
  | { ok: false; error: string }
> {
  let resolvedPortfolioId = portfolioId || null;
  const resolvedProgramId = programId || null;

  if (resolvedProgramId) {
    const program = await prisma.program.findFirst({
      where: { id: resolvedProgramId, workspaceId },
      select: { id: true, name: true, portfolioId: true },
    });
    if (!program) {
      return { ok: false, error: "所选项目群不存在或不属于当前空间" };
    }
    if (program.portfolioId) {
      if (resolvedPortfolioId && resolvedPortfolioId !== program.portfolioId) {
        return {
          ok: false,
          error: `项目群「${program.name}」归属于其他项目组合，请保持组合与项目群归属一致`,
        };
      }
      resolvedPortfolioId = program.portfolioId;
    }
  }

  if (resolvedPortfolioId) {
    const portfolio = await prisma.portfolio.findFirst({
      where: { id: resolvedPortfolioId, workspaceId },
      select: { id: true },
    });
    if (!portfolio) {
      return { ok: false, error: "所选项目组合不存在或不属于当前空间" };
    }
  }

  return {
    ok: true,
    portfolioId: resolvedPortfolioId,
    programId: resolvedProgramId,
  };
}

/**
 * Check whether adding/updating a project budget exceeds its parent Program/Portfolio budgetCap.
 */
export async function computeBudgetCapWarnings(
  workspaceId: string,
  opts: {
    portfolioId?: string | null;
    programId?: string | null;
    additionalBac: number;
    excludeProjectId?: string;
  },
  db: Pick<PrismaClient, "program" | "portfolio" | "budgetLine"> = prisma
): Promise<string[]> {
  const warnings: string[] = [];
  const delta = Math.max(0, opts.additionalBac);
  if (delta <= 0 && !opts.portfolioId && !opts.programId) return warnings;

  if (opts.programId) {
    const program = await db.program.findFirst({
      where: { id: opts.programId, workspaceId },
      select: { id: true, name: true, budgetCap: true },
    });
    if (program && program.budgetCap > 0) {
      const agg = await db.budgetLine.aggregate({
        _sum: { plannedAmount: true },
        where: {
          project: {
            workspaceId,
            programId: program.id,
            status: { notIn: ["ARCHIVED", "CANCELLED"] },
            ...(opts.excludeProjectId ? { id: { not: opts.excludeProjectId } } : {}),
          },
        },
      });
      const projected = (agg._sum.plannedAmount ?? 0) + delta;
      if (projected > program.budgetCap) {
        const pct = Math.round((projected / program.budgetCap) * 100);
        warnings.push(
          `项目群「${program.name}」预算占用将达 ¥${Math.round(projected).toLocaleString("zh-CN")} / 上限 ¥${Math.round(program.budgetCap).toLocaleString("zh-CN")}（${pct}%，超帽预警）`
        );
      }
    }
  }

  if (opts.portfolioId) {
    const portfolio = await db.portfolio.findFirst({
      where: { id: opts.portfolioId, workspaceId },
      select: { id: true, name: true, budgetCap: true },
    });
    if (portfolio && portfolio.budgetCap > 0) {
      const agg = await db.budgetLine.aggregate({
        _sum: { plannedAmount: true },
        where: {
          project: {
            workspaceId,
            status: { notIn: ["ARCHIVED", "CANCELLED"] },
            ...(opts.excludeProjectId ? { id: { not: opts.excludeProjectId } } : {}),
            OR: [
              { portfolioId: portfolio.id },
              { program: { portfolioId: portfolio.id } },
            ],
          },
        },
      });
      const projected = (agg._sum.plannedAmount ?? 0) + delta;
      if (projected > portfolio.budgetCap) {
        const pct = Math.round((projected / portfolio.budgetCap) * 100);
        warnings.push(
          `项目组合「${portfolio.name}」预算占用将达 ¥${Math.round(projected).toLocaleString("zh-CN")} / 上限 ¥${Math.round(portfolio.budgetCap).toLocaleString("zh-CN")}（${pct}%，超帽预警）`
        );
      }
    }
  }

  return warnings;
}

export async function ensureWeeklyEvmSnapshot(
  workspaceId: string,
  projectId: string,
  preloadedBundle?: ProjectFinanceBundle
): Promise<EvmSnapshotDTO | null> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
    select: { id: true, status: true },
  });
  if (!project || project.status !== "ACTIVE") return null;

  const bundle =
    preloadedBundle ?? (await loadProjectFinanceBundle(workspaceId, projectId));
  if (!bundle || bundle.evm.bac <= 0) return null;

  const now = new Date();
  const monday = normalizeWeekStart(now);
  const weekKey = formatUtcDateKey(monday);
  const nextMonday = new Date(monday.getTime() + 7 * 86400000);
  const label = formatAutoWeeklySnapshotLabel(monday);

  const snapshotWhere = {
    projectId,
    OR: [
      { weekKey },
      {
        snapshotDate: {
          gte: monday,
          lt: nextMonday,
        },
      },
    ],
  };
  const createData = {
    projectId,
    snapshotDate: now,
    label,
    weekKey,
    isAuto: true,
    bac: bundle.evm.bac,
    pv: bundle.evm.pv,
    ev: bundle.evm.ev,
    ac: bundle.evm.ac,
    cpi: bundle.evm.cpi,
    spi: bundle.evm.spi,
    eac: bundle.evm.eac,
    vac: bundle.evm.vac,
    notes: "系统按周自动固化的 EVM 绩效快照（无需手工操作）",
    createdById: null,
  };
  const snapshotInclude = {
    createdBy: { select: { id: true, name: true, email: true } },
  } as const;

  const txClient = prisma as unknown as {
    $transaction?: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T>;
  };

  const created =
    typeof txClient.$transaction === "function"
      ? await txClient.$transaction(async (tx) => {
          // 事务级建议锁：同项目同周串行化自动快照写入，兼容无 $executeRaw 的测试桩
          if (typeof tx.$executeRaw === "function") {
            const lockKey = `evm_auto_snap:${projectId}:${weekKey}`;
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
          }
          const existing = await tx.evmSnapshot.findFirst({
            where: snapshotWhere,
            select: { id: true },
          });
          if (existing) return null;
          return tx.evmSnapshot.create({ data: createData, include: snapshotInclude });
        })
      : await (async () => {
          const existing = await prisma.evmSnapshot.findFirst({
            where: snapshotWhere,
            select: { id: true },
          });
          if (existing) return null;
          return prisma.evmSnapshot.create({ data: createData, include: snapshotInclude });
        })();

  return created ? serializeEvmSnapshot(created) : null;
}

export async function loadProjectFinanceBundle(
  workspaceId: string,
  projectId: string,
  opts?: { ensureWeeklySnapshot?: boolean }
): Promise<ProjectFinanceBundle | null> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
    select: {
      id: true,
      status: true,
      pausedAt: true,
      updatedAt: true,
      progress: true,
      startDate: true,
      endDate: true,
      autoLaborCosting: true,
      baselines: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          bacSnapshot: true,
          snapshots: {
            select: {
              wbsCode: true,
              startDate: true,
              endDate: true,
              estimatedHours: true,
              isLeaf: true,
            },
          },
        },
      },
      tasks: {
        select: {
          id: true,
          parentId: true,
          type: true,
          startDate: true,
          endDate: true,
          estimatedHours: true,
        },
      },
    },
  });
  if (!project) return null;

  const [budgetLinesRaw, costEntriesRaw, evmSnapshotsRaw, timesheetEntriesRaw, rateMap] =
    await Promise.all([
      prisma.budgetLine.findMany({
        where: { projectId },
        include: {
          changeRaidItem: { select: { id: true, code: true, title: true } },
        },
        orderBy: [{ type: "asc" }, { category: "asc" }, { createdAt: "asc" }],
      }),
      prisma.costEntry.findMany({
        where: { projectId },
        include: {
          budgetLine: { select: { id: true, name: true } },
          recordedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ incurredDate: "desc" }, { createdAt: "desc" }],
      }),
      prisma.evmSnapshot.findMany({
        where: { projectId },
        include: { createdBy: { select: { id: true, name: true, email: true } } },
        orderBy: [{ snapshotDate: "asc" }, { createdAt: "asc" }],
      }),
      prisma.timesheetEntry.findMany({
        where: { projectId },
        select: {
          hours: true,
          billable: true,
          costType: true,
          unitRateSnapshot: true,
          timesheet: {
            select: {
              userId: true,
              status: true,
              projectApprovals: {
                where: { projectId },
                select: { status: true },
              },
            },
          },
        },
      }),
      loadWorkspaceRateMap(workspaceId),
    ]);

  const labor = computeProjectLaborCosts(
    timesheetEntriesRaw.map((e) => ({
      userId: e.timesheet.userId,
      hours: e.hours,
      billable: e.billable,
      costType: e.costType as BudgetType,
      unitRateSnapshot: e.unitRateSnapshot,
      status: (e.timesheet.projectApprovals[0]?.status ?? e.timesheet.status) as TimesheetStatus,
    })),
    rateMap
  );

  const activeBaseline = project.baselines[0];
  const baselineLeafTasks = activeBaseline
    ? selectLeafBaselineTasks(activeBaseline.snapshots)
    : undefined;
  const leafWbsTasks = selectTrueLeafTasks(project.tasks);

  const evm = computeProjectEvm({
    budgetLines: budgetLinesRaw.map((b) => ({
      type: b.type as BudgetType,
      category: b.category as BudgetCategory,
      plannedAmount: b.plannedAmount,
    })),
    manualCosts: costEntriesRaw.map((c) => ({
      type: c.type as BudgetType,
      category: c.category as BudgetCategory,
      amount: c.amount,
    })),
    approvedLaborCost: labor.approvedLaborCost,
    approvedCapexLaborCost: labor.approvedCapexLaborCost,
    approvedOpexLaborCost: labor.approvedOpexLaborCost,
    billableLaborCost: labor.billableLaborCost,
    nonBillableLaborCost: labor.nonBillableLaborCost,
    pendingLaborCost: labor.pendingLaborCost,
    autoLaborCosting: project.autoLaborCosting,
    progressPct: project.progress,
    startDate: project.startDate,
    endDate: project.endDate,
    baselineTasks: baselineLeafTasks,
    baselineBac: activeBaseline?.bacSnapshot ?? null,
    wbsTasks: leafWbsTasks,
    isOnHold: project.status === "ON_HOLD",
    pausedAt: project.pausedAt,
    fallbackPausedAt: project.updatedAt,
  });

  const bundle: ProjectFinanceBundle = {
    budgetLines: budgetLinesRaw.map(serializeBudgetLine),
    costEntries: costEntriesRaw.map(serializeCostEntry),
    evmSnapshots: dedupeWeeklyAutoSnapshots(evmSnapshotsRaw.map(serializeEvmSnapshot)),
    evm,
  };

  if (opts?.ensureWeeklySnapshot) {
    try {
      const created = await ensureWeeklyEvmSnapshot(workspaceId, projectId, bundle);
      if (created) {
        bundle.evmSnapshots = dedupeWeeklyAutoSnapshots([...bundle.evmSnapshots, created]);
      }
    } catch (err) {
      console.error("Auto weekly EVM snapshot error:", err);
    }
  }

  return bundle;
}

export interface WorkspacePpmOverview {
  summary: ExecutiveSummaryDTO;
  portfolios: PortfolioDTO[];
  programs: ProgramDTO[];
  demands: DemandRequestDTO[];
  projectFinancials: ProjectFinancialSummaryDTO[];
}

export async function loadWorkspacePpmOverview(
  workspaceId: string
): Promise<WorkspacePpmOverview> {
  const [portfoliosRaw, programsRaw, projectsRaw, timesheetEntriesRaw, rateMap, demandsRaw] =
    await Promise.all([
      prisma.portfolio.findMany({
        where: { workspaceId },
        include: {
          owner: { select: { id: true, name: true, email: true } },
          _count: { select: { programs: true, projects: true } },
        },
        orderBy: [{ createdAt: "asc" }],
      }),
      prisma.program.findMany({
        where: { workspaceId },
        include: {
          portfolio: { select: { id: true, code: true, name: true } },
          manager: { select: { id: true, name: true, email: true } },
          _count: { select: { projects: true } },
        },
        orderBy: [{ createdAt: "asc" }],
      }),
      prisma.project.findMany({
        where: { workspaceId },
        include: {
          owner: { select: { id: true, name: true, email: true } },
          portfolio: { select: { id: true, code: true, name: true } },
          program: { select: { id: true, code: true, name: true } },
          sourceDemand: { select: { id: true } },
          baselines: {
            where: { isActive: true },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              bacSnapshot: true,
              snapshots: {
                select: {
                  wbsCode: true,
                  startDate: true,
                  endDate: true,
                  estimatedHours: true,
                  isLeaf: true,
                },
              },
            },
          },
          tasks: {
            select: {
              id: true,
              parentId: true,
              type: true,
              status: true,
              startDate: true,
              endDate: true,
              estimatedHours: true,
            },
          },
          budgetLines: { select: { type: true, category: true, plannedAmount: true } },
          costEntries: { select: { type: true, category: true, amount: true } },
          raidItems: {
            where: {
              status: { in: ["OPEN", "IN_PROGRESS"] },
              severity: { in: ["HIGH", "CRITICAL"] },
            },
            select: { id: true, severity: true },
          },
        },
        orderBy: [{ code: "asc" }],
      }),
      prisma.timesheetEntry.findMany({
        where: { project: { workspaceId } },
        select: {
          projectId: true,
          hours: true,
          billable: true,
          costType: true,
          unitRateSnapshot: true,
          timesheet: {
            select: {
              userId: true,
              status: true,
              projectApprovals: {
                select: { projectId: true, status: true },
              },
            },
          },
        },
      }),
      loadWorkspaceRateMap(workspaceId),
      prisma.demandRequest.findMany({
        where: { workspaceId },
        include: {
          requester: { select: { id: true, name: true, email: true } },
          reviewer: { select: { id: true, name: true, email: true } },
          portfolio: { select: { id: true, code: true, name: true } },
          program: { select: { id: true, code: true, name: true } },
          convertedProject: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ weightedScore: "desc" }, { createdAt: "desc" }],
      }),
    ]);

  const tsByProject = new Map<
    string,
    Array<{
      userId: string;
      hours: number;
      billable: boolean;
      costType: BudgetType;
      unitRateSnapshot: number | null;
      status: TimesheetStatus;
    }>
  >();
  for (const e of timesheetEntriesRaw) {
    const matchedApproval = e.timesheet.projectApprovals.find(
      (pa) => pa.projectId === e.projectId
    );
    const list = tsByProject.get(e.projectId) ?? [];
    list.push({
      userId: e.timesheet.userId,
      hours: e.hours,
      billable: e.billable,
      costType: e.costType as BudgetType,
      unitRateSnapshot: e.unitRateSnapshot,
      status: (matchedApproval?.status ?? e.timesheet.status) as TimesheetStatus,
    });
    tsByProject.set(e.projectId, list);
  }

  const projectFinancials: ProjectFinancialSummaryDTO[] = projectsRaw.map((p) => {
    const labor = computeProjectLaborCosts(tsByProject.get(p.id) ?? [], rateMap);
    const leafTasks = selectTrueLeafTasks(p.tasks);
    const totalEstimatedHours =
      Math.round(leafTasks.reduce((sum, t) => sum + Math.max(0, t.estimatedHours ?? 0), 0) * 10) /
      10;
    const activeBaseline = p.baselines[0];
    const baselineLeafTasks = activeBaseline
      ? selectLeafBaselineTasks(activeBaseline.snapshots)
      : undefined;

    const evm = computeProjectEvm({
      budgetLines: p.budgetLines.map((b) => ({
        type: b.type as BudgetType,
        category: b.category as BudgetCategory,
        plannedAmount: b.plannedAmount,
      })),
      manualCosts: p.costEntries.map((c) => ({
        type: c.type as BudgetType,
        category: c.category as BudgetCategory,
        amount: c.amount,
      })),
      approvedLaborCost: labor.approvedLaborCost,
      approvedCapexLaborCost: labor.approvedCapexLaborCost,
      approvedOpexLaborCost: labor.approvedOpexLaborCost,
      billableLaborCost: labor.billableLaborCost,
      nonBillableLaborCost: labor.nonBillableLaborCost,
      pendingLaborCost: labor.pendingLaborCost,
      autoLaborCosting: p.autoLaborCosting,
      progressPct: p.progress,
      startDate: p.startDate,
      endDate: p.endDate,
      baselineTasks: baselineLeafTasks,
      baselineBac: activeBaseline?.bacSnapshot ?? null,
      wbsTasks: leafTasks,
      isOnHold: p.status === "ON_HOLD",
      pausedAt: p.pausedAt,
      fallbackPausedAt: p.updatedAt,
    });

    const criticalRaidCount = p.raidItems.filter((r) => r.severity === "CRITICAL").length;
    const kill = evaluateKillCriteria(evm, criticalRaidCount, p.status as ProjectStatus);

    return {
      project: serializeProject(p),
      evm,
      highRaidCount: p.raidItems.length,
      criticalRaidCount,
      totalEstimatedHours,
      isOnHold: p.status === "ON_HOLD",
      hasActiveBaseline: Boolean(activeBaseline),
      needsKillReview: kill.needsKillReview,
      killReviewReasons: kill.killReviewReasons,
    };
  });

  const portfolios = portfoliosRaw.map(serializePortfolio);
  const programs = programsRaw.map(serializeProgram);
  const demands = demandsRaw.map(serializeDemandRequest);
  const pendingDemandCount = demands.filter(
    (d) => d.status === "SUBMITTED" || d.status === "REVIEWING"
  ).length;
  const activeFinancials = projectFinancials.filter(
    (pf) => pf.project.status !== "ARCHIVED" && pf.project.status !== "CANCELLED"
  );
  const totalHighRaidCount = activeFinancials.reduce((acc, pf) => acc + pf.highRaidCount, 0);

  const summary = computePortfolioRollups(
    portfolios,
    programs,
    projectFinancials,
    pendingDemandCount,
    totalHighRaidCount
  );

  return { summary, portfolios, programs, demands, projectFinancials };
}
