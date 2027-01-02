import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canMutateProjectTasks } from "@/lib/project-access";
import { checkRateLimitShared } from "@/lib/rate-limit";
import { parseOptionalDate } from "@/lib/serializers";
import { toUtcDay } from "@/lib/work-calendar";
import { aiWbsDraftInputSchema, generateAiWbsDraft } from "@/lib/ai/wbs-generator";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;
/** 单用户 5 分钟 10 次，避免大模型调用被刷成成本炸弹。 */
const AI_WBS_RATE_LIMIT = { limit: 10, windowMs: 5 * 60 * 1000 } as const;

/**
 * AI 自然语言生成 WBS 草案：零落库纯预览接口。
 * 仅在内存中生成树形草案并返回，绝不写任何业务表；确认写入走 tasks/apply-template（mode: "custom"）。
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status, headers: NO_STORE });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, description: true, startDate: true, endDate: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404, headers: NO_STORE });
  }

  const limit = await checkRateLimitShared(`ai:wbs:${auth.user.id}`, AI_WBS_RATE_LIMIT);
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

  const parsed = aiWbsDraftInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
      { status: 400, headers: NO_STORE }
    );
  }

  const parsedBase = parseOptionalDate(parsed.data.baseStartDate);
  if (parsed.data.baseStartDate && parsedBase === undefined) {
    return NextResponse.json({ error: "基准开始日期格式无效" }, { status: 400, headers: NO_STORE });
  }
  const baseStartDate =
    parsedBase instanceof Date ? parsedBase : (project.startDate ?? new Date());

  const existingTopLevel = await prisma.wbsTask.findMany({
    where: { projectId, parentId: null },
    select: { title: true },
    orderBy: [{ sortOrder: "asc" }],
    take: 20,
  });

  try {
    const draft = await generateAiWbsDraft({
      projectName: project.name,
      projectDescription: project.description ?? null,
      goal: parsed.data.goal,
      style: parsed.data.style,
      baseStartDate: toUtcDay(baseStartDate) ?? new Date(),
      durationWeeks: parsed.data.durationWeeks,
      teamSize: parsed.data.teamSize,
      existingTopLevelTitles: existingTopLevel.map((task) => task.title),
    });
    return NextResponse.json(draft, { headers: NO_STORE });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("[ai/wbs-draft] generation failed", name);
    return NextResponse.json(
      { error: "AI 生成 WBS 草案失败，请稍后重试" },
      { status: 500, headers: NO_STORE }
    );
  }
}
