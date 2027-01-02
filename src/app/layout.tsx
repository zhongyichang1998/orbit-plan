import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import { ThemeProvider } from "@/components/ui/theme-switcher";
import { OrbitToaster } from "@/components/ui/toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: "星轨 · OrbitPlan — 向晓科技企业级项目与组合管理平台",
  description:
    "向晓科技出品的个人与企业级项目组合管理（PPM）平台，贯通总经理投资决策、PMO 五道治理红线、全屏 WBS 排期与分片工时核算。",
};

const THEME_INIT_SCRIPT = `(function(){try{var r=document.documentElement;var ap=localStorage.getItem("orbitplan-appearance");if(ap!=="light"&&ap!=="dark"&&ap!=="system"){ap="light";}var resolved=ap==="system"?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):ap;var ac=localStorage.getItem("orbitplan-accent");if(ac!=="indigo"&&ac!=="teal"&&ac!=="copper"){var leg=localStorage.getItem("orbitplan-theme");ac=leg==="mint"||leg==="sage"?"teal":"indigo";}var dn=localStorage.getItem("orbitplan-density");if(dn!=="balanced"&&dn!=="compact"){dn="balanced";}r.setAttribute("data-appearance",resolved);r.setAttribute("data-accent",ac);r.setAttribute("data-density",dn);}catch(e){var r=document.documentElement;r.setAttribute("data-appearance","light");r.setAttribute("data-accent","indigo");r.setAttribute("data-density","balanced");}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html
      lang={locale}
      data-appearance="light"
      data-accent="indigo"
      data-density="balanced"
      data-space="enterprise"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
          <OrbitToaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
