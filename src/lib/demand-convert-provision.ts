import type { Prisma } from "@prisma/client";
import { buildTemplateTasks } from "@/lib/project-templates";
import { ensureProjectMember } from "@/lib/project-access";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import type { Priority } from "@/types/domain";

export async function provisionProjectFromDemand(
  tx: Prisma.TransactionClient,
  params: {
    workspaceId: string;
    portfolioId: string | null;
    programId: string | null;
    projectCode: string;
    name: string;
    description: string | null;
    priority: Priority;
    ownerId: string;
    startDate: Date;
    endDate: Date;
    autoScheduleDates: boolean;
    template: "BLANK" | "AGILE" | "WATERFALL";
    estimatedBudget: number;
    demandCode: string;
  }
): Promise<{ id: string }> {
  const {
    workspaceId,
    portfolioId,
    programId,
    projectCode,
    name,
    description,
    priority,
    ownerId,
    startDate,
    endDate,
    autoScheduleDates,
    template,
    estimatedBudget,
    demandCode,
  } = params;

  const createdProject = await tx.project.create({
    data: {
      workspaceId,
      portfolioId,
      programId,
      code: projectCode,
      name,
      description,
      status: "PLANNING",
      ragStatus: "GREEN",
      priority,
      ownerId,
      startDate,
      endDate,
      autoScheduleDates,
      autoLaborCosting: true,
      progress: 0,
    },
    select: { id: true },
  });
  await ensureProjectMember(tx, createdProject.id, ownerId, "PM");

  const templateNodes = buildTemplateTasks(template, startDate);
  for (let i = 0; i < templateNodes.length; i += 1) {
    const node = templateNodes[i];
    const parent = await tx.wbsTask.create({
      data: {
        projectId: createdProject.id,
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
      select: { id: true },
    });
    for (let j = 0; j < node.children.length; j += 1) {
      const child = node.children[j];
      await tx.wbsTask.create({
        data: {
          projectId: createdProject.id,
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
    await recalculateProjectRollups(tx, createdProject.id);
  }
  if (estimatedBudget > 0) {
    await tx.budgetLine.create({
      data: {
        projectId: createdProject.id,
        name: "立项初始总预算",
        type: "OPEX",
        category: "LABOR",
        plannedAmount: estimatedBudget,
        notes: `由需求 ${demandCode} 一键转立项自动生成`,
      },
    });
  }
  return createdProject;
}
