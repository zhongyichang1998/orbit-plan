"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { detectAllocationConflicts } from "@/lib/resource-capacity";
import type {
  AllocationStatus,
  DepartmentDTO,
  JobRoleDTO,
  ResourceAllocationDTO,
  ResourceProfileDTO,
  UserTimeOffDTO,
  WorkspaceHolidayDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  addDaysKey,
  formatConflictNotice,
  type ResourceProjectOption,
} from "@/components/resources/resource-helpers";

interface ResourceDialogsProps {
  allocModalOpen: boolean;
  allocSeed: { userId?: string; startKey?: string };
  onCloseAllocModal: () => void;
  editingProfile: ResourceProfileDTO | null;
  onCloseProfileDrawer: () => void;
  deptDialogOpen: boolean;
  editingDept: DepartmentDTO | null;
  onCloseDeptDialog: () => void;
  roleDialogOpen: boolean;
  editingRole: JobRoleDTO | null;
  onCloseRoleDialog: () => void;
  projects: ResourceProjectOption[];
  profiles: ResourceProfileDTO[];
  departments: DepartmentDTO[];
  jobRoles: JobRoleDTO[];
  allocations: ResourceAllocationDTO[];
  holidays: WorkspaceHolidayDTO[];
  timeOffs: UserTimeOffDTO[];
  weekAnchor: string;
  canManage: boolean;
  onAllocationCreated: (allocation: ResourceAllocationDTO) => void;
  onRefreshOrgLists: () => Promise<void>;
  onNotice: (type: "ok" | "err", text: string) => void;
  onClearFeedback: () => void;
}

