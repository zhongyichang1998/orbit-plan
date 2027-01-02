"use client";

import * as React from "react";
import { Briefcase, Building2, Pencil, Plus, Trash2 } from "lucide-react";
import type { DepartmentDTO, JobRoleDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

interface ResourceOrgTabProps {
  departments: DepartmentDTO[];
  jobRoles: JobRoleDTO[];
  canManage: boolean;
  ratesRedacted?: boolean;
  onOpenDeptDialog: (dept?: DepartmentDTO) => void;
  onDeleteDept: (dept: DepartmentDTO) => void;
  onOpenRoleDialog: (role?: JobRoleDTO) => void;
  onDeleteRole: (role: JobRoleDTO) => void;
}

export function ResourceOrgTab({
  departments,
  jobRoles,
  canManage,
  ratesRedacted = false,
  onOpenDeptDialog,
  onDeleteDept,
  onOpenRoleDialog,
  onDeleteRole,
}: ResourceOrgTabProps) {
  return (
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
            <Button size="sm" onClick={() => onOpenDeptDialog()}>
              <Plus className="h-3.5 w-3.5" />
              新增部门
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2.5">
          {departments.length === 0 ? (
            <EmptyState compact title="暂无部门数据" description="添加部门后可按组织筛选产能负载。" />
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
                      <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted-foreground)]">
                        {dept.code}
                      </span>
                    ) : null}
                    <span className="text-[11px] tabular-nums text-[var(--muted-foreground)]">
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
                      className="h-8 w-8 p-0"
                      aria-label="编辑部门"
                      onClick={() => onOpenDeptDialog(dept)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                      aria-label="删除部门"
                      onClick={() => onDeleteDept(dept)}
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
              <Briefcase className="h-4 w-4 text-[var(--status-success)]" />
              岗位角色与标准费率
            </CardTitle>
            <CardDescription>工时审批与后续项目成本 EVM 核算依据</CardDescription>
          </div>
          {canManage ? (
            <Button size="sm" onClick={() => onOpenRoleDialog()}>
              <Plus className="h-3.5 w-3.5" />
              新增岗位
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2.5">
          {jobRoles.length === 0 ? (
            <EmptyState compact title="暂无岗位费率数据" description="配置标准费率后用于工时与 EVM 成本核算。" />
          ) : (
            jobRoles.map((role) => (
              <div
                key={role.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border)] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--foreground)]">{role.name}</span>
                    <span className="rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--status-success)]">
                      {ratesRedacted ? "—" : `¥${role.hourlyRate}/h`}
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
                      onClick={() => onOpenRoleDialog(role)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                      aria-label="删除岗位"
                      onClick={() => onDeleteRole(role)}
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
  );
}
