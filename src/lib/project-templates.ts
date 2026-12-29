import { addUtcDays, toUtcDay } from "@/lib/work-calendar";
import type { Priority, ProjectTemplate, TaskStatus, TaskType } from "@/types/domain";

export type WbsPlanTemplateKey = "AGILE" | "WATERFALL" | "STANDARD_5_PHASE";

export interface TemplateTaskNode {
  title: string;
  description?: string;
  type: TaskType;
  status?: TaskStatus;
  priority?: Priority;
  startOffsetDays: number;
  endOffsetDays: number;
  estimatedHours: number;
  children?: TemplateTaskNode[];
}

export function buildTemplateTasks(
  template: ProjectTemplate | WbsPlanTemplateKey,
  baseStartDate: Date = new Date()
): Array<
  Omit<TemplateTaskNode, "startOffsetDays" | "endOffsetDays" | "children"> & {
    assigneeId: null;
    startDate: Date;
    endDate: Date;
    children: Array<
      Omit<TemplateTaskNode, "startOffsetDays" | "endOffsetDays" | "children"> & {
        assigneeId: null;
        startDate: Date;
        endDate: Date;
      }
    >;
  }
> {
  const anchor = toUtcDay(baseStartDate) ?? toUtcDay(new Date())!;

  let rawNodes: TemplateTaskNode[] = [];

  if (template === "AGILE") {
    rawNodes = [
      {
        title: "阶段 1：规划与需求梳理",
        type: "PHASE",
        priority: "HIGH",
        startOffsetDays: 0,
        endOffsetDays: 4,
        estimatedHours: 0,
        children: [
          {
            title: "梳理核心需求与 Backlog 优先级",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 0,
            endOffsetDays: 3,
            estimatedHours: 12,
          },
          {
            title: "Sprint 1 计划会与故事点估算",
            type: "MILESTONE",
            priority: "HIGH",
            startOffsetDays: 4,
            endOffsetDays: 4,
            estimatedHours: 4,
          },
        ],
      },
      {
        title: "阶段 2：Sprint 1 开发与联调",
        type: "PHASE",
        priority: "HIGH",
        startOffsetDays: 5,
        endOffsetDays: 18,
        estimatedHours: 0,
        children: [
          {
            title: "核心接口设计与数据结构实现",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 5,
            endOffsetDays: 11,
            estimatedHours: 32,
          },
          {
            title: "前端交互开发与前后端联调",
            type: "TASK",
            priority: "MEDIUM",
            startOffsetDays: 10,
            endOffsetDays: 16,
            estimatedHours: 32,
          },
          {
            title: "Sprint 1 评审演示与测试验收",
            type: "MILESTONE",
            priority: "HIGH",
            startOffsetDays: 18,
            endOffsetDays: 18,
            estimatedHours: 8,
          },
        ],
      },
      {
        title: "阶段 3：发布与复盘",
        type: "PHASE",
        priority: "MEDIUM",
        startOffsetDays: 19,
        endOffsetDays: 25,
        estimatedHours: 0,
        children: [
          {
            title: "灰度发布与线上监控核验",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 19,
            endOffsetDays: 22,
            estimatedHours: 16,
          },
          {
            title: "版本上线里程碑",
            type: "MILESTONE",
            priority: "HIGH",
            startOffsetDays: 25,
            endOffsetDays: 25,
            estimatedHours: 4,
          },
        ],
      },
    ];
  } else if (template === "WATERFALL") {
    rawNodes = [
      {
        title: "阶段 1：项目启动与需求冻结",
        type: "PHASE",
        priority: "HIGH",
        startOffsetDays: 0,
        endOffsetDays: 10,
        estimatedHours: 0,
        children: [
          {
            title: "制定项目章程与干系人清单",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 0,
            endOffsetDays: 3,
            estimatedHours: 16,
          },
          {
            title: "编写业务需求规格说明书（SRS）",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 3,
            endOffsetDays: 9,
            estimatedHours: 24,
          },
          {
            title: "需求基线评审签字",
            type: "MILESTONE",
            priority: "URGENT",
            startOffsetDays: 10,
            endOffsetDays: 10,
            estimatedHours: 4,
          },
        ],
      },
      {
        title: "阶段 2：架构设计与系统研发",
        type: "PHASE",
        priority: "HIGH",
        startOffsetDays: 11,
        endOffsetDays: 31,
        estimatedHours: 0,
        children: [
          {
            title: "概要设计与数据库建模",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 11,
            endOffsetDays: 16,
            estimatedHours: 32,
          },
          {
            title: "核心模块编码与单元测试",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 17,
            endOffsetDays: 31,
            estimatedHours: 80,
          },
        ],
      },
      {
        title: "阶段 3：系统测试与验收上线",
        type: "PHASE",
        priority: "MEDIUM",
        startOffsetDays: 32,
        endOffsetDays: 45,
        estimatedHours: 0,
        children: [
          {
            title: "集成测试与性能压测",
            type: "TASK",
            priority: "HIGH",
            startOffsetDays: 32,
            endOffsetDays: 39,
            estimatedHours: 32,
          },
          {
            title: "UAT 用户验收与切换上线",
            type: "MILESTONE",
            priority: "URGENT",
            startOffsetDays: 45,
            endOffsetDays: 45,
            estimatedHours: 8,
          },
        ],
      },
    ];
  } else if (template === "STANDARD_5_PHASE") {
    const phaseSpecs: Array<{
      title: string;
      start: number;
      children: Array<[string, TaskType, Priority, number, number, number]>;
    }> = [
      {
        title: "阶段 1：立项规划",
        start: 0,
        children: [
          ["项目立项与章程编制", "TASK", "HIGH", 0, 3, 16],
          ["范围界定与干系人规划", "TASK", "HIGH", 2, 7, 16],
          ["立项评审里程碑", "MILESTONE", "URGENT", 9, 9, 4],
        ],
      },
      {
        title: "阶段 2：需求设计",
        start: 10,
        children: [
          ["业务调研与需求蓝图", "TASK", "HIGH", 10, 15, 24],
          ["原型设计与技术方案设计", "TASK", "HIGH", 14, 22, 32],
          ["需求与设计评审里程碑", "MILESTONE", "URGENT", 24, 24, 4],
        ],
      },
      {
        title: "阶段 3：开发实现",
        start: 25,
        children: [
          ["核心架构搭建与接口开发", "TASK", "HIGH", 25, 36, 64],
          ["业务功能开发与单元测试", "TASK", "HIGH", 30, 45, 72],
          ["联调与代码评审里程碑", "MILESTONE", "HIGH", 49, 49, 6],
        ],
      },
      {
        title: "阶段 4：测试验收",
        start: 50,
        children: [
          ["系统集成与回归测试", "TASK", "HIGH", 50, 59, 40],
          ["性能安全测试与缺陷修复", "TASK", "HIGH", 55, 64, 32],
          ["UAT 用户验收里程碑", "MILESTONE", "URGENT", 69, 69, 8],
        ],
      },
      {
        title: "阶段 5：上线收尾",
        start: 70,
        children: [
          ["生产发布与用户培训", "TASK", "HIGH", 70, 75, 24],
          ["上线切换里程碑", "MILESTONE", "URGENT", 76, 76, 4],
          ["项目复盘与运维移交", "TASK", "MEDIUM", 77, 84, 12],
        ],
      },
    ];
    rawNodes = phaseSpecs.map((phase) => {
      const children: TemplateTaskNode[] = phase.children.map(
        ([title, type, priority, startOffsetDays, endOffsetDays, estimatedHours]) => ({
          title,
          type,
          priority,
          startOffsetDays,
          endOffsetDays,
          estimatedHours,
        })
      );
      return {
        title: phase.title,
        type: "PHASE" as TaskType,
        priority: "HIGH" as Priority,
        startOffsetDays: phase.start,
        endOffsetDays: Math.max(...children.map((c) => c.endOffsetDays)),
        estimatedHours: 0,
        children,
      };
    });
  }

  return rawNodes.map((node) => {
    const children = (node.children ?? []).map((child) => ({
      title: child.title,
      description: child.description,
      type: child.type,
      status: child.status ?? "TODO",
      priority: child.priority ?? "MEDIUM",
      assigneeId: null as null,
      estimatedHours: child.estimatedHours,
      startDate: addUtcDays(anchor, child.startOffsetDays),
      endDate: addUtcDays(anchor, child.endOffsetDays),
    }));

    const hasChildren = children.length > 0;
    const sumHours = hasChildren
      ? Math.round(children.reduce((sum, c) => sum + c.estimatedHours, 0) * 10) / 10
      : node.estimatedHours;
    const startDate = hasChildren
      ? new Date(Math.min(...children.map((c) => c.startDate.getTime())))
      : addUtcDays(anchor, node.startOffsetDays);
    const endDate = hasChildren
      ? new Date(Math.max(...children.map((c) => c.endDate.getTime())))
      : addUtcDays(anchor, node.endOffsetDays);

    return {
      title: node.title,
      description: node.description,
      type: node.type,
      status: node.status ?? "TODO",
      priority: node.priority ?? "MEDIUM",
      assigneeId: null as null,
      estimatedHours: sumHours,
      startDate,
      endDate,
      children,
    };
  });
}
