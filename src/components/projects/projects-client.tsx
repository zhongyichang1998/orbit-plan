"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Calendar,
  FolderKanban,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
} from "lucide-react";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_STYLES,
  RAG_DOT_STYLES,
  RAG_LABELS,
  TEMPLATE_LABELS,
  type MemberDTO,
  type PortfolioDTO,
  type Priority,
  type ProgramDTO,
  type ProjectDTO,
  type ProjectStatus,
  type ProjectTemplate,
  type RagStatus,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ProjectEditDrawer } from "@/components/projects/project-edit-drawer";

interface ProjectsClientProps {
  initialProjects: ProjectDTO[];
  members: MemberDTO[];
  portfolios: PortfolioDTO[];
  programs: ProgramDTO[];
  currentUserId: string;
  canCreate: boolean;
  canManagePortfolio: boolean;
  enforceDemandIntake: boolean;
  isPersonal: boolean;
}

const STATUS_TABS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "全部" },
  { value: "ACTIVE", label: "进行中" },
  { value: "PLANNING", label: "规划中" },
  { value: "ON_HOLD", label: "已暂停" },
  { value: "COMPLETED", label: "已完成" },
  { value: "CANCELLED", label: "已终止" },
];

export function ProjectsClient({
  initialProjects,
  members,
  portfolios,
  programs,
  currentUserId,
  canCreate,
  canManagePortfolio,
  enforceDemandIntake,
  isPersonal,
}: ProjectsClientProps) {
  const router = useRouter();
  const [projects, setProjects] = React.useState<ProjectDTO[]>(initialProjects);
  const [viewMode, setViewMode] = React.useState<"card" | "table">("card");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [search, setSearch] = React.useState("");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const demandGateActive = !isPersonal && enforceDemandIntake && !canManagePortfolio;
  const [status, setStatus] = React.useState<ProjectStatus>(demandGateActive ? "PLANNING" : "ACTIVE");
  const [editingProject, setEditingProject] = React.useState<ProjectDTO | null>(null);
  const [ragStatus, setRagStatus] = React.useState<RagStatus>("GREEN");
  const [priority, setPriority] = React.useState<Priority>("MEDIUM");
  const [ownerId, setOwnerId] = React.useState(currentUserId);
  const [startDate, setStartDate] = React.useState(() => format(new Date(), "yyyy-MM-dd"));
  const [endDate, setEndDate] = React.useState("");
  const [template, setTemplate] = React.useState<ProjectTemplate>("AGILE");
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const openCreateModal = () => {
    const seq = String(projects.length + 1).padStart(3, "0");
    const prefix = isPersonal ? "PER" : "PRJ";
    setCode(`${prefix}-${new Date().getFullYear()}-${seq}`);
    setName("");
    setDescription("");
    setStatus(demandGateActive ? "PLANNING" : "ACTIVE");
    setRagStatus("GREEN");
    setPriority("MEDIUM");
    setOwnerId(currentUserId);
    setStartDate(format(new Date(), "yyyy-MM-dd"));
    setEndDate("");
    setTemplate("AGILE");
    setFormError(null);
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          description: description || null,
          status,
          ragStatus,
          priority,
          ownerId: ownerId || null,
          startDate: startDate ? `${startDate}T00:00:00.000Z` : null,
          endDate: endDate ? `${endDate}T00:00:00.000Z` : null,
          template,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "创建项目失败");
        return;
      }
      const created = data.project as ProjectDTO;
      setProjects((prev) => [created, ...prev]);
      setCreateOpen(false);
      router.push(`/projects/${created.id}`);
      router.refresh();
    } catch {
      setFormError("网络异常，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = React.useMemo(() => {
    return projects.filter((p) => {
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !p.name.toLowerCase().includes(q) &&
          !p.code.toLowerCase().includes(q) &&
          !(p.description ?? "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [projects, statusFilter, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">
            {isPersonal ? "个人项目" : "项目管理"}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {isPersonal
              ? "用轻量级 WBS 与甘特图管理跨周的个人目标与副业项目"
              : "支持敏捷与瀑布模板创建项目，统一进入 WBS 树、看板与甘特图联动管理"}
          </p>
        </div>

        {canCreate ? (
          <Button type="button" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            新建项目
          </Button>
        ) : null}
      </div>

      {/* Filters & View Switch */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] p-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                statusFilter === tab.value
                  ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative min-w-[200px] flex-1 md:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
            <Input
              placeholder="搜索项目编号或名称…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>

          <div className="flex rounded-lg border border-[var(--border)] bg-[var(--card)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("card")}
              aria-label="卡片视图"
              className={cn(
                "rounded-md p-1.5 transition-colors",
                viewMode === "card"
                  ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="表格视图"
              className={cn(
                "rounded-md p-1.5 transition-colors",
                viewMode === "table"
                  ? "bg-[var(--secondary)] text-[var(--secondary-foreground)]"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)]/70 py-16 text-center">
          <FolderKanban className="h-8 w-8 text-slate-300" />
          <div className="text-sm font-medium text-[var(--foreground)]">暂无匹配的项目</div>
          <p className="text-xs text-[var(--muted-foreground)]">
            {canCreate ? "点击右上角「新建项目」，从敏捷/瀑布模板快速启动" : "请联系项目经理创建项目"}
          </p>
        </div>
      ) : viewMode === "card" ? (
        <div className="orbit-stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => (
            <Link key={project.id} href={`/projects/${project.id}`} className="group block">
              <Card interactive className="h-full border-[var(--border)] group-hover:border-[var(--primary)]/35">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[var(--muted-foreground)]">
                      {project.code}
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]"
                        title={`健康度：${RAG_LABELS[project.ragStatus]}`}
                      >
                        <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[project.ragStatus])} />
                        {RAG_LABELS[project.ragStatus]}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          PROJECT_STATUS_STYLES[project.status]
                        )}
                      >
                        {PROJECT_STATUS_LABELS[project.status]}
                      </span>
                      {isPersonal || canManagePortfolio || project.ownerId === currentUserId ? (
                        <button
                          type="button"
                          aria-label={`编辑 ${project.name}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setEditingProject(project);
                          }}
                          className="rounded p-1 text-slate-400 transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <CardTitle className="line-clamp-1 pt-1 text-base group-hover:text-[var(--primary)]">
                    {project.name}
                  </CardTitle>
                  <CardDescription className="line-clamp-2 min-h-[36px] text-xs">
                    {project.description || "暂无项目简介"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--muted-foreground)]">整体进度</span>
                      <span className="font-semibold tabular-nums text-[var(--foreground)]">
                        {project.progress}%
                      </span>
                    </div>
                    <Progress value={project.progress} />
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)]">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {project.endDate ? format(new Date(project.endDate), "yyyy-MM-dd") : "未设截止"}
                    </span>
                    <span>
                      任务 {project.doneTaskCount}/{project.taskCount} · 里程碑 {project.milestoneCount}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-slate-50/70 text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="px-5 py-3 font-medium">项目</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium">健康度</th>
                <th className="px-4 py-3 font-medium">优先级</th>
                <th className="px-4 py-3 font-medium">负责人</th>
                <th className="px-4 py-3 font-medium">进度</th>
                <th className="px-5 py-3 text-right font-medium">计划周期</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((project) => (
                <tr key={project.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <Link
                      href={`/projects/${project.id}`}
                      className="font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                    >
                      {project.name}
                    </Link>
                    <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      {project.code}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-xs font-medium",
                        PROJECT_STATUS_STYLES[project.status]
                      )}
                    >
                      {PROJECT_STATUS_LABELS[project.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <span className={cn("h-2 w-2 rounded-full", RAG_DOT_STYLES[project.ragStatus])} />
                      {RAG_LABELS[project.ragStatus]}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        PRIORITY_STYLES[project.priority]
                      )}
                    >
                      {PRIORITY_LABELS[project.priority]}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[var(--muted-foreground)]">
                    {project.owner?.name ?? "—"}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <Progress value={project.progress} className="w-20" />
                      <span className="text-xs font-medium tabular-nums">{project.progress}%</span>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right text-xs tabular-nums text-[var(--muted-foreground)]">
                    <div className="inline-flex items-center gap-2">
                      <span>
                        {project.startDate ? format(new Date(project.startDate), "yyyy-MM-dd") : "—"} ~{" "}
                        {project.endDate ? format(new Date(project.endDate), "yyyy-MM-dd") : "—"}
                      </span>
                      {isPersonal || canManagePortfolio || project.ownerId === currentUserId ? (
                        <button
                          type="button"
                          aria-label={`编辑 ${project.name}`}
                          onClick={() => setEditingProject(project)}
                          className="rounded p-1 text-slate-400 hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Project Wizard Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建项目"
        description="选择项目模板可自动生成标准 WBS 阶段、任务与里程碑排期"
        className="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">项目编号</label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} required />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-[var(--foreground)]">项目名称</label>
              <Input
                placeholder="例如：新一代客服平台升级"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">项目简介</label>
            <Textarea
              placeholder="阐述项目目标、范围与核心交付物"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground)]">初始化模板</label>
            <div className="grid gap-2 sm:grid-cols-3">
              {(["BLANK", "AGILE", "WATERFALL"] as ProjectTemplate[]).map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => setTemplate(tpl)}
                  className={cn(
                    "rounded-lg border p-2.5 text-left transition-colors",
                    template === tpl
                      ? "border-[var(--primary)] bg-[var(--secondary)]/60"
                      : "border-[var(--border)] hover:bg-[var(--muted)]"
                  )}
                >
                  <div className="text-xs font-semibold text-[var(--foreground)]">
                    {TEMPLATE_LABELS[tpl].label}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-[var(--muted-foreground)]">
                    {TEMPLATE_LABELS[tpl].description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">状态</label>
              <Select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              >
                <option value="PLANNING">规划中</option>
                {!demandGateActive ? (
                  <>
                    <option value="ACTIVE">进行中</option>
                    <option value="ON_HOLD">已暂停</option>
                    <option value="COMPLETED">已完成</option>
                  </>
                ) : null}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">健康度（RAG）</label>
              <Select
                value={ragStatus}
                onChange={(e) => setRagStatus(e.target.value as RagStatus)}
              >
                <option value="GREEN">正常（绿灯）</option>
                <option value="AMBER">预警（黄灯）</option>
                <option value="RED">风险（红灯）</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">优先级</label>
              <Select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                <option value="URGENT">紧急</option>
                <option value="HIGH">高</option>
                <option value="MEDIUM">中</option>
                <option value="LOW">低</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">负责人</label>
              <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">计划开始</label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground)]">计划结束</label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          {formError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "创建中…" : "创建并进入项目"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ProjectEditDrawer
        open={Boolean(editingProject)}
        onClose={() => setEditingProject(null)}
        project={editingProject}
        members={members}
        portfolios={portfolios}
        programs={programs}
        canManagePortfolio={canManagePortfolio}
        isPersonal={isPersonal}
        onUpdated={(updated) => {
          setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          router.refresh();
        }}
      />
    </div>
  );
}
