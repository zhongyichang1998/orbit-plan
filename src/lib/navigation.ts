import {
  CalendarDays, CheckSquare, Clock, FolderKanban, Gauge, Inbox, LayoutDashboard,
  PieChart, Settings, ShieldCheck, Sun, Users, type LucideIcon,
} from "lucide-react";
import type { WorkspacePermissionSet, WorkspaceRole, WorkspaceType } from "@/types/domain";

export interface NavBadges { pendingDemands?: number; pendingChanges?: number; pendingTimesheets?: number; }
export interface NavItem {
  key: string; label: string; labelKey?: string; href: string; icon: LucideIcon;
  keywords: string; badgeCount?: number;
}
export interface NavGroup { groupLabel: string; groupLabelKey?: string; items: NavItem[]; }
export type RoleIdentityKey = "personal" | "investor" | "pmo" | "pm" | "member" | "viewer";
export interface RoleIdentityMeta { key: RoleIdentityKey; label: string; tagline: string; }
export interface BuildNavigationInput {
  workspaceType: WorkspaceType; role: WorkspaceRole;
  permissions?: Partial<WorkspacePermissionSet>; navBadges?: NavBadges;
}

const PERSONAL_ITEMS: NavItem[] = [
  { key: "myDay", label: "今日待办", labelKey: "myDay", href: "/my-day", icon: Sun, keywords: "todo my day task 今日待办" },
  { key: "inbox", label: "收件箱与待办", labelKey: "inbox", href: "/inbox", icon: Inbox, keywords: "inbox list 收件箱 待办" },
  { key: "schedule", label: "周日程", labelKey: "schedule", href: "/schedule", icon: CalendarDays, keywords: "calendar week 周日程" },
  { key: "personalProjects", label: "个人项目", labelKey: "personalProjects", href: "/projects", icon: FolderKanban, keywords: "project wbs 个人项目" },
  { key: "dataAndNotices", label: "数据与通知", labelKey: "dataAndNotices", href: "/governance", icon: ShieldCheck, keywords: "export notice 数据 通知" },
  { key: "workspaceSettings", label: "空间设置", labelKey: "workspaceSettings", href: "/settings", icon: Settings, keywords: "setting workspace 空间设置" },
];

const IDENTITY_BY_ROLE: Record<WorkspaceRole, RoleIdentityMeta> = {
  OWNER: { key: "investor", label: "投资决策视角", tagline: "投不投 · 投多少 · 是否接着投" },
  ADMIN: { key: "investor", label: "投资决策视角", tagline: "投不投 · 投多少 · 是否接着投" },
  PMO: { key: "pmo", label: "PMO 治理中枢", tagline: "需求 / 变更 / 工时 / 资源治理" },
  PROJECT_MANAGER: { key: "pm", label: "项目交付视角", tagline: "聚焦本人负责项目的交付结果" },
  MEMBER: { key: "member", label: "成员执行视角", tagline: "我的任务与本周工时" },
  VIEWER: { key: "viewer", label: "只读访客", tagline: "只读查看参与项目与资源日历" },
};

export function resolveRoleIdentity(workspaceType: WorkspaceType, role: WorkspaceRole): RoleIdentityMeta {
  if (workspaceType === "PERSONAL") return { key: "personal", label: "个人专注空间", tagline: "今日待办与周日程" };
  return IDENTITY_BY_ROLE[role] ?? IDENTITY_BY_ROLE.MEMBER;
}

function countBadge(value: number | undefined, allowed: boolean): number | undefined {
  return allowed && typeof value === "number" && value > 0 ? value : undefined;
}

function nav(
  key: string, label: string, href: string, icon: LucideIcon, keywords: string,
  opts: { labelKey?: string; badge?: number } = {}
): NavItem {
  return {
    key, label, href, icon, keywords,
    ...(opts.labelKey ? { labelKey: opts.labelKey } : {}),
    ...(opts.badge ? { badgeCount: opts.badge } : {}),
  };
}

function ownerGroups(d?: number, c?: number, t?: number): NavGroup[] {
  return [
    { groupLabel: "投资决策", items: [
      nav("dashboard", "投资决策台", "/dashboard", LayoutDashboard, "home kpi overview 投资决策台"),
      nav("portfolios", "投资组合与立项", "/portfolios", PieChart, "portfolio program evm demand 投资组合 立项", { badge: d }),
    ] },
    { groupLabel: "治理与风控", items: [
      nav("projects", "项目总览", "/projects", FolderKanban, "project wbs kanban gantt 项目总览", { badge: c }),
      nav("resources", "资源负载", "/resources", Gauge, "resource capacity heatmap 资源 负载"),
      nav("governance", "治理与审计", "/governance", ShieldCheck, "audit webhook export csv excel 治理 审计", { labelKey: "governance" }),
    ] },
    { groupLabel: "审批与配置", items: [
      nav("timesheets", "工时审批", "/timesheets", Clock, "timesheet hours approval 工时审批", { badge: t }),
      nav("members", "成员与权限", "/settings/members", Users, "member rbac role 成员 权限", { labelKey: "members" }),
      nav("workspaceSettings", "空间设置", "/settings", Settings, "setting workspace 空间设置", { labelKey: "workspaceSettings" }),
      nav("myTasks", "我的任务", "/my-tasks", CheckSquare, "task assigned 我的任务", { labelKey: "myTasks" }),
    ] },
  ];
}

