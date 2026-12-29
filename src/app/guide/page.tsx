import type { Metadata } from "next";
import { GuideWorkspace } from "@/components/guide/guide-workspace";

export const metadata: Metadata = {
  title: "产品使用手册 — 星轨 · OrbitPlan",
  description:
    "面向老板 / 管理层、PMO 总监与项目经理的星轨 · OrbitPlan 企业级项目管理与 PPM 治理指南：真实页面路径、双口径挣值、5 条治理红线、7 步全周期闭环与分角色演示账号。",
};

export default function GuidePage() {
  return <GuideWorkspace />;
}