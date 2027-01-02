"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AiBriefPerspective } from "@/lib/ai/types";
import {
  getAvailableDashboardPerspectives,
  resolveDefaultDashboardPerspective,
  type DashboardPerspective,
} from "@/lib/dashboard-role";
import {
  DASHBOARD_PERSPECTIVE_META,
  type DashboardViewProps,
} from "@/components/dashboard/dashboard-types";
import { InvestorDashboardView } from "@/components/dashboard/investor-dashboard-view";
import { PmoDashboardView } from "@/components/dashboard/pmo-dashboard-view";
import { PmMemberDashboardView } from "@/components/dashboard/pm-member-dashboard-view";
import { AiExecutiveBriefDrawer } from "@/components/dashboard/ai-executive-brief-drawer";

export type DashboardOverviewProps = DashboardViewProps;

export function DashboardOverview(props: DashboardViewProps) {
  const { workspaceName, workspaceRole } = props;
  const t = useTranslations("dashboard");
  const available = React.useMemo(
    () => getAvailableDashboardPerspectives(workspaceRole),
    [workspaceRole]
  );
  const [perspective, setPerspective] = React.useState<DashboardPerspective>(() =>
    resolveDefaultDashboardPerspective(workspaceRole)
  );

  React.useEffect(() => {
    setPerspective(resolveDefaultDashboardPerspective(workspaceRole));
  }, [workspaceRole]);

  const activePerspective = available.includes(perspective) ? perspective : available[0];
  const meta = DASHBOARD_PERSPECTIVE_META[activePerspective];
  const [briefOpen, setBriefOpen] = React.useState(false);
  const canShowBrief =
    props.workspaceType === "ENTERPRISE" && props.canManagePortfolio &&
    (activePerspective === "investor" || activePerspective === "pmo");
  const briefPerspective: AiBriefPerspective = activePerspective === "pmo" ? "pmo" : "investor";

  return (
    <div className="space-y-[var(--density-gap)]">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <div className="mb-1 text-xs font-medium text-[var(--subtle-foreground)]">
            {t("workspaceOverview", { workspace: workspaceName })}
          </div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[var(--foreground)]">
            {meta.label}
          </h1>
          <p className="mt-1 text-[13px] text-[var(--muted-foreground)]">{meta.tagline}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {available.length > 1 ? (
            <div
              role="group"
              aria-label="视角切换"
              className="inline-flex rounded-full border border-[var(--border)] bg-[var(--muted)] p-[3px] text-xs"
            >
              {available.map((option) => {
                const selected = option === activePerspective;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPerspective(option)}
                    className={cn(
                      "rounded-full px-3 py-1 font-medium transition-all",
                      selected
                        ? "bg-[var(--pill-active-bg)] text-[var(--foreground)] shadow-[var(--pill-active-shadow)]"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    )}
                  >
                    {DASHBOARD_PERSPECTIVE_META[option].label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {canShowBrief ? (
            <button
              type="button"
              onClick={() => setBriefOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3.5 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
            >
              <Sparkles className="h-4 w-4 text-[var(--primary)]" />
              {activePerspective === "pmo" ? "AI 治理简报" : "AI 经营简报"}
            </button>
          ) : null}
          <Link
            href="/governance"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--card-solid)] px-3.5 text-[13px] font-medium text-[var(--foreground)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--muted)]"
          >
            <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
            {t("governanceLink")}
          </Link>
          <Link
            href="/projects"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-all hover:-translate-y-px hover:bg-[var(--primary-hover)]"
          >
            {t("projectsLink")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {activePerspective === "investor" ? (
        <InvestorDashboardView {...props} />
      ) : activePerspective === "pmo" ? (
        <PmoDashboardView {...props} />
      ) : (
        <PmMemberDashboardView {...props} perspective={activePerspective} />
      )}

      {canShowBrief ? (
        <AiExecutiveBriefDrawer
          open={briefOpen}
          onClose={() => setBriefOpen(false)}
          perspective={briefPerspective}
          workspaceName={workspaceName}
          todayUtcKey={props.todayUtcKey}
        />
      ) : null}
    </div>
  );
}
