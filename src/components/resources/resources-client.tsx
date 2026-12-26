"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import {
  buildWeekBuckets,
  computeCapacityHeatmap,
  detectAllocationConflicts,
  type CapacityOverlayTaskInput,
  type CapacityOverlayTimesheetInput,
} from "@/lib/resource-capacity";
import { formatUtcDateKey } from "@/lib/timesheet";
import {
  ALLOCATION_STATUS_LABELS,
  ALLOCATION_STATUS_STYLES,
  getInitials,
  type AllocationStatus,
  type CapacityCellDTO,
  type DepartmentDTO,
  type JobRoleDTO,
  type ResourceAllocationDTO,
  type ResourceHeatmapRowDTO,
  type ResourceProfileDTO,
  type UserTimeOffDTO,
  type UtilizationLevel,
  type WorkspaceHolidayDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AnimatedTabs } from "@/components/ui/animated-tabs";

type ResourceTab = "heatmap" | "profiles" | "org" | "calendar";
type HeatmapLayer = "combined" | "allocation" | "task" | "actual";

interface ProjectOption {
  id: string;
  code: string;
  name: string;
  status: string;
}

interface ResourcesClientProps {
  initialProfiles: ResourceProfileDTO[];
  initialDepartments: DepartmentDTO[];
  initialJobRoles: JobRoleDTO[];
  initialAllocations: ResourceAllocationDTO[];
  initialHolidays?: WorkspaceHolidayDTO[];
  initialTimeOffs?: UserTimeOffDTO[];
  wbsTaskOverlays?: CapacityOverlayTaskInput[];
  timesheetOverlays?: CapacityOverlayTimesheetInput[];
  projects: ProjectOption[];
  initialWeekAnchor: string;
  currentUserId?: string;
  canEditTask?: boolean;
  canManage: boolean;
  canAllocate: boolean;
}

const MS_PER_DAY = 86400000;

const UTIL_CELL_STYLES: Record<UtilizationLevel, string> = {
  EMPTY: "bg-slate-50/70 text-slate-400 border-slate-200/60 hover:bg-slate-100/80",
  UNDER: "bg-sky-50/80 text-sky-800 border-sky-200/80 hover:bg-sky-100/70",
  OPTIMAL: "bg-emerald-50/90 text-emerald-800 border-emerald-200/80 hover:bg-emerald-100/80",
  OVERLOADED: "bg-rose-50 text-rose-800 border-rose-300 font-semibold hover:bg-rose-100/80",
};

function addDaysKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map((v) => Number.parseInt(v, 10));
  const next = new Date(Date.UTC(y, m - 1, d) + days * MS_PER_DAY);
  return formatUtcDateKey(next);
}

