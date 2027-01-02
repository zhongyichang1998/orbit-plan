import { prisma } from "@/lib/db";

export function normalizeOptionalId(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export type WorkspaceMemberCheckResult =
  | { ok: true; userId: string | null }
  | { ok: false; status: 400; error: string };

export async function assertWorkspaceMember(
  workspaceId: string,
  rawUserId: string | null | undefined,
  label = "负责人"
): Promise<WorkspaceMemberCheckResult> {
  const userId = normalizeOptionalId(rawUserId);
  if (!userId) return { ok: true, userId: null };

  const member = await prisma.workspaceMember.findFirst({
    where: { workspaceId, userId },
    select: { userId: true },
  });
  if (!member) {
    return { ok: false, status: 400, error: `所选${label}不属于当前工作空间` };
  }
  return { ok: true, userId };
}
