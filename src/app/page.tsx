import { getAuthContext } from "@/lib/auth";
import { HomeNavbar } from "@/components/home/home-navbar";
import { HomeHeroPreview } from "@/components/home/home-hero-preview";
import { HomeCapabilitiesBento } from "@/components/home/home-capabilities-bento";
import { HomeDemoAndDownloads } from "@/components/home/home-demo-and-downloads";
import { HomeAboutAndFooter } from "@/components/home/home-about-and-footer";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // 未登录用户无 Cookie，getAuthContext 在 auth.ts 内直接短路返回 null（0 次查库）。
  const auth = await getAuthContext();
  const workspaceHref = auth
    ? auth.activeWorkspace.type === "PERSONAL"
      ? "/my-day"
      : "/dashboard"
    : null;
  const signedInUserName = auth?.user.name ?? null;

  return (
    <div className="min-h-screen scroll-smooth bg-[var(--background)] text-[var(--foreground)]">
      <HomeNavbar workspaceHref={workspaceHref} signedInUserName={signedInUserName} />
      <main>
        <HomeHeroPreview workspaceHref={workspaceHref} signedInUserName={signedInUserName} />
        <HomeCapabilitiesBento />
        <HomeDemoAndDownloads workspaceHref={workspaceHref} />
      </main>
      <HomeAboutAndFooter />
    </div>
  );
}