export function ResourcesClient({
  initialProfiles,
  initialDepartments,
  initialJobRoles,
  initialAllocations,
  initialHolidays = [],
  initialTimeOffs = [],
  wbsTaskOverlays = [],
  timesheetOverlays = [],
  projects,
  initialWeekAnchor,
  currentUserId = "",
  canEditTask = true,
  canManage,
  canAllocate,
}: ResourcesClientProps) {
  const [activeTab, setActiveTab] = React.useState<ResourceTab>("heatmap");
  const [heatmapLayer, setHeatmapLayer] = React.useState<HeatmapLayer>("combined");
  const [profiles, setProfiles] = React.useState<ResourceProfileDTO[]>(initialProfiles);
  const [departments, setDepartments] = React.useState<DepartmentDTO[]>(initialDepartments);
  const [jobRoles, setJobRoles] = React.useState<JobRoleDTO[]>(initialJobRoles);
  const [allocations, setAllocations] =
    React.useState<ResourceAllocationDTO[]>(initialAllocations);
  const [holidays, setHolidays] = React.useState<WorkspaceHolidayDTO[]>(initialHolidays);
  const [timeOffs, setTimeOffs] = React.useState<UserTimeOffDTO[]>(initialTimeOffs);

  // Calendar form state
  const [hDate, setHDate] = React.useState(initialWeekAnchor);
  const [hName, setHName] = React.useState("");
  const [hIsWorkday, setHIsWorkday] = React.useState(false);
  const [savingHoliday, setSavingHoliday] = React.useState(false);

  const [ptoUserId, setPtoUserId] = React.useState(currentUserId || initialProfiles[0]?.userId || "");
  const [ptoStart, setPtoStart] = React.useState(initialWeekAnchor);
  const [ptoEnd, setPtoEnd] = React.useState(initialWeekAnchor);
  const [ptoReason, setPtoReason] = React.useState("");
  const [savingPto, setSavingPto] = React.useState(false);

  const [weekAnchor, setWeekAnchor] = React.useState(initialWeekAnchor);
  const [deptFilter, setDeptFilter] = React.useState<string>("ALL");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Selected heatmap cell drawer
  const [selectedCell, setSelectedCell] = React.useState<{
    row: ResourceHeatmapRowDTO;
    cell: CapacityCellDTO;
  } | null>(null);

  // Allocation create modal
  const [allocModalOpen, setAllocModalOpen] = React.useState(false);
  const [allocMode, setAllocMode] = React.useState<"MEMBER" | "ROLE">("MEMBER");
  const [allocProjectId, setAllocProjectId] = React.useState(projects[0]?.id ?? "");
  const [allocUserId, setAllocUserId] = React.useState(initialProfiles[0]?.userId ?? "");
  const [allocJobRoleId, setAllocJobRoleId] = React.useState(initialJobRoles[0]?.id ?? "");
  const [allocStatus, setAllocStatus] = React.useState<AllocationStatus>(
    canManage ? "CONFIRMED" : "PROPOSED"
  );
  const [allocStart, setAllocStart] = React.useState(initialWeekAnchor);
  const [allocEnd, setAllocEnd] = React.useState(addDaysKey(initialWeekAnchor, 27));
  const [allocHours, setAllocHours] = React.useState("20");
  const [allocRoleLabel, setAllocRoleLabel] = React.useState("");
  const [allocNotes, setAllocNotes] = React.useState("");
  const [savingAlloc, setSavingAlloc] = React.useState(false);
  const [queueAssigneeMap, setQueueAssigneeMap] = React.useState<Record<string, string>>({});
  const [busyAllocId, setBusyAllocId] = React.useState<string | null>(null);

  // Profile edit drawer
  const [editingProfile, setEditingProfile] = React.useState<ResourceProfileDTO | null>(null);
  const [profDeptId, setProfDeptId] = React.useState("");
  const [profRoleId, setProfRoleId] = React.useState("");
  const [profTitle, setProfTitle] = React.useState("");
  const [profCapacity, setProfCapacity] = React.useState("40");
  const [profRateOverride, setProfRateOverride] = React.useState("");
  const [profSkills, setProfSkills] = React.useState("");
  const [profActive, setProfActive] = React.useState(true);
  const [savingProfile, setSavingProfile] = React.useState(false);

  // Department dialog
  const [deptDialogOpen, setDeptDialogOpen] = React.useState(false);
  const [editingDept, setEditingDept] = React.useState<DepartmentDTO | null>(null);
  const [deptName, setDeptName] = React.useState("");
  const [deptCode, setDeptCode] = React.useState("");
  const [deptDesc, setDeptDesc] = React.useState("");
  const [savingDept, setSavingDept] = React.useState(false);

  // Role dialog
  const [roleDialogOpen, setRoleDialogOpen] = React.useState(false);
  const [editingRole, setEditingRole] = React.useState<JobRoleDTO | null>(null);
  const [roleName, setRoleName] = React.useState("");
  const [roleRate, setRoleRate] = React.useState("350");
  const [roleDesc, setRoleDesc] = React.useState("");
  const [savingRole, setSavingRole] = React.useState(false);

  const showNotice = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
  };

  const filteredProfiles = React.useMemo(() => {
    if (deptFilter === "ALL") return profiles;
    if (deptFilter === "UNASSIGNED") return profiles.filter((p) => !p.departmentId);
    return profiles.filter((p) => p.departmentId === deptFilter);
  }, [profiles, deptFilter]);

  const weeks = React.useMemo(() => buildWeekBuckets(weekAnchor, 6), [weekAnchor]);
  const heatmap = React.useMemo(
    () =>
      computeCapacityHeatmap(filteredProfiles, allocations, weeks, {
        wbsTasks: wbsTaskOverlays,
        timesheetEntries: timesheetOverlays,
        holidays,
        timeOffs,
      }),
    [filteredProfiles, allocations, weeks, wbsTaskOverlays, timesheetOverlays, holidays, timeOffs]
  );

  // Keep selected cell drawer synced when allocations update
  const activeDrawerData = React.useMemo(() => {
    if (!selectedCell) return null;
    const row = heatmap.rows.find((r) => r.userId === selectedCell.row.userId);
    if (!row) return null;
    const cell = row.cells.find((c) => c.weekStart === selectedCell.cell.weekStart);
    if (!cell) return null;
    return { row, cell };
  }, [selectedCell, heatmap]);

  const pendingQueue = React.useMemo(
    () => allocations.filter((a) => a.status === "PROPOSED" || !a.userId),
    [allocations]
  );

  const liveAllocConflict = React.useMemo(() => {
    if (!allocModalOpen || allocMode !== "MEMBER" || !allocUserId || !allocStart || !allocEnd) {
      return null;
    }
    const profile = profiles.find((p) => p.userId === allocUserId);
    const project = projects.find((p) => p.id === allocProjectId);
    const hrs = Number(allocHours);
    if (!profile || !project || !Number.isFinite(hrs) || hrs <= 0) return null;
    return detectAllocationConflicts(
      profile,
      allocations,
      {
        projectId: project.id,
        projectCode: project.code,
        projectName: project.name,
        startDate: allocStart,
        endDate: allocEnd,
        allocatedHoursPerWeek: hrs,
      },
      { holidays, timeOffs }
    );
  }, [allocModalOpen, allocMode, allocUserId, allocProjectId, allocStart, allocEnd, allocHours, profiles, projects, allocations, holidays, timeOffs]);

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hDate || !hName.trim()) return;
    setSavingHoliday(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/workspaces/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: hDate, name: hName.trim(), isWorkday: hIsWorkday }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("err", data.error ?? "保存节假日失败");
        return;
      }
      const saved = data.holiday as WorkspaceHolidayDTO;
      setHolidays((prev) =>
        [...prev.filter((h) => h.id !== saved.id && h.date.slice(0, 10) !== saved.date.slice(0, 10)), saved].sort(
          (a, b) => a.date.localeCompare(b.date)
        )
      );
      setHName("");
      showNotice("ok", `已保存企业工作日历记录：${saved.date.slice(0, 10)} ${saved.name}`);
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleDeleteHoliday = async (holidayId: string) => {
    const res = await fetch(`/api/v1/workspaces/holidays/${holidayId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showNotice("err", data.error ?? "删除节假日失败");
      return;
    }
    setHolidays((prev) => prev.filter((h) => h.id !== holidayId));
    showNotice("ok", "已移除该工作日历记录，热力图产能已重算");
  };

  const handleAddTimeOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ptoStart || !ptoEnd) return;
    setSavingPto(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/resources/time-off", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: canManage ? ptoUserId : currentUserId || ptoUserId,
          startDate: ptoStart,
          endDate: ptoEnd,
          reason: ptoReason.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("err", data.error ?? "登记休假失败");
        return;
      }
      const saved = data.timeOff as UserTimeOffDTO;
      setTimeOffs((prev) => [...prev, saved].sort((a, b) => a.startDate.localeCompare(b.startDate)));
      setPtoReason("");
      showNotice("ok", `已登记休假：${saved.user?.name ?? ""} ${saved.startDate.slice(0, 10)} ~ ${saved.endDate.slice(0, 10)}`);
    } finally {
      setSavingPto(false);
    }
  };

  const handleDeleteTimeOff = async (timeOffId: string) => {
    const res = await fetch(`/api/v1/resources/time-off/${timeOffId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showNotice("err", data.error ?? "删除休假记录失败");
      return;
    }
    setTimeOffs((prev) => prev.filter((t) => t.id !== timeOffId));
    showNotice("ok", "已移除该休假记录，热力图产能已重算");
  };

  const formatConflictNotice = (conflicts: { hasConflict?: boolean; weeks?: Array<{ weekStart: string; utilizationPct: number }> } | null | undefined) => {
    if (!conflicts?.hasConflict || !conflicts.weeks?.length) return "";
    const peak = Math.max(...conflicts.weeks.map((w) => w.utilizationPct));
    return `（⚠ 触发 ${conflicts.weeks.length} 周超载冲突，峰值 ${peak}%，已通知 PMO/成员）`;
  };

  const openAllocModal = (userId?: string, startKey?: string) => {
    setAllocMode("MEMBER");
    setAllocProjectId(projects[0]?.id ?? "");
    setAllocUserId(userId ?? profiles[0]?.userId ?? "");
    setAllocJobRoleId(jobRoles[0]?.id ?? "");
    setAllocStatus(canManage ? "CONFIRMED" : "PROPOSED");
    const baseStart = startKey ?? weekAnchor;
    setAllocStart(baseStart);
    setAllocEnd(addDaysKey(baseStart, 27));
    setAllocHours("20");
    setAllocRoleLabel("");
    setAllocNotes("");
    setAllocModalOpen(true);
  };

  const handleSaveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAlloc(true);
    setFeedback(null);
    try {
      const payload =
        allocMode === "ROLE"
          ? {
              projectId: allocProjectId,
              userId: null,
              jobRoleId: allocJobRoleId,
              status: "PROPOSED" as AllocationStatus,
              startDate: allocStart,
              endDate: allocEnd,
              allocatedHoursPerWeek: Number(allocHours),
              roleLabel: allocRoleLabel || null,
              notes: allocNotes || null,
            }
          : {
              projectId: allocProjectId,
              userId: allocUserId,
              jobRoleId: profiles.find((p) => p.userId === allocUserId)?.jobRoleId ?? null,
              status: canManage ? allocStatus : ("PROPOSED" as AllocationStatus),
              startDate: allocStart,
              endDate: allocEnd,
              allocatedHoursPerWeek: Number(allocHours),
              roleLabel: allocRoleLabel || null,
              notes: allocNotes || null,
            };

      const res = await fetch("/api/v1/resources/allocations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("err", data.error ?? "新增资源分配失败");
        return;
      }
      setAllocations((prev) => [...prev, data.allocation as ResourceAllocationDTO]);
      setAllocModalOpen(false);
      const warn = formatConflictNotice(data.conflicts);
      showNotice(
        data.conflicts?.hasConflict ? "err" : "ok",
        `已新增${allocMode === "ROLE" ? "通用岗位占位" : "项目资源分配"}，负载热力图已实时重算${warn}`
      );
    } catch {
      showNotice("err", "网络异常，请稍后重试");
    } finally {
      setSavingAlloc(false);
    }
  };

  const handleAdjustAllocationHours = async (allocationId: string, nextHours: number) => {
    if (!Number.isFinite(nextHours) || nextHours <= 0 || nextHours > 100) {
      showNotice("err", "每周投入工时需在 0~100 小时之间");
      return;
    }
    const res = await fetch(`/api/v1/resources/allocations/${allocationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allocatedHoursPerWeek: nextHours }),
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice("err", data.error ?? "调整分配工时失败");
      return;
    }
    setAllocations((prev) =>
      prev.map((a) => (a.id === allocationId ? (data.allocation as ResourceAllocationDTO) : a))
    );
    const warn = formatConflictNotice(data.conflicts);
    showNotice(
      data.conflicts?.hasConflict ? "err" : "ok",
      `已更新资源周投入工时${warn}`
    );
  };

  const handleUpdateNegotiation = async (
    alloc: ResourceAllocationDTO,
    patch: { userId?: string | null; status?: AllocationStatus }
  ) => {
    setBusyAllocId(alloc.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/resources/allocations/${alloc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("err", data.error ?? "更新资源状态失败");
        return;
      }
      setAllocations((prev) =>
        prev.map((a) => (a.id === alloc.id ? (data.allocation as ResourceAllocationDTO) : a))
      );
      const warn = formatConflictNotice(data.conflicts);
      showNotice(
        data.conflicts?.hasConflict ? "err" : "ok",
        patch.status === "CONFIRMED"
          ? `已确认锁定资源分配${warn}`
          : `已指派成员${warn}`
      );
    } finally {
      setBusyAllocId(null);
    }
  };

  const handleDeleteAllocation = async (allocationId: string) => {
    const res = await fetch(`/api/v1/resources/allocations/${allocationId}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice("err", data.error ?? "删除分配失败");
      return;
    }
    setAllocations((prev) => prev.filter((a) => a.id !== allocationId));
    showNotice("ok", "已移除该资源分配记录");
  };

  const openProfileDrawer = (profile: ResourceProfileDTO) => {
    setEditingProfile(profile);
    setProfDeptId(profile.departmentId ?? "");
    setProfRoleId(profile.jobRoleId ?? "");
    setProfTitle(profile.title ?? "");
    setProfCapacity(String(profile.weeklyCapacityHours));
    setProfRateOverride(
      profile.hourlyRateOverride !== null ? String(profile.hourlyRateOverride) : ""
    );
    setProfSkills(profile.skills.join(", "));
    setProfActive(profile.active);
  };

  const refreshOrgLists = async () => {
    const res = await fetch("/api/v1/resources/profiles");
    if (!res.ok) return;
    const data = await res.json();
    setProfiles(data.profiles as ResourceProfileDTO[]);
    setDepartments(data.departments as DepartmentDTO[]);
    setJobRoles(data.jobRoles as JobRoleDTO[]);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    setSavingProfile(true);
    setFeedback(null);
    try {
      const skills = profSkills
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/v1/resources/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: editingProfile.userId,
          departmentId: profDeptId || null,
          jobRoleId: profRoleId || null,
          title: profTitle || null,
          weeklyCapacityHours: Number(profCapacity),
          hourlyRateOverride: profRateOverride.trim() === "" ? null : Number(profRateOverride),
          skills,
          active: profActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("err", data.error ?? "保存资源档案失败");
        return;
      }
      await refreshOrgLists();
      setEditingProfile(null);
      showNotice("ok", `已更新「${editingProfile.user.name}」的资源档案`);
    } catch {
      showNotice("err", "网络异常，请重试");
    } finally {
      setSavingProfile(false);
    }
  };

  const openDeptDialog = (dept?: DepartmentDTO) => {
    setEditingDept(dept ?? null);
    setDeptName(dept?.name ?? "");
    setDeptCode(dept?.code ?? "");
    setDeptDesc(dept?.description ?? "");
    setDeptDialogOpen(true);
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDept(true);
    setFeedback(null);
    try {
      const url = editingDept
        ? `/api/v1/resources/departments/${editingDept.id}`
        : "/api/v1/resources/departments";
      const res = await fetch(url, {
        method: editingDept ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: deptName,
          code: deptCode || null,
          description: deptDesc || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("err", data.error ?? "保存部门失败");
        return;
      }
      await refreshOrgLists();
      setDeptDialogOpen(false);
      showNotice("ok", editingDept ? "部门信息已更新" : "已新增部门");
    } catch {
      showNotice("err", "网络异常，请重试");
    } finally {
      setSavingDept(false);
    }
  };

  const handleDeleteDept = async (dept: DepartmentDTO) => {
    if (!window.confirm(`确定删除部门「${dept.name}」吗？归属成员将保留但变为未分配部门。`)) return;
    const res = await fetch(`/api/v1/resources/departments/${dept.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      showNotice("err", data.error ?? "删除部门失败");
      return;
    }
    await refreshOrgLists();
    showNotice("ok", "部门已删除");
  };

  const openRoleDialog = (role?: JobRoleDTO) => {
    setEditingRole(role ?? null);
    setRoleName(role?.name ?? "");
    setRoleRate(role ? String(role.hourlyRate) : "350");
    setRoleDesc(role?.description ?? "");
    setRoleDialogOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRole(true);
    setFeedback(null);
    try {
      const url = editingRole
        ? `/api/v1/resources/roles/${editingRole.id}`
        : "/api/v1/resources/roles";
      const res = await fetch(url, {
        method: editingRole ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: roleName,
          hourlyRate: Number(roleRate),
          currency: "CNY",
          description: roleDesc || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("err", data.error ?? "保存岗位费率失败");
        return;
      }
      await refreshOrgLists();
      setRoleDialogOpen(false);
      showNotice("ok", editingRole ? "岗位费率已更新" : "已新增岗位费率");
    } catch {
      showNotice("err", "网络异常，请重试");
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (role: JobRoleDTO) => {
    if (!window.confirm(`确定删除岗位「${role.name}」吗？相关成员将清除岗位关联。`)) return;
    const res = await fetch(`/api/v1/resources/roles/${role.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      showNotice("err", data.error ?? "删除岗位失败");
      return;
    }
    await refreshOrgLists();
    showNotice("ok", "岗位已删除");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">
            资源池与产能负载
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            统一管理企业部门、岗位标准费率、成员产能档案与跨项目 6 周负载热力图
          </p>
        </div>
        {canAllocate && projects.length > 0 ? (
          <Button onClick={() => openAllocModal()}>
            <Plus className="h-4 w-4" />
            分配项目资源
          </Button>
        ) : null}
      </div>

      {feedback ? (
        <div
          className={cn(
            "flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs",
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          )}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className="ml-4 font-medium underline opacity-80 hover:opacity-100"
            onClick={() => setFeedback(null)}
          >
            关闭
          </button>
        </div>
      ) : null}

      {/* Tabs */}
      <AnimatedTabs<ResourceTab>
        variant="underline"
        ariaLabel="资源管理标签切换"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { value: "heatmap", label: "产能负载热力图", icon: Gauge },
          { value: "profiles", label: "资源档案库", icon: Users, badge: profiles.length },
          { value: "org", label: "部门与岗位费率", icon: Building2 },
          {
            value: "calendar",
            label: "工作日历与休假",
            icon: CalendarDays,
            badge: holidays.length + timeOffs.length,
          },
        ]}
      />

      {/* Tab 1: Heatmap */}
      {activeTab === "heatmap" ? (
        <div key="heatmap" className="orbit-panel-in space-y-5">
          {/* KPI Strip */}
          <div className="orbit-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-[var(--muted-foreground)]">资源池成员</p>
                  <p className="mt-1 text-2xl font-bold text-[var(--foreground)]">
                    {heatmap.summary.totalResources}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                  <Users className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-[var(--muted-foreground)]">6 周平均负载率</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                    {heatmap.summary.avgUtilizationPct}%
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--primary)]">
                  <Gauge className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-[var(--muted-foreground)]">过载预警格数</p>
                  <p
                    className={cn(
                      "mt-1 text-2xl font-bold tabular-nums",
                      heatmap.summary.overloadedCellCount > 0
                        ? "text-rose-600"
                        : "text-[var(--foreground)]"
                    )}
                  >
                    {heatmap.summary.overloadedCellCount}
                  </p>
                </div>
                <div
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-xl",
                    heatmap.summary.overloadedCellCount > 0
                      ? "bg-rose-50 text-rose-600"
                      : "bg-emerald-50 text-emerald-600"
                  )}
                >
                  <AlertTriangle className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-[var(--muted-foreground)]">当前分配项</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                    {allocations.length}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <CalendarRange className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Resource Negotiation Queue & Role Placeholders */}
          {pendingQueue.length > 0 ? (
            <Card className="border-amber-200/80 bg-amber-50/30">
              <CardHeader className="pb-2.5">
                <CardTitle className="flex items-center gap-2 text-sm text-amber-900">
                  <Users className="h-4 w-4 text-amber-600" />
                  资源协商队列与通用岗位占位（{pendingQueue.length}）
                </CardTitle>
                <CardDescription>
                  展示申请中（PROPOSED）及未指派具体成员的岗位占位；PMO+ 可直接补派成员并确认锁定
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {pendingQueue.map((alloc) => {
                  const selectedMember = queueAssigneeMap[alloc.id] ?? alloc.userId ?? "";
                  const statusVal = (alloc.status ?? "PROPOSED") as AllocationStatus;
                  const roleName = alloc.jobRole?.name ?? alloc.roleLabel ?? "通用岗位";
                  return (
                    <div
                      key={alloc.id}
                      className="flex flex-col gap-2.5 rounded-lg border border-amber-200/70 bg-white px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-[var(--secondary-foreground)]">
                            {alloc.project?.code ?? "PRJ"}
                          </span>
                          <span className="font-medium text-[var(--foreground)]">
                            {alloc.project?.name ?? "项目"}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0.2 text-[10px] font-medium",
                              ALLOCATION_STATUS_STYLES[statusVal]
                            )}
                          >
                            {ALLOCATION_STATUS_LABELS[statusVal]}
                          </span>
                          {!alloc.userId ? (
                            <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-medium text-slate-700">
                              占位 · {roleName}
                            </span>
                          ) : (
                            <span className="text-[var(--muted-foreground)]">
                              {alloc.user?.name ?? "成员"}
                              {alloc.jobRole?.name ? `（${alloc.jobRole.name}）` : ""}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] tabular-nums text-[var(--muted-foreground)]">
                          {alloc.startDate.slice(0, 10)} ~ {alloc.endDate.slice(0, 10)} · {alloc.allocatedHoursPerWeek}h/周
                          {alloc.notes ? ` · ${alloc.notes}` : ""}
                        </div>
                      </div>
                      {canAllocate ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {!alloc.userId ? (
                            <Select
                              value={selectedMember}
                              onChange={(e) =>
                                setQueueAssigneeMap((prev) => ({
                                  ...prev,
                                  [alloc.id]: e.target.value,
                                }))
                              }
                              className="h-8 w-40 text-xs"
                              aria-label="指派具体成员"
                            >
                              <option value="">选择成员补派…</option>
                              {profiles.map((p) => (
                                <option key={p.userId} value={p.userId}>
                                  {p.user.name}
                                  {p.jobRole?.name ? ` · ${p.jobRole.name}` : ""}
                                </option>
                              ))}
                            </Select>
                          ) : null}
                          {!alloc.userId && selectedMember && !canManage ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              disabled={busyAllocId === alloc.id}
                              onClick={() =>
                                void handleUpdateNegotiation(alloc, { userId: selectedMember })
                              }
                            >
                              指派成员
                            </Button>
                          ) : null}
                          {canManage ? (
                            <Button
                              size="sm"
                              className="h-8 text-xs"
                              disabled={busyAllocId === alloc.id || (!alloc.userId && !selectedMember)}
                              onClick={() =>
                                void handleUpdateNegotiation(alloc, {
                                  ...(alloc.userId ? {} : { userId: selectedMember }),
                                  status: "CONFIRMED",
                                })
                              }
                            >
                              确认锁定
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2 text-xs text-rose-600 hover:bg-rose-50"
                            disabled={busyAllocId === alloc.id}
                            onClick={() => void handleDeleteAllocation(alloc.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          {/* Toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <Select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="w-44"
                aria-label="按部门筛选"
              >
                <option value="ALL">全部部门</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
                <option value="UNASSIGNED">未分配部门</option>
              </Select>
              <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => setWeekAnchor((prev) => addDaysKey(prev, -42))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  上6周
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setWeekAnchor(initialWeekAnchor)}
                >
                  本周起
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => setWeekAnchor((prev) => addDaysKey(prev, 42))}
                >
                  下6周
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px]">
                {(
                  [
                    { id: "combined", label: "三层叠加" },
                    { id: "allocation", label: "规划分配" },
                    { id: "task", label: "WBS 负荷" },
                    { id: "actual", label: "实际填报" },
                  ] as const
                ).map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setHeatmapLayer(layer.id)}
                    className={cn(
                      "rounded-md px-2 py-1 font-medium transition-colors",
                      heatmapLayer === layer.id
                        ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    )}
                  >
                    {layer.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-slate-200 bg-slate-50" />
                空闲 0%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-sky-200 bg-sky-50" />
                &lt;70% 低负载
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-emerald-200 bg-emerald-50" />
                70–100% 合理
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-rose-300 bg-rose-50" />
                &gt;100% 过载
              </span>
            </div>
          </div>

          {/* Heatmap Grid */}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-slate-50/80 text-xs text-[var(--muted-foreground)]">
                  <tr>
                    <th className="sticky left-0 z-10 w-60 border-r border-[var(--border)] bg-slate-50 px-4 py-3 font-medium">
                      成员 / 部门 / 岗位
                    </th>
                    <th className="w-20 px-3 py-3 text-center font-medium">周产能</th>
                    {heatmap.weeks.map((week) => (
                      <th
                        key={week.weekStart}
                        className={cn(
                          "px-2 py-3 text-center font-medium",
                          week.isCurrentWeek && "bg-[var(--secondary)]/70 text-[var(--secondary-foreground)]"
                        )}
                      >
                        <div className="font-semibold">
                          {week.label} 周
                          {week.isCurrentWeek ? " (本周)" : ""}
                        </div>
                        <div className="mt-0.5 text-[10px] font-normal opacity-75">
                          {week.weekStart.slice(5)}~{week.weekEnd.slice(5)}
                        </div>
                      </th>
                    ))}
                    <th className="w-24 px-3 py-3 text-center font-medium">均值</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {heatmap.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-12 text-center text-sm text-[var(--muted-foreground)]"
                      >
                        当前筛选条件下暂无资源成员
                      </td>
                    </tr>
                  ) : (
                    heatmap.rows.map((row) => (
                      <tr key={row.userId} className="hover:bg-slate-50/40">
                        <td className="sticky left-0 z-10 border-r border-[var(--border)] bg-[var(--card)] px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-white shadow-sm">
                              {getInitials(row.userName)}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-medium text-[var(--foreground)]">
                                {row.userName}
                              </div>
                              <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                                {row.departmentName ?? "未分配部门"}
                                {row.jobRoleName ? ` · ${row.jobRoleName}` : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center text-xs tabular-nums text-[var(--muted-foreground)]">
                          {row.weeklyCapacityHours}h
                        </td>
                        {row.cells.map((cell) => {
                          const weekMeta = heatmap.weeks.find((w) => w.weekStart === cell.weekStart);
                          return (
                            <td
                              key={cell.weekStart}
                              className={cn(
                                "p-1.5",
                                weekMeta?.isCurrentWeek && "bg-[var(--secondary)]/30"
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedCell({ row, cell })}
                                title={
                                  cell.calendarNotes && cell.calendarNotes.length > 0
                                    ? cell.calendarNotes.join("；")
                                    : undefined
                                }
                                className={cn(
                                  "flex w-full flex-col items-center justify-center rounded-lg border px-2 py-2 text-center transition-colors",
                                  UTIL_CELL_STYLES[cell.level]
                                )}
                              >
                                {heatmapLayer === "task" ? (
                                  <>
                                    <span className="text-sm tabular-nums leading-tight">
                                      {cell.taskUtilizationPct ?? 0}%
                                    </span>
                                    <span className="mt-0.5 text-[10px] tabular-nums opacity-80">
                                      WBS {cell.taskDemandHours ?? 0}h / {cell.capacityHours}h
                                    </span>
                                  </>
                                ) : heatmapLayer === "actual" ? (
                                  <>
                                    <span className="text-sm tabular-nums leading-tight">
                                      {cell.actualUtilizationPct ?? 0}%
                                    </span>
                                    <span className="mt-0.5 text-[10px] tabular-nums opacity-80">
                                      实 {cell.actualHours ?? 0}h / {cell.capacityHours}h
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="text-sm tabular-nums leading-tight">
                                      {cell.utilizationPct}%
                                    </span>
                                    <span className="mt-0.5 text-[10px] tabular-nums opacity-80">
                                      {cell.allocatedHours}h / {cell.capacityHours}h
                                    </span>
                                    {heatmapLayer === "combined" &&
                                    ((cell.taskDemandHours ?? 0) > 0 || (cell.actualHours ?? 0) > 0) ? (
                                      <span className="mt-0.5 flex gap-1.5 text-[9px] tabular-nums opacity-75">
                                        <span>任{cell.taskDemandHours ?? 0}</span>
                                        <span>实{cell.actualHours ?? 0}</span>
                                      </span>
                                    ) : null}
                                  </>
                                )}
                                {(cell.deductedHours ?? 0) > 0 ? (
                                  <span className="mt-0.5 rounded bg-amber-100/90 px-1 py-0 text-[9px] font-medium tabular-nums text-amber-800">
                                    -{cell.deductedHours}h
                                  </span>
                                ) : null}
                              </button>
                            </td>
                          );
                        })}
                        <td className="px-3 py-3 text-center">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                              row.avgUtilizationPct > 100
                                ? "bg-rose-100 text-rose-700"
                                : row.avgUtilizationPct >= 70
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-slate-100 text-slate-600"
                            )}
                          >
                            {row.avgUtilizationPct}%
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Tab 2: Profiles */}
      {activeTab === "profiles" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-slate-50/80 text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-5 py-3 font-medium">成员</th>
                  <th className="px-4 py-3 font-medium">所属部门</th>
                  <th className="px-4 py-3 font-medium">标准岗位</th>
                  <th className="px-4 py-3 font-medium">有效时薪</th>
                  <th className="px-4 py-3 font-medium">周标准产能</th>
                  <th className="px-4 py-3 font-medium">技能标签</th>
                  <th className="px-5 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {profiles.map((p) => (
                  <tr key={p.userId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-white shadow-sm">
                          {getInitials(p.user.name)}
                        </div>
                        <div>
                          <div className="font-medium text-[var(--foreground)]">{p.user.name}</div>
                          <div className="text-xs text-[var(--muted-foreground)]">
                            {p.title ?? p.user.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[var(--foreground)]">
                      {p.department?.name ?? <span className="text-[var(--muted-foreground)]">未分配</span>}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[var(--foreground)]">
                      {p.jobRole?.name ?? <span className="text-[var(--muted-foreground)]">未设定</span>}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5 text-xs font-medium tabular-nums text-[var(--foreground)]">
                        <span>¥{p.effectiveHourlyRate}/h</span>
                        {p.hourlyRateOverride !== null ? (
                          <Badge variant="neutral" className="border border-[var(--primary)]/25 bg-[var(--secondary)] text-[10px] text-[var(--secondary-foreground)]">
                            覆盖
                          </Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs tabular-nums text-[var(--foreground)]">
                      {p.weeklyCapacityHours}h / 周
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex max-w-[240px] flex-wrap gap-1">
                        {p.skills.length === 0 ? (
                          <span className="text-xs text-[var(--muted-foreground)]">—</span>
                        ) : (
                          p.skills.map((s) => (
                            <span
                              key={s}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                            >
                              {s}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canManage ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openProfileDrawer(p)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          编辑档案
                        </Button>
                      ) : (
                        <span className="text-xs text-[var(--muted-foreground)]">只读</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {/* Tab 3: Departments & Job Roles */}
      {activeTab === "org" ? (
        <div key="org" className="orbit-panel-in grid gap-6 lg:grid-cols-2">
          {/* Departments */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Building2 className="h-4 w-4 text-[var(--primary)]" />
                  部门架构
                </CardTitle>
                <CardDescription>用于负载热力图筛选与组织维度归集</CardDescription>
              </div>
              {canManage ? (
                <Button size="sm" onClick={() => openDeptDialog()}>
                  <Plus className="h-3.5 w-3.5" />
                  新增部门
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2.5">
              {departments.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                  暂无部门数据
                </div>
              ) : (
                departments.map((dept) => (
                  <div
                    key={dept.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border)] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--foreground)]">{dept.name}</span>
                        {dept.code ? (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {dept.code}
                          </span>
                        ) : null}
                        <span className="text-[11px] text-[var(--muted-foreground)]">
                          {dept.memberCount ?? 0} 人
                        </span>
                      </div>
                      {dept.description ? (
                        <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                          {dept.description}
                        </p>
                      ) : null}
                    </div>
                    {canManage ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          aria-label="编辑部门"
                          onClick={() => openDeptDialog(dept)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          aria-label="删除部门"
                          onClick={() => handleDeleteDept(dept)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Job Roles & Rates */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Briefcase className="h-4 w-4 text-emerald-600" />
                  岗位角色与标准费率
                </CardTitle>
                <CardDescription>工时审批与后续项目成本 EVM 核算依据</CardDescription>
              </div>
              {canManage ? (
                <Button size="sm" onClick={() => openRoleDialog()}>
                  <Plus className="h-3.5 w-3.5" />
                  新增岗位
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2.5">
              {jobRoles.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                  暂无岗位费率数据
                </div>
              ) : (
                jobRoles.map((role) => (
                  <div
                    key={role.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border)] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--foreground)]">{role.name}</span>
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700">
                          ¥{role.hourlyRate}/h
                        </span>
                        <span className="text-[11px] text-[var(--muted-foreground)]">
                          {role.memberCount ?? 0} 人
                        </span>
                      </div>
                      {role.description ? (
                        <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                          {role.description}
                        </p>
                      ) : null}
                    </div>
                    {canManage ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          aria-label="编辑岗位"
                          onClick={() => openRoleDialog(role)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          aria-label="删除岗位"
                          onClick={() => handleDeleteRole(role)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Tab 4: Working Calendar & Time Off */}
      {activeTab === "calendar" ? (
        <div key="calendar" className="orbit-panel-in grid gap-6 lg:grid-cols-2">
          {/* Workspace Holidays & Makeup Workdays */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="h-4 w-4 text-amber-600" />
                企业节假日与调休（WorkspaceHoliday）
              </CardTitle>
              <CardDescription>
                自动扣减全体成员周可用产能与 CPM 工作日历；勾选「调休补班」则计为周末工作日
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManage ? (
                <form
                  onSubmit={handleAddHoliday}
                  className="space-y-2.5 rounded-xl border border-[var(--border)] bg-slate-50/70 p-3.5"
                >
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--foreground)]">日期</label>
                      <Input
                        type="date"
                        value={hDate}
                        onChange={(e) => setHDate(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--foreground)]">名称</label>
                      <Input
                        placeholder="例如：元旦放假 / 调休上班"
                        value={hName}
                        onChange={(e) => setHName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs text-[var(--foreground)]">
                      <input
                        type="checkbox"
                        checked={hIsWorkday}
                        onChange={(e) => setHIsWorkday(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      调休补班（周末计为工作日 +8h）
                    </label>
                    <Button type="submit" size="sm" disabled={savingHoliday}>
                      <Plus className="h-3.5 w-3.5" />
                      {savingHoliday ? "保存中…" : "保存记录"}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
                  仅 PMO / 管理员可维护企业级节假日与调休配置。
                </div>
              )}

              <div className="space-y-2">
                {holidays.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                    暂未配置企业节假日或调休记录
                  </div>
                ) : (
                  [...holidays]
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map((holiday) => (
                      <div
                        key={holiday.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[var(--foreground)]">
                              {holiday.date.slice(0, 10)}
                            </span>
                            <span className="font-medium text-[var(--foreground)]">
                              {holiday.name}
                            </span>
                            <span
                              className={cn(
                                "rounded-full border px-1.5 py-0 text-[10px] font-medium",
                                holiday.isWorkday
                                  ? "border-sky-200 bg-sky-50 text-sky-700"
                                  : "border-amber-200 bg-amber-50 text-amber-800"
                              )}
                            >
                              {holiday.isWorkday ? "调休补班" : "法定休假"}
                            </span>
                          </div>
                        </div>
                        {canManage ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            aria-label="删除节假日"
                            onClick={() => void handleDeleteHoliday(holiday.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    ))
                )}
              </div>
            </CardContent>
          </Card>

          {/* Personal Time Off (PTO) */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarRange className="h-4 w-4 text-[var(--primary)]" />
                个人休假登记（UserTimeOff）
              </CardTitle>
              <CardDescription>
                仅扣减对应成员在休假区间内的工作日可用产能，并同步触发负载冲突预警
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canEditTask || canManage ? (
                <form
                  onSubmit={handleAddTimeOff}
                  className="space-y-2.5 rounded-xl border border-[var(--border)] bg-slate-50/70 p-3.5"
                >
                  {canManage ? (
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--foreground)]">成员</label>
                      <Select
                        value={ptoUserId}
                        onChange={(e) => setPtoUserId(e.target.value)}
                        required
                      >
                        {profiles.map((p) => (
                          <option key={p.userId} value={p.userId}>
                            {p.user.name}（{p.department?.name ?? "未分配"}）
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--foreground)]">开始日期</label>
                      <Input
                        type="date"
                        value={ptoStart}
                        onChange={(e) => setPtoStart(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--foreground)]">结束日期</label>
                      <Input
                        type="date"
                        value={ptoEnd}
                        onChange={(e) => setPtoEnd(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      className="min-w-[160px] flex-1"
                      placeholder="请假原因（可选，如年假、病假）"
                      value={ptoReason}
                      onChange={(e) => setPtoReason(e.target.value)}
                    />
                    <Button type="submit" size="sm" disabled={savingPto}>
                      <Plus className="h-3.5 w-3.5" />
                      {savingPto ? "登记中…" : "登记休假"}
                    </Button>
                  </div>
                </form>
              ) : null}

              <div className="space-y-2">
                {timeOffs.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                    暂无个人休假记录
                  </div>
                ) : (
                  [...timeOffs]
                    .sort((a, b) => a.startDate.localeCompare(b.startDate))
                    .map((pto) => {
                      const canRemove = canManage || pto.userId === currentUserId;
                      return (
                        <div
                          key={pto.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] px-3.5 py-2.5"
                        >
                          <div className="min-w-0 space-y-0.5 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-[var(--foreground)]">
                                {pto.user?.name ?? "成员"}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                                {pto.startDate.slice(0, 10)} ~ {pto.endDate.slice(0, 10)}
                              </span>
                            </div>
                            {pto.reason ? (
                              <p className="text-[11px] text-[var(--muted-foreground)]">{pto.reason}</p>
                            ) : null}
                          </div>
                          {canRemove ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              aria-label="删除休假记录"
                              onClick={() => void handleDeleteTimeOff(pto.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      );
                    })
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Cell Detail Drawer */}
      <Drawer
        open={Boolean(activeDrawerData)}
        onClose={() => setSelectedCell(null)}
        title={
          activeDrawerData
            ? `${activeDrawerData.row.userName} · ${activeDrawerData.cell.weekStart.slice(5)} 周负载明细`
            : ""
        }
        subtitle={
          activeDrawerData
            ? `本周分配 ${activeDrawerData.cell.allocatedHours}h / 标准产能 ${activeDrawerData.cell.capacityHours}h（${activeDrawerData.cell.utilizationPct}%）`
            : undefined
        }
      >
        {activeDrawerData ? (
          <div className="space-y-4">
            {activeDrawerData.cell.level === "OVERLOADED" ? (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  该成员本周负载已超出标准产能（{activeDrawerData.cell.allocatedHours}h &gt;{" "}
                  {activeDrawerData.cell.capacityHours}h），建议下调跨项目工时投入或调整排期。
                </span>
              </div>
            ) : null}

            {activeDrawerData.cell.calendarNotes && activeDrawerData.cell.calendarNotes.length > 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                <div className="font-semibold">
                  工作日历与休假调整
                  {(activeDrawerData.cell.deductedHours ?? 0) > 0
                    ? `（净扣减 ${activeDrawerData.cell.deductedHours}h）`
                    : ""}
                </div>
                <ul className="mt-1 space-y-0.5 pl-4 text-[11px] text-amber-800">
                  {activeDrawerData.cell.calendarNotes.map((note, idx) => (
                    <li key={`${note}-${idx}`} className="list-disc">
                      {note}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="space-y-2.5">
              {activeDrawerData.cell.items.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border)] py-8 text-center text-xs text-[var(--muted-foreground)]">
                  该周暂未分配项目工时
                </div>
              ) : (
                activeDrawerData.cell.items.map((item) => {
                  const raw = allocations.find((a) => a.id === item.allocationId);
                  return (
                    <div
                      key={item.allocationId}
                      className="space-y-2 rounded-lg border border-[var(--border)] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/projects/${item.projectId}`}
                              className="truncate text-sm font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                            >
                              {item.projectName}
                            </Link>
                            <span
                              className={cn(
                                "rounded-full border px-1.5 py-0.2 text-[10px] font-medium",
                                ALLOCATION_STATUS_STYLES[(item.status ?? "CONFIRMED") as AllocationStatus]
                              )}
                            >
                              {ALLOCATION_STATUS_LABELS[(item.status ?? "CONFIRMED") as AllocationStatus]}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            {item.projectCode}
                            {item.roleLabel ? ` · ${item.roleLabel}` : ""}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-[var(--secondary)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--secondary-foreground)]">
                          {item.hours}h
                        </span>
                      </div>
                      {raw ? (
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          区间：{raw.startDate.slice(0, 10)} ~ {raw.endDate.slice(0, 10)}（设定{" "}
                          {raw.allocatedHoursPerWeek}h/周）
                        </div>
                      ) : null}
                      {canAllocate && raw ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-[var(--muted-foreground)]">
                              快速调整:
                            </span>
                            <Input
                              type="number"
                              min={1}
                              max={100}
                              step={1}
                              defaultValue={raw.allocatedHoursPerWeek}
                              className="h-7 w-20 text-xs tabular-nums"
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (val !== raw.allocatedHoursPerWeek) {
                                  void handleAdjustAllocationHours(raw.id, val);
                                }
                              }}
                            />
                            <span className="text-[11px] text-[var(--muted-foreground)]">h/周</span>
                          </div>
                          <div className="flex items-center gap-1">
                            {canManage && raw.status === "PROPOSED" ? (
                              <Button
                                size="sm"
                                className="h-7 px-2 text-xs"
                                disabled={busyAllocId === raw.id}
                                onClick={() =>
                                  void handleUpdateNegotiation(raw, { status: "CONFIRMED" })
                                }
                              >
                                确认锁定
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => handleDeleteAllocation(raw.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              移除
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <div className="text-xs font-semibold text-[var(--foreground)]">
                WBS 任务负荷明细（{activeDrawerData.cell.taskDemandHours ?? 0}h）
              </div>
              {(activeDrawerData.cell.taskItems ?? []).length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">该周暂无未完成指派任务负荷</p>
              ) : (
                (activeDrawerData.cell.taskItems ?? []).map((ti) => (
                  <div
                    key={ti.taskId}
                    className="flex items-center justify-between rounded-lg bg-sky-50/60 px-3 py-1.5 text-xs"
                  >
                    <span className="truncate pr-2 text-slate-700">
                      <span className="font-mono text-[10px] text-sky-700">{ti.projectCode} {ti.wbsCode}</span>{" "}
                      {ti.title}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-sky-800">{ti.hours}h</span>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <div className="text-xs font-semibold text-[var(--foreground)]">
                工时实际填报明细（{activeDrawerData.cell.actualHours ?? 0}h）
              </div>
              {(activeDrawerData.cell.actualItems ?? []).length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">该周暂无工时填报记录</p>
              ) : (
                (activeDrawerData.cell.actualItems ?? []).map((ai) => (
                  <div
                    key={ai.projectId}
                    className="flex items-center justify-between rounded-lg bg-emerald-50/60 px-3 py-1.5 text-xs"
                  >
                    <span className="truncate pr-2 text-slate-700">
                      <span className="font-mono text-[10px] text-emerald-700">{ai.projectCode}</span>{" "}
                      {ai.projectName}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-emerald-800">{ai.hours}h</span>
                  </div>
                ))
              )}
            </div>

            {canAllocate && projects.length > 0 ? (
              <Button
                className="w-full"
                variant="outline"
                onClick={() =>
                  openAllocModal(activeDrawerData.row.userId, activeDrawerData.cell.weekStart)
                }
              >
                <Plus className="h-4 w-4" />
                为该成员新增项目分配
              </Button>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      {/* Create Allocation Modal */}
      <Dialog
        open={allocModalOpen}
        onClose={() => setAllocModalOpen(false)}
        title="分配项目资源"
        description="支持具体成员或通用岗位占位；非 PMO 发起默认为「申请中」，超 100% 负载将实时预警"
      >
        <form onSubmit={handleSaveAllocation} className="space-y-4">
          <div className="inline-flex w-full rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setAllocMode("MEMBER")}
              className={cn(
                "flex-1 rounded-md py-1.5 font-medium transition-colors",
                allocMode === "MEMBER"
                  ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              具体成员
            </button>
            <button
              type="button"
              onClick={() => {
                setAllocMode("ROLE");
                setAllocStatus("PROPOSED");
              }}
              className={cn(
                "flex-1 rounded-md py-1.5 font-medium transition-colors",
                allocMode === "ROLE"
                  ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              通用岗位占位
            </button>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">目标项目</label>
            <Select
              value={allocProjectId}
              onChange={(e) => setAllocProjectId(e.target.value)}
              required
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </Select>
          </div>
          {allocMode === "MEMBER" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium text-[var(--foreground)]">成员</label>
                <Select value={allocUserId} onChange={(e) => setAllocUserId(e.target.value)} required>
                  {profiles.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.user.name}（{p.department?.name ?? "未分配"} · {p.weeklyCapacityHours}h/周）
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">分配状态</label>
                {canManage ? (
                  <Select
                    value={allocStatus}
                    onChange={(e) => setAllocStatus(e.target.value as AllocationStatus)}
                  >
                    <option value="CONFIRMED">已确认锁定</option>
                    <option value="PROPOSED">申请中</option>
                  </Select>
                ) : (
                  <Input value="申请中 (待确认)" disabled className="text-xs text-amber-700" />
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">目标岗位（占位）</label>
              <Select
                value={allocJobRoleId}
                onChange={(e) => setAllocJobRoleId(e.target.value)}
                required
              >
                {jobRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}（¥{r.hourlyRate}/h）
                  </option>
                ))}
              </Select>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                占位记录仅计入岗位 12 周容量预估，不占用个人热力图，后续可在协商队列补派成员并锁定。
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">开始日期</label>
              <Input
                type="date"
                value={allocStart}
                onChange={(e) => setAllocStart(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">结束日期</label>
              <Input
                type="date"
                value={allocEnd}
                onChange={(e) => setAllocEnd(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">每周投入工时 (h)</label>
              <Input
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={allocHours}
                onChange={(e) => setAllocHours(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">项目角色（可选）</label>
              <Input
                placeholder="例如：后端主力"
                value={allocRoleLabel}
                onChange={(e) => setAllocRoleLabel(e.target.value)}
              />
            </div>
          </div>
          {liveAllocConflict?.hasConflict ? (
            <div className="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                <span>检测到 {liveAllocConflict.weeks.length} 周负载超过 100%</span>
              </div>
              <div className="space-y-1 text-[11px] tabular-nums">
                {liveAllocConflict.weeks.slice(0, 4).map((w) => (
                  <div key={w.weekStart}>
                    {w.weekStart} 周：预计 {w.projectedHours}h / {w.capacityHours}h（{w.utilizationPct}%）—{" "}
                    {w.conflictingProjects.map((cp) => `${cp.projectCode}(${cp.hours}h)`).join(" + ")}
                  </div>
                ))}
                {liveAllocConflict.weeks.length > 4 ? (
                  <div>…另有 {liveAllocConflict.weeks.length - 4} 周超载</div>
                ) : null}
              </div>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">备注（可选）</label>
            <Textarea
              placeholder="补充资源锁定或排期说明"
              value={allocNotes}
              onChange={(e) => setAllocNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAllocModalOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={savingAlloc || (allocMode === "ROLE" && !allocJobRoleId)}>
              {savingAlloc ? "保存中…" : allocMode === "ROLE" ? "创建占位" : canManage && allocStatus === "CONFIRMED" ? "确认锁定" : "提交申请"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Profile Edit Drawer */}
      <Drawer
        open={Boolean(editingProfile)}
        onClose={() => setEditingProfile(null)}
        title={editingProfile ? `编辑资源档案 · ${editingProfile.user.name}` : ""}
        subtitle={editingProfile?.user.email}
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">所属部门</label>
            <Select value={profDeptId} onChange={(e) => setProfDeptId(e.target.value)}>
              <option value="">未分配部门</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">标准岗位</label>
            <Select value={profRoleId} onChange={(e) => setProfRoleId(e.target.value)}>
              <option value="">未设定岗位</option>
              {jobRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}（¥{r.hourlyRate}/h）
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">头衔 / 职级（可选）</label>
            <Input
              placeholder="例如：高级后端工程师"
              value={profTitle}
              onChange={(e) => setProfTitle(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">周标准产能 (h)</label>
              <Input
                type="number"
                min={1}
                max={100}
                step={0.5}
                value={profCapacity}
                onChange={(e) => setProfCapacity(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">
                时薪覆盖 (¥/h，可选)
              </label>
              <Input
                type="number"
                min={0}
                step={10}
                placeholder="留空继承岗位费率"
                value={profRateOverride}
                onChange={(e) => setProfRateOverride(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">
              技能标签（逗号分隔）
            </label>
            <Input
              placeholder="Next.js, PostgreSQL, 架构设计"
              value={profSkills}
              onChange={(e) => setProfSkills(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={profActive}
              onChange={(e) => setProfActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            当前可参与项目排期分配
          </label>
          <div className="flex justify-end gap-2 pt-3">
            <Button type="button" variant="outline" onClick={() => setEditingProfile(null)}>
              取消
            </Button>
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? "保存中…" : "保存档案"}
            </Button>
          </div>
        </form>
      </Drawer>

      {/* Department Dialog */}
      <Dialog
        open={deptDialogOpen}
        onClose={() => setDeptDialogOpen(false)}
        title={editingDept ? "编辑部门" : "新增部门"}
      >
        <form onSubmit={handleSaveDept} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">部门名称</label>
            <Input
              placeholder="例如：核心研发部"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">部门编码（可选）</label>
            <Input
              placeholder="例如：ENG"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">职能简介（可选）</label>
            <Textarea value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDeptDialogOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={savingDept}>
              {savingDept ? "保存中…" : "保存"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Job Role Dialog */}
      <Dialog
        open={roleDialogOpen}
        onClose={() => setRoleDialogOpen(false)}
        title={editingRole ? "编辑岗位费率" : "新增岗位费率"}
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">岗位名称</label>
            <Input
              placeholder="例如：高级研发工程师"
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">
              标准时薪 (CNY / 小时)
            </label>
            <Input
              type="number"
              min={0}
              step={10}
              value={roleRate}
              onChange={(e) => setRoleRate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">说明（可选）</label>
            <Textarea value={roleDesc} onChange={(e) => setRoleDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRoleDialogOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={savingRole}>
              {savingRole ? "保存中…" : "保存"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
