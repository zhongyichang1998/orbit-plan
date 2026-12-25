import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { ThemeProvider } from "@/components/ui/theme-switcher";
import "./globals.css";

export const metadata: Metadata = {
  title: "星轨 · OrbitPlan — 个人与企业级项目管理及 PPM 平台",
  description:
    "个人日常管理 + 企业级项目管理（PM）+ 项目组合管理（PPM）一体化系统，对标易趋与主流企业级 PPM。",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("orbitplan-theme");if(t!=="mint"&&t!=="azure"&&t!=="sage"){t="mint";}document.documentElement.setAttribute("data-theme",t);}catch(e){document.documentElement.setAttribute("data-theme","mint");}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale} data-theme="mint" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
