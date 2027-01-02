"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Info, Orbit, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";
import { findDemoAccount, resolveDemoAccountParam } from "@/lib/demo-accounts";
import { SITE_CONFIG } from "@/lib/site-config";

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
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          activeWorkspaceType?: string;
        };
        if (!res.ok) {
          setError(data.error ?? `登录失败（HTTP ${res.status}）`);
          return;
        }
        toast.success("欢迎回来，正在进入工作空间");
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

  const demoAccount = React.useMemo(
    () => resolveDemoAccountParam(searchParams.get("demo")),
    [searchParams]
  );
  const quickAccount = demoAccount ?? findDemoAccount("owner");

  React.useEffect(() => {
    if (!demoAccount) return;
    setEmail(demoAccount.email);
    setPassword(demoAccount.password);
  }, [demoAccount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email, password);
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-4 py-12">
      <div className="fixed right-5 top-5 z-20">
        <ThemeSwitcher />
      </div>

      <Link href="/" className="orbit-fade-up group mb-7 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-primary)] transition-transform duration-300 group-hover:scale-105">
          <Orbit className="h-5 w-5" />
        </div>
        <div>
          <div className="text-[15px] font-bold tracking-tight text-[var(--foreground)]">
            星轨 · OrbitPlan
          </div>
          <div className="text-xs text-[var(--subtle-foreground)]">
            向晓科技 · 个人与企业 PPM 平台
          </div>
        </div>
      </Link>

      <Card className="orbit-fade-up w-full max-w-[400px] border-[var(--border-strong)] p-1 shadow-[var(--shadow-float)]">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">登录工作台</CardTitle>
          <CardDescription>使用邮箱和密码进入你的个人与企业工作空间</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {demoAccount ? (
            <div className="flex items-start gap-2 rounded-[10px] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--status-info)]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                已为你预填：{demoAccount.name} · {demoAccount.roleLabel} 演示账号，直接点击登录即可体验
              </span>
            </div>
          ) : null}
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
              <label
                htmlFor="login-password"
                className="text-xs font-medium text-[var(--foreground)]"
              >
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
              <div className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
                {error}
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "登录中…" : "登录"}
            </Button>
          </form>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-[var(--border)]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-[var(--card-solid)] px-2.5 text-[var(--subtle-foreground)]">
                或
              </span>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={loading}
            onClick={() => performLogin(quickAccount.email, quickAccount.password)}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {demoAccount
              ? `以${demoAccount.name} · ${demoAccount.roleLabel} 演示账号直接登录`
              : "使用演示账号体验（孙晓戈 · 个人+企业）"}
          </Button>

          <div className="space-y-1.5 pt-1 text-center text-xs text-[var(--muted-foreground)]">
            <p>
              还没有账号？{" "}
              <Link href="/register" className="font-medium text-[var(--primary)] hover:underline">
                立即免费注册
              </Link>
            </p>
            {SITE_CONFIG.showPublicGuide ? (
              <p>
                初次了解星轨？{" "}
                <Link href="/guide" className="font-medium text-[var(--primary)] hover:underline">
                  查看《产品使用手册》
                </Link>
              </p>
            ) : (
              <p>
                <Link href="/" className="font-medium text-[var(--primary)] hover:underline">
                  返回向晓科技官网
                </Link>
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-sm text-[var(--muted-foreground)]">
          加载中…
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
