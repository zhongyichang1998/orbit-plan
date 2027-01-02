import { NextResponse, type NextRequest } from "next/server";
import { resetDemoSandboxes, verifyCronSecret } from "@/lib/demo-reset";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Vercel Cron 每日自动重置入口（vercel.json 中 0 19 * * * = 北京时间每天 03:00）。
 * 必须携带 Authorization: Bearer <CRON_SECRET>；未配置密钥时直接 503 拒绝执行。
 */
export async function GET(req: NextRequest) {
  const check = verifyCronSecret(req.headers.get("authorization"), process.env.CRON_SECRET);
  if (!check.ok) {
    return NextResponse.json({ ok: false, error: check.error }, { status: check.status, headers: NO_STORE });
  }

  try {
    const result = await resetDemoSandboxes();
    return NextResponse.json({ trigger: "cron", ...result }, { headers: NO_STORE });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    console.error("[cron/reset-demo] reset failed", name, code);
    return NextResponse.json(
      { ok: false, error: "演示沙箱定时重置失败" },
      { status: 500, headers: NO_STORE }
    );
  }
}
