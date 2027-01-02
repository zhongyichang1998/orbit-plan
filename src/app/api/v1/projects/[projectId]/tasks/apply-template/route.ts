import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseOptionalDate, serializeWbsTask } from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { canMutateProjectTasks } from "@/lib/project-access";
import {
  buildBuiltinPlanTree,
  buildProjectPlanCloneTree,
  createImportedWbsTree,
  type SourceWbsTaskRow,
  type WbsImportTreeNode,
} from "@/lib/wbs-template-import";
import { convertAiDraftToImportNodes, validateCustomWbsNodesStrict } from "@/lib/ai/wbs-generator";
import type { Priority, TaskType } from "@/types/domain";

export const dynamic = "force-dynamic";

const AI_CUSTOM_SOURCE_LABELS: Record<"ai_llm" | "ai_rules" | "custom", string> = {
  ai_llm: "AI 模型增强",
  ai_rules: "内置规则引擎",
  custom: "自定义树",
};

const applyTemplateSchema = z.object({
  mode: z.enum(["builtin", "project", "custom"]),
  templateKey: z.enum(["AGILE", "WATERFALL", "STANDARD_5_PHASE"]).optional(),
  sourceProjectId: z.string().min(1).optional(),
  baseStartDate: z.string().nullable().optional(),
  appendMode: z.enum(["append", "child"]).optional().default("append"),
  parentId: z.string().nullable().optional(),
  customNodes: z.unknown().optional(),
  customSource: z.enum(["ai_llm", "ai_rules", "custom"]).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const { projectId } = await context.params;
  const access = await canMutateProjectTasks(auth, projectId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: auth.activeWorkspace.id },
    select: { id: true, code: true, name: true, startDate: true },
  });
  if (!project) {
    return NextResponse.json({ error: "项目不存在或无权访问" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = applyTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    if (parsed.data.mode === "builtin" && !parsed.data.templateKey) {
      return NextResponse.json({ error: "请指定内置模板 templateKey" }, { status: 400 });
    }
    if (parsed.data.mode === "project" && !parsed.data.sourceProjectId) {
      return NextResponse.json({ error: "请指定源项目 sourceProjectId" }, { status: 400 });
    }
    if (parsed.data.mode === "custom" && parsed.data.customNodes === undefined) {
      return NextResponse.json({ error: "自定义 WBS 模式必须提供 customNodes" }, { status: 400 });
    }
    if (
      parsed.data.baseStartDate &&
      parseOptionalDate(parsed.data.baseStartDate) === undefined
    ) {
      return NextResponse.json({ error: "基准开始日期格式无效" }, { status: 400 });
    }

    const targetParentId = parsed.data.parentId?.trim() || null;
    if (parsed.data.appendMode === "append" && targetParentId) {
      return NextResponse.json(
        { error: "追加到根目录模式（append）不能同时指定 parentId" },
        { status: 400 }
      );
    }
    if (parsed.data.appendMode === "child" && !targetParentId) {
      return NextResponse.json({ error: "挂载到指定节点时必须提供 parentId" }, { status: 400 });
    }
    if (targetParentId) {
      const parentTask = await prisma.wbsTask.findFirst({
        where: { id: targetParentId, projectId },
        select: { id: true, type: true },
      });
      if (!parentTask) {
        return NextResponse.json({ error: "挂载父级节点不存在" }, { status: 400 });
      }
      if (parentTask.type === "MILESTONE") {
        return NextResponse.json({ error: "里程碑节点不能包含子节点" }, { status: 400 });
      }
    }

    const parsedBase = parseOptionalDate(parsed.data.baseStartDate);
    const baseStartDate =
      parsedBase instanceof Date ? parsedBase : (project.startDate ?? new Date());

    let nodes: WbsImportTreeNode[];
    let sourceProjectStartDate: string | null = null;
    if (parsed.data.mode === "custom") {
      // 严格校验：结构不合法一律 400，不允许静默吞错后落库半成品树
      const strict = validateCustomWbsNodesStrict(parsed.data.customNodes);
      if (!strict.ok) {
        return NextResponse.json({ error: strict.error }, { status: 400 });
      }
      nodes = convertAiDraftToImportNodes(strict.nodes);
    } else if (parsed.data.mode === "project") {
      const sourceProject = await prisma.project.findFirst({
        where: {
          id: parsed.data.sourceProjectId!,
          workspaceId: auth.activeWorkspace.id,
        },
        select: { id: true, startDate: true },
      });
      if (!sourceProject) {
        return NextResponse.json({ error: "源项目不存在或无权访问" }, { status: 404 });
      }
      sourceProjectStartDate = sourceProject.startDate
        ? sourceProject.startDate.toISOString()
        : null;
      const sourceTasks = await prisma.wbsTask.findMany({
        where: { projectId: sourceProject.id },
        select: {
          id: true,
          parentId: true,
          wbsCode: true,
          title: true,
          type: true,
          priority: true,
          estimatedHours: true,
          startDate: true,
          endDate: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      });
      if (sourceTasks.length === 0) {
        return NextResponse.json({ error: "源项目没有可复制的 WBS 任务" }, { status: 400 });
      }
      nodes = buildProjectPlanCloneTree(
        sourceTasks.map((task) => ({
          ...task,
          type: task.type as TaskType,
          priority: task.priority as Priority,
        })) as SourceWbsTaskRow[],
        baseStartDate
      );
    } else {
      nodes = buildBuiltinPlanTree(parsed.data.templateKey!, baseStartDate);
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const createdCount = await createImportedWbsTree(tx, {
        projectId,
        parentId: targetParentId,
        nodes,
      });
      const projectProgress = await recalculateProjectRollups(tx, projectId);
      const tasks = await tx.wbsTask.findMany({
        where: { projectId },
        include: { assignee: { select: { id: true, name: true, email: true } } },
      });
      return { createdCount, projectProgress, tasks };
    }, { timeout: 30000, maxWait: 10000 });

    const customSource = parsed.data.customSource ?? "custom";
    const sourceMeta =
      parsed.data.mode === "builtin"
        ? { templateKey: parsed.data.templateKey ?? null }
        : parsed.data.mode === "project"
          ? { sourceProjectId: parsed.data.sourceProjectId ?? null, sourceProjectStartDate }
          : { customSource };
    const importSummary =
      parsed.data.mode === "builtin"
        ? `向项目「${project.name}」导入内置模板 ${parsed.data.templateKey}，创建 ${txResult.createdCount} 个 WBS 节点`
        : parsed.data.mode === "project"
          ? `从已有项目复制 WBS 计划到「${project.name}」，创建 ${txResult.createdCount} 个节点`
          : `使用 AI 生成计划（${AI_CUSTOM_SOURCE_LABELS[customSource]}）向项目「${project.name}」写入 ${txResult.createdCount} 个 WBS 节点`;
    const reqMeta = getRequestAuditMeta(req);
    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "TASK_IMPORTED",
        entityType: "TASK",
        entityId: project.id,
        entityLabel: project.code,
        summary: importSummary,
        metadata: {
          projectCode: project.code,
          mode: parsed.data.mode,
          ...sourceMeta,
          baseStartDate: baseStartDate.toISOString(),
          appendMode: parsed.data.appendMode,
          parentId: targetParentId,
          createdCount: txResult.createdCount,
        },
        ...reqMeta,
      },
      webhook: {
        event: "wbs.imported",
        data: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          importedCount: txResult.createdCount,
          projectProgress: txResult.projectProgress,
          source: parsed.data.mode,
        },
      },
    });

    return NextResponse.json(
      {
        mode: parsed.data.mode,
        ...sourceMeta,
        createdCount: txResult.createdCount,
        projectProgress: txResult.projectProgress,
        tasks: [...txResult.tasks]
          .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
          .map(serializeWbsTask),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Apply WBS template error:", error);
    return NextResponse.json({ error: "导入计划模板失败" }, { status: 500 });
  }
}