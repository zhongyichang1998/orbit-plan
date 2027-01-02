"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? `注册失败（HTTP ${res.status}）`);
        return;
      }
      toast.success("账号创建成功，正在进入个人空间");
      router.push("/my-day");
      router.refresh();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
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
            向晓科技 · 注册后自动创建专属个人空间
          </div>
        </div>
      </Link>

      <Card className="orbit-fade-up w-full max-w-[400px] border-[var(--border-strong)] p-1 shadow-[var(--shadow-float)]">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">创建账号</CardTitle>
          <CardDescription>开启个人日常管理与企业级项目管理体验</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reg-name" className="text-xs font-medium text-[var(--foreground)]">
                姓名 / 昵称
              </label>
              <Input
                id="reg-name"
                type="text"
                placeholder="例如：孙晓戈"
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
              <label
                htmlFor="reg-password"
                className="text-xs font-medium text-[var(--foreground)]"
              >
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
              <div className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
                {error}
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "创建中…" : "注册并进入个人空间"}
            </Button>
          </form>

          <p className="pt-1 text-center text-xs text-[var(--muted-foreground)]">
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
