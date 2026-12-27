import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { SettingsTabsClient } from "@/components/settings/settings-tabs-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const { tab } = await searchParams;
  const initialTab = tab === "account" || auth.user.mustChangePassword ? "account" : "workspace";

  return <SettingsTabsClient auth={auth} initialTab={initialTab} />;
}
