import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { WorkspaceSettingsClient } from "@/components/settings/workspace-settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  return <WorkspaceSettingsClient auth={auth} />;
}
