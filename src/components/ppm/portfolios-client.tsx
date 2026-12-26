"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  Lightbulb,
  Pencil,
  PieChart,
  Plus,
  Rocket,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { computeDemandRoiPct, computeDemandWeightedScore } from "@/lib/ppm";
import {
  DEMAND_STATUS_LABELS,
  DEMAND_STATUS_STYLES,
  PORTFOLIO_STATUS_LABELS,
  PORTFOLIO_STATUS_STYLES,
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  PROJECT_STATUS_LABELS,
  RAG_DOT_STYLES,
  RAG_LABELS,
  TEMPLATE_LABELS,
  type DemandAction,
  type DemandRequestDTO,
  type DemandRoleEstimateDTO,
  type DemandStatus,
  type ExecutiveSummaryDTO,
  type JobRoleDTO,
  type MemberDTO,
  type PortfolioDTO,
  type PortfolioStatus,
  type Priority,
  type ProgramDTO,
  type ProjectFinancialSummaryDTO,
  type ProjectTemplate,
  type RagStatus,
  type RoleCapacityForecastDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { CockpitKpiStrip } from "@/components/ppm/cockpit-kpi-strip";
import { EvmQuadrantChart } from "@/components/ppm/evm-quadrant-chart";
import { CapexOpexChart } from "@/components/ppm/capex-opex-chart";
import {
  addDaysIso,
  fmtMoney,
  fmtWan,
  formatCapWarnings,
  ratioTone,
} from "@/components/ppm/ppm-formatters";

type PpmTab = "cockpit" | "demands" | "manage";
type DemandFilter = "ALL" | DemandStatus;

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
}: PortfoliosClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<PpmTab>("cockpit");
  const [portfolios, setPortfolios] = React.useState<PortfolioDTO[]>(initialPortfolios);
  const [programs, setPrograms] = React.useState<ProgramDTO[]>(initialPrograms);
  const [demands, setDemands] = React.useState<DemandRequestDTO[]>(initialDemands);
  const [demandFilter, setDemandFilter] = React.useState<DemandFilter>("ALL");
  const [collapsedPortfolios, setCollapsedPortfolios] = React.useState<Set<string>>(new Set());
  const [collapsedPrograms, setCollapsedPrograms] = React.useState<Set<string>>(new Set());
  const [selectedProjectId, setSelectedProjectId] = React.useState<string | null>(null);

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
  const roleById = React.useMemo(
    () => new Map(jobRoles.map((r) => [r.id, r])),
    [jobRoles]
  );

  const defaultPmId = React.useMemo(() => {
    const pm = members.find((m) => m.role === "PROJECT_MANAGER");
    return pm?.userId ?? members[0]?.userId ?? currentUserId;
  }, [members, currentUserId]);

  // Demand create/edit modal
  const [demandModalOpen, setDemandModalOpen] = React.useState(false);
  const [editingDemand, setEditingDemand] = React.useState<DemandRequestDTO | null>(null);
  const [dTitle, setDTitle] = React.useState("");
  const [dDesc, setDDesc] = React.useState("");
  const [dBusinessCase, setDBusinessCase] = React.useState("");
  const [dPriority, setDPriority] = React.useState<Priority>("HIGH");
  const [dPortfolioId, setDPortfolioId] = React.useState(initialPortfolios[0]?.id ?? "");
  const [dProgramId, setDProgramId] = React.useState("");
  const [dBudget, setDBudget] = React.useState("300000");
  const [dBenefit, setDBenefit] = React.useState("650000");
  const [dRoleEstimates, setDRoleEstimates] = React.useState<DemandRoleEstimateDTO[]>([]);
  const [dStrategic, setDStrategic] = React.useState(4);
  const [dValue, setDValue] = React.useState(4);
  const [dUrgency, setDUrgency] = React.useState(3);
  const [dRisk, setDRisk] = React.useState(2);
  const [savingDemand, setSavingDemand] = React.useState(false);

  // PMO Review Calibration modal
  const [calibratingDemand, setCalibratingDemand] = React.useState<DemandRequestDTO | null>(null);
  const [cStrategic, setCStrategic] = React.useState(3);
  const [cValue, setCValue] = React.useState(3);
  const [cUrgency, setCUrgency] = React.useState(3);
  const [cRisk, setCRisk] = React.useState(3);
  const [cNotes, setCNotes] = React.useState("");
  const [savingCalibration, setSavingCalibration] = React.useState(false);

  // Kill review termination modal
  const [killTarget, setKillTarget] = React.useState<ProjectFinancialSummaryDTO | null>(null);
  const [killReason, setKillReason] = React.useState("");
  const [killing, setKilling] = React.useState(false);

  // Reject demand modal
  const [rejectDemand, setRejectDemand] = React.useState<DemandRequestDTO | null>(null);
  const [rejectNotes, setRejectNotes] = React.useState("");
  const [busyDemandId, setBusyDemandId] = React.useState<string | null>(null);

  // Budget-cap override modal for APPROVE
  const [capApproveTarget, setCapApproveTarget] = React.useState<{
    demand: DemandRequestDTO;
    warnings: string[];
  } | null>(null);
  const [capApproveReason, setCapApproveReason] = React.useState("");

  // Convert demand modal
  const [convertDemand, setConvertDemand] = React.useState<DemandRequestDTO | null>(null);
  const [convCode, setConvCode] = React.useState("");
  const [convName, setConvName] = React.useState("");
  const [convOwnerId, setConvOwnerId] = React.useState(defaultPmId);
  const [convTemplate, setConvTemplate] = React.useState<ProjectTemplate>("WATERFALL");
  const [convStart, setConvStart] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [convEnd, setConvEnd] = React.useState(() => addDaysIso(new Date().toISOString().slice(0, 10), 45));
  const [convCapWarnings, setConvCapWarnings] = React.useState<string[]>([]);
  const [convCapOverrideReason, setConvCapOverrideReason] = React.useState("");
  const [converting, setConverting] = React.useState(false);

  const activeProjectFinancials = React.useMemo(
    () =>
      projectFinancials.filter(
        (pf) => pf.project.status !== "ARCHIVED" && pf.project.status !== "CANCELLED"
      ),
    [projectFinancials]
  );

  // Portfolio dialog
  const [ptfModalOpen, setPtfModalOpen] = React.useState(false);
  const [editingPtf, setEditingPtf] = React.useState<PortfolioDTO | null>(null);
  const [ptfCode, setPtfCode] = React.useState("");
  const [ptfName, setPtfName] = React.useState("");
  const [ptfTheme, setPtfTheme] = React.useState("");
  const [ptfYear, setPtfYear] = React.useState("2026");
  const [ptfCap, setPtfCap] = React.useState("2000000");
  const [ptfRag, setPtfRag] = React.useState<RagStatus>("GREEN");
  const [ptfRagOverrideReason, setPtfRagOverrideReason] = React.useState("");
  const [ptfStatus, setPtfStatus] = React.useState<PortfolioStatus>("ACTIVE");
  const [ptfOwnerId, setPtfOwnerId] = React.useState(currentUserId);
  const [ptfDesc, setPtfDesc] = React.useState("");
  const [savingPtf, setSavingPtf] = React.useState(false);

  // Program dialog
  const [prgModalOpen, setPrgModalOpen] = React.useState(false);
  const [editingPrg, setEditingPrg] = React.useState<ProgramDTO | null>(null);
  const [prgCode, setPrgCode] = React.useState("");
  const [prgName, setPrgName] = React.useState("");
  const [prgPortfolioId, setPrgPortfolioId] = React.useState("");
  const [prgCap, setPrgCap] = React.useState("1000000");
  const [prgRag, setPrgRag] = React.useState<RagStatus>("GREEN");
  const [prgRagOverrideReason, setPrgRagOverrideReason] = React.useState("");
  const [prgStatus, setPrgStatus] = React.useState<PortfolioStatus>("ACTIVE");
  const [prgManagerId, setPrgManagerId] = React.useState(currentUserId);
  const [prgDesc, setPrgDesc] = React.useState("");
  const [savingPrg, setSavingPrg] = React.useState(false);

  const liveWeightedScore = computeDemandWeightedScore({
    strategicScore: dStrategic,
    valueScore: dValue,
    urgencyScore: dUrgency,
    riskScore: dRisk,
  });
  const liveCalibratedScore = computeDemandWeightedScore({
    strategicScore: cStrategic,
    valueScore: cValue,
    urgencyScore: cUrgency,
    riskScore: cRisk,
  });
  const liveRoiPct = computeDemandRoiPct(Number(dBudget), Number(dBenefit));

  const availableDemandPrograms = React.useMemo(() => {
    if (!dPortfolioId) return programs;
    return programs.filter((p) => !p.portfolioId || p.portfolioId === dPortfolioId);
  }, [programs, dPortfolioId]);

  const filteredDemands = React.useMemo(() => {
    if (demandFilter === "ALL") return demands;
    return demands.filter((d) => d.status === demandFilter);
  }, [demands, demandFilter]);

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

  const openCreateDemandModal = () => {
    setEditingDemand(null);
    setDTitle("");
    setDDesc("");
    setDBusinessCase("");
    setDPriority("HIGH");
    setDPortfolioId(portfolios[0]?.id ?? "");
    setDProgramId("");
    setDBudget("300000");
    setDBenefit("650000");
    setDRoleEstimates([]);
    setDStrategic(4);
    setDValue(4);
    setDUrgency(3);
    setDRisk(2);
    setDemandModalOpen(true);
  };

  const openEditDemandModal = (dm: DemandRequestDTO) => {
    setEditingDemand(dm);
    setDTitle(dm.title);
    setDDesc(dm.description ?? "");
    setDBusinessCase(dm.businessCase ?? "");
    setDPriority(dm.priority);
    setDPortfolioId(dm.portfolioId ?? "");
    setDProgramId(dm.programId ?? "");
    setDBudget(String(dm.estimatedBudget));
    setDBenefit(String(dm.expectedBenefit));
    setDRoleEstimates(Array.isArray(dm.roleEstimates) ? dm.roleEstimates.map((r) => ({ ...r })) : []);
    setDStrategic(dm.strategicScore);
    setDValue(dm.valueScore);
    setDUrgency(dm.urgencyScore);
    setDRisk(dm.riskScore);
    setDemandModalOpen(true);
  };

  const openCalibrationModal = (dm: DemandRequestDTO) => {
    setCalibratingDemand(dm);
    setCStrategic(dm.reviewerStrategicScore ?? dm.strategicScore);
    setCValue(dm.reviewerValueScore ?? dm.valueScore);
    setCUrgency(dm.reviewerUrgencyScore ?? dm.urgencyScore);
    setCRisk(dm.reviewerRiskScore ?? dm.riskScore);
    setCNotes(dm.reviewNotes ?? "");
  };

  const handleSaveDemand = async (resubmit = false) => {
    setSavingDemand(true);
    setFeedback(null);
    try {
      const cleanedEstimates = dRoleEstimates.filter(
        (r) => r.jobRoleId && Number.isFinite(r.personMonths) && r.personMonths > 0
      );
      const payload = {
        mode: "EDIT" as const,
        title: dTitle,
        description: dDesc || null,
        businessCase: dBusinessCase || null,
        priority: dPriority,
        portfolioId: dPortfolioId || null,
        programId: dProgramId || null,
        estimatedBudget: Number(dBudget),
        expectedBenefit: Number(dBenefit),
        roleEstimates: cleanedEstimates,
        strategicScore: dStrategic,
        valueScore: dValue,
        urgencyScore: dUrgency,
        riskScore: dRisk,
      };
      const url = editingDemand
        ? `/api/v1/ppm/demands/${editingDemand.id}`
        : "/api/v1/ppm/demands";
      const res = await fetch(url, {
        method: editingDemand ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? (editingDemand ? "更新需求失败" : "提交需求失败") });
        return;
      }

      const warnText = formatCapWarnings(data.budgetCapWarnings);
      const savedDemand = data.demand as DemandRequestDTO;

      if (resubmit && savedDemand?.id) {
        const subRes = await fetch(`/api/v1/ppm/demands/${savedDemand.id}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "SUBMIT" }),
        });
        const subData = await subRes.json();
        if (!subRes.ok) {
          setDemandModalOpen(false);
          await refreshDemands();
          setFeedback({ type: "err", text: `草稿已保存，但重新提交失败：${subData.error ?? "未知错误"}` });
          return;
        }
      }

      setDemandModalOpen(false);
      setEditingDemand(null);
      await refreshDemands();
      setFeedback({
        type: "ok",
        text: `${editingDemand ? (resubmit ? "已保存并重新提交需求" : "已更新需求") : "已创建立项需求"} ${savedDemand.code}${warnText ? `（预警：${warnText}）` : ""}`,
      });
    } finally {
      setSavingDemand(false);
    }
  };

  const handleConfirmCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calibratingDemand) return;
    setSavingCalibration(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/ppm/demands/${calibratingDemand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "REVIEW_CALIBRATION",
          reviewerStrategicScore: cStrategic,
          reviewerValueScore: cValue,
          reviewerUrgencyScore: cUrgency,
          reviewerRiskScore: cRisk,
          reviewNotes: cNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "保存评审打分失败" });
        return;
      }
      const warnText = formatCapWarnings(data.budgetCapWarnings);
      setCalibratingDemand(null);
      await refreshDemands();
      setFeedback({
        type: "ok",
        text: `已保存「${calibratingDemand.code}」的 PMO 校准评分（${data.demand.reviewerWeightedScore ?? liveCalibratedScore} 分）${warnText ? `（预警：${warnText}）` : ""}`,
      });
    } finally {
      setSavingCalibration(false);
    }
  };

  const handleConfirmKill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!killTarget) return;
    setKilling(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${killTarget.project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "CANCELLED",
          cancelReason: killReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "止损终止项目失败" });
        return;
      }
      setKillTarget(null);
      setKillReason("");
      router.refresh();
      setFeedback({
        type: "ok",
        text: `已止损终止项目「${killTarget.project.code} ${killTarget.project.name}」，沉没成本已保留并释放剩余预算与未来资源分配`,
      });
    } finally {
      setKilling(false);
    }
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
          setCapApproveReason("");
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

  const handleConfirmCapApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capApproveTarget || !capApproveReason.trim()) return;
    const ok = await handleDemandAction(
      capApproveTarget.demand,
      "APPROVE",
      undefined,
      capApproveReason.trim()
    );
    if (ok) {
      setCapApproveTarget(null);
      setCapApproveReason("");
    }
  };

  const handleConfirmRejectDemand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectDemand) return;
    await handleDemandAction(rejectDemand, "REJECT", rejectNotes);
    setRejectDemand(null);
    setRejectNotes("");
  };

  const handleConfirmConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertDemand) return;
    if (!convEnd) {
      setFeedback({ type: "err", text: "请填写计划结束日期（用于准确计算 SPI）" });
      return;
    }
    if (!convOwnerId) {
      setFeedback({ type: "err", text: "请指定项目经理（负责人）" });
      return;
    }
    setConverting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/ppm/demands/${convertDemand.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CONVERT",
          projectCode: convCode || undefined,
          projectName: convName || convertDemand.title,
          ownerId: convOwnerId,
          template: convTemplate,
          startDate: convStart,
          endDate: convEnd,
          budgetCapOverrideReason: convCapOverrideReason.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
          setConvCapWarnings(Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : []);
          return;
        }
        setFeedback({ type: "err", text: data.error ?? "转立项失败" });
        return;
      }
      const warnText = formatCapWarnings(data.budgetCapWarnings);
      setConvCapWarnings([]);
      setConvCapOverrideReason("");
      setConvertDemand(null);
      await refreshDemands();
      router.refresh();
      setFeedback({
        type: "ok",
        text: `已成功立项为项目 ${data.project.code}（${data.project.name}）${warnText ? `（预算帽预警：${warnText}）` : ""}`,
      });
    } finally {
      setConverting(false);
    }
  };

  const openPtfModal = (ptf?: PortfolioDTO) => {
    setEditingPtf(ptf ?? null);
    setPtfCode(ptf?.code ?? "");
    setPtfName(ptf?.name ?? "");
    setPtfTheme(ptf?.strategicTheme ?? "");
    setPtfYear(String(ptf?.fiscalYear ?? 2026));
    setPtfCap(String(ptf?.budgetCap ?? 2000000));
    setPtfRag(ptf?.ragStatus ?? "GREEN");
    setPtfRagOverrideReason(ptf?.ragOverrideReason ?? "");
    setPtfStatus(ptf?.status ?? "ACTIVE");
    setPtfOwnerId(ptf?.ownerId ?? currentUserId);
    setPtfDesc(ptf?.description ?? "");
    setPtfModalOpen(true);
  };

  const handleSavePtf = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPtf(true);
    setFeedback(null);
    try {
      const url = editingPtf
        ? `/api/v1/ppm/portfolios/${editingPtf.id}`
        : "/api/v1/ppm/portfolios";
      const res = await fetch(url, {
        method: editingPtf ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingPtf ? {} : { code: ptfCode }),
          name: ptfName,
          strategicTheme: ptfTheme || null,
          fiscalYear: Number(ptfYear),
          budgetCap: Number(ptfCap),
          ragStatus: ptfRag,
          ragOverrideReason: ptfRagOverrideReason.trim() || null,
          status: ptfStatus,
          ownerId: ptfOwnerId || null,
          description: ptfDesc || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "保存组合失败" });
        return;
      }
      setPtfModalOpen(false);
      await refreshPpmLists();
      setFeedback({ type: "ok", text: editingPtf ? "项目组合已更新" : "已新建项目组合" });
    } finally {
      setSavingPtf(false);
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

  const openPrgModal = (prg?: ProgramDTO) => {
    setEditingPrg(prg ?? null);
    setPrgCode(prg?.code ?? "");
    setPrgName(prg?.name ?? "");
    setPrgPortfolioId(prg?.portfolioId ?? portfolios[0]?.id ?? "");
    setPrgCap(String(prg?.budgetCap ?? 1000000));
    setPrgRag(prg?.ragStatus ?? "GREEN");
    setPrgRagOverrideReason(prg?.ragOverrideReason ?? "");
    setPrgStatus(prg?.status ?? "ACTIVE");
    setPrgManagerId(prg?.managerId ?? currentUserId);
    setPrgDesc(prg?.description ?? "");
    setPrgModalOpen(true);
  };

  const handleSavePrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrg(true);
    setFeedback(null);
    try {
      const url = editingPrg
        ? `/api/v1/ppm/programs/${editingPrg.id}`
        : "/api/v1/ppm/programs";
      const res = await fetch(url, {
        method: editingPrg ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingPrg ? {} : { code: prgCode }),
          name: prgName,
          portfolioId: prgPortfolioId || null,
          budgetCap: Number(prgCap),
          ragStatus: prgRag,
          ragOverrideReason: prgRagOverrideReason.trim() || null,
          status: prgStatus,
          managerId: prgManagerId || null,
          description: prgDesc || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "保存项目群失败" });
        return;
      }
      setPrgModalOpen(false);
      await refreshPpmLists();
      setFeedback({ type: "ok", text: editingPrg ? "项目群已更新" : "已新建项目群" });
    } finally {
      setSavingPrg(false);
    }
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

  const renderProjectRow = (pf: ProjectFinancialSummaryDTO, indentPx: number) => {
    const isSelected = selectedProjectId === pf.project.id;
    return (
      <tr
        key={pf.project.id}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest("a") || target.closest("button")) return;
          handleSelectProject(isSelected ? null : pf.project.id);
        }}
        className={cn(
          "h-[var(--density-row-h)] cursor-pointer transition-colors",
          isSelected
            ? "bg-[var(--secondary)] shadow-[inset_3px_0_0_var(--primary)]"
            : "hover:bg-[var(--muted)]/50"
        )}
      >
        <td className="px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5" style={{ paddingLeft: indentPx }}>
            <FolderKanban className="h-3.5 w-3.5 shrink-0 text-[var(--subtle-foreground)]" />
            <Link
              href={`/projects/${pf.project.id}`}
              className="truncate font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
            >
              {pf.project.name}
            </Link>
            <span className="shrink-0 font-mono text-[11px] text-[var(--subtle-foreground)]">
              {pf.project.code}
            </span>
            {pf.isOnHold || pf.evm.pvFrozen ? (
              <span
                className="rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-warning)]"
                title="项目处于暂停状态，PV 已冻结计提"
              >
                {PROJECT_STATUS_LABELS.ON_HOLD} · PV冻结
              </span>
            ) : null}
            {pf.needsKillReview ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]"
                title={(pf.killReviewReasons ?? []).join("；") || "绩效严重偏差，建议止损复审"}
              >
                <AlertTriangle className="h-2.5 w-2.5" />
                建议止损复审
              </span>
            ) : null}
            {pf.needsKillReview && canManagePortfolio ? (
              <button
                type="button"
                onClick={() => {
                  setKillTarget(pf);
                  setKillReason("");
                }}
                className="rounded border border-[var(--status-danger-border)] bg-[var(--card-solid)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-bg)]"
              >
                止损终止
              </button>
            ) : null}
          </div>
        </td>
        <td className="whitespace-nowrap px-3 py-2">
          <span className="inline-flex items-center gap-1.5 text-xs">
            <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[pf.project.ragStatus])} />
            {RAG_LABELS[pf.project.ragStatus]}
          </span>
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-2">
            <Progress value={pf.project.progress} className="w-16" />
            <span className="w-9 font-mono text-xs">{pf.project.progress}%</span>
          </div>
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
          {fmtWan(pf.evm.bac)}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
          {fmtWan(pf.evm.ac)}
        </td>
        <td
          className={cn(
            "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-semibold",
            ratioTone(pf.evm.cpi)
          )}
        >
          {pf.evm.cpi.toFixed(2)}
        </td>
        <td
          className={cn(
            "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-semibold",
            ratioTone(pf.evm.spi)
          )}
        >
          {pf.evm.spi.toFixed(2)}
        </td>
        <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs">
          {pf.highRaidCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-danger)]">
              <AlertTriangle className="h-3 w-3" />
              {pf.highRaidCount}
            </span>
          ) : (
            <span className="text-[var(--subtle-foreground)]">—</span>
          )}
        </td>
      </tr>
    );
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
            <Button onClick={openCreateDemandModal}>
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
          {/* Asymmetric Executive KPI Strip */}
          <CockpitKpiStrip summary={initialSummary} burnPct={burnPct} />

          {/* 2 Theme-Aware Interactive SVG Charts */}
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

          {/* 3-Tier Portfolio -> Program -> Project Rollup Table */}
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-col gap-2 p-[var(--density-pad)] pb-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>战略组合三级聚合视图</CardTitle>
                <CardDescription className="mt-1">
                  按 BAC（无预算时按总工时）加权聚合进度，默认排除已归档与已终止项目；ON_HOLD 冻结 PV 计提
                </CardDescription>
              </div>
              {selectedProjectSummary ? (
                <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-full border border-[var(--primary)]/25 bg-[var(--secondary)] px-3 py-1 text-xs">
                  <span className="font-medium text-[var(--secondary-foreground)]">
                    已锁定：
                    <span className="ml-1 font-mono font-semibold">
                      {selectedProjectSummary.project.code}
                    </span>
                  </span>
                  <Link
                    href={`/projects/${selectedProjectSummary.project.id}`}
                    className="inline-flex items-center gap-0.5 font-medium text-[var(--primary)] hover:underline"
                  >
                    打开
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleSelectProject(null)}
                    aria-label="清除项目联动锁定"
                    className="rounded-full p-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : null}
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-[13px]">
                <thead className="border-y border-[var(--border)] bg-[var(--muted)]/60 text-xs text-[var(--subtle-foreground)]">
                  <tr>
                    <th className="min-w-[300px] whitespace-nowrap px-4 py-2.5 font-medium">
                      层级 / 名称
                    </th>
                    <th className="w-28 whitespace-nowrap px-3 py-2.5 font-medium">健康度</th>
                    <th className="w-32 whitespace-nowrap px-3 py-2.5 font-medium">加权进度</th>
                    <th className="w-28 whitespace-nowrap px-3 py-2.5 text-right font-medium">
                      预算 BAC
                    </th>
                    <th className="w-24 whitespace-nowrap px-3 py-2.5 text-right font-medium">
                      实际 AC
                    </th>
                    <th className="w-16 whitespace-nowrap px-3 py-2.5 text-right font-medium">
                      CPI
                    </th>
                    <th className="w-16 whitespace-nowrap px-3 py-2.5 text-right font-medium">
                      SPI
                    </th>
                    <th className="w-20 whitespace-nowrap px-4 py-2.5 text-right font-medium">
                      高优RAID
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {initialSummary.portfolios.map((ptfRoll) => {
                    const ptfCollapsed = collapsedPortfolios.has(ptfRoll.portfolio.id);
                    const ptfEffRag = ptfRoll.effectiveRagStatus ?? ptfRoll.portfolio.ragStatus;
                    const ptfTip = ptfRoll.ragOverridden
                      ? `自动派生：${RAG_LABELS[ptfRoll.derivedRagStatus ?? ptfEffRag]}；人工覆盖原因：${ptfRoll.portfolio.ragOverrideReason ?? "未填写"}`
                      : undefined;
                    return (
                      <React.Fragment key={ptfRoll.portfolio.id}>
                        <tr className="h-[var(--density-row-h)] bg-[var(--secondary)]/55 font-semibold">
                          <td className="px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() => toggleSet(setCollapsedPortfolios, ptfRoll.portfolio.id)}
                              className="flex flex-wrap items-center gap-2 text-left"
                            >
                              {ptfCollapsed ? (
                                <ChevronRight className="h-4 w-4 text-[var(--primary)]" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-[var(--primary)]" />
                              )}
                              <PieChart className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                              <span className="text-[var(--foreground)]">{ptfRoll.portfolio.name}</span>
                              <span className="font-mono text-[11px] font-normal text-[var(--subtle-foreground)]">
                                {ptfRoll.portfolio.code}
                              </span>
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-xs font-normal" title={ptfTip}>
                            <span className="inline-flex items-center gap-1.5">
                              <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[ptfEffRag])} />
                              {RAG_LABELS[ptfEffRag]}
                              {ptfRoll.ragOverridden ? (
                                <span className="rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1 py-0.5 text-[10px] text-[var(--status-warning)]">
                                  人工覆盖
                                </span>
                              ) : null}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <Progress value={ptfRoll.avgProgress} className="w-16" />
                              <span className="w-9 font-mono text-xs">{ptfRoll.avgProgress}%</span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs">
                            <div>{fmtWan(ptfRoll.bac)}</div>
                            {ptfRoll.budgetCapUsagePct != null ? (
                              <div
                                className={cn(
                                  "mt-0.5 text-[10px] font-normal",
                                  ptfRoll.isOverBudgetCap
                                    ? "font-semibold text-[var(--status-danger)]"
                                    : "text-[var(--subtle-foreground)]"
                                )}
                                title={`预算上限 ${fmtWan(ptfRoll.portfolio.budgetCap)}`}
                              >
                                帽用 {ptfRoll.budgetCapUsagePct}%
                                {ptfRoll.isOverBudgetCap ? " 超帽" : ""}
                              </div>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs">
                            {fmtWan(ptfRoll.ac)}
                          </td>
                          <td
                            className={cn(
                              "whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs",
                              ratioTone(ptfRoll.cpi)
                            )}
                          >
                            {ptfRoll.cpi.toFixed(2)}
                          </td>
                          <td
                            className={cn(
                              "whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs",
                              ratioTone(ptfRoll.spi)
                            )}
                          >
                            {ptfRoll.spi.toFixed(2)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-xs">
                            {ptfRoll.highRaidCount || "—"}
                          </td>
                        </tr>

                        {!ptfCollapsed
                          ? ptfRoll.programs.map((prgRoll) => {
                              const prgCollapsed = collapsedPrograms.has(prgRoll.program.id);
                              const prgEffRag = prgRoll.effectiveRagStatus ?? prgRoll.program.ragStatus;
                              const prgTip = prgRoll.ragOverridden
                                ? `自动派生：${RAG_LABELS[prgRoll.derivedRagStatus ?? prgEffRag]}；人工覆盖原因：${prgRoll.program.ragOverrideReason ?? "未填写"}`
                                : undefined;
                              return (
                                <React.Fragment key={prgRoll.program.id}>
                                  <tr className="h-[var(--density-row-h)] bg-[var(--muted)]/55">
                                    <td className="px-4 py-2">
                                      <button
                                        type="button"
                                        style={{ paddingLeft: 20 }}
                                        onClick={() => toggleSet(setCollapsedPrograms, prgRoll.program.id)}
                                        className="flex flex-wrap items-center gap-2 text-left text-xs font-semibold text-[var(--foreground)]"
                                      >
                                        {prgCollapsed ? (
                                          <ChevronRight className="h-3.5 w-3.5 text-[var(--subtle-foreground)]" />
                                        ) : (
                                          <ChevronDown className="h-3.5 w-3.5 text-[var(--subtle-foreground)]" />
                                        )}
                                        <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
                                        <span>{prgRoll.program.name}</span>
                                        <span className="font-mono text-[11px] font-normal text-[var(--subtle-foreground)]">
                                          {prgRoll.program.code}
                                        </span>
                                      </button>
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 text-xs" title={prgTip}>
                                      <span className="inline-flex items-center gap-1.5">
                                        <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[prgEffRag])} />
                                        {RAG_LABELS[prgEffRag]}
                                        {prgRoll.ragOverridden ? (
                                          <span className="rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1 py-0.5 text-[10px] text-[var(--status-warning)]">
                                            覆盖
                                          </span>
                                        ) : null}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2">
                                      <div className="flex items-center gap-2">
                                        <Progress value={prgRoll.avgProgress} className="w-16" />
                                        <span className="w-9 font-mono text-xs">{prgRoll.avgProgress}%</span>
                                      </div>
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
                                      <div>{fmtWan(prgRoll.bac)}</div>
                                      {prgRoll.budgetCapUsagePct != null ? (
                                        <div
                                          className={cn(
                                            "mt-0.5 text-[10px]",
                                            prgRoll.isOverBudgetCap
                                              ? "font-semibold text-[var(--status-danger)]"
                                              : "text-[var(--subtle-foreground)]"
                                          )}
                                          title={`预算上限 ${fmtWan(prgRoll.program.budgetCap)}`}
                                        >
                                          帽用 {prgRoll.budgetCapUsagePct}%
                                          {prgRoll.isOverBudgetCap ? " 超帽" : ""}
                                        </div>
                                      ) : null}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">
                                      {fmtWan(prgRoll.ac)}
                                    </td>
                                    <td
                                      className={cn(
                                        "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-medium",
                                        ratioTone(prgRoll.cpi)
                                      )}
                                    >
                                      {prgRoll.cpi.toFixed(2)}
                                    </td>
                                    <td
                                      className={cn(
                                        "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-medium",
                                        ratioTone(prgRoll.spi)
                                      )}
                                    >
                                      {prgRoll.spi.toFixed(2)}
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs">
                                      {prgRoll.highRaidCount || "—"}
                                    </td>
                                  </tr>
                                  {!prgCollapsed
                                    ? prgRoll.projects.map((pf) => renderProjectRow(pf, 48))
                                    : null}
                                </React.Fragment>
                              );
                            })
                          : null}

                        {!ptfCollapsed
                          ? ptfRoll.directProjects.map((pf) => renderProjectRow(pf, 24))
                          : null}
                      </React.Fragment>
                    );
                  })}

                  {initialSummary.unassignedProjects.length > 0 ? (
                    <>
                      <tr className="bg-[var(--muted)]/70 text-xs font-semibold text-[var(--muted-foreground)]">
                        <td colSpan={8} className="px-4 py-2">
                          未归属组合的独立项目（{initialSummary.unassignedProjects.length}）
                        </td>
                      </tr>
                      {initialSummary.unassignedProjects.map((pf) => renderProjectRow(pf, 20))}
                    </>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Tab 2: Demand Intake & Scoring */}
      {activeTab === "demands" ? (
        <div key="demands" className="orbit-panel-in space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="需求状态筛选"
              className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--muted)] p-[3px]"
            >
              {(
                ["ALL", "DRAFT", "SUBMITTED", "REVIEWING", "APPROVED", "REJECTED", "CONVERTED"] as const
              ).map((st) => {
                const active = demandFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDemandFilter(st)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-all",
                      active
                        ? "bg-[var(--pill-active-bg)] font-semibold text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    )}
                  >
                    {st === "ALL" ? `全部 (${demands.length})` : DEMAND_STATUS_LABELS[st]}
                  </button>
                );
              })}
            </div>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--muted)]/60 text-[var(--subtle-foreground)]">
                  <tr>
                    <th className="min-w-[260px] px-4 py-3 font-medium">需求 / 归属组合</th>
                    <th className="w-28 whitespace-nowrap px-3 py-3 text-right font-medium">
                      预算 / 收益
                    </th>
                    <th className="w-16 whitespace-nowrap px-2 py-3 text-right font-medium">ROI</th>
                    <th className="w-40 whitespace-nowrap px-3 py-3 font-medium">
                      四维评分 (战/价/急/险)
                    </th>
                    <th className="w-32 whitespace-nowrap px-3 py-3 font-medium">加权得分</th>
                    <th className="w-20 whitespace-nowrap px-3 py-3 font-medium">状态</th>
                    <th className="min-w-[240px] whitespace-nowrap px-4 py-3 text-right font-medium">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredDemands.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6">
                        <EmptyState compact title="当前筛选下暂无立项需求" />
                      </td>
                    </tr>
                  ) : (
                    filteredDemands.map((dm) => {
                      const roi = computeDemandRoiPct(dm.estimatedBudget, dm.expectedBenefit);
                      const isRequester = dm.requesterId === currentUserId;
                      const hasCalibrated = dm.reviewerWeightedScore != null;
                      return (
                        <tr
                          key={dm.id}
                          className="h-[var(--density-row-h)] transition-colors hover:bg-[var(--muted)]/45"
                        >
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-[var(--secondary-foreground)]">
                                {dm.code}
                              </span>
                              <span className="text-[13px] font-medium text-[var(--foreground)]">
                                {dm.title}
                              </span>
                              <span
                                className={cn(
                                  "rounded-full border px-1.5 py-0.5 text-[10px]",
                                  PRIORITY_STYLES[dm.priority]
                                )}
                              >
                                {PRIORITY_LABELS[dm.priority]}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                              {dm.portfolio?.name ?? "未指定组合"}
                              {dm.program ? ` / ${dm.program.name}` : ""} · 发起：
                              {dm.requester?.name ?? "—"}
                            </div>
                            {dm.roleEstimates && dm.roleEstimates.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {dm.roleEstimates.map((est) => {
                                  const role = roleById.get(est.jobRoleId);
                                  const fc = forecastByRoleId.get(est.jobRoleId);
                                  const isShort = fc ? est.personMonths > fc.surplusPersonMonths : false;
                                  return (
                                    <span
                                      key={est.jobRoleId}
                                      title={
                                        fc
                                          ? `未来12周可用余量 ${fc.surplusPersonMonths} 人月（供给 ${fc.totalSupplyHours}h）`
                                          : undefined
                                      }
                                      className={cn(
                                        "rounded border px-1.5 py-0.5 font-mono text-[10px]",
                                        isShort
                                          ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] font-medium text-[var(--status-danger)]"
                                          : "border-[var(--border)] bg-[var(--muted)]/60 text-[var(--muted-foreground)]"
                                      )}
                                    >
                                      {role?.name ?? "岗位"} {est.personMonths}人月
                                      {fc ? ` / 余${fc.surplusPersonMonths}` : ""}
                                      {isShort ? " 缺口" : ""}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : null}
                            {dm.reviewNotes ? (
                              <div className="mt-1 rounded-md bg-[var(--muted)]/60 px-2 py-1 text-[11px] text-[var(--muted-foreground)]">
                                评审意见：{dm.reviewNotes}
                              </div>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono">
                            <div className="font-medium text-[var(--foreground)]">
                              {fmtWan(dm.estimatedBudget)}
                            </div>
                            <div className="text-[11px] text-[var(--status-success)]">
                              +{fmtWan(dm.expectedBenefit)}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-right font-mono font-semibold">
                            {roi === null ? (
                              <span className="text-[var(--subtle-foreground)]">—</span>
                            ) : (
                              <span
                                className={
                                  roi >= 0
                                    ? "text-[var(--status-success)]"
                                    : "text-[var(--status-danger)]"
                                }
                              >
                                {roi >= 0 ? `+${roi}%` : `${roi}%`}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">
                            <div>
                              自评 {dm.strategicScore}/{dm.valueScore}/{dm.urgencyScore}/{dm.riskScore}
                            </div>
                            {hasCalibrated ? (
                              <div className="mt-0.5 text-[10px] font-semibold text-[var(--primary)]">
                                评审 {dm.reviewerStrategicScore}/{dm.reviewerValueScore}/
                                {dm.reviewerUrgencyScore}/{dm.reviewerRiskScore}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <Progress value={dm.weightedScore} className="w-14" />
                              <span className="font-mono font-semibold text-[var(--foreground)]">
                                {dm.weightedScore}
                              </span>
                            </div>
                            {hasCalibrated ? (
                              <div className="mt-0.5 text-[10px] text-[var(--primary)]">
                                PMO 校准生效
                              </div>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <span
                              className={cn(
                                "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
                                DEMAND_STATUS_STYLES[dm.status]
                              )}
                            >
                              {DEMAND_STATUS_LABELS[dm.status]}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {(dm.status === "DRAFT" || dm.status === "REJECTED") &&
                              (isRequester || canManagePortfolio) ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => openEditDemandModal(dm)}
                                  >
                                    <Pencil className="h-3 w-3" />
                                    编辑
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs"
                                    disabled={busyDemandId === dm.id}
                                    onClick={() => handleDemandAction(dm, "SUBMIT")}
                                  >
                                    <Send className="h-3 w-3" />
                                    提交
                                  </Button>
                                </>
                              ) : null}
                              {dm.status === "SUBMITTED" && canManagePortfolio ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  disabled={busyDemandId === dm.id}
                                  onClick={() => handleDemandAction(dm, "START_REVIEW")}
                                >
                                  开始评审
                                </Button>
                              ) : null}
                              {(dm.status === "SUBMITTED" || dm.status === "REVIEWING") &&
                              canManagePortfolio ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => openCalibrationModal(dm)}
                                  >
                                    <SlidersHorizontal className="h-3 w-3" />
                                    评审打分
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                    disabled={busyDemandId === dm.id}
                                    onClick={() => handleDemandAction(dm, "APPROVE")}
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    批准
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    className="h-7 px-2 text-xs"
                                    disabled={busyDemandId === dm.id}
                                    onClick={() => {
                                      setRejectDemand(dm);
                                      setRejectNotes("");
                                    }}
                                  >
                                    <XCircle className="h-3 w-3" />
                                    驳回
                                  </Button>
                                </>
                              ) : null}
                              {dm.status === "APPROVED" && canManagePortfolio ? (
                                <Button
                                  size="sm"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() => {
                                    const today = new Date().toISOString().slice(0, 10);
                                    setConvertDemand(dm);
                                    setConvCode("");
                                    setConvName(dm.title);
                                    setConvOwnerId(defaultPmId);
                                    setConvTemplate("WATERFALL");
                                    setConvStart(today);
                                    setConvEnd(addDaysIso(today, 45));
                                    setConvCapWarnings([]);
                                    setConvCapOverrideReason("");
                                  }}
                                >
                                  <Rocket className="h-3 w-3" />
                                  一键转立项
                                </Button>
                              ) : null}
                              {dm.status === "CONVERTED" && dm.convertedProject ? (
                                <Link
                                  href={`/projects/${dm.convertedProject.id}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--primary)]/25 bg-[var(--secondary)] px-2 py-1 text-xs font-medium text-[var(--secondary-foreground)] hover:brightness-95"
                                >
                                  查看项目 {dm.convertedProject.code}
                                  <ArrowRight className="h-3 w-3" />
                                </Link>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Tab 3: Portfolios & Programs CRUD */}
      {activeTab === "manage" ? (
        <div key="manage" className="orbit-panel-in grid gap-[var(--density-gap)] lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between p-[var(--density-pad)] pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <PieChart className="h-4 w-4 text-[var(--primary)]" />
                  战略项目组合 (Portfolio)
                </CardTitle>
                <CardDescription>统筹年度战略主题与预算封顶</CardDescription>
              </div>
              {canManagePortfolio ? (
                <Button size="sm" onClick={() => openPtfModal()}>
                  <Plus className="h-3.5 w-3.5" />
                  新建组合
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3 p-[var(--density-pad)] pt-0">
              {portfolios.length === 0 ? (
                <EmptyState compact title="暂无项目组合" />
              ) : (
                portfolios.map((ptf) => (
                  <div
                    key={ptf.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-4 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-[var(--secondary-foreground)]">
                            {ptf.code}
                          </span>
                          <span className="font-semibold text-[var(--foreground)]">{ptf.name}</span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[11px]",
                              PORTFOLIO_STATUS_STYLES[ptf.status]
                            )}
                          >
                            {PORTFOLIO_STATUS_LABELS[ptf.status]}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-xs text-[var(--muted-foreground)]">
                          财年 {ptf.fiscalYear} · 预算上限 {fmtWan(ptf.budgetCap)} · 主题：
                          <span className="font-sans">{ptf.strategicTheme ?? "—"}</span>
                        </div>
                        {ptf.ragOverrideReason ? (
                          <div className="mt-1 text-[11px] text-[var(--status-warning)]">
                            健康灯人工覆盖说明：{ptf.ragOverrideReason}
                          </div>
                        ) : null}
                        {ptf.description ? (
                          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                            {ptf.description}
                          </p>
                        ) : null}
                      </div>
                      {canManagePortfolio ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label="编辑组合"
                            onClick={() => openPtfModal(ptf)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                            aria-label="删除组合"
                            onClick={() => handleDeletePtf(ptf)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between p-[var(--density-pad)] pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[var(--status-success)]" />
                  项目群 (Program)
                </CardTitle>
                <CardDescription>协同管理存在强依赖与共同业务目标的项目集合</CardDescription>
              </div>
              {canManagePortfolio ? (
                <Button size="sm" onClick={() => openPrgModal()}>
                  <Plus className="h-3.5 w-3.5" />
                  新建项目群
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3 p-[var(--density-pad)] pt-0">
              {programs.length === 0 ? (
                <EmptyState compact title="暂无项目群" />
              ) : (
                programs.map((prg) => (
                  <div
                    key={prg.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-4 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-[var(--status-success)]">
                            {prg.code}
                          </span>
                          <span className="font-semibold text-[var(--foreground)]">{prg.name}</span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[11px]",
                              PORTFOLIO_STATUS_STYLES[prg.status]
                            )}
                          >
                            {PORTFOLIO_STATUS_LABELS[prg.status]}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-[var(--muted-foreground)]">
                          所属组合：{prg.portfolio?.name ?? "未绑定"} · 预算上限{" "}
                          <span className="font-mono">{fmtWan(prg.budgetCap)}</span>
                        </div>
                        {prg.ragOverrideReason ? (
                          <div className="mt-1 text-[11px] text-[var(--status-warning)]">
                            健康灯人工覆盖说明：{prg.ragOverrideReason}
                          </div>
                        ) : null}
                        {prg.description ? (
                          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                            {prg.description}
                          </p>
                        ) : null}
                      </div>
                      {canManagePortfolio ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label="编辑项目群"
                            onClick={() => openPrgModal(prg)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                            aria-label="删除项目群"
                            onClick={() => handleDeletePrg(prg)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}


      {/* Create / Edit Demand Dialog */}
      <Dialog
        open={demandModalOpen}
        onClose={() => {
          setDemandModalOpen(false);
          setEditingDemand(null);
        }}
        title={editingDemand ? `编辑立项需求（${editingDemand.code}）` : "提交立项需求"}
        description="录入商业论证与发起人自评四维打分，系统实时计算加权优先级得分与 ROI"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveDemand(false);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label className="text-xs font-medium">需求标题</label>
            <Input value={dTitle} onChange={(e) => setDTitle(e.target.value)} required placeholder="例如：智能风控引擎升级" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">目标项目组合</label>
              <Select
                value={dPortfolioId}
                onChange={(e) => {
                  const nextPtf = e.target.value;
                  setDPortfolioId(nextPtf);
                  const currentPrg = programs.find((p) => p.id === dProgramId);
                  if (currentPrg && nextPtf && currentPrg.portfolioId && currentPrg.portfolioId !== nextPtf) {
                    setDProgramId("");
                  }
                }}
              >
                <option value="">暂不指定</option>
                {portfolios.map((ptf) => (
                  <option key={ptf.id} value={ptf.id}>{ptf.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">目标项目群</label>
              <Select
                value={dProgramId}
                onChange={(e) => {
                  const nextPrg = e.target.value;
                  setDProgramId(nextPrg);
                  const found = programs.find((p) => p.id === nextPrg);
                  if (found?.portfolioId) setDPortfolioId(found.portfolioId);
                }}
              >
                <option value="">暂不指定</option>
                {availableDemandPrograms.map((prg) => (
                  <option key={prg.id} value={prg.id}>{prg.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">优先级</label>
              <Select value={dPriority} onChange={(e) => setDPriority(e.target.value as Priority)}>
                {(Object.keys(PRIORITY_LABELS) as Priority[]).map((p) => (
                  <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">预估预算 (¥)</label>
              <Input type="number" min={0} value={dBudget} onChange={(e) => setDBudget(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">预期收益 (¥)</label>
              <Input type="number" min={0} value={dBenefit} onChange={(e) => setDBenefit(e.target.value)} />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/55 p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--foreground)]">发起人自评四维打分（1~5 分，风险越高得分越低）</span>
              <span className="font-semibold tabular-nums text-[var(--secondary-foreground)]">
                加权分 {liveWeightedScore} · ROI {liveRoiPct === null ? "—" : `${liveRoiPct >= 0 ? "+" : ""}${liveRoiPct}%`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                { label: "战略契合 (35%)", val: dStrategic, set: setDStrategic },
                { label: "商业价值 (30%)", val: dValue, set: setDValue },
                { label: "紧迫程度 (20%)", val: dUrgency, set: setDUrgency },
                { label: "实施风险 (15%反向)", val: dRisk, set: setDRisk },
              ].map((s) => (
                <label key={s.label} className="space-y-1">
                  <span className="text-[var(--muted-foreground)]">{s.label}</span>
                  <Select value={String(s.val)} onChange={(e) => s.set(Number(e.target.value))} className="h-8 text-xs">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>{n} 分</option>
                    ))}
                  </Select>
                </label>
              ))}
            </div>
          </div>
          {jobRoles.length > 0 ? (
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/45 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--foreground)]">关键岗位预估人月（可选，160h = 1 人月）</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    const unused = jobRoles.find(
                      (r) => !dRoleEstimates.some((est) => est.jobRoleId === r.id)
                    );
                    setDRoleEstimates((prev) => [
                      ...prev,
                      { jobRoleId: (unused ?? jobRoles[0]).id, personMonths: 1 },
                    ]);
                  }}
                >
                  <Plus className="h-3 w-3" />
                  添加岗位
                </Button>
              </div>
              {dRoleEstimates.length === 0 ? (
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  暂未填写岗位投入预估；补充后评审视图将自动并排对比未来 12 周容量余量
                </p>
              ) : (
                <div className="space-y-2">
                  {dRoleEstimates.map((est, idx) => {
                    const fc = forecastByRoleId.get(est.jobRoleId);
                    const isShort = fc ? est.personMonths > fc.surplusPersonMonths : false;
                    return (
                      <div key={idx} className="flex flex-wrap items-center gap-2 text-xs">
                        <Select
                          value={est.jobRoleId}
                          onChange={(e) =>
                            setDRoleEstimates((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, jobRoleId: e.target.value } : row
                              )
                            )
                          }
                          className="h-8 min-w-[140px] flex-1 text-xs"
                        >
                          {jobRoles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </Select>
                        <Input
                          type="number"
                          min={0.1}
                          step={0.1}
                          value={est.personMonths}
                          onChange={(e) =>
                            setDRoleEstimates((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, personMonths: Number(e.target.value) }
                                  : row
                              )
                            )
                          }
                          className="h-8 w-24 text-xs tabular-nums"
                        />
                        <span className="text-[11px] text-[var(--muted-foreground)]">人月</span>
                        {fc ? (
                          <span
                            className={cn(
                              "rounded-md border px-1.5 py-0.5 text-[10px] font-medium tabular-nums",
                              isShort
                                ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                            )}
                          >
                            12周余 {fc.surplusPersonMonths}
                            {isShort ? " (缺口)" : ""}
                          </span>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                          onClick={() =>
                            setDRoleEstimates((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">商业论证 / 需求说明</label>
            <Textarea value={dBusinessCase} onChange={(e) => setDBusinessCase(e.target.value)} placeholder="简述背景、收益测算与关键里程碑目标" />
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDemandModalOpen(false);
                setEditingDemand(null);
              }}
            >
              取消
            </Button>
            <Button type="submit" variant="outline" disabled={savingDemand}>
              {savingDemand ? "保存中…" : editingDemand ? "保存修改" : "保存草稿"}
            </Button>
            <Button
              type="button"
              disabled={savingDemand || !dTitle.trim()}
              onClick={() => void handleSaveDemand(true)}
            >
              <Send className="h-3.5 w-3.5" />
              {savingDemand ? "提交中…" : editingDemand ? "保存并重新提交" : "保存并提交"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* PMO Review Calibration Dialog */}
      <Dialog
        open={Boolean(calibratingDemand)}
        onClose={() => setCalibratingDemand(null)}
        title={calibratingDemand ? `PMO 评审打分校准（${calibratingDemand.code}）` : "评审打分校准"}
        description="独立校准四维评分（不覆盖发起人原始自评，系统自动采用校准分进行排序与立项决策）"
      >
        {calibratingDemand ? (
          <form onSubmit={handleConfirmCalibration} className="space-y-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/55 px-3 py-2 text-xs text-[var(--muted-foreground)]">
              <div className="font-medium text-[var(--foreground)]">{calibratingDemand.title}</div>
              <div className="mt-1 tabular-nums">
                发起人自评：战略 {calibratingDemand.strategicScore} / 价值 {calibratingDemand.valueScore} / 紧迫 {calibratingDemand.urgencyScore} / 风险 {calibratingDemand.riskScore}
                （加权分 {computeDemandWeightedScore(calibratingDemand)}）
              </div>
            </div>
            {calibratingDemand.roleEstimates && calibratingDemand.roleEstimates.length > 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card-solid)] p-3">
                <div className="mb-2 text-xs font-semibold text-[var(--foreground)]">
                  关键岗位预估需求 vs 未来 12 周容量余量（160h = 1 人月）
                </div>
                <div className="space-y-1.5">
                  {calibratingDemand.roleEstimates.map((est) => {
                    const role = roleById.get(est.jobRoleId);
                    const fc = forecastByRoleId.get(est.jobRoleId);
                    const diff = fc ? Math.round((fc.surplusPersonMonths - est.personMonths) * 10) / 10 : null;
                    const isShort = diff !== null && diff < 0;
                    return (
                      <div
                        key={est.jobRoleId}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums",
                          isShort
                            ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                            : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--foreground)]"
                        )}
                      >
                        <span className="font-medium">
                          {role?.name ?? "岗位"}
                          {fc ? `（${fc.headcount} 人）` : ""}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span>需求 {est.personMonths} 人月</span>
                          {fc ? (
                            <>
                              <span className="text-[var(--muted-foreground)]">
                                12周余量 {fc.surplusPersonMonths} 人月（已锁 {fc.confirmedHours}h · 申请 {fc.proposedHours}h · 占位 {fc.placeholderHours}h）
                              </span>
                              <span
                                className={cn(
                                  "rounded-md border px-1.5 py-0.5 font-semibold",
                                  isShort
                                    ? "border-[var(--status-danger-border)] bg-[var(--card-solid)]/60 text-[var(--status-danger)]"
                                    : "border-[var(--status-success-border)] bg-[var(--card-solid)]/60 text-[var(--status-success)]"
                                )}
                              >
                                {isShort ? `缺口 ${Math.abs(diff!)} 人月` : `盈余 +${diff} 人月`}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <div className="rounded-lg border border-[var(--primary)]/25 bg-[var(--secondary)]/30 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--foreground)]">PMO 评审校准评分</span>
                <span className="font-bold tabular-nums text-[var(--primary)]">
                  校准加权分 {liveCalibratedScore}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {[
                  { label: "战略契合 (35%)", val: cStrategic, set: setCStrategic },
                  { label: "商业价值 (30%)", val: cValue, set: setCValue },
                  { label: "紧迫程度 (20%)", val: cUrgency, set: setCUrgency },
                  { label: "实施风险 (15%反向)", val: cRisk, set: setCRisk },
                ].map((s) => (
                  <label key={s.label} className="space-y-1">
                    <span className="text-[var(--muted-foreground)]">{s.label}</span>
                    <Select value={String(s.val)} onChange={(e) => s.set(Number(e.target.value))} className="h-8 text-xs">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>{n} 分</option>
                      ))}
                    </Select>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">评审意见 / 校准说明</label>
              <Textarea
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="说明调分依据、预算帽评估或资源排期约束"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCalibratingDemand(null)}>
                取消
              </Button>
              <Button type="submit" disabled={savingCalibration}>
                {savingCalibration ? "保存中…" : "保存校准评分"}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      {/* Kill Review Termination Dialog */}
      <Dialog
        open={Boolean(killTarget)}
        onClose={() => setKillTarget(null)}
        title="止损终止项目"
        description={
          killTarget
            ? `确认终止「${killTarget.project.code} ${killTarget.project.name}」？系统将保留历史沉没成本（AC ${fmtWan(killTarget.evm.ac)}），释放剩余预算与未来资源分配。`
            : undefined
        }
      >
        <form onSubmit={handleConfirmKill} className="space-y-4">
          {killTarget?.killReviewReasons?.length ? (
            <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
              触发原因：{killTarget.killReviewReasons.join("；")}
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">止损终止原因（必填，写入审计日志）</label>
            <Textarea
              value={killReason}
              onChange={(e) => setKillReason(e.target.value)}
              required
              placeholder="例如：连续两月 CPI < 0.75 且关键业务假设失效，经委员会决议终止并回收剩余预算。"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setKillTarget(null)}>取消</Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={!killReason.trim() || killing}
            >
              {killing ? "处理中…" : "确认止损终止"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Reject Demand Dialog */}
      <Dialog
        open={Boolean(rejectDemand)}
        onClose={() => setRejectDemand(null)}
        title="驳回立项需求"
        description={rejectDemand ? `请填写驳回「${rejectDemand.code} ${rejectDemand.title}」的评审意见` : undefined}
      >
        <form onSubmit={handleConfirmRejectDemand} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">评审意见（必填）</label>
            <Textarea value={rejectNotes} onChange={(e) => setRejectNotes(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectDemand(null)}>取消</Button>
            <Button type="submit" variant="destructive" disabled={!rejectNotes.trim()}>
              确认驳回
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Convert Demand to Project Dialog */}
      <Dialog
        open={Boolean(convertDemand)}
        onClose={() => setConvertDemand(null)}
        title="一键转立项"
        description={convertDemand ? `将已批准需求 ${convertDemand.code} 转化为正式项目，并自动写入初始预算 ${fmtMoney(convertDemand.estimatedBudget)}` : undefined}
      >
        <form onSubmit={handleConfirmConvert} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">项目编号（留空自动生成）</label>
              <Input value={convCode} onChange={(e) => setConvCode(e.target.value)} placeholder="PRJ-2026-004" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">项目经理（必填）</label>
              <Select value={convOwnerId} onChange={(e) => setConvOwnerId(e.target.value)} required>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}（{m.role}）
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">计划启动日期（必填）</label>
              <Input type="date" value={convStart} onChange={(e) => setConvStart(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">计划结束日期（必填，用于计算 SPI）</label>
              <Input type="date" value={convEnd} min={convStart} onChange={(e) => setConvEnd(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">项目名称</label>
            <Input value={convName} onChange={(e) => setConvName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">初始化 WBS 模板</label>
            <Select value={convTemplate} onChange={(e) => setConvTemplate(e.target.value as ProjectTemplate)}>
              {(Object.keys(TEMPLATE_LABELS) as ProjectTemplate[]).map((t) => (
                <option key={t} value={t}>{TEMPLATE_LABELS[t].label}</option>
              ))}
            </Select>
          </div>
          {convCapWarnings.length > 0 ? (
            <div className="space-y-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
                <span>触发预算帽超限预警，需填写特批理由后二次确认立项</span>
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--status-danger)]/90">
                {convCapWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
              <Textarea
                value={convCapOverrideReason}
                onChange={(e) => setConvCapOverrideReason(e.target.value)}
                placeholder="必填：说明本次超预算帽特批立项的依据（将写入审计日志）"
                required
              />
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConvertDemand(null)}>取消</Button>
            <Button
              type="submit"
              disabled={
                converting ||
                !convEnd ||
                !convOwnerId ||
                (convCapWarnings.length > 0 && !convCapOverrideReason.trim())
              }
            >
              {converting
                ? "立项中…"
                : convCapWarnings.length > 0
                  ? "确认超帽特批立项"
                  : "确认立项并创建项目"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Budget Cap Override Dialog for Demand Approval */}
      <Dialog
        open={Boolean(capApproveTarget)}
        onClose={() => setCapApproveTarget(null)}
        title="超预算帽特批批准"
        description={
          capApproveTarget
            ? `需求 ${capApproveTarget.demand.code}（预算 ${fmtMoney(capApproveTarget.demand.estimatedBudget)}）将超出所属组合/项目群预算帽`
            : undefined
        }
      >
        <form onSubmit={handleConfirmCapApprove} className="space-y-4">
          {capApproveTarget ? (
            <div className="space-y-1.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
                <span>超帽预警明细</span>
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--status-danger)]/90">
                {capApproveTarget.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">特批理由（必填，写入审计日志）</label>
            <Textarea
              value={capApproveReason}
              onChange={(e) => setCapApproveReason(e.target.value)}
              placeholder="例如：经投资委员会决议批准从预备池调剂预算"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCapApproveTarget(null)}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={!capApproveReason.trim() || busyDemandId === capApproveTarget?.demand.id}
            >
              {busyDemandId === capApproveTarget?.demand.id ? "批准中…" : "确认特批批准"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Portfolio Dialog */}
      <Dialog open={ptfModalOpen} onClose={() => setPtfModalOpen(false)} title={editingPtf ? "编辑项目组合" : "新建项目组合"}>
        <form onSubmit={handleSavePtf} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">组合编号</label>
              <Input value={ptfCode} disabled={Boolean(editingPtf)} onChange={(e) => setPtfCode(e.target.value)} required placeholder="PTF-2026-NEW" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">财年</label>
              <Input type="number" min={2020} max={2100} value={ptfYear} onChange={(e) => setPtfYear(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">组合名称</label>
            <Input value={ptfName} onChange={(e) => setPtfName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">战略主题</label>
              <Input value={ptfTheme} onChange={(e) => setPtfTheme(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">预算上限 (¥)</label>
              <Input type="number" min={0} value={ptfCap} onChange={(e) => setPtfCap(e.target.value)} required />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">状态</label>
              <Select value={ptfStatus} onChange={(e) => setPtfStatus(e.target.value as PortfolioStatus)}>
                {(Object.keys(PORTFOLIO_STATUS_LABELS) as PortfolioStatus[]).map((s) => (
                  <option key={s} value={s}>{PORTFOLIO_STATUS_LABELS[s]}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">人工健康灯</label>
              <Select value={ptfRag} onChange={(e) => setPtfRag(e.target.value as RagStatus)}>
                {(Object.keys(RAG_LABELS) as RagStatus[]).map((r) => (
                  <option key={r} value={r}>{RAG_LABELS[r]}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">负责人</label>
              <Select value={ptfOwnerId} onChange={(e) => setPtfOwnerId(e.target.value)}>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>{m.user.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">人工覆盖健康灯说明（选填）</label>
            <Input
              value={ptfRagOverrideReason}
              onChange={(e) => setPtfRagOverrideReason(e.target.value)}
              placeholder="留空则按子项目最差灯号与综合 CPI/SPI 自动派生"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">描述</label>
            <Textarea value={ptfDesc} onChange={(e) => setPtfDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPtfModalOpen(false)}>取消</Button>
            <Button type="submit" disabled={savingPtf}>{savingPtf ? "保存中…" : "保存"}</Button>
          </div>
        </form>
      </Dialog>

      {/* Program Dialog */}
      <Dialog open={prgModalOpen} onClose={() => setPrgModalOpen(false)} title={editingPrg ? "编辑项目群" : "新建项目群"}>
        <form onSubmit={handleSavePrg} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">项目群编号</label>
              <Input value={prgCode} disabled={Boolean(editingPrg)} onChange={(e) => setPrgCode(e.target.value)} required placeholder="PRG-2026-NEW" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">所属组合</label>
              <Select value={prgPortfolioId} onChange={(e) => setPrgPortfolioId(e.target.value)}>
                <option value="">暂不绑定</option>
                {portfolios.map((ptf) => (
                  <option key={ptf.id} value={ptf.id}>{ptf.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">项目群名称</label>
            <Input value={prgName} onChange={(e) => setPrgName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">预算上限 (¥)</label>
              <Input type="number" min={0} value={prgCap} onChange={(e) => setPrgCap(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">状态</label>
              <Select value={prgStatus} onChange={(e) => setPrgStatus(e.target.value as PortfolioStatus)}>
                {(Object.keys(PORTFOLIO_STATUS_LABELS) as PortfolioStatus[]).map((s) => (
                  <option key={s} value={s}>{PORTFOLIO_STATUS_LABELS[s]}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">人工健康灯</label>
              <Select value={prgRag} onChange={(e) => setPrgRag(e.target.value as RagStatus)}>
                {(Object.keys(RAG_LABELS) as RagStatus[]).map((r) => (
                  <option key={r} value={r}>{RAG_LABELS[r]}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">人工覆盖健康灯说明（选填）</label>
            <Input
              value={prgRagOverrideReason}
              onChange={(e) => setPrgRagOverrideReason(e.target.value)}
              placeholder="留空则按子项目最差灯号与综合 CPI/SPI 自动派生"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">群经理</label>
            <Select value={prgManagerId} onChange={(e) => setPrgManagerId(e.target.value)}>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>{m.user.name}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">描述</label>
            <Textarea value={prgDesc} onChange={(e) => setPrgDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPrgModalOpen(false)}>取消</Button>
            <Button type="submit" disabled={savingPrg}>{savingPrg ? "保存中…" : "保存"}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
