import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth, slugifyWorkspaceName } from "@/lib/auth";

export const dynamic = "force-dynamic";

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "请输入空间名称").max(80),
  description: z.string().trim().max(300).optional().nullable(),
  switchToNew: z.boolean().optional().default(true),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  return NextResponse.json({ workspaces: auth.workspaces, activeWorkspaceId: auth.activeWorkspace.id });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  try {
    const body = await req.json();
    const parsed = createWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const workspace = await prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: {
          name: parsed.data.name,
          slug: slugifyWorkspaceName(parsed.data.name),
          type: "ENTERPRISE",
          description: parsed.data.description ?? null,
        },
      });

      await tx.workspaceMember.create({
        data: {
          workspaceId: ws.id,
          userId: auth.user.id,
          role: "OWNER",
        },
      });

      if (parsed.data.switchToNew) {
        await tx.session.update({
          where: { id: auth.sessionId },
          data: { activeWorkspaceId: ws.id },
        });
      }

      return ws;
    });

    return NextResponse.json({ workspace }, { status: 201 });
  } catch (error) {
    console.error("Create workspace error:", error);
    return NextResponse.json({ error: "创建企业空间失败" }, { status: 500 });
  }
}
