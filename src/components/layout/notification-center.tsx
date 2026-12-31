"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  NOTIFICATION_TYPE_STYLES,
  type AuthContextDTO,
  type NotificationDTO,
} from "@/types/domain";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

interface NotificationCenterProps {
  auth: AuthContextDTO;
  initialUnreadNotifications: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBeforeNavigate: () => void;
}

export function NotificationCenter({
  auth,
  initialUnreadNotifications,
  open,
  onOpenChange,
  onBeforeNavigate,
}: NotificationCenterProps) {
  const router = useRouter();
  const tShell = useTranslations("shell");
  const tDomain = useTranslations("domain");
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadNotifications);
  const [notifFilter, setNotifFilter] = React.useState<"all" | "unread">("all");
  const [notifications, setNotifications] = React.useState<NotificationDTO[]>([]);
  const [notifLoading, setNotifLoading] = React.useState(false);

  React.useEffect(() => {
    setUnreadCount(initialUnreadNotifications);
  }, [initialUnreadNotifications, auth.activeWorkspace.id]);

  const applyUnread = (next: NotificationDTO[], count: number) => {
    setNotifications(next);
    setUnreadCount(count);
  };

  const loadNotifications = React.useCallback(async (filter: "all" | "unread") => {
    setNotifLoading(true);
    try {
      const res = await fetch(`/api/v1/notifications?filter=${filter}&limit=30`);
      if (res.ok) {
        const data = (await res.json()) as { notifications: NotificationDTO[]; unreadCount: number };
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      }
    } finally {
      setNotifLoading(false);
    }
  }, []);

  const openNotificationDrawer = () => {
    onOpenChange(true);
    void loadNotifications(notifFilter);
  };

  const handleNotifFilterChange = (next: "all" | "unread") => {
    setNotifFilter(next);
    void loadNotifications(next);
  };

  const handleMarkAllRead = async () => {
    const res = await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_ALL_READ" }),
    });
    if (res.ok) {
      const data = (await res.json()) as { unreadCount: number };
      const nowIso = new Date().toISOString();
      applyUnread(
        notifFilter === "unread"
          ? []
          : notifications.map((n) => ({ ...n, readAt: n.readAt ?? nowIso })),
        data.unreadCount
      );
      toast.success(tShell("notifAllMarkedRead"));
    }
  };

  const handleMarkRead = async (notif: NotificationDTO, navigate = false) => {
    if (!notif.readAt) {
      const res = await fetch(`/api/v1/notifications/${notif.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ read: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as { unreadCount: number };
        const nowIso = new Date().toISOString();
        applyUnread(
          notifFilter === "unread"
            ? notifications.filter((item) => item.id !== notif.id)
            : notifications.map((item) =>
                item.id === notif.id ? { ...item, readAt: item.readAt ?? nowIso } : item
              ),
          data.unreadCount
        );
      }
    }
    if (navigate && notif.linkUrl) {
      onOpenChange(false);
      onBeforeNavigate();
      router.push(notif.linkUrl);
    }
  };

  const handleDeleteNotif = async (id: string) => {
    const res = await fetch(`/api/v1/notifications/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { unreadCount: number };
      applyUnread(notifications.filter((item) => item.id !== id), data.unreadCount);
      toast.success(tShell("notifDeleted"));
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={openNotificationDrawer}
        aria-label={tShell("notifications")}
        title={tShell("notifications")}
        className="group relative flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--card-solid)] text-[var(--muted-foreground)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] active:scale-95"
      >
        <Bell className="h-4 w-4 transition-transform duration-200 group-hover:rotate-6" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-danger)] px-1 font-mono text-[10px] font-semibold leading-none text-[var(--background)] ring-2 ring-[var(--background)]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      <Drawer
        open={open}
        onClose={() => onOpenChange(false)}
        title={tShell("notifCenterTitle")}
        subtitle={tShell("notifUnreadSummary", { workspace: auth.activeWorkspace.name, count: unreadCount })}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--muted)] p-[3px] text-xs">
              {(["all", "unread"] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => handleNotifFilterChange(filter)}
                  className={cn(
                    "rounded-full px-3 py-1 font-medium transition-all",
                    notifFilter === filter
                      ? "bg-[var(--pill-active-bg)] text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                      : "text-[var(--muted-foreground)]"
                  )}
                >
                  {filter === "all" ? tShell("notifFilterAll") : tShell("notifFilterUnread", { count: unreadCount })}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={handleMarkAllRead}>
                  <CheckCheck className="h-3.5 w-3.5" />
                  {tShell("notifMarkAllRead")}
                </Button>
              ) : null}
              <Link
                href="/governance?tab=notifications"
                onClick={() => onOpenChange(false)}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                {tShell("viewAll")}
              </Link>
            </div>
          </div>

          {notifLoading ? (
            <div className="space-y-3 py-2">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : notifications.length === 0 ? (
            <EmptyState
              compact
              title={notifFilter === "unread" ? tShell("notifEmptyUnreadTitle") : tShell("notifEmptyAllTitle")}
              description={notifFilter === "unread" ? tShell("notifEmptyUnreadDesc") : tShell("notifEmptyAllDesc")}
            />
          ) : (
            <div className="orbit-stagger space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={cn(
                    "surface-interactive rounded-2xl border p-3.5",
                    n.readAt
                      ? "border-[var(--border)] bg-[var(--card-solid)]"
                      : "border-[var(--primary)]/25 bg-[var(--secondary)]"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", NOTIFICATION_TYPE_STYLES[n.type])}>
                      {tDomain(`notificationTypes.${n.type}`)}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono text-[11px] text-[var(--subtle-foreground)]">
                        {n.createdAt.slice(5, 16).replace("T", " ")}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteNotif(n.id)}
                        aria-label={tShell("notifDelete")}
                        className="rounded-md p-0.5 text-[var(--subtle-foreground)] transition-colors hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n, Boolean(n.linkUrl))}
                    className="mt-2 block w-full text-left"
                  >
                    <div className="text-xs font-semibold text-[var(--foreground)] hover:text-[var(--primary)]">
                      {!n.readAt ? (
                        <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--status-danger)] align-middle" />
                      ) : null}
                      {n.title}
                    </div>
                    {n.body ? (
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--muted-foreground)]">{n.body}</p>
                    ) : null}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Drawer>
    </>
  );
}
