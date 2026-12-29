import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getWorkspacePermissions } from "@/lib/permissions";
import type { AuthContextDTO, WorkspaceRole, WorkspaceSummary } from "@/types/domain";

export const SESSION_COOKIE_NAME = "orbit_session";
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string, activeWorkspaceId?: string | null) {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  const session = await prisma.session.create({
    data: {
      tokenHash,
      userId,
      activeWorkspaceId: activeWorkspaceId ?? null,
      expiresAt,
    },
  });

  return { session, token, expiresAt };
}

function shouldUseSecureCookie(): boolean {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://");
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    secure: shouldUseSecureCookie(),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: shouldUseSecureCookie(),
  });
}

async function getAuthContextUncached(): Promise<AuthContextDTO | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const tokenHash = hashSessionToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          memberships: {
            include: {
              workspace: {
                include: {
                  _count: {
                    select: {
                      members: true,
                      projects: true,
                    },
                  },
                },
              },
            },
            orderBy: { joinedAt: "asc" },
          },
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  const memberships = session.user.memberships;
  if (memberships.length === 0) return null;

  const workspaces: WorkspaceSummary[] = memberships.map((membership) => ({
    id: membership.workspace.id,
    name: membership.workspace.name,
    slug: membership.workspace.slug,
    type: membership.workspace.type,
    description: membership.workspace.description,
    enforceDemandIntake: membership.workspace.enforceDemandIntake,
    financialClosedThrough: membership.workspace.financialClosedThrough
      ? membership.workspace.financialClosedThrough.toISOString()
      : null,
    role: membership.role as WorkspaceRole,
    memberCount: membership.workspace._count.members,
    projectCount: membership.workspace._count.projects,
  }));

  const resolved =
    workspaces.find((ws) => ws.id === session.activeWorkspaceId) ??
    workspaces.find((ws) => ws.type === "PERSONAL") ??
    workspaces[0];

  if (!resolved) return null;

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      avatarUrl: session.user.avatarUrl,
      locale: session.user.locale,
      mustChangePassword: session.user.mustChangePassword,
    },
    sessionId: session.id,
    activeWorkspace: resolved,
    role: resolved.role,
    permissions: getWorkspacePermissions(resolved.role),
    workspaces,
  };
}

// 单次服务端请求内去重（layout 与子页面共享同一次鉴权查询）。
// 在 React 缓存作用域之外（如 Vitest Node 环境）自动退化为直接调用，行为不变。
export const getAuthContext: () => Promise<AuthContextDTO | null> =
  typeof cache === "function" ? cache(getAuthContextUncached) : getAuthContextUncached;

export async function requireApiAuth(): Promise<
  | { auth: AuthContextDTO; response: null }
  | { auth: null; response: NextResponse }
> {
  const auth = await getAuthContext();
  if (!auth) {
    return {
      auth: null,
      response: NextResponse.json({ error: "请先登录" }, { status: 401 }),
    };
  }
  return { auth, response: null };
}

export function slugifyWorkspaceName(name: string): string {
  const ascii = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = randomBytes(3).toString("hex");
  return ascii ? `${ascii}-${suffix}` : `ws-${suffix}`;
}
