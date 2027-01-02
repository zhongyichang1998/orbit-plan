import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { interleaveSearchBuckets, parseGlobalSearchParams } from "@/lib/search";
import {
  DELIVERABLE_STATUS_LABELS,
  DEMAND_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  RAID_STATUS_LABELS,
  TASK_STATUS_LABELS,
  type DeliverableStatus,
  type DemandStatus,
  type GlobalSearchItemDTO,
  type GlobalSearchResponseDTO,
  type ProjectStatus,
  type RaidStatus,
  type TaskStatus,
} from "@/types/domain";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const parsed = parseGlobalSearchParams({
    q: searchParams.get("q"),
    types: searchParams.get("types"),
    limit: searchParams.get("limit"),
  });
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { query, types, limit } = parsed;
  const workspaceId = auth.activeWorkspace.id;
  const typeSet = new Set(types);

  try {
    const [projects, tasks, demands, raids, deliverables] = await Promise.all([
      typeSet.has("project")
        ? prisma.project.findMany({
            where: {
              workspaceId,
              OR: [
                { code: { contains: query, mode: "insensitive" } },
                { name: { contains: query, mode: "insensitive" } },
                { description: { contains: query, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              code: true,
              name: true,
              status: true,
              progress: true,
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
          })
        : Promise.resolve([]),

      typeSet.has("task")
        ? prisma.wbsTask.findMany({
            where: {
              project: { workspaceId },
              OR: [
                { title: { contains: query, mode: "insensitive" } },
                { wbsCode: { contains: query, mode: "insensitive" } },
                { description: { contains: query, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              projectId: true,
              wbsCode: true,
              title: true,
              status: true,
              project: { select: { code: true, name: true } },
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
          })
        : Promise.resolve([]),

      typeSet.has("demand")
        ? prisma.demandRequest.findMany({
            where: {
              workspaceId,
              ...(auth.activeWorkspace.type === "ENTERPRISE" &&
              !auth.permissions.canManagePortfolio
                ? { requesterId: auth.user.id }
                : {}),
              OR: [
                { code: { contains: query, mode: "insensitive" } },
                { title: { contains: query, mode: "insensitive" } },
                { description: { contains: query, mode: "insensitive" } },
                { businessCase: { contains: query, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              code: true,
              title: true,
              status: true,
              weightedScore: true,
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
          })
        : Promise.resolve([]),

      typeSet.has("raid")
        ? prisma.raidItem.findMany({
            where: {
              project: { workspaceId },
              OR: [
                { code: { contains: query, mode: "insensitive" } },
                { title: { contains: query, mode: "insensitive" } },
                { description: { contains: query, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              projectId: true,
              code: true,
              title: true,
              status: true,
              project: { select: { code: true, name: true } },
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
          })
        : Promise.resolve([]),

      typeSet.has("deliverable")
        ? prisma.deliverable.findMany({
            where: {
              project: { workspaceId },
              OR: [
                { name: { contains: query, mode: "insensitive" } },
                { category: { contains: query, mode: "insensitive" } },
                { version: { contains: query, mode: "insensitive" } },
                { notes: { contains: query, mode: "insensitive" } },
              ],
            },
            select: {
              id: true,
              projectId: true,
              name: true,
              version: true,
              status: true,
              project: { select: { code: true, name: true } },
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
          })
        : Promise.resolve([]),
    ]);

    const projectItems: GlobalSearchItemDTO[] = projects.map((p) => ({
      type: "project",
      id: p.id,
      code: p.code,
      title: p.name,
      subtitle: `${PROJECT_STATUS_LABELS[p.status as ProjectStatus] ?? p.status} · ${Math.round(p.progress)}%`,
      url: `/projects/${p.id}`,
    }));

    const taskItems: GlobalSearchItemDTO[] = tasks.map((t) => ({
      type: "task",
      id: t.id,
      code: `${t.project.code} · ${t.wbsCode}`,
      title: t.title,
      subtitle: `${TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status} · ${t.project.name}`,
      url: `/projects/${t.projectId}?taskId=${t.id}`,
    }));

    const demandItems: GlobalSearchItemDTO[] = demands.map((d) => ({
      type: "demand",
      id: d.id,
      code: d.code,
      title: d.title,
      subtitle: `${DEMAND_STATUS_LABELS[d.status as DemandStatus] ?? d.status} · ${Math.round(d.weightedScore)} 分`,
      url: `/portfolios?demandId=${d.id}`,
    }));

    const raidItems: GlobalSearchItemDTO[] = raids.map((r) => ({
      type: "raid",
      id: r.id,
      code: `${r.project.code} · ${r.code}`,
      title: r.title,
      subtitle: `${RAID_STATUS_LABELS[r.status as RaidStatus] ?? r.status} · ${r.project.name}`,
      url: `/projects/${r.projectId}?tab=raid`,
    }));

    const deliverableItems: GlobalSearchItemDTO[] = deliverables.map((d) => ({
      type: "deliverable",
      id: d.id,
      code: `${d.project.code} · ${d.version}`,
      title: d.name,
      subtitle: `${DELIVERABLE_STATUS_LABELS[d.status as DeliverableStatus] ?? d.status} · ${d.project.name}`,
      url: `/projects/${d.projectId}?tab=deliverables`,
    }));

    const bucketsByRequestedOrder = types.map((type) => {
      switch (type) {
        case "project":
          return projectItems;
        case "task":
          return taskItems;
        case "demand":
          return demandItems;
        case "raid":
          return raidItems;
        case "deliverable":
          return deliverableItems;
      }
    });

    const payload: GlobalSearchResponseDTO = {
      query,
      items: interleaveSearchBuckets(bucketsByRequestedOrder, limit),
    };
    return NextResponse.json(payload);
  } catch (error) {
    console.error("Global search error:", error);
    return NextResponse.json({ error: "全局搜索失败，请稍后重试" }, { status: 500 });
  }
}
