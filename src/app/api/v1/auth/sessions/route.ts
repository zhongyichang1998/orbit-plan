import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import type { SessionDTO } from "@/types/domain";

export const dynamic = "force-dynamic";

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const rows = await prisma.session.findMany({
    where: {
      userId: auth.user.id,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      activeWorkspaceId: true,
      createdAt: true,
      expiresAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const sessions: SessionDTO[] = rows.map((row) => ({
    id: row.id,
    activeWorkspaceId: row.activeWorkspaceId,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    isCurrent: row.id === auth.sessionId,
  }));

  return NextResponse.json({ sessions });
}
