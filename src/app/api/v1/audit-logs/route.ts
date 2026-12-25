import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeAuditLog } from "@/lib/serializers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json(
      { error: "仅 PMO、管理员或所有者可查看工作空间审计日志" },
      { status: 403 }
    );
  }

  const workspaceId = auth.activeWorkspace.id;
  const { searchParams } = req.nextUrl;
  const entityType = searchParams.get("entityType")?.trim() || "";
  const action = searchParams.get("action")?.trim() || "";
  const actorId = searchParams.get("actorId")?.trim() || "";
  const search = searchParams.get("search")?.trim() || "";
  const fromDate = parseOptionalDate(searchParams.get("from") || undefined);
  const toDate = parseOptionalDate(searchParams.get("to") || undefined);

  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "20", 10) || 20)
  );

  const where: Prisma.AuditLogWhereInput = { workspaceId };
  if (entityType) where.entityType = entityType;
  if (action) where.action = action;
  if (actorId) where.actorId = actorId;
  if (fromDate || toDate) {
    where.createdAt = {
      ...(fromDate ? { gte: fromDate } : {}),
      ...(toDate ? { lte: toDate } : {}),
    };
  }
  if (search) {
    where.OR = [
      { summary: { contains: search, mode: "insensitive" } },
      { entityLabel: { contains: search, mode: "insensitive" } },
      { action: { contains: search, mode: "insensitive" } },
    ];
  }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [logs, total, totalCount, last24hCount, actorGroups] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: {
        actor: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.count({ where: { workspaceId } }),
    prisma.auditLog.count({ where: { workspaceId, createdAt: { gte: since24h } } }),
    prisma.auditLog.groupBy({
      by: ["actorId"],
      where: { workspaceId, actorId: { not: null } },
    }),
  ]);

  return NextResponse.json({
    logs: logs.map(serializeAuditLog),
    total,
    page,
    pageSize,
    summary: {
      totalCount,
      last24hCount,
      uniqueActorsCount: actorGroups.length,
    },
  });
}
