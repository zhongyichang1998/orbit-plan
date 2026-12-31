import type {
  DemandRequestDTO,
  ExecutiveSummaryDTO,
  ProjectDTO,
  ProjectFinancialSummaryDTO,
  RaidItemDTO,
  WbsTaskDTO,
  WorkspaceRole,
} from "@/types/domain";
import type { DashboardPerspective } from "@/lib/dashboard-role";

export interface DashboardViewProps {
  workspaceName: string;
  workspaceRole: WorkspaceRole;
  canManagePortfolio: boolean;
  projects: ProjectDTO[];
  activeProjectCount: number;
  allTasksCount: number;
  avgProgress: number;
  upcomingMilestones: WbsTaskDTO[];
  myTasks: WbsTaskDTO[];
  highRaidItems: RaidItemDTO[];
  pendingTimesheetCount: number;
  canApproveTimesheet: boolean;
  avgUtilizationPct: number;
  overloadedResourceCount: number;
  myProjectIds: string[];
  pendingDemands: DemandRequestDTO[];
  pendingDemandBudgetTotal: number;
  pendingChanges: RaidItemDTO[];
  pendingChangeCount: number;
  summary: ExecutiveSummaryDTO;
  projectFinancials: ProjectFinancialSummaryDTO[];
}

export const DASHBOARD_PERSPECTIVE_META: Record<
  DashboardPerspective,
  { label: string; tagline: string }
> = {
  investor: {
    label: "投资决策台",
    tagline: "投不投 · 投多少 · 是否接着投 —— 为经营决策层收敛的三件事",
  },
  pmo: {
    label: "PMO 治理中枢",
    tagline: "待审需求、待批变更、待审工时与跨项目风险的一站式治理收件箱",
  },
  pm: {
    label: "PM 交付视角",
    tagline: "聚焦本人负责或参与项目的交付进度、里程碑、待批工时与高优风险",
  },
  member: {
    label: "成员工作台",
    tagline: "我的任务、本周工时入口与参与项目",
  },
};

export function formatMoney(amount: number): string {
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

export function formatWan(amount: number): string {
  if (Math.abs(amount) >= 10000) return `¥${(amount / 10000).toFixed(1)}万`;
  return formatMoney(amount);
}

export function ratioToneClass(val: number): string {
  if (val < 0.85) return "text-[var(--status-danger)]";
  if (val < 0.95) return "text-[var(--status-warning)]";
  return "text-[var(--status-success)]";
}
