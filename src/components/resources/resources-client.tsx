"use client";

import * as React from "react";
import { Building2, CalendarDays, Gauge, Plus, Users } from "lucide-react";
import {
  buildWeekBuckets,
  computeCapacityHeatmap,
  type CapacityOverlayTaskInput,
  type CapacityOverlayTimesheetInput,
} from "@/lib/resource-capacity";
import type {
  AllocationStatus,
  CapacityCellDTO,
  DepartmentDTO,
  JobRoleDTO,
  ResourceAllocationDTO,
  ResourceHeatmapRowDTO,
  ResourceProfileDTO,
  UserTimeOffDTO,
  WorkspaceHolidayDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import {
  formatConflictNotice,
  type HeatmapLayer,
  type ResourceProjectOption,
  type ResourceTab,
} from "@/components/resources/resource-helpers";
import { ResourceHeatmapTab } from "@/components/resources/resource-heatmap-tab";
import { ResourceProfilesTab } from "@/components/resources/resource-profiles-tab";
import { ResourceOrgTab } from "@/components/resources/resource-org-tab";
import { ResourceCalendarTab } from "@/components/resources/resource-calendar-tab";
import { ResourceCellDrawer } from "@/components/resources/resource-cell-drawer";
import { ResourceDialogs } from "@/components/resources/resource-dialogs";

interface ResourcesClientProps {
  initialProfiles: ResourceProfileDTO[];
  initialDepartments: DepartmentDTO[];
  initialJobRoles: JobRoleDTO[];
  initialAllocations: ResourceAllocationDTO[];
  initialHolidays?: WorkspaceHolidayDTO[];
  initialTimeOffs?: UserTimeOffDTO[];
  wbsTaskOverlays?: CapacityOverlayTaskInput[];
  timesheetOverlays?: CapacityOverlayTimesheetInput[];
  projects: ResourceProjectOption[];
  initialWeekAnchor: string;
  currentUserId?: string;
  canEditTask?: boolean;
  canManage: boolean;
  canAllocate: boolean;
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

  const [weekAnchor, setWeekAnchor] = React.useState(initialWeekAnchor);
  const [deptFilter, setDeptFilter] = React.useState<string>("ALL");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [queueAssigneeMap, setQueueAssigneeMap] = React.useState<Record<string, string>>({});
  const [busyAllocId, setBusyAllocId] = React.useState<string | null>(null);

  const [selectedCell, setSelectedCell] = React.useState<{
    row: ResourceHeatmapRowDTO;
    cell: CapacityCellDTO;
  } | null>(null);

  const [allocModalOpen, setAllocModalOpen] = React.useState(false);
  const [allocSeed, setAllocSeed] = React.useState<{ userId?: string; startKey?: string }>({});
  const [editingProfile, setEditingProfile] = React.useState<ResourceProfileDTO | null>(null);
  const [deptDialogOpen, setDeptDialogOpen] = React.useState(false);
  const [editingDept, setEditingDept] = React.useState<DepartmentDTO | null>(null);
  const [roleDialogOpen, setRoleDialogOpen] = React.useState(false);
  const [editingRole, setEditingRole] = React.useState<JobRoleDTO | null>(null);

  const showNotice = React.useCallback((type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
  }, []);

  const clearFeedback = React.useCallback(() => setFeedback(null), []);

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

  const openAllocModal = (userId?: string, startKey?: string) => {
    setAllocSeed({ userId, startKey });
    setAllocModalOpen(true);
  };

  const refreshOrgLists = async () => {
    const res = await fetch("/api/v1/resources/profiles");
    if (!res.ok) return;
    const data = await res.json();
    setProfiles(data.profiles as ResourceProfileDTO[]);
    setDepartments(data.departments as DepartmentDTO[]);
    setJobRoles(data.jobRoles as JobRoleDTO[]);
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
    showNotice(data.conflicts?.hasConflict ? "err" : "ok", `已更新资源周投入工时${warn}`);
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
        patch.status === "CONFIRMED" ? `已确认锁定资源分配${warn}` : `已指派成员${warn}`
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

      {activeTab === "heatmap" ? (
        <ResourceHeatmapTab
          heatmap={heatmap}
          allocations={allocations}
          profiles={profiles}
          departments={departments}
          deptFilter={deptFilter}
          onDeptFilterChange={setDeptFilter}
          heatmapLayer={heatmapLayer}
          onHeatmapLayerChange={setHeatmapLayer}
          initialWeekAnchor={initialWeekAnchor}
          onWeekAnchorChange={setWeekAnchor}
          pendingQueue={pendingQueue}
          queueAssigneeMap={queueAssigneeMap}
          onQueueAssigneeChange={(allocId, userId) =>
            setQueueAssigneeMap((prev) => ({ ...prev, [allocId]: userId }))
          }
          busyAllocId={busyAllocId}
          canAllocate={canAllocate}
          canManage={canManage}
          onSelectCell={setSelectedCell}
          onUpdateNegotiation={(alloc, patch) => void handleUpdateNegotiation(alloc, patch)}
          onDeleteAllocation={(id) => void handleDeleteAllocation(id)}
        />
      ) : null}

      {activeTab === "profiles" ? (
        <ResourceProfilesTab
          profiles={profiles}
          canManage={canManage}
          onEditProfile={setEditingProfile}
        />
      ) : null}

      {activeTab === "org" ? (
        <ResourceOrgTab
          departments={departments}
          jobRoles={jobRoles}
          canManage={canManage}
          onOpenDeptDialog={(dept) => {
            setEditingDept(dept ?? null);
            setDeptDialogOpen(true);
          }}
          onDeleteDept={(dept) => void handleDeleteDept(dept)}
          onOpenRoleDialog={(role) => {
            setEditingRole(role ?? null);
            setRoleDialogOpen(true);
          }}
          onDeleteRole={(role) => void handleDeleteRole(role)}
        />
      ) : null}

      {activeTab === "calendar" ? (
        <ResourceCalendarTab
          holidays={holidays}
          timeOffs={timeOffs}
          profiles={profiles}
          initialWeekAnchor={initialWeekAnchor}
          currentUserId={currentUserId}
          canManage={canManage}
          canEditTask={canEditTask}
          onHolidaySaved={(saved) =>
            setHolidays((prev) =>
              [
                ...prev.filter(
                  (h) => h.id !== saved.id && h.date.slice(0, 10) !== saved.date.slice(0, 10)
                ),
                saved,
              ].sort((a, b) => a.date.localeCompare(b.date))
            )
          }
          onHolidayDeleted={(id) => setHolidays((prev) => prev.filter((h) => h.id !== id))}
          onTimeOffSaved={(saved) =>
            setTimeOffs((prev) =>
              [...prev, saved].sort((a, b) => a.startDate.localeCompare(b.startDate))
            )
          }
          onTimeOffDeleted={(id) => setTimeOffs((prev) => prev.filter((t) => t.id !== id))}
          onNotice={showNotice}
          onClearFeedback={clearFeedback}
        />
      ) : null}

      <ResourceCellDrawer
        data={activeDrawerData}
        allocations={allocations}
        busyAllocId={busyAllocId}
        canAllocate={canAllocate}
        canManage={canManage}
        hasProjects={projects.length > 0}
        onClose={() => setSelectedCell(null)}
        onAdjustAllocationHours={(id, hours) => void handleAdjustAllocationHours(id, hours)}
        onUpdateNegotiation={(alloc, patch) => void handleUpdateNegotiation(alloc, patch)}
        onDeleteAllocation={(id) => void handleDeleteAllocation(id)}
        onOpenAllocModal={openAllocModal}
      />

      <ResourceDialogs
        allocModalOpen={allocModalOpen}
        allocSeed={allocSeed}
        onCloseAllocModal={() => setAllocModalOpen(false)}
        editingProfile={editingProfile}
        onCloseProfileDrawer={() => setEditingProfile(null)}
        deptDialogOpen={deptDialogOpen}
        editingDept={editingDept}
        onCloseDeptDialog={() => setDeptDialogOpen(false)}
        roleDialogOpen={roleDialogOpen}
        editingRole={editingRole}
        onCloseRoleDialog={() => setRoleDialogOpen(false)}
        projects={projects}
        profiles={profiles}
        departments={departments}
        jobRoles={jobRoles}
        allocations={allocations}
        holidays={holidays}
        timeOffs={timeOffs}
        weekAnchor={weekAnchor}
        canManage={canManage}
        onAllocationCreated={(alloc) => setAllocations((prev) => [...prev, alloc])}
        onRefreshOrgLists={refreshOrgLists}
        onNotice={showNotice}
        onClearFeedback={clearFeedback}
      />
    </div>
  );
}
