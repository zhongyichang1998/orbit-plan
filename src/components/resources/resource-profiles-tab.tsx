"use client";

import * as React from "react";
import { Pencil } from "lucide-react";
import { getInitials, type ResourceProfileDTO } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface ResourceProfilesTabProps {
  profiles: ResourceProfileDTO[];
  canManage: boolean;
  ratesRedacted?: boolean;
  onEditProfile: (profile: ResourceProfileDTO) => void;
}

export function ResourceProfilesTab({
  profiles,
  canManage,
  ratesRedacted = false,
  onEditProfile,
}: ResourceProfilesTabProps) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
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
              <tr key={p.userId} className="hover:bg-[var(--muted)]">
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-[var(--primary-foreground)] shadow-sm">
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
                  {p.department?.name ?? (
                    <span className="text-[var(--muted-foreground)]">未分配</span>
                  )}
                </td>
                <td className="px-4 py-3.5 text-xs text-[var(--foreground)]">
                  {p.jobRole?.name ?? (
                    <span className="text-[var(--muted-foreground)]">未设定</span>
                  )}
                </td>
                <td className="px-4 py-3.5">
                  {ratesRedacted ? (
                    <span className="text-xs text-[var(--muted-foreground)]">—</span>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs font-medium tabular-nums text-[var(--foreground)]">
                      <span>¥{p.effectiveHourlyRate}/h</span>
                      {p.hourlyRateOverride !== null ? (
                        <Badge
                          variant="neutral"
                          className="border border-[var(--primary)]/25 bg-[var(--secondary)] text-[10px] text-[var(--secondary-foreground)]"
                        >
                          覆盖
                        </Badge>
                      ) : null}
                    </div>
                  )}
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
                          className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[11px] text-[var(--foreground)]"
                        >
                          {s}
                        </span>
                      ))
                    )}
                  </div>
                </td>
                <td className="px-5 py-3.5 text-right">
                  {canManage ? (
                    <Button size="sm" variant="outline" onClick={() => onEditProfile(p)}>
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
  );
}
