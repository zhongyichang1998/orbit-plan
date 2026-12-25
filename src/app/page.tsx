import { getTranslations } from "next-intl/server";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Circle,
  Clock,
  Database,
  Layers,
  Orbit,
  User,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

interface PhaseItem {
  code: string;
  title: string;
  description: string;
  status: "completed" | "next" | "planned";
}

async function getSystemStats() {
  try {
    const [workspaces, users, memberships] = await Promise.all([
      prisma.workspace.count(),
      prisma.user.count(),
      prisma.workspaceMember.count(),
    ]);
    return {
      connected: true,
      workspaces,
      users,
      memberships,
    };
  } catch {
    return {
      connected: false,
      workspaces: null,
      users: null,
      memberships: null,
    };
  }
}

export default async function HomePage() {
  const t = await getTranslations();
  const stats = await getSystemStats();

  const personalItems = t.raw("architecture.personal.items") as string[];
  const enterpriseItems = t.raw("architecture.enterprise.items") as string[];
  const phases = t.raw("roadmap.phases") as PhaseItem[];

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--card)]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm">
              <Orbit className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                {t("brand.name")}
              </div>
              <div className="text-xs text-[var(--muted-foreground)]">v0.1.0 · Phase 0</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Badge variant={stats.connected ? "success" : "danger"}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  stats.connected ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              {stats.connected ? t("status.connected") : t("status.disconnected")}
            </Badge>
            <a
              href="/api/health"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
            >
              <Activity className="h-3.5 w-3.5 text-[var(--primary)]" />
              {t("hero.secondaryAction")}
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-6 py-12">
        <section className="grid gap-8 lg:grid-cols-5 lg:items-center">
          <div className="space-y-5 lg:col-span-3">
            <Badge variant="default">{t("hero.badge")}</Badge>
            <h1 className="text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">
              {t("hero.title")}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-[var(--muted-foreground)]">
              {t("hero.description")}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="https://github.com/zhongyichang1998/orbit-plan"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--primary-foreground)] shadow-sm transition-opacity hover:opacity-90"
              >
                {t("hero.primaryAction")}
                <ArrowUpRight className="h-4 w-4" />
              </a>
              <a
                href="/api/health"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
              >
                <Database className="h-4 w-4 text-[var(--muted-foreground)]" />
                GET /api/health
              </a>
            </div>
          </div>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{t("status.title")}</CardTitle>
                <Database className="h-4 w-4 text-[var(--primary)]" />
              </div>
              <CardDescription>{t("status.subtitle")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg bg-[var(--muted)] px-3.5 py-2.5 text-sm">
                <span className="text-[var(--muted-foreground)]">{t("status.database")}</span>
                <span
                  className={`font-semibold ${
                    stats.connected ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {stats.connected ? t("status.connected") : t("status.disconnected")}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-[var(--border)] p-3 text-center">
                  <div className="text-xl font-bold text-[var(--foreground)]">
                    {stats.workspaces ?? "—"}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {t("status.workspaces")}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)] p-3 text-center">
                  <div className="text-xl font-bold text-[var(--foreground)]">
                    {stats.users ?? "—"}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {t("status.users")}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)] p-3 text-center">
                  <div className="text-xl font-bold text-[var(--foreground)]">
                    {stats.memberships ?? "—"}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {t("status.memberships")}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>{t("status.appVersion")}</span>
                <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[var(--foreground)]">
                  orbit-plan@0.1.0
                </code>
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-[var(--primary)]" />
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
                {t("architecture.title")}
              </h2>
              <p className="text-sm text-[var(--muted-foreground)]">{t("architecture.subtitle")}</p>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Badge variant="neutral">{t("architecture.personal.badge")}</Badge>
                  <User className="h-5 w-5 text-slate-500" />
                </div>
                <CardTitle>{t("architecture.personal.title")}</CardTitle>
                <CardDescription>{t("architecture.personal.description")}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm text-[var(--foreground)]">
                  {personalItems.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card className="border-[var(--primary)]/30 bg-gradient-to-br from-white to-indigo-50/40">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Badge variant="default">{t("architecture.enterprise.badge")}</Badge>
                  <Building2 className="h-5 w-5 text-[var(--primary)]" />
                </div>
                <CardTitle>{t("architecture.enterprise.title")}</CardTitle>
                <CardDescription>{t("architecture.enterprise.description")}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm text-[var(--foreground)]">
                  {enterpriseItems.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
              {t("roadmap.title")}
            </h2>
            <p className="text-sm text-[var(--muted-foreground)]">{t("roadmap.subtitle")}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {phases.map((phase) => {
              const isCompleted = phase.status === "completed";
              const isNext = phase.status === "next";
              return (
                <Card
                  key={phase.code}
                  className={isNext ? "border-[var(--primary)]/40 ring-1 ring-[var(--primary)]/10" : ""}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        {phase.code}
                      </span>
                      <Badge
                        variant={isCompleted ? "success" : isNext ? "default" : "neutral"}
                      >
                        {isCompleted ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : isNext ? (
                          <Clock className="h-3 w-3" />
                        ) : (
                          <Circle className="h-3 w-3" />
                        )}
                        {t(`roadmap.statuses.${phase.status}`)}
                      </Badge>
                    </div>
                    <CardTitle className="pt-1 text-base">{phase.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
                      {phase.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--card)]">
        <div className="mx-auto max-w-6xl px-6 py-6 text-center text-xs text-[var(--muted-foreground)]">
          {t("footer.note")}
        </div>
      </footer>
    </div>
  );
}
