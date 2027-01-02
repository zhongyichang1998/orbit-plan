import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GuideWorkspace } from "@/components/guide/guide-workspace";
import { SITE_CONFIG } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "产品使用手册 — 星轨 · OrbitPlan · 向晓科技",
  description:
    "面向总经理、PMO 总监与项目经理的星轨 · OrbitPlan 产品指南：投不投、投多少、是否接着投，5 条治理红线，全屏 WBS 与 4 个分角色演示账号。",
};

export default function GuidePage() {
  if (!SITE_CONFIG.showPublicGuide) {
    redirect("/#resources");
  }
  return <GuideWorkspace />;
}
