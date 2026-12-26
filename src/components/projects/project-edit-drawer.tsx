"use client";

import * as React from "react";
import { AlertTriangle, Trash2, UserPlus } from "lucide-react";
import {
  PRIORITY_LABELS,
  type MemberDTO,
  type PortfolioDTO,
  type Priority,
  type ProgramDTO,
  type ProjectDTO,
  type ProjectMemberDTO,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface ProjectEditDrawerProps {
  open: boolean;
  onClose: () => void;
  project: ProjectDTO | null;
  members: MemberDTO[];
  portfolios: PortfolioDTO[];
  programs: ProgramDTO[];
  projectMembers?: ProjectMemberDTO[];
  canManagePortfolio: boolean;
  isPersonal: boolean;
  onUpdated: (project: ProjectDTO) => void;
  onMembersChange?: (members: ProjectMemberDTO[]) => void;
}

export function ProjectEditDrawer({
  open,
  onClose,
  project,
  members,
  portfolios,
  programs,
  projectMembers,
  canManagePortfolio,
  isPersonal,
  onUpdated,
  onMembersChange,
}: ProjectEditDrawerProps) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [portfolioId, setPortfolioId] = React.useState("");
  const [programId, setProgramId] = React.useState("");
  const [ownerId, setOwnerId] = React.useState("");
  const [priority, setPriority] = React.useState<Priority>("MEDIUM");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [autoScheduleDates, setAutoScheduleDates] = React.useState(true);
  const [autoLaborCosting, setAutoLaborCosting] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Member add state
  const [addMemberUserId, setAddMemberUserId] = React.useState("");
  const [memberBusy, setMemberBusy] = React.useState(false);

  // Stop-loss cancel state
  const [cancelReason, setCancelReason] = React.useState("");
  const [showCancelConfirm, setShowCancelConfirm] = React.useState(false);

  // Budget-cap override state for portfolio/program rebinding
  const [capWarnings, setCapWarnings] = React.useState<string[]>([]);
  const [capOverrideReason, setCapOverrideReason] = React.useState("");

  React.useEffect(() => {
    if (!project) return;
    setName(project.name);
    setDescription(project.description ?? "");
    setPortfolioId(project.portfolioId ?? "");
    setProgramId(project.programId ?? "");
    setOwnerId(project.ownerId ?? "");
    setPriority(project.priority);
    setStartDate(project.startDate ? project.startDate.slice(0, 10) : "");
    setEndDate(project.endDate ? project.endDate.slice(0, 10) : "");
    setAutoScheduleDates(project.autoScheduleDates ?? true);
    setAutoLaborCosting(project.autoLaborCosting ?? true);
    setError(null);
    setCancelReason("");
    setShowCancelConfirm(false);
    setAddMemberUserId("");
    setCapWarnings([]);
    setCapOverrideReason("");
  }, [project, open]);

  if (!project) return null;

  const filteredPrograms = portfolioId
    ? programs.filter((prg) => !prg.portfolioId || prg.portfolioId === portfolioId)
    : programs;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          portfolioId: portfolioId || null,
          programId: programId || null,
          ownerId: ownerId || null,
          priority,
          startDate: startDate ? `${startDate}T00:00:00.000Z` : null,
          endDate: endDate ? `${endDate}T00:00:00.000Z` : null,
          autoScheduleDates,
          autoLaborCosting,
          budgetCapOverrideReason: capOverrideReason.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.code === "BUDGET_CAP_EXCEEDED") {
          setCapWarnings(Array.isArray(data.budgetCapWarnings) ? data.budgetCapWarnings : []);
          return;
        }
        setError(data.error ?? "保存项目属性失败");
        return;
      }
      setCapWarnings([]);
      setCapOverrideReason("");
      onUpdated(data.project as ProjectDTO);
      onClose();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelProject = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "CANCELLED",
          cancelReason: cancelReason.trim() || "触发止损复审后终止",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "止损终止失败");
        return;
      }
      onUpdated(data.project as ProjectDTO);
      onClose();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  const handleAddMember = async () => {
    if (!addMemberUserId || !onMembersChange || !projectMembers) return;
    setMemberBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: addMemberUserId, role: "MEMBER" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "添加成员失败");
        return;
      }
      const next = [
        ...projectMembers.filter((m) => m.userId !== addMemberUserId),
        data.member as ProjectMemberDTO,
      ];
      onMembersChange(next);
      setAddMemberUserId("");
    } finally {
      setMemberBusy(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!onMembersChange || !projectMembers) return;
    setMemberBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/members?userId=${encodeURIComponent(userId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "移除成员失败");
        return;
      }
      onMembersChange(projectMembers.filter((m) => m.userId !== userId));
    } finally {
      setMemberBusy(false);
    }
  };

  const existingMemberIds = new Set((projectMembers ?? []).map((m) => m.userId));
  const candidateMembers = members.filter((m) => !existingMemberIds.has(m.userId));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`编辑项目属性 · ${project.code}`}
      subtitle="调整归属组合/项目群、负责人、排期口径与项目成员边界"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium">项目名称</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">项目简介</label>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        {!isPersonal ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">所属项目组合</label>
              <Select
                value={portfolioId}
                onChange={(e) => {
                  const nextPtf = e.target.value;
                  setPortfolioId(nextPtf);
                  const curPrg = programs.find((pr) => pr.id === programId);
                  if (curPrg && curPrg.portfolioId && nextPtf && curPrg.portfolioId !== nextPtf) {
                    setProgramId("");
                  }
                }}
              >
                <option value="">未归属组合</option>
                {portfolios.map((ptf) => (
                  <option key={ptf.id} value={ptf.id}>
                    {ptf.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">所属项目群</label>
              <Select
                value={programId}
                onChange={(e) => {
                  const nextPrgId = e.target.value;
                  setProgramId(nextPrgId);
                  const chosen = programs.find((pr) => pr.id === nextPrgId);
                  if (chosen?.portfolioId) {
                    setPortfolioId(chosen.portfolioId);
                  }
                }}
              >
                <option value="">未归属项目群</option>
                {filteredPrograms.map((prg) => (
                  <option key={prg.id} value={prg.id}>
                    {prg.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">项目负责人 (PM)</label>
            <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.user.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">优先级</label>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {(Object.keys(PRIORITY_LABELS) as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">计划开始日期</label>
            <Input
              type="date"
              value={startDate}
              disabled={autoScheduleDates}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">计划结束日期</label>
            <Input
              type="date"
              value={endDate}
              disabled={autoScheduleDates}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 p-3 text-xs">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={autoScheduleDates}
              onChange={(e) => setAutoScheduleDates(e.target.checked)}
              className="mt-0.5 rounded border-[var(--border-strong)]"
            />
            <span>
              <strong className="font-medium text-[var(--foreground)]">自动包络同步 WBS 起止日期</strong>
              <span className="mt-0.5 block text-[var(--muted-foreground)]">
                关闭后可手动锁定项目起止日期，不再受子节点排期变动覆写。
              </span>
            </span>
          </label>
          {!isPersonal ? (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={autoLaborCosting}
                onChange={(e) => setAutoLaborCosting(e.target.checked)}
                className="mt-0.5 rounded border-[var(--border-strong)]"
              />
              <span>
                <strong className="font-medium text-[var(--foreground)]">开启工时自动核算人力成本</strong>
                <span className="mt-0.5 block text-[var(--muted-foreground)]">
                  开启时禁止重复手工录入「人力成本 (LABOR)」费用，防止 AC 双计。
                </span>
              </span>
            </label>
          ) : null}
        </div>

        {capWarnings.length > 0 ? (
          <div className="space-y-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-xs text-[var(--status-danger)]">
            <div className="flex items-start gap-2 font-medium">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" />
              <div className="space-y-1">
                <p>改绑将超出目标项目组合/项目群预算帽，请填写特批理由后二次确认保存：</p>
                <ul className="list-inside list-disc space-y-0.5 text-[var(--status-danger)]">
                  {capWarnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              </div>
            </div>
            <Textarea
              rows={2}
              value={capOverrideReason}
              onChange={(e) => setCapOverrideReason(e.target.value)}
              placeholder="请输入超帽特批理由（将记录至审计日志）"
              className="border-[var(--status-danger-border)] bg-[var(--card-solid)] text-xs"
            />
          </div>
        ) : null}

        {error ? (
          <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
            {error}
          </div>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button
            type="submit"
            disabled={saving || (capWarnings.length > 0 && !capOverrideReason.trim())}
          >
            {saving
              ? "保存中…"
              : capWarnings.length > 0
                ? "确认超帽特批保存"
                : "保存属性"}
          </Button>
        </div>
      </form>

      {!isPersonal && projectMembers && onMembersChange ? (
        <div className="mt-6 space-y-3 border-t border-[var(--border)] pt-5">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            项目成员边界（{projectMembers.length} 人）
          </h3>
          <p className="text-xs text-[var(--muted-foreground)]">
            仅项目成员、项目负责人及 PMO+ 可修改本项目 WBS 任务；普通成员不可跨项目改动或删除阶段节点。
          </p>
          <div className="space-y-1.5">
            {projectMembers.map((pm) => (
              <div
                key={pm.id}
                className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium text-[var(--foreground)]">{pm.user.name}</span>
                  <span className="ml-2 text-[var(--muted-foreground)]">{pm.role === "PM" ? "项目经理" : "成员"}</span>
                </div>
                {pm.userId !== project.ownerId ? (
                  <button
                    type="button"
                    disabled={memberBusy}
                    onClick={() => handleRemoveMember(pm.userId)}
                    className="rounded p-1 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                    aria-label="移出项目"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <span className="text-[11px] text-[var(--muted-foreground)]">负责人</span>
                )}
              </div>
            ))}
          </div>
          {candidateMembers.length > 0 ? (
            <div className="flex gap-2">
              <Select
                value={addMemberUserId}
                onChange={(e) => setAddMemberUserId(e.target.value)}
                className="h-8 flex-1 text-xs"
              >
                <option value="">选择空间成员加入…</option>
                {candidateMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}
                  </option>
                ))}
              </Select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!addMemberUserId || memberBusy}
                onClick={handleAddMember}
              >
                <UserPlus className="h-3.5 w-3.5" />
                加入
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {!isPersonal && canManagePortfolio && project.status !== "CANCELLED" ? (
        <div className="mt-6 space-y-2.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-danger)]">
            <AlertTriangle className="h-4 w-4 text-[var(--status-danger)]" />
            止损终止项目（Kill Criteria）
          </div>
          <p className="text-xs text-[var(--status-danger)]">
            终止后将保留已发生的沉没成本（AC），自动释放剩余未执行预算，并删除/截断未来资源分配记录。
          </p>
          {!showCancelConfirm ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-[var(--status-danger-border)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
              onClick={() => setShowCancelConfirm(true)}
            >
              发起止损终止
            </Button>
          ) : (
            <div className="space-y-2">
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="填写终止原因（如 CPI/SPI 长期低于 0.75，战略转向）"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="bg-[var(--status-danger)] text-[var(--primary-foreground)] hover:bg-[var(--status-danger)]"
                  disabled={saving}
                  onClick={handleCancelProject}
                >
                  确认终止项目
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowCancelConfirm(false)}
                >
                  取消
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </Drawer>
  );
}
