import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeProject } from "@/lib/serializers";
import { buildTemplateTasks } from "@/lib/project-templates";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import { validateProgramPortfolioHierarchy } from "@/lib/project-finance";
import { ensureProjectMember } from "@/lib/project-access";
import {
  resolveInitialAutoScheduleDates,
  validateProjectCreateStatus,
} from "@/lib/project-governance";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import type { ProjectStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const ALL_STATUSES: ProjectStatus[] = [
  "PLANNING",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
];

const createProjectSchema = z.object({
  code: z.string().trim().min(2, "项目编号至少 2 个字符").max(32),
  name: z.string().trim().min(1, "请输入项目名称").max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z
    .enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED", "CANCELLED"])
    .optional()
    .default("PLANNING"),
  ragStatus: z.enum(["GREEN", "AMBER", "RED"]).optional().default("GREEN"),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW"]).optional().default("MEDIUM"),
  ownerId: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  portfolioId: z.string().nullable().optional(),
  programId: z.string().nullable().optional(),
  autoScheduleDates: z.boolean().optional(),
  autoLaborCosting: z.boolean().optional().default(true),
  template: z.enum(["BLANK", "AGILE", "WATERFALL"]).optional().default("BLANK"),
});

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { searchParams } = req.nextUrl;
  const status = searchParams.get("status");
  const search = searchParams.get("search")?.trim();

  const where: Prisma.ProjectWhereInput = {
    workspaceId: auth.activeWorkspace.id,
  };

  if (status && ALL_STATUSES.includes(status as ProjectStatus)) {
    where.status = status as ProjectStatus;
  }
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  const projects = await prisma.project.findMany({
    where,
    include: {
      owner: { select: { id: true, name: true, email: true } },
      portfolio: { select: { id: true, code: true, name: true } },
      program: { select: { id: true, code: true, name: true } },
      sourceDemand: { select: { id: true } },
      tasks: { select: { type: true, status: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
  });

  return NextResponse.json({
    projects: projects.map(serializeProject),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canCreateProject) {
    return NextResponse.json({ error: "当前角色无权创建项目" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    // Demand Intake Gate: ordinary PMs can only create PLANNING projects when demand intake is enforced
    const workspaceRow = await prisma.workspace.findUnique({
      where: { id: auth.activeWorkspace.id },
      select: { type: true, enforceDemandIntake: true },
    });
    const statusCheck = validateProjectCreateStatus({
      workspaceType: workspaceRow?.type === "ENTERPRISE" ? "ENTERPRISE" : "PERSONAL",
      enforceDemandIntake: Boolean(workspaceRow?.enforceDemandIntake),
      canManagePortfolio: auth.permissions.canManagePortfolio,
      status: parsed.data.status,
    });
    if (!statusCheck.ok) {
      return NextResponse.json({ error: statusCheck.error }, { status: statusCheck.status });
    }

    const code = parsed.data.code.toUpperCase();
    const duplicate = await prisma.project.findUnique({
      where: {
        workspaceId_code: {
          workspaceId: auth.activeWorkspace.id,
          code,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: `项目编号 ${code} 已存在` }, { status: 409 });
    }

    const ownerId = parsed.data.ownerId ?? auth.user.id;
    const ownerMember = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId: auth.activeWorkspace.id, userId: ownerId },
      },
      select: { userId: true },
    });
    if (!ownerMember) {
      return NextResponse.json({ error: "所选项目负责人不是当前空间成员" }, { status: 400 });
    }

    const hierarchy = await validateProgramPortfolioHierarchy(
      auth.activeWorkspace.id,
      parsed.data.portfolioId,
      parsed.data.programId
    );
    if (!hierarchy.ok) {
      return NextResponse.json({ error: hierarchy.error }, { status: 400 });
    }

    const startDate = parseOptionalDate(parsed.data.startDate) ?? new Date();
    const endDate = parseOptionalDate(parsed.data.endDate) ?? null;

    if (endDate && endDate.getTime() < startDate.getTime()) {
      return NextResponse.json({ error: "计划结束日期不能早于开始日期" }, { status: 400 });
    }

    const autoScheduleDates = resolveInitialAutoScheduleDates(
      endDate !== null,
      parsed.data.autoScheduleDates
    );

    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          workspaceId: auth.activeWorkspace.id,
          portfolioId: hierarchy.portfolioId,
          programId: hierarchy.programId,
          code,
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          status: parsed.data.status,
          pausedAt: parsed.data.status === "ON_HOLD" ? new Date() : null,
          ragStatus: parsed.data.ragStatus,
          priority: parsed.data.priority,
          ownerId,
          startDate,
          endDate,
          autoScheduleDates,
          autoLaborCosting: parsed.data.autoLaborCosting,
          progress: 0,
        },
      });

      await ensureProjectMember(tx, created.id, ownerId, "PM");

      const templateNodes = buildTemplateTasks(parsed.data.template, startDate);
      for (let i = 0; i < templateNodes.length; i += 1) {
        const node = templateNodes[i];
        const parent = await tx.wbsTask.create({
          data: {
            projectId: created.id,
            parentId: null,
            wbsCode: String(i + 1),
            sortOrder: i + 1,
            title: node.title,
            description: node.description ?? null,
            type: node.type,
            status: node.status ?? "TODO",
            priority: node.priority ?? "MEDIUM",
            assigneeId: null,
            startDate: node.startDate,
            endDate: node.endDate,
            estimatedHours: node.estimatedHours,
            progress: 0,
          },
        });

        for (let j = 0; j < node.children.length; j += 1) {
          const child = node.children[j];
          await tx.wbsTask.create({
            data: {
              projectId: created.id,
              parentId: parent.id,
              wbsCode: `${i + 1}.${j + 1}`,
              sortOrder: j + 1,
              title: child.title,
              description: child.description ?? null,
              type: child.type,
              status: child.status ?? "TODO",
              priority: child.priority ?? "MEDIUM",
              assigneeId: null,
              startDate: child.startDate,
              endDate: child.endDate,
              estimatedHours: child.estimatedHours,
              progress: 0,
            },
          });
        }
      }

      if (templateNodes.length > 0) {
        await recalculateProjectRollups(tx, created.id);
      }

      return tx.project.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          owner: { select: { id: true, name: true, email: true } },
          portfolio: { select: { id: true, code: true, name: true } },
          program: { select: { id: true, code: true, name: true } },
          sourceDemand: { select: { id: true } },
          tasks: { select: { type: true, status: true } },
        },
      });
    });

    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "PROJECT_CREATED",
        entityType: "PROJECT",
        entityId: project.id,
        entityLabel: project.code,
        summary: `创建项目「${project.name}」（模板：${parsed.data.template}）`,
        metadata: { code: project.code, template: parsed.data.template, status: project.status },
        ...getRequestAuditMeta(req),
      },
      webhook: {
        event: "project.created",
        data: {
          projectId: project.id,
          code: project.code,
          name: project.name,
          status: project.status,
          template: parsed.data.template,
        },
      },
    });

    return NextResponse.json({ project: serializeProject(project) }, { status: 201 });
  } catch (error) {
    console.error("Create project error:", error);
    return NextResponse.json({ error: "创建项目失败" }, { status: 500 });
  }
}
