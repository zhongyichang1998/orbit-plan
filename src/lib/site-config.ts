/**
 * 向晓科技 · 星轨 OrbitPlan 统一品牌与官网配置（单一事实源）。
 * 首页、登录页、注册页、/guide 与页脚统一从此读取，避免多处散落硬编码。
 */
export type SiteDownloadKey = "web" | "macos" | "windows";
export type SiteDownloadStatus = "available" | "coming_soon";

export interface SiteDownloadItem {
  key: SiteDownloadKey;
  label: string;
  subtitle: string;
  status: SiteDownloadStatus;
  /** 为 null 表示尚未开放下载，前端自动降级为「邮件订阅发布通知」。 */
  href: string | null;
}

export interface SiteConfig {
  companyName: string;
  companyNameEn: string;
  productName: string;
  productShortName: string;
  contactEmail: string;
  /** 统一控制是否对外开放旧版 /guide 与全站入口链接；精装手册重做后改 true 即可。 */
  showPublicGuide: boolean;
  downloads: readonly SiteDownloadItem[];
  copyright: string;
}

export const SITE_CONFIG: SiteConfig = {
  companyName: "向晓科技",
  companyNameEn: "Xiangxiao Tech",
  productName: "星轨 · OrbitPlan",
  productShortName: "星轨",
  contactEmail: "zhongyichang98@gmail.com",
  showPublicGuide: false,
  downloads: [
    {
      key: "web",
      label: "Web 浏览器版",
      subtitle: "全平台免安装 · 实时同步",
      status: "available",
      href: "/login",
    },
    {
      key: "macos",
      label: "macOS 桌面端",
      subtitle: "Apple Silicon / Intel",
      status: "coming_soon",
      href: null,
    },
    {
      key: "windows",
      label: "Windows 桌面端",
      subtitle: "Windows 10 / 11 (64-bit)",
      status: "coming_soon",
      href: null,
    },
  ],
  copyright: "© 2027 向晓科技（Xiangxiao Tech）. 保留所有权利.",
};
