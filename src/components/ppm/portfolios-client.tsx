"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type {
  DemandRequestDTO,
  ExecutiveSummaryDTO,
  JobRoleDTO,
  MemberDTO,
  PortfolioDTO,
  ProgramDTO,
  ProjectFinancialSummaryDTO,
  RoleCapacityForecastDTO,
} from "@/types/domain";
import {
  PortfolioHeaderBar,
  type PpmTab,
} from "@/components/ppm/portfolio-header-bar";
import { PortfolioCockpitTab } from "@/components/ppm/portfolio-cockpit-tab";
import { useDemandAction } from "@/components/ppm/use-demand-action";
import { DemandIntakeTab, type DemandFilter } from "@/components/ppm/demand-intake-tab";
import { PortfolioManageTab } from "@/components/ppm/portfolio-manage-tab";
import { DemandFormDialog } from "@/components/ppm/demand-form-dialog";
import { DemandReviewDialogs } from "@/components/ppm/demand-review-dialogs";
import { PortfolioEntityDialogs } from "@/components/ppm/portfolio-entity-dialogs";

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
  demandPortfolioOptions?: Array<Pick<PortfolioDTO, "id" | "name">>;
  demandProgramOptions?: Array<Pick<ProgramDTO, "id" | "name" | "portfolioId">>;
  initialTab?: PpmTab;
  initialKillOnly?: boolean;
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
  demandPortfolioOptions,
  demandProgramOptions,
  initialTab = "cockpit",
  initialKillOnly = false,
}: PortfoliosClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<PpmTab>(
    canManagePortfolio ? initialTab : "demands"
  );
  React.useEffect(() => {
    setActiveTab(canManagePortfolio ? initialTab : "demands");
  }, [initialTab, canManagePortfolio]);
  const visibleTab: PpmTab = canManagePortfolio ? activeTab : "demands";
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
    if (!canManagePortfolio) {
      router.refresh();
      return;
    }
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

  const handleDemandAction = useDemandAction({
    onBusyChange: setBusyDemandId,
    onFeedback: setFeedback,
    onRefreshDemands: refreshDemands,
    onBudgetCapExceeded: setCapApproveTarget,
  });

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

  return (
    <div className="space-y-[var(--density-gap)]">
      <PortfolioHeaderBar
        activeTab={visibleTab}
        onTabChange={setActiveTab}
        pendingDemandCount={pendingDemandCount}
        portfolioCount={portfolios.length}
        canCreateDemand={canCreateDemand}
        canManagePortfolio={canManagePortfolio}
        onCreateDemand={() => {
          setEditingDemand(null);
          setDemandModalOpen(true);
        }}
      />

      {/* Tab 1: Executive Cockpit */}
      {visibleTab === "cockpit" ? (
        <PortfolioCockpitTab
          summary={initialSummary}
          activeProjectFinancials={activeProjectFinancials}
          selectedProjectId={selectedProjectId}
          selectedProjectSummary={selectedProjectSummary}
          collapsedPortfolios={collapsedPortfolios}
          collapsedPrograms={collapsedPrograms}
          canManagePortfolio={canManagePortfolio}
          initialKillOnly={initialKillOnly}
          onSelectProject={handleSelectProject}
          onTogglePortfolio={(id) => toggleSet(setCollapsedPortfolios, id)}
          onToggleProgram={(id) => toggleSet(setCollapsedPrograms, id)}
          onRequestKill={setKillTarget}
        />
      ) : null}

      {/* Tab 2: Demand Intake & Scoring */}
      {visibleTab === "demands" ? (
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
      {visibleTab === "manage" ? (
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
        portfolios={canManagePortfolio ? portfolios : (demandPortfolioOptions ?? [])}
        programs={canManagePortfolio ? programs : (demandProgramOptions ?? [])}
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
