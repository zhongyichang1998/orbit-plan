import { prisma } from "@/lib/db";
import { computeProjectEvm, computeProjectLaborCosts } from "@/lib/evm";
import { computePortfolioRollups } from "@/lib/ppm";
import { getEffectiveHourlyRate } from "@/lib/resource-capacity";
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
  TimesheetStatus,
} from "@/types/domain";

export interface ProjectFinanceBundle {
  budgetLines: BudgetLineDTO[];
  costEntries: CostEntryDTO[];
  evmSnapshots: EvmSnapshotDTO[];
  evm: EvmMetricsDTO;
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

export async function loadProjectFinanceBundle(
  workspaceId: string,
  projectId: string
): Promise<ProjectFinanceBundle | null> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
    select: {
      id: true,
      progress: true,
      startDate: true,
      endDate: true,
    },
  });
  if (!project) return null;

  const [budgetLinesRaw, costEntriesRaw, evmSnapshotsRaw, timesheetEntriesRaw, rateMap] =
    await Promise.all([
      prisma.budgetLine.findMany({
        where: { projectId },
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
          timesheet: { select: { userId: true, status: true } },
        },
      }),
      loadWorkspaceRateMap(workspaceId),
    ]);

  const labor = computeProjectLaborCosts(
    timesheetEntriesRaw.map((e) => ({
      userId: e.timesheet.userId,
      hours: e.hours,
      status: e.timesheet.status as TimesheetStatus,
    })),
    rateMap
  );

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
    pendingLaborCost: labor.pendingLaborCost,
    progressPct: project.progress,
    startDate: project.startDate,
    endDate: project.endDate,
  });

  return {
    budgetLines: budgetLinesRaw.map(serializeBudgetLine),
    costEntries: costEntriesRaw.map(serializeCostEntry),
    evmSnapshots: evmSnapshotsRaw.map(serializeEvmSnapshot),
    evm,
  };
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
          tasks: { select: { type: true, status: true } },
          budgetLines: { select: { type: true, category: true, plannedAmount: true } },
          costEntries: { select: { type: true, category: true, amount: true } },
          raidItems: {
            where: {
              status: { in: ["OPEN", "IN_PROGRESS"] },
              severity: { in: ["HIGH", "CRITICAL"] },
            },
            select: { id: true },
          },
        },
        orderBy: [{ code: "asc" }],
      }),
      prisma.timesheetEntry.findMany({
        where: { project: { workspaceId } },
        select: {
          projectId: true,
          hours: true,
          timesheet: { select: { userId: true, status: true } },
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

  const tsByProject = new Map<string, Array<{ userId: string; hours: number; status: TimesheetStatus }>>();
  for (const e of timesheetEntriesRaw) {
    const list = tsByProject.get(e.projectId) ?? [];
    list.push({
      userId: e.timesheet.userId,
      hours: e.hours,
      status: e.timesheet.status as TimesheetStatus,
    });
    tsByProject.set(e.projectId, list);
  }

  const projectFinancials: ProjectFinancialSummaryDTO[] = projectsRaw.map((p) => {
    const labor = computeProjectLaborCosts(tsByProject.get(p.id) ?? [], rateMap);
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
      pendingLaborCost: labor.pendingLaborCost,
      progressPct: p.progress,
      startDate: p.startDate,
      endDate: p.endDate,
    });

    return {
      project: serializeProject(p),
      evm,
      highRaidCount: p.raidItems.length,
    };
  });

  const portfolios = portfoliosRaw.map(serializePortfolio);
  const programs = programsRaw.map(serializeProgram);
  const demands = demandsRaw.map(serializeDemandRequest);
  const pendingDemandCount = demands.filter(
    (d) => d.status === "SUBMITTED" || d.status === "REVIEWING"
  ).length;
  const totalHighRaidCount = projectFinancials.reduce((acc, pf) => acc + pf.highRaidCount, 0);

  const summary = computePortfolioRollups(
    portfolios,
    programs,
    projectFinancials,
    pendingDemandCount,
    totalHighRaidCount
  );

  return { summary, portfolios, programs, demands, projectFinancials };
}
