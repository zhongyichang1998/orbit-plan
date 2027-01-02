import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canManageProject } from "@/lib/project-access";
import { checkRateLimitShared } from "@/lib/rate-limit";
import {
  aiStatusReportInputSchema, generateAiStatusReportDraft, loadProjectReportFacts,
} from "@/lib/ai/report-drafter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;
/** 单用户 5 分钟 10 次，避免大模型调用被刷成成本炸弹。 */
const AI_REPORT_RATE_LIMIT = { limit: 10, windowMs: 5 * 60 * 1000 } as const;

/**
 * AI 项目周报润色草稿：零落库纯预览接口。
 * 权限与 POST /reports 一致（canManageProject）；所有数字由服务端实时查库构建，确认发布仍走 POST /reports 门禁。
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const access = await canManageProject(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status, headers: NO_STORE });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, progress: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404, headers: NO_STORE });
  }

  const limit = await checkRateLimitShared(`ai:report:${auth.user.id}`, AI_REPORT_RATE_LIMIT);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `AI 生成请求过于频繁，请 ${limit.retryAfterSeconds} 秒后再试`,
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  let body: unknown = {};
  const raw = await req.text();
  if (raw.trim().length > 0) {
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "请求体不是合法的 JSON" }, { status: 400, headers: NO_STORE });
    }
  }

  const parsed = aiStatusReportInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const facts = await loadProjectReportFacts(auth.activeWorkspace.id, projectId);
    if (!facts) {
      return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404, headers: NO_STORE });
    }
    const draft = await generateAiStatusReportDraft({ facts, input: parsed.data });
    return NextResponse.json(draft, { headers: NO_STORE });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("[ai/status-report-draft] generation failed", name);
    return NextResponse.json(
      { error: "AI 生成周报草稿失败，请稍后重试" },
      { status: 500, headers: NO_STORE }
    );
  }
}
