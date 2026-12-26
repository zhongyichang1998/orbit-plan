import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { getRequestAuditMeta, recordAuditLog } from "@/lib/governance";
import { canManageWorkspace } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "请输入空间名称").max(80).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  enforceDemandIntake: z.boolean().optional(),
  financialClosedThrough: z.string().nullable().optional(),
});

function parseClosedThrough(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === "") return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map((v) => Number.parseInt(v, 10));
    return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { workspaceId } = await context.params;
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId: auth.user.id },
    },
  });

  if (!membership) {
    return NextResponse.json({ error: "无权访问该工作空间" }, { status: 403 });
  }

  if (!canManageWorkspace(membership.role)) {
    return NextResponse.json({ error: "仅管理员或所有者可修改空间设置" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = updateWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const closedThrough = parseClosedThrough(parsed.data.financialClosedThrough);
    if (parsed.data.financialClosedThrough && closedThrough === undefined) {
      return NextResponse.json({ error: "关账日期格式不正确" }, { status: 400 });
    }

    const updated = await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.enforceDemandIntake !== undefined
          ? { enforceDemandIntake: parsed.data.enforceDemandIntake }
          : {}),
        ...(closedThrough !== undefined ? { financialClosedThrough: closedThrough } : {}),
      },
    });

    await recordAuditLog({
      workspaceId,
      actorId: auth.user.id,
      action: "WORKSPACE_UPDATED",
      entityType: "WORKSPACE",
      entityId: workspaceId,
      entityLabel: updated.name,
      summary: `更新工作空间「${updated.name}」治理与基本信息`,
      metadata: {
        name: updated.name,
        enforceDemandIntake: updated.enforceDemandIntake,
        financialClosedThrough: updated.financialClosedThrough?.toISOString() ?? null,
      },
      ...getRequestAuditMeta(req),
    });

    return NextResponse.json({
      workspace: {
        ...updated,
        financialClosedThrough: updated.financialClosedThrough?.toISOString() ?? null,
      },
    });
  } catch (error) {
    console.error("Update workspace error:", error);
    return NextResponse.json({ error: "更新工作空间失败" }, { status: 500 });
  }
}
