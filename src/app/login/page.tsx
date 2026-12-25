"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Orbit, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const performLogin = React.useCallback(
    async (targetEmail: string, targetPassword: string) => {
      setError(null);
      setLoading(true);
      try {
        const res = await fetch("/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: targetEmail, password: targetPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "登录失败，请检查账号和密码");
          return;
        }
        router.push(data.activeWorkspaceType === "ENTERPRISE" ? "/dashboard" : "/my-day");
        router.refresh();
      } catch {
        setError("网络异常，请稍后重试");
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  React.useEffect(() => {
    if (searchParams.get("demo") === "1") {
      setEmail("demo@orbitplan.local");
      setPassword("Orbit1234!");
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email, password);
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
            个人日常与企业 PPM 一体化平台
          </div>
        </div>
      </Link>

      <Card className="orbit-fade-up w-full max-w-md border-[var(--border-strong)] p-1 shadow-[var(--shadow-float)]">
        <CardHeader>
          <CardTitle>登录工作台</CardTitle>
          <CardDescription>使用邮箱和密码进入你的个人与企业工作空间</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-xs font-medium text-[var(--foreground)]">
                邮箱地址
              </label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-xs font-medium text-[var(--foreground)]">
                密码
              </label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="请输入密码"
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
              {loading ? "登录中…" : "登录"}
            </Button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-[var(--border)]" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-[var(--card-solid)] px-2.5 text-[var(--muted-foreground)]">或</span>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={loading}
            onClick={() => performLogin("demo@orbitplan.local", "Orbit1234!")}
          >
            <Sparkles className="h-4 w-4" />
            使用演示账号体验（张明 · 个人+企业）
          </Button>

          <p className="text-center text-xs text-[var(--muted-foreground)]">
            还没有账号？{" "}
            <Link href="/register" className="font-medium text-[var(--primary)] hover:underline">
              立即免费注册
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-[var(--muted-foreground)]">
          加载中…
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
