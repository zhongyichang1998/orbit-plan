"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Orbit } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "注册失败，请检查输入信息");
        return;
      }
      router.push("/my-day");
      router.refresh();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="fixed right-5 top-5 z-20">
        <ThemeSwitcher />
      </div>

      <Link href="/" className="orbit-fade-up group mb-8 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--primary)] to-[var(--ring)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-300 group-hover:rotate-12 group-hover:scale-105">
          <Orbit className="h-5 w-5" />
        </div>
        <div>
          <div className="text-base font-semibold tracking-tight text-[var(--foreground)]">
            星轨 · OrbitPlan
          </div>
          <div className="text-xs text-[var(--muted-foreground)]">
            注册后自动创建专属个人空间
          </div>
        </div>
      </Link>

      <Card className="orbit-fade-up w-full max-w-md border-[var(--border-strong)] p-1 shadow-[var(--shadow-float)]">
        <CardHeader>
          <CardTitle>创建账号</CardTitle>
          <CardDescription>开启个人日常管理与企业级项目管理体验</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reg-name" className="text-xs font-medium text-[var(--foreground)]">
                姓名 / 昵称
              </label>
              <Input
                id="reg-name"
                type="text"
                placeholder="例如：林明"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-email" className="text-xs font-medium text-[var(--foreground)]">
                邮箱地址
              </label>
              <Input
                id="reg-email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-password" className="text-xs font-medium text-[var(--foreground)]">
                登录密码（至少 8 位）
              </label>
              <Input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                placeholder="请输入至少 8 位密码"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "创建中…" : "注册并进入个人空间"}
            </Button>
          </form>

          <p className="text-center text-xs text-[var(--muted-foreground)]">
            已有账号？{" "}
            <Link href="/login" className="font-medium text-[var(--primary)] hover:underline">
              返回登录
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
