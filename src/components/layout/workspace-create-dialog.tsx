"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface WorkspaceCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBeforeNavigate: () => void;
}

export function WorkspaceCreateDialog({
  open,
  onOpenChange,
  onBeforeNavigate,
}: WorkspaceCreateDialogProps) {
  const router = useRouter();
  const tShell = useTranslations("shell");
  const [newWsName, setNewWsName] = React.useState("");
  const [newWsDesc, setNewWsDesc] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const handleCreateEnterpriseWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/v1/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newWsName, description: newWsDesc || null, switchToNew: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error ?? tShell("createWorkspaceFailed"));
        return;
      }
      toast.success(tShell("createdWorkspace", { name: newWsName }));
      onOpenChange(false);
      setNewWsName("");
      setNewWsDesc("");
      onBeforeNavigate();
      router.push("/dashboard");
      router.refresh();
    } catch {
      setCreateError(tShell("networkError"));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={tShell("createWorkspace")}
      description={tShell("createWorkspaceDesc")}
    >
      <form onSubmit={handleCreateEnterpriseWorkspace} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="ws-name" className="text-xs font-medium text-[var(--foreground)]">
            {tShell("workspaceNameLabel")}
          </label>
          <Input
            id="ws-name"
            placeholder={tShell("workspaceNamePlaceholder")}
            value={newWsName}
            onChange={(e) => setNewWsName(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ws-desc" className="text-xs font-medium text-[var(--foreground)]">
            {tShell("workspaceDescLabel")}
          </label>
          <Textarea
            id="ws-desc"
            placeholder={tShell("workspaceDescPlaceholder")}
            value={newWsDesc}
            onChange={(e) => setNewWsDesc(e.target.value)}
          />
        </div>
        {createError ? (
          <div className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
            {createError}
          </div>
        ) : null}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {tShell("cancel")}
          </Button>
          <Button type="submit" disabled={creating}>
            {creating ? tShell("creating") : tShell("createAndSwitch")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
