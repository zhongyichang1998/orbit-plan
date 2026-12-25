import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeStatusReport } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateReportSchema = z.object({
  periodLabel: z.string().trim().min(1).max(80).optional(),
  reportDate: z.string().nullable().optional(),
  overallRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  scheduleRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  scopeRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  riskRag: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  summary: z.string().trim().min(1).max(2000).optional(),
  accomplishments: z.string().trim().max(4000).nullable().optional(),
  nextWeekPlan: z.string().trim().max(4000).nullable().optional(),
  blockers: z.string().trim().max(4000).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; reportId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可修改周报" }, { status: 403 });
  }

  const { projectId, reportId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.statusReport.findFirst({
    where: { id: reportId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "周报不存在" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = updateReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const reportDate = parseOptionalDate(parsed.data.reportDate);
    const updated = await prisma.statusReport.update({
      where: { id: reportId },
      data: {
        ...(parsed.data.periodLabel !== undefined ? { periodLabel: parsed.data.periodLabel } : {}),
        ...(reportDate !== undefined && reportDate !== null ? { reportDate } : {}),
        ...(parsed.data.overallRag !== undefined ? { overallRag: parsed.data.overallRag } : {}),
        ...(parsed.data.scheduleRag !== undefined ? { scheduleRag: parsed.data.scheduleRag } : {}),
        ...(parsed.data.scopeRag !== undefined ? { scopeRag: parsed.data.scopeRag } : {}),
        ...(parsed.data.riskRag !== undefined ? { riskRag: parsed.data.riskRag } : {}),
        ...(parsed.data.summary !== undefined ? { summary: parsed.data.summary } : {}),
        ...(parsed.data.accomplishments !== undefined
          ? { accomplishments: parsed.data.accomplishments }
          : {}),
        ...(parsed.data.nextWeekPlan !== undefined
          ? { nextWeekPlan: parsed.data.nextWeekPlan }
          : {}),
        ...(parsed.data.blockers !== undefined ? { blockers: parsed.data.blockers } : {}),
      },
      include: { author: { select: { id: true, name: true, email: true } } },
    });

    return NextResponse.json({ report: serializeStatusReport(updated) });
  } catch (error) {
    console.error("Update status report error:", error);
    return NextResponse.json({ error: "更新周报失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; reportId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "仅项目经理及以上角色可删除周报" }, { status: 403 });
  }

  const { projectId, reportId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const existing = await prisma.statusReport.findFirst({
    where: { id: reportId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "周报不存在" }, { status: 404 });
  }

  await prisma.statusReport.delete({ where: { id: reportId } });
  return NextResponse.json({ ok: true });
}
