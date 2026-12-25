import { addDays, startOfDay } from "date-fns";
import type { Priority, ProjectTemplate, TaskStatus, TaskType } from "@/types/domain";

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
  template: ProjectTemplate,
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
  const anchor = startOfDay(baseStartDate);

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
      startDate: addDays(anchor, child.startOffsetDays),
      endDate: addDays(anchor, child.endOffsetDays),
    }));

    const hasChildren = children.length > 0;
    const sumHours = hasChildren
      ? Math.round(children.reduce((sum, c) => sum + c.estimatedHours, 0) * 10) / 10
      : node.estimatedHours;
    const startDate = hasChildren
      ? new Date(Math.min(...children.map((c) => c.startDate.getTime())))
      : addDays(anchor, node.startOffsetDays);
    const endDate = hasChildren
      ? new Date(Math.max(...children.map((c) => c.endDate.getTime())))
      : addDays(anchor, node.endOffsetDays);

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
