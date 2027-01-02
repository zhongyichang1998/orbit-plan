import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { canMutateProjectTasks } from "@/lib/project-access";
import { parseOptionalDate, serializeRaidItem } from "@/lib/serializers";
import { assertWorkspaceMember } from "@/lib/workspace-member";
import {
  emitGovernanceEvent,
  getRequestAuditMeta,
  getWorkspaceManagerUserIds,
} from "@/lib/governance";
import type { ChangeApprovalStatus, RaidType } from "@/types/domain";

export const dynamic = "force-dynamic";

const RAID_PREFIX: Record<RaidType, string> = {
  RISK: "RSK",
  ASSUMPTION: "ASM",
  ISSUE: "ISS",
  DECISION: "DEC",
  CHANGE: "CHG",
};

const createRaidSchema = z.object({
  type: z.enum(["RISK", "ASSUMPTION", "ISSUE", "DECISION", "CHANGE"]),
  title: z.string().trim().min(1, "请输入标题").max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z
    .enum(["OPEN", "IN_PROGRESS", "MITIGATED", "RESOLVED", "CLOSED"])
    .optional()
    .default("OPEN"),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional().default("MEDIUM"),
  probability: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).nullable().optional(),
  mitigationPlan: z.string().trim().max(2000).nullable().optional(),
  ownerId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  changeApprovalStatus: z
    .enum(["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "IMPLEMENTED"])
    .optional(),
  impactScheduleDays: z.number().int().nullable().optional(),
  impactBudget: z.number().nullable().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  const { searchParams } = req.nextUrl;
  const type = searchParams.get("type");
  const status = searchParams.get("status");

  const where: Prisma.RaidItemWhereInput = { projectId };
  if (type && ["RISK", "ASSUMPTION", "ISSUE", "DECISION", "CHANGE"].includes(type)) {
    where.type = type as RaidType;
  }
  if (status && ["OPEN", "IN_PROGRESS", "MITIGATED", "RESOLVED", "CLOSED"].includes(status)) {
    where.status = status as "OPEN" | "IN_PROGRESS" | "MITIGATED" | "RESOLVED" | "CLOSED";
  }

  const items = await prisma.raidItem.findMany({
    where,
    include: {
      owner: { select: { id: true, name: true, email: true } },
      changeReviewedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  return NextResponse.json({ items: items.map(serializeRaidItem) });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  // 终态项目仍允许登记 RAID（结项后复盘补录的正常流程）
  const access = await canMutateProjectTasks(auth, projectId, { allowTerminalStatus: true });
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, ownerId: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = createRaidSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const isChange = parsed.data.type === "CHANGE";
    let changeApprovalStatus: ChangeApprovalStatus | null = null;
    if (isChange) {
      const requested = parsed.data.changeApprovalStatus ?? "DRAFT";
      if (requested !== "DRAFT" && requested !== "SUBMITTED") {
        return NextResponse.json(
          { error: "新建变更单仅支持草稿（DRAFT）或已提交（SUBMITTED）状态" },
          { status: 400 }
        );
      }
      changeApprovalStatus = requested;
    }

    let ownerId: string | null = auth.user.id;
    if (parsed.data.ownerId !== undefined) {
      const ownerCheck = await assertWorkspaceMember(
        auth.activeWorkspace.id,
        parsed.data.ownerId,
        "负责人"
      );
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: ownerCheck.status });
      }
      ownerId = ownerCheck.userId;
    }

    const prefix = RAID_PREFIX[parsed.data.type];
    const existingCodes = await prisma.raidItem.findMany({
      where: { projectId, type: parsed.data.type },
      select: { code: true },
    });

    let maxNum = 0;
    for (const row of existingCodes) {
      const m = row.code.match(/-(\d+)$/);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    const code = `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;

    const dueDate = parseOptionalDate(parsed.data.dueDate);
    const created = await prisma.raidItem.create({
      data: {
        projectId,
        code,
        type: parsed.data.type,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        status: parsed.data.status,
        severity: parsed.data.severity,
        probability: parsed.data.probability ?? null,
        mitigationPlan: parsed.data.mitigationPlan ?? null,
        ownerId,
        dueDate: dueDate === undefined ? null : dueDate,
        changeApprovalStatus,
        impactScheduleDays: isChange ? (parsed.data.impactScheduleDays ?? null) : null,
        impactBudget: isChange ? (parsed.data.impactBudget ?? null) : null,
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        changeReviewedBy: { select: { id: true, name: true, email: true } },
      },
    });

    const isCritical = created.severity === "HIGH" || created.severity === "CRITICAL";
    const managerIds = isCritical
      ? await getWorkspaceManagerUserIds(auth.activeWorkspace.id, "PMO")
      : [];
    const recipientIds = isCritical
      ? [...managerIds, ...(project.ownerId ? [project.ownerId] : [])]
      : [];

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "RAID_CREATED",
        entityType: "RAID",
        entityId: created.id,
        entityLabel: `${project.code} · ${created.code}`,
        summary: `新增 RAID 记录「${created.code} ${created.title}」（等级：${created.severity}）`,
        metadata: {
          projectId,
          projectCode: project.code,
          type: created.type,
          severity: created.severity,
          changeApprovalStatus: created.changeApprovalStatus,
          impactScheduleDays: created.impactScheduleDays,
          impactBudget: created.impactBudget,
        },
        ...getRequestAuditMeta(req),
      },
      ...(isCritical && recipientIds.length > 0
        ? {
            notification: {
              recipientIds,
              type: "RAID_CRITICAL" as const,
              title: `${project.code} 新增${created.severity === "CRITICAL" ? "严重" : "高优"} RAID 预警：${created.title}`,
              body: `编号 ${created.code}，请项目负责人与 PMO 尽快介入制定缓解措施。`,
              linkUrl: `/projects/${projectId}`,
              entityType: "RAID",
              entityId: created.id,
            },
          }
        : {}),
      ...(isCritical
        ? {
            webhook: {
              event: "raid.critical",
              data: {
                projectId,
                projectCode: project.code,
                raidId: created.id,
                code: created.code,
                type: created.type,
                severity: created.severity,
                title: created.title,
              },
            },
          }
        : {}),
    });

    return NextResponse.json({ item: serializeRaidItem(created) }, { status: 201 });
  } catch (error) {
    console.error("Create RAID item error:", error);
    return NextResponse.json({ error: "新增 RAID 记录失败" }, { status: 500 });
  }
}
