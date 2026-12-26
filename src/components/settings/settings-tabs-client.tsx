"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import type { AuthContextDTO } from "@/types/domain";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { AccountSettingsClient } from "./account-settings-client";
import { WorkspaceSettingsClient } from "./workspace-settings-client";

type Tab = "workspace" | "account";

export function SettingsTabsClient({
  auth,
  initialTab,
}: {
  auth: AuthContextDTO;
  initialTab: Tab;
}) {
  const t = useTranslations("settings");
  const [tab, setTab] = React.useState<Tab>(initialTab);
  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const change = (next: Tab) => {
    setTab(next);
    window.history.replaceState(null, "", next === "account" ? "/settings?tab=account" : "/settings");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <AnimatedTabs
        ariaLabel={t("title")}
        value={tab}
        onChange={change}
        items={[
          { value: "workspace", label: t("tabWorkspace") },
          { value: "account", label: t("tabAccount") },
        ]}
      />
      {tab === "account" ? <AccountSettingsClient user={auth.user} /> : <WorkspaceSettingsClient auth={auth} />}
    </div>
  );
}
