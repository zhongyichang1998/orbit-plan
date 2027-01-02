import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { checkRateLimitShared } from "@/lib/rate-limit";
import {
  aiExecutiveBriefInputSchema, generateExecutiveBrief, loadExecutiveBriefFacts,
} from "@/lib/ai/executive-brief";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;
/** 单用户 5 分钟 10 次，避免大模型调用被刷成成本炸弹。 */
const AI_BRIEF_RATE_LIMIT = { limit: 10, windowMs: 5 * 60 * 1000 } as const;

/**
 * 总经理 / PMO AI 经营或治理简报：零落库纯预览接口。
 * 仅企业工作空间且具备组合管理权限（OWNER / ADMIN / PMO）的角色可调用；事实全部由服务端实时查库计算。
 */
export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (auth.activeWorkspace.type !== "ENTERPRISE") {
    return NextResponse.json(
      { error: "AI 经营/治理简报仅支持企业工作空间" },
      { status: 400, headers: NO_STORE }
    );
  }
  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json(
      { error: "仅总经理、管理员或 PMO 可生成经营/治理简报" },
      { status: 403, headers: NO_STORE }
    );
  }

  const limit = await checkRateLimitShared(`ai:brief:${auth.user.id}`, AI_BRIEF_RATE_LIMIT);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `AI 生成请求过于频繁，请 ${limit.retryAfterSeconds} 秒后再试`,
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法的 JSON" }, { status: 400, headers: NO_STORE });
  }
  const parsed = aiExecutiveBriefInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const bundle = await loadExecutiveBriefFacts(auth);
    const brief = await generateExecutiveBrief(parsed.data.perspective, bundle);
    return NextResponse.json(brief, { headers: NO_STORE });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("[ai/executive-brief] generation failed", name);
    return NextResponse.json(
      { error: "AI 生成简报失败，请稍后重试" },
      { status: 500, headers: NO_STORE }
    );
  }
}