export function ResourceDialogs({
  allocModalOpen,
  allocSeed,
  onCloseAllocModal,
  editingProfile,
  onCloseProfileDrawer,
  deptDialogOpen,
  editingDept,
  onCloseDeptDialog,
  roleDialogOpen,
  editingRole,
  onCloseRoleDialog,
  projects,
  profiles,
  departments,
  jobRoles,
  allocations,
  holidays,
  timeOffs,
  weekAnchor,
  canManage,
  onAllocationCreated,
  onRefreshOrgLists,
  onNotice,
  onClearFeedback,
}: ResourceDialogsProps) {
  // Allocation create state
  const [allocMode, setAllocMode] = React.useState<"MEMBER" | "ROLE">("MEMBER");
  const [allocProjectId, setAllocProjectId] = React.useState(projects[0]?.id ?? "");
  const [allocUserId, setAllocUserId] = React.useState(profiles[0]?.userId ?? "");
  const [allocJobRoleId, setAllocJobRoleId] = React.useState(jobRoles[0]?.id ?? "");
  const [allocStatus, setAllocStatus] = React.useState<AllocationStatus>(
    canManage ? "CONFIRMED" : "PROPOSED"
  );
  const [allocStart, setAllocStart] = React.useState(weekAnchor);
  const [allocEnd, setAllocEnd] = React.useState(addDaysKey(weekAnchor, 27));
  const [allocHours, setAllocHours] = React.useState("20");
  const [allocRoleLabel, setAllocRoleLabel] = React.useState("");
  const [allocNotes, setAllocNotes] = React.useState("");
  const [savingAlloc, setSavingAlloc] = React.useState(false);

  // Profile edit state
  const [profDeptId, setProfDeptId] = React.useState("");
  const [profRoleId, setProfRoleId] = React.useState("");
  const [profTitle, setProfTitle] = React.useState("");
  const [profCapacity, setProfCapacity] = React.useState("40");
  const [profRateOverride, setProfRateOverride] = React.useState("");
  const [profSkills, setProfSkills] = React.useState("");
  const [profActive, setProfActive] = React.useState(true);
  const [savingProfile, setSavingProfile] = React.useState(false);

  // Department dialog state
  const [deptName, setDeptName] = React.useState("");
  const [deptCode, setDeptCode] = React.useState("");
  const [deptDesc, setDeptDesc] = React.useState("");
  const [savingDept, setSavingDept] = React.useState(false);

  // Role dialog state
  const [roleName, setRoleName] = React.useState("");
  const [roleRate, setRoleRate] = React.useState("350");
  const [roleDesc, setRoleDesc] = React.useState("");
  const [savingRole, setSavingRole] = React.useState(false);

  React.useEffect(() => {
    if (!allocModalOpen) return;
    setAllocMode("MEMBER");
    setAllocProjectId(projects[0]?.id ?? "");
    setAllocUserId(allocSeed.userId ?? profiles[0]?.userId ?? "");
    setAllocJobRoleId(jobRoles[0]?.id ?? "");
    setAllocStatus(canManage ? "CONFIRMED" : "PROPOSED");
    const baseStart = allocSeed.startKey ?? weekAnchor;
    setAllocStart(baseStart);
    setAllocEnd(addDaysKey(baseStart, 27));
    setAllocHours("20");
    setAllocRoleLabel("");
    setAllocNotes("");
  }, [allocModalOpen, allocSeed, projects, profiles, jobRoles, weekAnchor, canManage]);

  React.useEffect(() => {
    if (!editingProfile) return;
    setProfDeptId(editingProfile.departmentId ?? "");
    setProfRoleId(editingProfile.jobRoleId ?? "");
    setProfTitle(editingProfile.title ?? "");
    setProfCapacity(String(editingProfile.weeklyCapacityHours));
    setProfRateOverride(
      editingProfile.hourlyRateOverride !== null ? String(editingProfile.hourlyRateOverride) : ""
    );
    setProfSkills(editingProfile.skills.join(", "));
    setProfActive(editingProfile.active);
  }, [editingProfile]);

  React.useEffect(() => {
    if (!deptDialogOpen) return;
    setDeptName(editingDept?.name ?? "");
    setDeptCode(editingDept?.code ?? "");
    setDeptDesc(editingDept?.description ?? "");
  }, [deptDialogOpen, editingDept]);

  React.useEffect(() => {
    if (!roleDialogOpen) return;
    setRoleName(editingRole?.name ?? "");
    setRoleRate(editingRole ? String(editingRole.hourlyRate) : "350");
    setRoleDesc(editingRole?.description ?? "");
  }, [roleDialogOpen, editingRole]);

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
  }, [
    allocModalOpen,
    allocMode,
    allocUserId,
    allocProjectId,
    allocStart,
    allocEnd,
    allocHours,
    profiles,
    projects,
    allocations,
    holidays,
    timeOffs,
  ]);

  const handleSaveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAlloc(true);
    onClearFeedback();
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
        onNotice("err", data.error ?? "新增资源分配失败");
        return;
      }
      onAllocationCreated(data.allocation as ResourceAllocationDTO);
      onCloseAllocModal();
      const warn = formatConflictNotice(data.conflicts);
      onNotice(
        data.conflicts?.hasConflict ? "err" : "ok",
        `已新增${allocMode === "ROLE" ? "通用岗位占位" : "项目资源分配"}，负载热力图已实时重算${warn}`
      );
    } catch {
      onNotice("err", "网络异常，请稍后重试");
    } finally {
      setSavingAlloc(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    setSavingProfile(true);
    onClearFeedback();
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
        onNotice("err", data.error ?? "保存资源档案失败");
        return;
      }
      await onRefreshOrgLists();
      onCloseProfileDrawer();
      onNotice("ok", `已更新「${editingProfile.user.name}」的资源档案`);
    } catch {
      onNotice("err", "网络异常，请重试");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDept(true);
    onClearFeedback();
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
        onNotice("err", data.error ?? "保存部门失败");
        return;
      }
      await onRefreshOrgLists();
      onCloseDeptDialog();
      onNotice("ok", editingDept ? "部门信息已更新" : "已新增部门");
    } catch {
      onNotice("err", "网络异常，请重试");
    } finally {
      setSavingDept(false);
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRole(true);
    onClearFeedback();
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
        onNotice("err", data.error ?? "保存岗位费率失败");
        return;
      }
      await onRefreshOrgLists();
      onCloseRoleDialog();
      onNotice("ok", editingRole ? "岗位费率已更新" : "已新增岗位费率");
    } catch {
      onNotice("err", "网络异常，请重试");
    } finally {
      setSavingRole(false);
    }
  };

  return (
    <>
      {/* Create Allocation Modal */}
      <Dialog
        open={allocModalOpen}
        onClose={onCloseAllocModal}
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
                <Select
                  value={allocUserId}
                  onChange={(e) => setAllocUserId(e.target.value)}
                  required
                >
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
                  <Input value="申请中 (待确认)" disabled className="text-xs text-[var(--status-warning)]" />
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">
                目标岗位（占位）
              </label>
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
              <label className="text-xs font-medium text-[var(--foreground)]">
                每周投入工时 (h)
              </label>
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
              <label className="text-xs font-medium text-[var(--foreground)]">
                项目角色（可选）
              </label>
              <Input
                placeholder="例如：后端主力"
                value={allocRoleLabel}
                onChange={(e) => setAllocRoleLabel(e.target.value)}
              />
            </div>
          </div>
          {liveAllocConflict?.hasConflict ? (
            <div className="space-y-1.5 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-xs text-[var(--status-danger)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
                <span>检测到 {liveAllocConflict.weeks.length} 周负载超过 100%</span>
              </div>
              <div className="space-y-1 text-[11px] tabular-nums">
                {liveAllocConflict.weeks.slice(0, 4).map((w) => (
                  <div key={w.weekStart}>
                    {w.weekStart} 周：预计 {w.projectedHours}h / {w.capacityHours}h（
                    {w.utilizationPct}%）—{" "}
                    {w.conflictingProjects
                      .map((cp) => `${cp.projectCode}(${cp.hours}h)`)
                      .join(" + ")}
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
            <Button type="button" variant="outline" onClick={onCloseAllocModal}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={savingAlloc || (allocMode === "ROLE" && !allocJobRoleId)}
            >
              {savingAlloc
                ? "保存中…"
                : allocMode === "ROLE"
                  ? "创建占位"
                  : canManage && allocStatus === "CONFIRMED"
                    ? "确认锁定"
                    : "提交申请"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Profile Edit Drawer */}
      <Drawer
        open={Boolean(editingProfile)}
        onClose={onCloseProfileDrawer}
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
            <label className="text-xs font-medium text-[var(--foreground)]">
              头衔 / 职级（可选）
            </label>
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
              className="rounded border-[var(--border)]"
            />
            当前可参与项目排期分配
          </label>
          <div className="flex justify-end gap-2 pt-3">
            <Button type="button" variant="outline" onClick={onCloseProfileDrawer}>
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
        onClose={onCloseDeptDialog}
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
            <Button type="button" variant="outline" onClick={onCloseDeptDialog}>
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
        onClose={onCloseRoleDialog}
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
            <Button type="button" variant="outline" onClick={onCloseRoleDialog}>
              取消
            </Button>
            <Button type="submit" disabled={savingRole}>
              {savingRole ? "保存中…" : "保存"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