function pmoGroups(d?: number, c?: number, t?: number): NavGroup[] {
  return [
    { groupLabel: "PMO 治理中枢", items: [
      nav("dashboard", "PMO 治理台", "/dashboard", LayoutDashboard, "home kpi overview PMO 治理台"),
      nav("portfolios", "项目组合与立项", "/portfolios", PieChart, "portfolio program evm demand 项目组合 立项", { badge: d }),
      nav("resources", "资源负载与冲突", "/resources", Gauge, "resource capacity heatmap 资源 负载 冲突"),
      nav("governance", "治理与审计", "/governance", ShieldCheck, "audit webhook export csv excel 治理 审计", { labelKey: "governance" }),
    ] },
    { groupLabel: "监控与审批", items: [
      nav("projects", "项目全局", "/projects", FolderKanban, "project wbs kanban gantt 项目全局", { badge: c }),
      nav("timesheets", "工时审批", "/timesheets", Clock, "timesheet hours approval 工时审批", { badge: t }),
    ] },
    { groupLabel: "个人与配置", items: [
      nav("myTasks", "我的任务", "/my-tasks", CheckSquare, "task assigned 我的任务", { labelKey: "myTasks" }),
      nav("members", "成员与权限", "/settings/members", Users, "member rbac role 成员 权限", { labelKey: "members" }),
      nav("workspaceSettings", "空间设置", "/settings", Settings, "setting workspace 空间设置", { labelKey: "workspaceSettings" }),
    ] },
  ];
}

function pmGroups(t?: number): NavGroup[] {
  return [
    { groupLabel: "项目交付", items: [
      nav("dashboard", "PM 工作台", "/dashboard", LayoutDashboard, "home kpi overview PM 工作台"),
      nav("projects", "项目管理", "/projects", FolderKanban, "project wbs kanban gantt 项目管理"),
      nav("timesheets", "工时填报与审批", "/timesheets", Clock, "timesheet hours approval 工时填报 审批", { badge: t }),
      nav("myTasks", "我的任务", "/my-tasks", CheckSquare, "task assigned 我的任务", { labelKey: "myTasks" }),
    ] },
    { groupLabel: "协同与参考", items: [
      nav("resources", "资源负载", "/resources", Gauge, "resource capacity heatmap 资源 负载"),
      nav("portfolios", "项目组合", "/portfolios", PieChart, "portfolio program evm demand 项目组合"),
      nav("governance", "数据导出", "/governance", ShieldCheck, "audit webhook export csv excel 数据导出"),
      nav("workspaceSettings", "账号与设置", "/settings", Settings, "setting workspace 账号 设置"),
    ] },
  ];
}

function memberGroups(): NavGroup[] {
  return [
    { groupLabel: "我的工作", items: [
      nav("dashboard", "工作台", "/dashboard", LayoutDashboard, "home kpi overview 工作台"),
      nav("myTasks", "我的任务", "/my-tasks", CheckSquare, "task assigned 我的任务", { labelKey: "myTasks" }),
      nav("timesheets", "工时填报", "/timesheets", Clock, "timesheet hours 工时填报"),
      nav("projects", "参与项目", "/projects", FolderKanban, "project wbs 参与项目"),
    ] },
    { groupLabel: "团队与账号", items: [
      nav("resources", "资源日历", "/resources", Gauge, "resource capacity heatmap 资源日历"),
      nav("workspaceSettings", "账号与设置", "/settings", Settings, "setting workspace 账号 设置"),
    ] },
  ];
}

export function buildNavigation(input: BuildNavigationInput): NavGroup[] {
  if (input.workspaceType === "PERSONAL") {
    return [{ groupLabel: "专注与日程", groupLabelKey: "navGroupPersonal", items: PERSONAL_ITEMS }];
  }
  const badges = input.navBadges ?? {};
  const demandBadge = countBadge(badges.pendingDemands, input.permissions?.canManagePortfolio !== false);
  const changeBadge = countBadge(badges.pendingChanges, input.permissions?.canManagePortfolio !== false);
  const timesheetBadge = countBadge(badges.pendingTimesheets, input.permissions?.canApproveTimesheet !== false);
  switch (input.role) {
    case "OWNER":
    case "ADMIN":
      return ownerGroups(demandBadge, changeBadge, timesheetBadge);
    case "PMO":
      return pmoGroups(demandBadge, changeBadge, timesheetBadge);
    case "PROJECT_MANAGER":
      return pmGroups(timesheetBadge);
    case "MEMBER":
    case "VIEWER":
    default:
      return memberGroups();
  }
}

export function flattenNavGroups(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((group) => group.items);
}
