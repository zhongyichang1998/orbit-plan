import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import { parseWbsImportCsv } from "@/lib/csv";
import { emitGovernanceEvent, getRequestAuditMeta } from "@/lib/governance";
import { serializeWbsTask } from "@/lib/serializers";
import { compareWbsCodes } from "@/lib/wbs";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import { canMutateProjectTasks, ensureProjectMember } from "@/lib/project-access";

export const dynamic = "force-dynamic";

const importSchema = z.object({
  csvText: z.string().min(1, "请提供 CSV 内容").max(1_000_000, "CSV 文件过大（上限 1MB）"),
  mode: z.enum(["preview", "commit"]).optional().default("preview"),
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
    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const result = parseWbsImportCsv(parsed.data.csvText);
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId: auth.activeWorkspace.id },
      include: { user: { select: { id: true, email: true, name: true } } },
    });
    const emailToUserId = new Map(
      members.map((m) => [m.user.email.toLowerCase(), m.user.id])
    );

    const warnings = [...result.warnings];
    const previewRows = result.rows.map((row) => {
      const matched = row.assigneeEmail ? emailToUserId.get(row.assigneeEmail) ?? null : null;
      if (row.assigneeEmail && !matched) {
        warnings.push(
          `第 ${row.rowNumber} 行负责人邮箱「${row.assigneeEmail}」不在当前空间中，将默认指派给当前操作人`
        );
      }
      return {
        ...row,
        assigneeMatched: row.assigneeEmail ? Boolean(matched) : true,
      };
    });

    if (parsed.data.mode === "preview") {
      return NextResponse.json({
        validCount: result.rows.length,
        errorCount: result.errors.length,
        errors: result.errors,
        warnings,
        previewRows,
      });
    }

    if (result.errors.length > 0) {
      return NextResponse.json(
        {
          error: `存在 ${result.errors.length} 处格式校验错误，请修正后再导入`,
          errors: result.errors,
          warnings,
        },
        { status: 400 }
      );
    }

    if (result.rows.length === 0) {
      return NextResponse.json({ error: "未检测到可导入的任务行" }, { status: 400 });
    }

    const defaultStart = project.startDate ?? new Date();
    const txResult = await prisma.$transaction(async (tx) => {
      const existingRootCount = await tx.wbsTask.count({
        where: { projectId, parentId: null },
      });
      const codeToId = new Map<string, string>();
      const childCounters = new Map<string, number>();
      let nextRootOrder = existingRootCount + 1;

      for (const row of result.rows) {
        const parentId = row.parentWbsCode ? codeToId.get(row.parentWbsCode) ?? null : null;
        let sortOrder: number;
        if (parentId) {
          const current = (childCounters.get(parentId) ?? 0) + 1;
          childCounters.set(parentId, current);
          sortOrder = current;
        } else {
          sortOrder = nextRootOrder;
          nextRootOrder += 1;
        }

        const startDate = row.startDate
          ? new Date(`${row.startDate}T00:00:00.000Z`)
          : defaultStart;
        const endDate =
          row.type === "MILESTONE"
            ? startDate
            : row.endDate
              ? new Date(`${row.endDate}T00:00:00.000Z`)
              : new Date(startDate.getTime() + 3 * 86400000);
        const assigneeId = row.assigneeEmail
          ? (emailToUserId.get(row.assigneeEmail) ?? null)
          : null;

        const created = await tx.wbsTask.create({
          data: {
            projectId,
            parentId,
            wbsCode: row.wbsCode,
            sortOrder,
            title: row.title,
            description: row.description,
            type: row.type,
            status: row.status,
            priority: row.priority,
            assigneeId,
            startDate,
            endDate: endDate.getTime() < startDate.getTime() ? startDate : endDate,
            estimatedHours: row.estimatedHours,
            progress: row.progress,
          },
        });
        if (assigneeId) {
          await ensureProjectMember(tx, projectId, assigneeId, "MEMBER");
        }
        codeToId.set(row.wbsCode, created.id);
      }

      const projectProgress = await recalculateProjectRollups(tx, projectId);
      const tasks = await tx.wbsTask.findMany({
        where: { projectId },
        include: { assignee: { select: { id: true, name: true, email: true } } },
      });

      return { importedCount: result.rows.length, projectProgress, tasks };
    }, { timeout: 30000, maxWait: 10000 });

    const reqMeta = getRequestAuditMeta(req);
    await emitGovernanceEvent({
      audit: {
        workspaceId: auth.activeWorkspace.id,
        actorId: auth.user.id,
        action: "TASK_IMPORTED",
        entityType: "TASK",
        entityId: project.id,
        entityLabel: project.code,
        summary: `向项目「${project.name}」批量导入 ${txResult.importedCount} 个 WBS 节点`,
        metadata: { projectCode: project.code, importedCount: txResult.importedCount },
        ...reqMeta,
      },
      webhook: {
        event: "wbs.imported",
        data: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          importedCount: txResult.importedCount,
          projectProgress: txResult.projectProgress,
        },
      },
    });

    return NextResponse.json(
      {
        importedCount: txResult.importedCount,
        warnings,
        projectProgress: txResult.projectProgress,
        tasks: [...txResult.tasks]
          .sort((a, b) => compareWbsCodes(a.wbsCode, b.wbsCode))
          .map(serializeWbsTask),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("WBS import error:", error);
    return NextResponse.json({ error: "导入 WBS 任务失败" }, { status: 500 });
  }
}
