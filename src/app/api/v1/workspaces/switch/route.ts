import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

const switchSchema = z.object({
  workspaceId: z.string().min(1, "请指定目标工作空间"),
});

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  try {
    const body = await req.json();
    const parsed = switchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: parsed.data.workspaceId,
          userId: auth.user.id,
        },
      },
      include: { workspace: true },
    });

    if (!membership) {
      return NextResponse.json({ error: "无权访问该工作空间" }, { status: 403 });
    }

    await prisma.session.update({
      where: { id: auth.sessionId },
      data: { activeWorkspaceId: membership.workspaceId },
    });

    return NextResponse.json({
      activeWorkspace: {
        id: membership.workspace.id,
        name: membership.workspace.name,
        slug: membership.workspace.slug,
        type: membership.workspace.type,
        role: membership.role,
      },
    });
  } catch (error) {
    console.error("Switch workspace error:", error);
    return NextResponse.json({ error: "切换工作空间失败" }, { status: 500 });
  }
}
