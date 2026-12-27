"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileSpreadsheet, Layers, Lightbulb, PieChart, Plus } from "lucide-react";
import {
  DEMAND_STATUS_LABELS,
  type DemandAction,
  type DemandRequestDTO,
  type DemandStatus,
  type ExecutiveSummaryDTO,
  type JobRoleDTO,
  type MemberDTO,
  type PortfolioDTO,
  type ProgramDTO,
  type ProjectFinancialSummaryDTO,
  type RoleCapacityForecastDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { CockpitKpiStrip } from "@/components/ppm/cockpit-kpi-strip";
import { EvmQuadrantChart } from "@/components/ppm/evm-quadrant-chart";
import { CapexOpexChart } from "@/components/ppm/capex-opex-chart";
import { formatCapWarnings } from "@/components/ppm/ppm-formatters";
import { PortfolioRollupTable } from "@/components/ppm/portfolio-rollup-table";
import { DemandIntakeTab, type DemandFilter } from "@/components/ppm/demand-intake-tab";
import { PortfolioManageTab } from "@/components/ppm/portfolio-manage-tab";
import { DemandFormDialog } from "@/components/ppm/demand-form-dialog";
import { DemandReviewDialogs } from "@/components/ppm/demand-review-dialogs";
import { PortfolioEntityDialogs } from "@/components/ppm/portfolio-entity-dialogs";

type PpmTab = "cockpit" | "demands" | "manage";

interface PortfoliosClientProps {
  initialSummary: ExecutiveSummaryDTO;
  initialPortfolios: PortfolioDTO[];
  initialPrograms: ProgramDTO[];
  initialDemands: DemandRequestDTO[];
  projectFinancials: ProjectFinancialSummaryDTO[];
  jobRoles?: JobRoleDTO[];
  roleCapacityForecast?: RoleCapacityForecastDTO[];
  members: MemberDTO[];
  currentUserId: string;
  canCreateDemand: boolean;
  canManagePortfolio: boolean;
  initialTab?: PpmTab;
}

export function PortfoliosClient({
  initialSummary,
  initialPortfolios,
  initialPrograms,
  initialDemands,
  projectFinancials,
  jobRoles = [],
  roleCapacityForecast = [],
  members,
  currentUserId,
  canCreateDemand,
  canManagePortfolio,
  initialTab = "cockpit",
}: PortfoliosClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<PpmTab>(initialTab);
  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [portfolios, setPortfolios] = React.useState<PortfolioDTO[]>(initialPortfolios);
  const [programs, setPrograms] = React.useState<ProgramDTO[]>(initialPrograms);
  const [demands, setDemands] = React.useState<DemandRequestDTO[]>(initialDemands);
  const [demandFilter, setDemandFilter] = React.useState<DemandFilter>("ALL");
  const [collapsedPortfolios, setCollapsedPortfolios] = React.useState<Set<string>>(new Set());
  const [collapsedPrograms, setCollapsedPrograms] = React.useState<Set<string>>(new Set());
  const [selectedProjectId, setSelectedProjectId] = React.useState<string | null>(null);

  const [demandModalOpen, setDemandModalOpen] = React.useState(false);
  const [editingDemand, setEditingDemand] = React.useState<DemandRequestDTO | null>(null);
  const [calibratingDemand, setCalibratingDemand] = React.useState<DemandRequestDTO | null>(null);
  const [killTarget, setKillTarget] = React.useState<ProjectFinancialSummaryDTO | null>(null);
  const [rejectDemand, setRejectDemand] = React.useState<DemandRequestDTO | null>(null);
  const [busyDemandId, setBusyDemandId] = React.useState<string | null>(null);
  const [capApproveTarget, setCapApproveTarget] = React.useState<{
    demand: DemandRequestDTO;
    warnings: string[];
  } | null>(null);
  const [convertDemand, setConvertDemand] = React.useState<DemandRequestDTO | null>(null);

  const [ptfModalOpen, setPtfModalOpen] = React.useState(false);
  const [editingPtf, setEditingPtf] = React.useState<PortfolioDTO | null>(null);
  const [prgModalOpen, setPrgModalOpen] = React.useState(false);
  const [editingPrg, setEditingPrg] = React.useState<ProgramDTO | null>(null);

  const setFeedback = React.useCallback(
    (msg: { type: "ok" | "err"; text: string } | null) => {
      if (!msg) return;
      if (msg.type === "ok") toast.success(msg.text);
      else toast.error(msg.text);
    },
    []
  );

  const handleSelectProject = React.useCallback(
    (projectId: string | null) => {
      setSelectedProjectId(projectId);
      if (!projectId) return;
      for (const ptfRoll of initialSummary.portfolios) {
        if (ptfRoll.directProjects.some((p) => p.project.id === projectId)) {
          setCollapsedPortfolios((prev) => {
            if (!prev.has(ptfRoll.portfolio.id)) return prev;
            const next = new Set(prev);
            next.delete(ptfRoll.portfolio.id);
            return next;
          });
          return;
        }
        for (const prgRoll of ptfRoll.programs) {
          if (prgRoll.projects.some((p) => p.project.id === projectId)) {
            setCollapsedPortfolios((prev) => {
              if (!prev.has(ptfRoll.portfolio.id)) return prev;
              const next = new Set(prev);
              next.delete(ptfRoll.portfolio.id);
              return next;
            });
            setCollapsedPrograms((prev) => {
              if (!prev.has(prgRoll.program.id)) return prev;
              const next = new Set(prev);
              next.delete(prgRoll.program.id);
              return next;
            });
            return;
          }
        }
      }
    },
    [initialSummary.portfolios]
  );

  const selectedProjectSummary = React.useMemo(
    () =>
      selectedProjectId
        ? projectFinancials.find((pf) => pf.project.id === selectedProjectId) ?? null
        : null,
    [selectedProjectId, projectFinancials]
  );

  const forecastByRoleId = React.useMemo(
    () => new Map(roleCapacityForecast.map((f) => [f.jobRoleId, f])),
    [roleCapacityForecast]
  );
  const roleById = React.useMemo(() => new Map(jobRoles.map((r) => [r.id, r])), [jobRoles]);

  const defaultPmId = React.useMemo(() => {
    const pm = members.find((m) => m.role === "PROJECT_MANAGER");
    return pm?.userId ?? members[0]?.userId ?? currentUserId;
  }, [members, currentUserId]);

  const activeProjectFinancials = React.useMemo(
    () =>
      projectFinancials.filter(
        (pf) => pf.project.status !== "ARCHIVED" && pf.project.status !== "CANCELLED"
      ),
    [projectFinancials]
  );

  const pendingDemandCount = React.useMemo(
    () => demands.filter((d) => d.status === "SUBMITTED" || d.status === "REVIEWING").length,
    [demands]
  );

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const refreshDemands = async () => {
    const res = await fetch("/api/v1/ppm/demands");
    if (res.ok) {
      const data = await res.json();
      setDemands(data.demands as DemandRequestDTO[]);
    }
  };

  const refreshPpmLists = async () => {
    const [ptfRes, prgRes] = await Promise.all([
      fetch("/api/v1/ppm/portfolios"),
      fetch("/api/v1/ppm/programs"),
    ]);
    if (ptfRes.ok) {
      const d = await ptfRes.json();
      setPortfolios(d.portfolios as PortfolioDTO[]);
    }
    if (prgRes.ok) {
      const d = await prgRes.json();
      setPrograms(d.programs as ProgramDTO[]);
    }
    router.refresh();
  };

  const handleDemandAction = async (
    demand: DemandRequestDTO,
    action: DemandAction,
    reviewNotes?: string,
    budgetCapOverrideReason?: string
  ): Promise<boolean> => {
    setBusyDemandId(demand.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/ppm/demands/${demand.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reviewNotes: reviewNotes ?? null,
          ...(budgetCapOverrideReason ? { budgetCapOverrideReason } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (action === "APPROVE" && res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
          setCapApproveTarget({
            demand,
            warnings: Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : [],
          });
          return false;
        }
        setFeedback({ type: "err", text: data.error ?? "操作失败" });
        return false;
      }
      await refreshDemands();
      const warnText = formatCapWarnings(data.budgetCapWarnings);
      setFeedback({
        type: "ok",
        text: `需求 ${demand.code} 已更新为「${DEMAND_STATUS_LABELS[data.demand.status as DemandStatus]}」${warnText ? `（预警：${warnText}）` : ""}`,
      });
      return true;
    } finally {
      setBusyDemandId(null);
    }
  };

  const handleDeletePtf = async (ptf: PortfolioDTO) => {
    if (!window.confirm(`确定删除项目组合「${ptf.name}」吗？下属项目群与项目将保留并变为未归属。`)) return;
    const res = await fetch(`/api/v1/ppm/portfolios/${ptf.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: data.error ?? "删除失败" });
      return;
    }
    await refreshPpmLists();
    setFeedback({ type: "ok", text: "项目组合已删除" });
  };

  const handleDeletePrg = async (prg: ProgramDTO) => {
    if (!window.confirm(`确定删除项目群「${prg.name}」吗？下属项目将保留。`)) return;
    const res = await fetch(`/api/v1/ppm/programs/${prg.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: data.error ?? "删除失败" });
      return;
    }
    await refreshPpmLists();
    setFeedback({ type: "ok", text: "项目群已删除" });
  };

  const burnPct =
    initialSummary.totalBac > 0
      ? Math.round((initialSummary.totalAc / initialSummary.totalBac) * 100)
      : 0;

  return (
    <div className="space-y-[var(--density-gap)]">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1 text-xs font-medium text-[var(--subtle-foreground)]">
            组合治理 · Portfolio & EVM
          </div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[var(--foreground)]">
            项目组合管理 (PPM) 与挣值驾驶舱
          </h1>
          <p className="mt-1 text-[13px] text-[var(--muted-foreground)]">
            打通需求立项打分、Portfolio → Program → Project 三级聚合、CAPEX/OPEX 预算与 EVM 绩效监控
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a
            href="/api/v1/exports?dataset=ppm-pack&format=xls"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3.5 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[var(--status-success)]" />
            导出 PPM 报表
          </a>
          {canCreateDemand ? (
            <Button
              onClick={() => {
                setEditingDemand(null);
                setDemandModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              提交立项需求
            </Button>
          ) : null}
        </div>
      </div>

      {/* Tabs */}
      <AnimatedTabs<PpmTab>
        variant="underline"
        ariaLabel="PPM 视图切换"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { value: "cockpit", label: "高管驾驶舱", icon: PieChart },
          {
            value: "demands",
            label: "需求池与立项评审",
            icon: Lightbulb,
            badge: pendingDemandCount,
            badgeTone: "danger",
          },
          {
            value: "manage",
            label: "组合与项目群管理",
            icon: Layers,
            badge: portfolios.length,
          },
        ]}
      />

      {/* Tab 1: Executive Cockpit */}
      {activeTab === "cockpit" ? (
        <div key="cockpit" className="orbit-panel-in space-y-[var(--density-gap)]">
          <CockpitKpiStrip summary={initialSummary} burnPct={burnPct} />

          <div className="grid gap-[var(--density-gap)] lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader className="p-[var(--density-pad)] pb-2">
                <CardTitle>EVM 绩效象限图 (SPI × CPI)</CardTitle>
                <CardDescription>
                  气泡面积代表项目预算 BAC；悬停查看明细，点击气泡与下方三级台账双向联动
                </CardDescription>
              </CardHeader>
              <CardContent className="p-[var(--density-pad)] pt-1">
                <EvmQuadrantChart
                  items={activeProjectFinancials}
                  selectedProjectId={selectedProjectId}
                  onSelectProject={handleSelectProject}
                />
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader className="p-[var(--density-pad)] pb-2">
                <CardTitle>CAPEX vs OPEX 预算与执行对比</CardTitle>
                <CardDescription>
                  按工时批准时的固化费率快照与 CAPEX/OPEX 归属自动核算
                </CardDescription>
              </CardHeader>
              <CardContent className="p-[var(--density-pad)] pt-1">
                <CapexOpexChart
                  capexPlanned={initialSummary.capexPlanned}
                  capexActual={initialSummary.capexActual}
                  opexPlanned={initialSummary.opexPlanned}
                  opexActual={initialSummary.opexActual}
                />
              </CardContent>
            </Card>
          </div>

          <PortfolioRollupTable
            summary={initialSummary}
            selectedProjectId={selectedProjectId}
            selectedProjectSummary={selectedProjectSummary}
            collapsedPortfolios={collapsedPortfolios}
            collapsedPrograms={collapsedPrograms}
            canManagePortfolio={canManagePortfolio}
            onSelectProject={handleSelectProject}
            onTogglePortfolio={(id) => toggleSet(setCollapsedPortfolios, id)}
            onToggleProgram={(id) => toggleSet(setCollapsedPrograms, id)}
            onRequestKill={setKillTarget}
          />
        </div>
      ) : null}

      {/* Tab 2: Demand Intake & Scoring */}
      {activeTab === "demands" ? (
        <DemandIntakeTab
          demands={demands}
          demandFilter={demandFilter}
          onDemandFilterChange={setDemandFilter}
          currentUserId={currentUserId}
          canManagePortfolio={canManagePortfolio}
          roleById={roleById}
          forecastByRoleId={forecastByRoleId}
          busyDemandId={busyDemandId}
          onEditDemand={(dm) => {
            setEditingDemand(dm);
            setDemandModalOpen(true);
          }}
          onCalibrateDemand={setCalibratingDemand}
          onDemandAction={(dm, action) => void handleDemandAction(dm, action)}
          onRejectDemand={setRejectDemand}
          onConvertDemand={setConvertDemand}
        />
      ) : null}

      {/* Tab 3: Portfolios & Programs CRUD */}
      {activeTab === "manage" ? (
        <PortfolioManageTab
          portfolios={portfolios}
          programs={programs}
          canManagePortfolio={canManagePortfolio}
          onOpenPtfModal={(ptf) => {
            setEditingPtf(ptf ?? null);
            setPtfModalOpen(true);
          }}
          onDeletePtf={(ptf) => void handleDeletePtf(ptf)}
          onOpenPrgModal={(prg) => {
            setEditingPrg(prg ?? null);
            setPrgModalOpen(true);
          }}
          onDeletePrg={(prg) => void handleDeletePrg(prg)}
        />
      ) : null}

      <DemandFormDialog
        open={demandModalOpen}
        editingDemand={editingDemand}
        portfolios={portfolios}
        programs={programs}
        jobRoles={jobRoles}
        forecastByRoleId={forecastByRoleId}
        onClose={() => {
          setDemandModalOpen(false);
          setEditingDemand(null);
        }}
        onRefreshDemands={refreshDemands}
        onFeedback={setFeedback}
      />

      <DemandReviewDialogs
        calibratingDemand={calibratingDemand}
        onCloseCalibration={() => setCalibratingDemand(null)}
        killTarget={killTarget}
        onCloseKill={() => setKillTarget(null)}
        rejectDemand={rejectDemand}
        onCloseReject={() => setRejectDemand(null)}
        convertDemand={convertDemand}
        onCloseConvert={() => setConvertDemand(null)}
        capApproveTarget={capApproveTarget}
        onCloseCapApprove={() => setCapApproveTarget(null)}
        roleById={roleById}
        forecastByRoleId={forecastByRoleId}
        members={members}
        defaultPmId={defaultPmId}
        busyDemandId={busyDemandId}
        onDemandAction={handleDemandAction}
        onRefreshDemands={refreshDemands}
        onRefreshRoute={() => router.refresh()}
        onFeedback={setFeedback}
      />

      <PortfolioEntityDialogs
        ptfModalOpen={ptfModalOpen}
        editingPtf={editingPtf}
        onClosePtfModal={() => setPtfModalOpen(false)}
        prgModalOpen={prgModalOpen}
        editingPrg={editingPrg}
        onClosePrgModal={() => setPrgModalOpen(false)}
        portfolios={portfolios}
        members={members}
        currentUserId={currentUserId}
        onRefreshPpmLists={refreshPpmLists}
        onFeedback={setFeedback}
      />
    </div>
  );
}
