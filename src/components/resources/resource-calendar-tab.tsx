"use client";

import * as React from "react";
import { CalendarDays, CalendarRange, Plus, Trash2 } from "lucide-react";
import type {
  ResourceProfileDTO,
  UserTimeOffDTO,
  WorkspaceHolidayDTO,
} from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";

interface ResourceCalendarTabProps {
  holidays: WorkspaceHolidayDTO[];
  timeOffs: UserTimeOffDTO[];
  profiles: ResourceProfileDTO[];
  initialWeekAnchor: string;
  currentUserId: string;
  canManage: boolean;
  canEditTask: boolean;
  onHolidaySaved: (holiday: WorkspaceHolidayDTO) => void;
  onHolidayDeleted: (holidayId: string) => void;
  onTimeOffSaved: (timeOff: UserTimeOffDTO) => void;
  onTimeOffDeleted: (timeOffId: string) => void;
  onNotice: (type: "ok" | "err", text: string) => void;
  onClearFeedback: () => void;
}

export function ResourceCalendarTab({
  holidays,
  timeOffs,
  profiles,
  initialWeekAnchor,
  currentUserId,
  canManage,
  canEditTask,
  onHolidaySaved,
  onHolidayDeleted,
  onTimeOffSaved,
  onTimeOffDeleted,
  onNotice,
  onClearFeedback,
}: ResourceCalendarTabProps) {
  const [hDate, setHDate] = React.useState(initialWeekAnchor);
  const [hName, setHName] = React.useState("");
  const [hIsWorkday, setHIsWorkday] = React.useState(false);
  const [savingHoliday, setSavingHoliday] = React.useState(false);

  const [ptoUserId, setPtoUserId] = React.useState(currentUserId || profiles[0]?.userId || "");
  const [ptoStart, setPtoStart] = React.useState(initialWeekAnchor);
  const [ptoEnd, setPtoEnd] = React.useState(initialWeekAnchor);
  const [ptoReason, setPtoReason] = React.useState("");
  const [savingPto, setSavingPto] = React.useState(false);

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hDate || !hName.trim()) return;
    setSavingHoliday(true);
    onClearFeedback();
    try {
      const res = await fetch("/api/v1/workspaces/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: hDate, name: hName.trim(), isWorkday: hIsWorkday }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotice("err", data.error ?? "保存节假日失败");
        return;
      }
      const saved = data.holiday as WorkspaceHolidayDTO;
      onHolidaySaved(saved);
      setHName("");
      onNotice("ok", `已保存企业工作日历记录：${saved.date.slice(0, 10)} ${saved.name}`);
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleDeleteHoliday = async (holidayId: string) => {
    const res = await fetch(`/api/v1/workspaces/holidays/${holidayId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      onNotice("err", data.error ?? "删除节假日失败");
      return;
    }
    onHolidayDeleted(holidayId);
    onNotice("ok", "已移除该工作日历记录，热力图产能已重算");
  };

  const handleAddTimeOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ptoStart || !ptoEnd) return;
    setSavingPto(true);
    onClearFeedback();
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
        onNotice("err", data.error ?? "登记休假失败");
        return;
      }
      const saved = data.timeOff as UserTimeOffDTO;
      onTimeOffSaved(saved);
      setPtoReason("");
      onNotice(
        "ok",
        `已登记休假：${saved.user?.name ?? ""} ${saved.startDate.slice(0, 10)} ~ ${saved.endDate.slice(0, 10)}`
      );
    } finally {
      setSavingPto(false);
    }
  };

  const handleDeleteTimeOff = async (timeOffId: string) => {
    const res = await fetch(`/api/v1/resources/time-off/${timeOffId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      onNotice("err", data.error ?? "删除休假记录失败");
      return;
    }
    onTimeOffDeleted(timeOffId);
    onNotice("ok", "已移除该休假记录，热力图产能已重算");
  };

  return (
    <div key="calendar" className="orbit-panel-in grid gap-6 lg:grid-cols-2">
      {/* Workspace Holidays & Makeup Workdays */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="h-4 w-4 text-[var(--status-warning)]" />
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
              className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-3.5"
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
                    className="rounded border-[var(--border)]"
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
                        <span className="font-medium text-[var(--foreground)]">{holiday.name}</span>
                        <span
                          className={cn(
                            "rounded-full border px-1.5 py-0 text-[10px] font-medium",
                            holiday.isWorkday
                              ? "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]"
                              : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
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
                        className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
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
              className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-3.5"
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
                  <label className="text-[11px] font-medium text-[var(--foreground)]">
                    开始日期
                  </label>
                  <Input
                    type="date"
                    value={ptoStart}
                    onChange={(e) => setPtoStart(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--foreground)]">
                    结束日期
                  </label>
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
              <EmptyState compact title="暂无个人休假记录" description="登记请假后，产能热力图将自动扣减对应周可用工时。" />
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
                          className="h-7 w-7 p-0 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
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
  );
}
