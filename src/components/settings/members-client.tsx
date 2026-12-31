"use client";

import * as React from "react";
import { formatUtcDateKey } from "@/lib/date-key";
import { Plus, Trash2, Users } from "lucide-react";
import {
  getInitials,
  ROLE_LABELS,
  type MemberDTO,
  type WorkspaceRole,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

interface MembersClientProps {
  workspaceId: string;
  workspaceName: string;
  currentUserId: string;
  currentRole: WorkspaceRole;
  canManage: boolean;
  initialMembers: MemberDTO[];
}

const ROLE_OPTIONS: WorkspaceRole[] = [
  "OWNER",
  "ADMIN",
  "PMO",
  "PROJECT_MANAGER",
  "MEMBER",
  "VIEWER",
];

export function MembersClient({
  workspaceId,
  workspaceName,
  currentUserId,
  currentRole,
  canManage,
  initialMembers,
}: MembersClientProps) {
  const [members, setMembers] = React.useState<MemberDTO[]>(initialMembers);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<WorkspaceRole>("MEMBER");
  const [adding, setAdding] = React.useState(false);
  const [message, setMessage] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/workspaces/${workspaceId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          email: email.trim(),
          role,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error ?? "添加成员失败" });
        return;
      }
      setMembers((prev) => [...prev, data.member as MemberDTO]);
      setName("");
      setEmail("");
      setRole("MEMBER");
      setMessage({
        type: "ok",
        text: "成员已加入（若为新邮箱账号，默认初始密码为 Orbit1234!，请提醒其登录后修改）",
      });
    } catch {
      setMessage({ type: "err", text: "网络异常，请重试" });
    } finally {
      setAdding(false);
    }
  };

  const handleChangeRole = async (memberId: string, nextRole: WorkspaceRole) => {
    setMessage(null);
    const res = await fetch(`/api/v1/workspaces/${workspaceId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: nextRole }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data.error ?? "修改角色失败" });
      return;
    }
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? (data.member as MemberDTO) : m))
    );
    setMessage({ type: "ok", text: "成员角色已更新" });
  };

  const handleRemove = async (member: MemberDTO) => {
    if (!window.confirm(`确定将「${member.user.name}」移出当前空间吗？`)) return;
    setMessage(null);
    const res = await fetch(`/api/v1/workspaces/${workspaceId}/members/${member.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data.error ?? "移除成员失败" });
      return;
    }
    setMembers((prev) => prev.filter((m) => m.id !== member.id));
    setMessage({ type: "ok", text: "已移除该成员" });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">
          成员与角色权限
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          管理「{workspaceName}」的组织成员与 6 级 RBAC 权限矩阵
        </p>
      </div>

      {canManage ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">添加 / 邀请成员</CardTitle>
            <CardDescription>
              输入已注册邮箱可直接加入；输入新邮箱将自动创建账号（默认密码 Orbit1234!）
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddMember} className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <Input
                  placeholder="姓名（新用户可选）"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="sm:col-span-4">
                <Input
                  type="email"
                  placeholder="成员邮箱 *"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <Select
                  value={role}
                  onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                >
                  {ROLE_OPTIONS.filter((r) => currentRole === "OWNER" || r !== "OWNER").map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" className="w-full" disabled={adding}>
                  <Plus className="h-4 w-4" />
                  添加
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {message ? (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            message.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
              : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--primary)]" />
            <CardTitle className="text-base">当前成员列表（{members.length}）</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-y border-[var(--border)] bg-[var(--muted)]/60 text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="px-6 py-2.5 font-medium">成员</th>
                <th className="px-4 py-2.5 font-medium">角色</th>
                <th className="px-4 py-2.5 font-medium">加入时间</th>
                <th className="px-6 py-2.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {members.map((member) => {
                const isSelf = member.userId === currentUserId;
                const lockedOwner = member.role === "OWNER" && currentRole !== "OWNER";

                return (
                  <tr key={member.id} className="hover:bg-[var(--muted)]/60">
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-xs font-semibold text-[var(--primary-foreground)] shadow-sm">
                          {getInitials(member.user.name)}
                        </div>
                        <div>
                          <div className="text-sm font-medium text-[var(--foreground)]">
                            {member.user.name}
                            {isSelf ? (
                              <span className="ml-1.5 text-[11px] font-normal text-[var(--muted-foreground)]">
                                （我）
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-[var(--muted-foreground)]">
                            {member.user.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {canManage && !lockedOwner ? (
                        <Select
                          value={member.role}
                          onChange={(e) =>
                            handleChangeRole(member.id, e.target.value as WorkspaceRole)
                          }
                          className="h-8 w-32 text-xs"
                        >
                          {ROLE_OPTIONS.filter((r) => currentRole === "OWNER" || r !== "OWNER").map(
                            (r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            )
                          )}
                        </Select>
                      ) : (
                        <span className="rounded-md bg-[var(--muted)] px-2 py-1 text-xs font-medium text-[var(--foreground)]">
                          {ROLE_LABELS[member.role]}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-[var(--muted-foreground)]">
                      {formatUtcDateKey(member.joinedAt)}
                    </td>
                    <td className="px-6 py-3 text-right">
                      {canManage && !lockedOwner && !isSelf ? (
                        <button
                          type="button"
                          onClick={() => handleRemove(member)}
                          className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                          title="移除成员"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--muted-foreground)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
