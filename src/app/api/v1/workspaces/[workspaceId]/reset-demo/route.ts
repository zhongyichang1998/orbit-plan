import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isDemoWorkspaceSlug, resetDemoSandboxes } from "@/lib/demo-reset";
import { checkRateLimitShared } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;
const RESET_RATE_LIMIT = { limit: 2, windowMs: 5 * 60 * 1000 } as const;

/**
 * 演示空间 OWNER 一键重置入口：双保险校验（当前空间 + OWNER，且 slug 命中演示白名单），
 * 非演示空间一律 403，杜绝误删真实企业数据。
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (!auth) return response;

  const { workspaceId } = await context.params;
  if (workspaceId !== auth.activeWorkspace.id || auth.role !== "OWNER") {
    return NextResponse.json(
      { ok: false, error: "仅演示空间所有者可执行一键重置" },
      { status: 403 }
    );
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { slug: true },
  });
  if (!workspace || !isDemoWorkspaceSlug(workspace.slug)) {
    return NextResponse.json(
      { ok: false, error: "仅演示沙箱空间支持一键重置" },
      { status: 403 }
    );
  }

  const limit = await checkRateLimitShared(`demo_reset:${auth.activeWorkspace.id}`, RESET_RATE_LIMIT);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `重置过于频繁，请 ${limit.retryAfterSeconds} 秒后再试`,
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const result = await resetDemoSandboxes();
    return NextResponse.json({ trigger: "manual", ...result }, { headers: NO_STORE });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    console.error("[workspaces/reset-demo] reset failed", name, code);
    return NextResponse.json(
      { ok: false, error: "演示沙箱重置失败，请稍后重试" },
      { status: 500, headers: NO_STORE }
    );
  }
}
