import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";

export const dynamic = "force-dynamic";

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "昵称不能为空").max(60, "昵称长度不能超过 60 个字符").optional(),
  locale: z.enum(["zh-CN", "en-US"]).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(500, "头像地址过长")
    .nullable()
    .optional()
    .refine(
      (val) => {
        if (val === undefined || val === null || val === "") return true;
        return val.startsWith("https://") || val.startsWith("http://") || val.startsWith("/");
      },
      { message: "头像地址仅支持 http://、https:// 或站内相对路径" }
    ),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;
  return NextResponse.json(auth);
}

export async function PATCH(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  try {
    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const data: {
      name?: string;
      locale?: string;
      avatarUrl?: string | null;
    } = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name;
    if (parsed.data.locale !== undefined) data.locale = parsed.data.locale;
    if (parsed.data.avatarUrl !== undefined) {
      data.avatarUrl = parsed.data.avatarUrl || null;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ user: auth.user });
    }

    const updated = await prisma.user.update({
      where: { id: auth.user.id },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        locale: true,
        mustChangePassword: true,
      },
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "PROFILE_UPDATED",
        entityType: "USER",
        entityId: updated.id,
        entityLabel: updated.email,
        summary: `更新个人资料（字段：${Object.keys(data).join(", ")}）`,
        metadata: {
          updatedFields: Object.keys(data),
          locale: updated.locale,
        },
        ...getRequestAuditMeta(req),
      },
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    console.error("Update profile error:", error);
    return NextResponse.json({ error: "更新个人资料失败" }, { status: 500 });
  }
}
