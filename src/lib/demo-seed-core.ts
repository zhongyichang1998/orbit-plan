import {
  AllocationStatus,
  BudgetCategory,
  BudgetType,
  DeliverableStatus,
  DemandStatus,
  DependencyType,
  ImpactLevel,
  NotificationType,
  PortfolioStatus,
  Priority,
  ProjectStatus,
  RagStatus,
  RaidStatus,
  RaidType,
  TaskStatus,
  TaskType,
  TimesheetStatus,
  WebhookDeliveryStatus,
  WorkspaceRole,
  WorkspaceType,
} from "@prisma/client";
import type { Prisma, PrismaClient } from "@prisma/client";
import { addDays, startOfDay } from "date-fns";
import { hashPassword } from "@/lib/password";
import { recalculateProjectRollups } from "@/lib/wbs-rollup";
import { normalizeWeekStart } from "@/lib/timesheet";
import { computeDemandWeightedScore } from "@/lib/ppm";

/** 可复用播种客户端：CLI 用 PrismaClient，Serverless 事务内用 Prisma.TransactionClient。 */
export type DemoDbClient = PrismaClient | Prisma.TransactionClient;

export interface DemoSeedSummary {
  users: string[];
  workspaces: string[];
  projects: number;
}

function d(offsetDays: number): Date {
  return addDays(startOfDay(new Date()), offsetDays);
}

async function upsertTask(db: DemoDbClient, data: {
  id: string;
  projectId: string;
  parentId?: string | null;
  wbsCode: string;
  sortOrder: number;
  title: string;
  description?: string;
  type: TaskType;
  status: TaskStatus;
  priority: Priority;
  assigneeId?: string | null;
  startDate: Date;
  endDate: Date;
  estimatedHours: number;
  progress: number;
}) {
  return db.wbsTask.upsert({
    where: { id: data.id },
    update: {
      parentId: data.parentId ?? null,
      wbsCode: data.wbsCode,
      sortOrder: data.sortOrder,
      title: data.title,
      description: data.description ?? null,
      type: data.type,
      status: data.status,
      priority: data.priority,
      assigneeId: data.assigneeId ?? null,
      startDate: data.startDate,
      endDate: data.endDate,
      estimatedHours: data.estimatedHours,
      progress: data.progress,
    },
    create: {
      id: data.id,
      projectId: data.projectId,
      parentId: data.parentId ?? null,
      wbsCode: data.wbsCode,
      sortOrder: data.sortOrder,
      title: data.title,
      description: data.description ?? null,
      type: data.type,
      status: data.status,
      priority: data.priority,
      assigneeId: data.assigneeId ?? null,
      startDate: data.startDate,
      endDate: data.endDate,
      estimatedHours: data.estimatedHours,
      progress: data.progress,
    },
  });
}

/**
 * 幂等播种两个演示工作空间（`demo-personal` / `orbit-tech-demo`）与 4 位演示人设账号。
 * 全部写入均通过传入的 `db` 执行，可在 CLI 或 Serverless 交互事务内复用。
 */
export async function seedDemoSandboxes(db: DemoDbClient): Promise<DemoSeedSummary> {
  const defaultPasswordHash = hashPassword("Orbit1234!");

  // 1. Seed Users
  const demoUser = await db.user.upsert({
    where: { email: "demo@orbitplan.local" },
    update: {
      name: "孙晓戈 · 总经理",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
      avatarUrl: null,
      mustChangePassword: false,
    },
    create: {
      email: "demo@orbitplan.local",
      name: "孙晓戈 · 总经理",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
    },
  });

  const pmoUser = await db.user.upsert({
    where: { email: "pmo@orbitplan.local" },
    update: {
      name: "钟益昌 · PMO总监",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
      avatarUrl: null,
      mustChangePassword: false,
    },
    create: {
      email: "pmo@orbitplan.local",
      name: "钟益昌 · PMO总监",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
    },
  });

  const pmUser = await db.user.upsert({
    where: { email: "pm@orbitplan.local" },
    update: {
      name: "张博源 · 项目经理",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
      avatarUrl: null,
      mustChangePassword: false,
    },
    create: {
      email: "pm@orbitplan.local",
      name: "张博源 · 项目经理",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
    },
  });

  const devUser = await db.user.upsert({
    where: { email: "dev@orbitplan.local" },
    update: {
      name: "张乾 · 研发工程师",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
      avatarUrl: null,
      mustChangePassword: false,
    },
    create: {
      email: "dev@orbitplan.local",
      name: "张乾 · 研发工程师",
      locale: "zh-CN",
      passwordHash: defaultPasswordHash,
    },
  });

  // 2. Seed Workspaces
  const personalWs = await db.workspace.upsert({
    where: { slug: "demo-personal" },
    update: {
      name: "孙晓戈的个人空间",
      type: WorkspaceType.PERSONAL,
      description: "用于个人日常待办、周计划与轻量化目标管理。",
      enforceDemandIntake: false,
      financialClosedThrough: null,
    },
    create: {
      name: "孙晓戈的个人空间",
      slug: "demo-personal",
      type: WorkspaceType.PERSONAL,
      description: "用于个人日常待办、周计划与轻量化目标管理。",
      enforceDemandIntake: false,
      financialClosedThrough: null,
    },
  });

  const enterpriseWs = await db.workspace.upsert({
    where: { slug: "orbit-tech-demo" },
    update: {
      name: "向晓科技（演示企业）",
      type: WorkspaceType.ENTERPRISE,
      description: "企业级项目管理（PM）与项目组合管理（PPM）演示工作空间。",
      enforceDemandIntake: true,
      financialClosedThrough: null,
    },
    create: {
      name: "向晓科技（演示企业）",
      slug: "orbit-tech-demo",
      type: WorkspaceType.ENTERPRISE,
      description: "企业级项目管理（PM）与项目组合管理（PPM）演示工作空间。",
      enforceDemandIntake: true,
      financialClosedThrough: null,
    },
  });

  // 3. Seed Memberships
  const memberships = [
    { workspaceId: personalWs.id, userId: demoUser.id, role: WorkspaceRole.OWNER },
    { workspaceId: enterpriseWs.id, userId: demoUser.id, role: WorkspaceRole.OWNER },
    { workspaceId: enterpriseWs.id, userId: pmoUser.id, role: WorkspaceRole.PMO },
    { workspaceId: enterpriseWs.id, userId: pmUser.id, role: WorkspaceRole.PROJECT_MANAGER },
    { workspaceId: enterpriseWs.id, userId: devUser.id, role: WorkspaceRole.MEMBER },
  ];

  for (const m of memberships) {
    await db.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: m.workspaceId, userId: m.userId } },
      update: { role: m.role },
      create: m,
    });
  }

  // 4. Seed Personal Lightweight Project
  const personalProject = await db.project.upsert({
    where: { workspaceId_code: { workspaceId: personalWs.id, code: "PER-2026-001" } },
    update: {
      name: "2027 个人成长与技术体系升级",
      description: "围绕云原生架构、PPM 管理方法论与系统复盘的个人年度成长计划。",
      status: ProjectStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      priority: Priority.HIGH,
      ownerId: demoUser.id,
      startDate: d(-7),
      endDate: d(45),
    },
    create: {
      workspaceId: personalWs.id,
      code: "PER-2026-001",
      name: "2027 个人成长与技术体系升级",
      description: "围绕云原生架构、PPM 管理方法论与系统复盘的个人年度成长计划。",
      status: ProjectStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      priority: Priority.HIGH,
      ownerId: demoUser.id,
      startDate: d(-7),
      endDate: d(45),
    },
  });

  await upsertTask(db, {
    id: "seed-per-phase-1",
    projectId: personalProject.id,
    wbsCode: "1",
    sortOrder: 1,
    title: "阶段 1：知识体系梳理",
    type: TaskType.PHASE,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.HIGH,
    assigneeId: demoUser.id,
    startDate: d(-7),
    endDate: d(14),
    estimatedHours: 24,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-per-task-1-1",
    projectId: personalProject.id,
    parentId: "seed-per-phase-1",
    wbsCode: "1.1",
    sortOrder: 1,
    title: "整理 PPM 与易趋核心流程笔记",
    type: TaskType.TASK,
    status: TaskStatus.DONE,
    priority: Priority.HIGH,
    assigneeId: demoUser.id,
    startDate: d(-7),
    endDate: d(-2),
    estimatedHours: 8,
    progress: 100,
  });
  await upsertTask(db, {
    id: "seed-per-task-1-2",
    projectId: personalProject.id,
    parentId: "seed-per-phase-1",
    wbsCode: "1.2",
    sortOrder: 2,
    title: "完成 Next.js App Router 性能优化实践",
    type: TaskType.TASK,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.MEDIUM,
    assigneeId: demoUser.id,
    startDate: d(-1),
    endDate: d(10),
    estimatedHours: 16,
    progress: 50,
  });
  await upsertTask(db, {
    id: "seed-per-phase-2",
    projectId: personalProject.id,
    wbsCode: "2",
    sortOrder: 2,
    title: "阶段 2：输出与复盘",
    type: TaskType.PHASE,
    status: TaskStatus.TODO,
    priority: Priority.MEDIUM,
    assigneeId: demoUser.id,
    startDate: d(15),
    endDate: d(35),
    estimatedHours: 16,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-per-ms-2-1",
    projectId: personalProject.id,
    parentId: "seed-per-phase-2",
    wbsCode: "2.1",
    sortOrder: 1,
    title: "发布个人年度技术与管理复盘文章",
    type: TaskType.MILESTONE,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: demoUser.id,
    startDate: d(35),
    endDate: d(35),
    estimatedHours: 4,
    progress: 0,
  });

  // 5. Seed Personal Todos (8 realistic Chinese items)
  const todos = [
    {
      id: "seed-todo-1",
      title: "审核核心交易系统云原生重构 Sprint 2 排期",
      notes: "重点关注压测环境准备时间与里程碑节点。",
      completed: false,
      isMyDay: true,
      priority: Priority.URGENT,
      dueDate: d(0),
      tags: ["工作", "项目"],
      projectId: personalProject.id,
    },
    {
      id: "seed-todo-2",
      title: "整理 Q1 个人 OKR 与关键产出清单",
      notes: "对照去年目标完成情况补充 3 个可量化 KR。",
      completed: false,
      isMyDay: true,
      priority: Priority.HIGH,
      dueDate: d(0),
      tags: ["复盘", "规划"],
      projectId: personalProject.id,
    },
    {
      id: "seed-todo-3",
      title: "阅读《项目组合管理实践指南》第 4 章",
      notes: "记录需求打分模型与 Stage-Gate 门控指标。",
      completed: false,
      isMyDay: true,
      priority: Priority.MEDIUM,
      dueDate: d(1),
      tags: ["学习"],
      projectId: null,
    },
    {
      id: "seed-todo-4",
      title: "回复 PMO 关于等保三级预算拆分邮件",
      notes: null,
      completed: true,
      isMyDay: true,
      priority: Priority.HIGH,
      dueDate: d(0),
      tags: ["工作"],
      projectId: null,
    },
    {
      id: "seed-todo-5",
      title: "预订下周跨部门架构评审会议室",
      notes: "预计 8 人参会，需配备投屏设备。",
      completed: false,
      isMyDay: false,
      priority: Priority.LOW,
      dueDate: d(3),
      tags: ["工作"],
      projectId: null,
    },
    {
      id: "seed-todo-6",
      title: "补完上周产品体验走查记录",
      notes: "聚焦甘特图缩放与拖拽手感改进点。",
      completed: false,
      isMyDay: false,
      priority: Priority.HIGH,
      dueDate: d(-1),
      tags: ["复盘", "产品"],
      projectId: null,
    },
    {
      id: "seed-todo-7",
      title: "周末健身 5 公里有氧跑",
      notes: null,
      completed: false,
      isMyDay: false,
      priority: Priority.LOW,
      dueDate: d(4),
      tags: ["生活"],
      projectId: null,
    },
    {
      id: "seed-todo-8",
      title: "归档 2026 年第四季度个人学习书单",
      notes: "整理电子笔记并同步知识库。",
      completed: true,
      isMyDay: false,
      priority: Priority.MEDIUM,
      dueDate: d(-2),
      tags: ["学习", "复盘"],
      projectId: null,
    },
  ];

  for (const todo of todos) {
    await db.personalTodo.upsert({
      where: { id: todo.id },
      update: {
        title: todo.title,
        notes: todo.notes,
        completed: todo.completed,
        completedAt: todo.completed ? d(-1) : null,
        isMyDay: todo.isMyDay,
        priority: todo.priority,
        dueDate: todo.dueDate,
        tags: todo.tags,
        projectId: todo.projectId,
      },
      create: {
        id: todo.id,
        workspaceId: personalWs.id,
        userId: demoUser.id,
        title: todo.title,
        notes: todo.notes,
        completed: todo.completed,
        completedAt: todo.completed ? d(-1) : null,
        isMyDay: todo.isMyDay,
        priority: todo.priority,
        dueDate: todo.dueDate,
        tags: todo.tags,
        projectId: todo.projectId,
      },
    });
  }

  // 6. Seed Enterprise Projects
  const prj1 = await db.project.upsert({
    where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: "PRJ-2026-001" } },
    update: {
      name: "核心交易系统云原生重构",
      description: "将单体交易核心拆分为高可用容器化微服务架构，提升高峰期吞吐与弹性扩容能力。",
      status: ProjectStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      priority: Priority.HIGH,
      ownerId: pmUser.id,
      startDate: d(-10),
      endDate: d(38),
    },
    create: {
      workspaceId: enterpriseWs.id,
      code: "PRJ-2026-001",
      name: "核心交易系统云原生重构",
      description: "将单体交易核心拆分为高可用容器化微服务架构，提升高峰期吞吐与弹性扩容能力。",
      status: ProjectStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      priority: Priority.HIGH,
      ownerId: pmUser.id,
      startDate: d(-10),
      endDate: d(38),
    },
  });

  // PRJ-2026-001: 3-level WBS tree (12 nodes)
  await upsertTask(db, {
    id: "seed-p1-1",
    projectId: prj1.id,
    wbsCode: "1",
    sortOrder: 1,
    title: "阶段 1：架构规划与基线确立",
    type: TaskType.PHASE,
    status: TaskStatus.DONE,
    priority: Priority.HIGH,
    assigneeId: pmoUser.id,
    startDate: d(-10),
    endDate: d(2),
    estimatedHours: 48,
    progress: 100,
  });
  await upsertTask(db, {
    id: "seed-p1-1-1",
    projectId: prj1.id,
    parentId: "seed-p1-1",
    wbsCode: "1.1",
    sortOrder: 1,
    title: "领域边界划分与服务拆分方案",
    type: TaskType.TASK,
    status: TaskStatus.DONE,
    priority: Priority.HIGH,
    assigneeId: demoUser.id,
    startDate: d(-10),
    endDate: d(-4),
    estimatedHours: 24,
    progress: 100,
  });
  await upsertTask(db, {
    id: "seed-p1-1-2",
    projectId: prj1.id,
    parentId: "seed-p1-1",
    wbsCode: "1.2",
    sortOrder: 2,
    title: "架构评审委员会签核",
    type: TaskType.MILESTONE,
    status: TaskStatus.DONE,
    priority: Priority.URGENT,
    assigneeId: pmoUser.id,
    startDate: d(-2),
    endDate: d(-2),
    estimatedHours: 8,
    progress: 100,
  });
  await upsertTask(db, {
    id: "seed-p1-2",
    projectId: prj1.id,
    wbsCode: "2",
    sortOrder: 2,
    title: "阶段 2：核心微服务研发",
    type: TaskType.PHASE,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.HIGH,
    assigneeId: pmUser.id,
    startDate: d(-1),
    endDate: d(24),
    estimatedHours: 160,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p1-2-1",
    projectId: prj1.id,
    parentId: "seed-p1-2",
    wbsCode: "2.1",
    sortOrder: 1,
    title: "订单与账务服务改造",
    type: TaskType.PHASE,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.HIGH,
    assigneeId: devUser.id,
    startDate: d(-1),
    endDate: d(15),
    estimatedHours: 80,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p1-2-1-1",
    projectId: prj1.id,
    parentId: "seed-p1-2-1",
    wbsCode: "2.1.1",
    sortOrder: 1,
    title: "订单幂等与分布式事务重构",
    type: TaskType.TASK,
    status: TaskStatus.DONE,
    priority: Priority.HIGH,
    assigneeId: devUser.id,
    startDate: d(-1),
    endDate: d(6),
    estimatedHours: 40,
    progress: 100,
  });
  await upsertTask(db, {
    id: "seed-p1-2-1-2",
    projectId: prj1.id,
    parentId: "seed-p1-2-1",
    wbsCode: "2.1.2",
    sortOrder: 2,
    title: "账务双写校验与异步对账",
    type: TaskType.TASK,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.URGENT,
    assigneeId: demoUser.id,
    startDate: d(4),
    endDate: d(15),
    estimatedHours: 40,
    progress: 55,
  });
  await upsertTask(db, {
    id: "seed-p1-2-2",
    projectId: prj1.id,
    parentId: "seed-p1-2",
    wbsCode: "2.2",
    sortOrder: 2,
    title: "API 网关与服务网格配置",
    type: TaskType.TASK,
    status: TaskStatus.IN_REVIEW,
    priority: Priority.MEDIUM,
    assigneeId: devUser.id,
    startDate: d(5),
    endDate: d(18),
    estimatedHours: 40,
    progress: 80,
  });
  await upsertTask(db, {
    id: "seed-p1-2-3",
    projectId: prj1.id,
    parentId: "seed-p1-2",
    wbsCode: "2.3",
    sortOrder: 3,
    title: "开发封板与提测里程碑",
    type: TaskType.MILESTONE,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: pmUser.id,
    startDate: d(24),
    endDate: d(24),
    estimatedHours: 8,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p1-3",
    projectId: prj1.id,
    wbsCode: "3",
    sortOrder: 3,
    title: "阶段 3：压测与灰度切换",
    type: TaskType.PHASE,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: pmUser.id,
    startDate: d(25),
    endDate: d(38),
    estimatedHours: 56,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p1-3-1",
    projectId: prj1.id,
    parentId: "seed-p1-3",
    wbsCode: "3.1",
    sortOrder: 1,
    title: "全链路 3x 峰值压力测试",
    type: TaskType.TASK,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: devUser.id,
    startDate: d(25),
    endDate: d(32),
    estimatedHours: 32,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p1-3-2",
    projectId: prj1.id,
    parentId: "seed-p1-3",
    wbsCode: "3.2",
    sortOrder: 2,
    title: "生产流量全量切流上线",
    type: TaskType.MILESTONE,
    status: TaskStatus.TODO,
    priority: Priority.URGENT,
    assigneeId: pmoUser.id,
    startDate: d(38),
    endDate: d(38),
    estimatedHours: 8,
    progress: 0,
  });

  // PRJ-2026-002: 8 nodes
  const prj2 = await db.project.upsert({
    where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: "PRJ-2026-002" } },
    update: {
      name: "集团数据中台二期建设",
      description: "统一指标口径与实时数仓建设，支撑经营驾驶舱与财务月结自动化。",
      status: ProjectStatus.ACTIVE,
      ragStatus: RagStatus.AMBER,
      priority: Priority.URGENT,
      ownerId: demoUser.id,
      startDate: d(-8),
      endDate: d(42),
    },
    create: {
      workspaceId: enterpriseWs.id,
      code: "PRJ-2026-002",
      name: "集团数据中台二期建设",
      description: "统一指标口径与实时数仓建设，支撑经营驾驶舱与财务月结自动化。",
      status: ProjectStatus.ACTIVE,
      ragStatus: RagStatus.AMBER,
      priority: Priority.URGENT,
      ownerId: demoUser.id,
      startDate: d(-8),
      endDate: d(42),
    },
  });

  await upsertTask(db, {
    id: "seed-p2-1",
    projectId: prj2.id,
    wbsCode: "1",
    sortOrder: 1,
    title: "阶段 1：数据治理与标准定义",
    type: TaskType.PHASE,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.HIGH,
    assigneeId: demoUser.id,
    startDate: d(-8),
    endDate: d(12),
    estimatedHours: 64,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p2-1-1",
    projectId: prj2.id,
    parentId: "seed-p2-1",
    wbsCode: "1.1",
    sortOrder: 1,
    title: "核心经营指标字典统一",
    type: TaskType.TASK,
    status: TaskStatus.DONE,
    priority: Priority.HIGH,
    assigneeId: pmoUser.id,
    startDate: d(-8),
    endDate: d(-1),
    estimatedHours: 24,
    progress: 100,
  });
  await upsertTask(db, {
    id: "seed-p2-1-2",
    projectId: prj2.id,
    parentId: "seed-p2-1",
    wbsCode: "1.2",
    sortOrder: 2,
    title: "主数据血缘采集与质量校验规则",
    type: TaskType.TASK,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.URGENT,
    assigneeId: devUser.id,
    startDate: d(0),
    endDate: d(12),
    estimatedHours: 40,
    progress: 40,
  });
  await upsertTask(db, {
    id: "seed-p2-2",
    projectId: prj2.id,
    wbsCode: "2",
    sortOrder: 2,
    title: "阶段 2：实时湖仓与指标服务",
    type: TaskType.PHASE,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: pmUser.id,
    startDate: d(13),
    endDate: d(36),
    estimatedHours: 96,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p2-2-1",
    projectId: prj2.id,
    parentId: "seed-p2-2",
    wbsCode: "2.1",
    sortOrder: 1,
    title: "CDC 实时同步管道部署",
    type: TaskType.TASK,
    status: TaskStatus.IN_PROGRESS,
    priority: Priority.HIGH,
    assigneeId: devUser.id,
    startDate: d(13),
    endDate: d(24),
    estimatedHours: 48,
    progress: 20,
  });
  await upsertTask(db, {
    id: "seed-p2-2-2",
    projectId: prj2.id,
    parentId: "seed-p2-2",
    wbsCode: "2.2",
    sortOrder: 2,
    title: "高管驾驶舱 API 聚合层开发",
    type: TaskType.TASK,
    status: TaskStatus.TODO,
    priority: Priority.MEDIUM,
    assigneeId: demoUser.id,
    startDate: d(22),
    endDate: d(34),
    estimatedHours: 40,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p2-2-3",
    projectId: prj2.id,
    parentId: "seed-p2-2",
    wbsCode: "2.3",
    sortOrder: 3,
    title: "业务试运行验收",
    type: TaskType.MILESTONE,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: pmoUser.id,
    startDate: d(36),
    endDate: d(36),
    estimatedHours: 8,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p2-3",
    projectId: prj2.id,
    wbsCode: "3",
    sortOrder: 3,
    title: "二期正式上线与移交运维",
    type: TaskType.MILESTONE,
    status: TaskStatus.TODO,
    priority: Priority.URGENT,
    assigneeId: demoUser.id,
    startDate: d(42),
    endDate: d(42),
    estimatedHours: 8,
    progress: 0,
  });

  // PRJ-2026-003: 5 nodes
  const prj3 = await db.project.upsert({
    where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: "PRJ-2026-003" } },
    update: {
      name: "年度信息安全等保三级合规",
      description: "完成漏洞扫描、权限审计整改、安全设备升级与测评机构复测取证。",
      status: ProjectStatus.PLANNING,
      ragStatus: RagStatus.GREEN,
      priority: Priority.MEDIUM,
      ownerId: pmoUser.id,
      startDate: d(2),
      endDate: d(44),
    },
    create: {
      workspaceId: enterpriseWs.id,
      code: "PRJ-2026-003",
      name: "年度信息安全等保三级合规",
      description: "完成漏洞扫描、权限审计整改、安全设备升级与测评机构复测取证。",
      status: ProjectStatus.PLANNING,
      ragStatus: RagStatus.GREEN,
      priority: Priority.MEDIUM,
      ownerId: pmoUser.id,
      startDate: d(2),
      endDate: d(44),
    },
  });

  await upsertTask(db, {
    id: "seed-p3-1",
    projectId: prj3.id,
    wbsCode: "1",
    sortOrder: 1,
    title: "阶段 1：差距分析与整改计划",
    type: TaskType.PHASE,
    status: TaskStatus.TODO,
    priority: Priority.MEDIUM,
    assigneeId: pmoUser.id,
    startDate: d(2),
    endDate: d(18),
    estimatedHours: 32,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p3-1-1",
    projectId: prj3.id,
    parentId: "seed-p3-1",
    wbsCode: "1.1",
    sortOrder: 1,
    title: "资产清点与网络边界安全扫描",
    type: TaskType.TASK,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: devUser.id,
    startDate: d(2),
    endDate: d(10),
    estimatedHours: 16,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p3-1-2",
    projectId: prj3.id,
    parentId: "seed-p3-1",
    wbsCode: "1.2",
    sortOrder: 2,
    title: "输出整改清单与排期方案",
    type: TaskType.TASK,
    status: TaskStatus.TODO,
    priority: Priority.MEDIUM,
    assigneeId: pmUser.id,
    startDate: d(11),
    endDate: d(18),
    estimatedHours: 16,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p3-2",
    projectId: prj3.id,
    wbsCode: "2",
    sortOrder: 2,
    title: "安全策略整改与日志留存加固",
    type: TaskType.TASK,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: devUser.id,
    startDate: d(19),
    endDate: d(35),
    estimatedHours: 40,
    progress: 0,
  });
  await upsertTask(db, {
    id: "seed-p3-3",
    projectId: prj3.id,
    wbsCode: "3",
    sortOrder: 3,
    title: "等保三级测评通过取证",
    type: TaskType.MILESTONE,
    status: TaskStatus.TODO,
    priority: Priority.HIGH,
    assigneeId: pmoUser.id,
    startDate: d(44),
    endDate: d(44),
    estimatedHours: 8,
    progress: 0,
  });

  // 7. Recalculate WBS codes, parent progress & project progress rollups
  const projectIds = [personalProject.id, prj1.id, prj2.id, prj3.id];
  const progressMap: Record<string, number> = {};
  for (const pid of projectIds) {
    progressMap[pid] = await recalculateProjectRollups(db, pid);
  }

  // 8. Seed Phase 2 Task Dependencies
  const dependencies: Array<{
    projectId: string;
    predecessorId: string;
    successorId: string;
    type: DependencyType;
    lagDays: number;
  }> = [
    // PRJ-2026-001
    { projectId: prj1.id, predecessorId: "seed-p1-1-1", successorId: "seed-p1-1-2", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj1.id, predecessorId: "seed-p1-1-2", successorId: "seed-p1-2-1-1", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj1.id, predecessorId: "seed-p1-2-1-1", successorId: "seed-p1-2-1-2", type: DependencyType.SS, lagDays: 5 },
    { projectId: prj1.id, predecessorId: "seed-p1-2-1-2", successorId: "seed-p1-2-3", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj1.id, predecessorId: "seed-p1-2-2", successorId: "seed-p1-2-3", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj1.id, predecessorId: "seed-p1-2-3", successorId: "seed-p1-3-1", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj1.id, predecessorId: "seed-p1-3-1", successorId: "seed-p1-3-2", type: DependencyType.FS, lagDays: 0 },
    // PRJ-2026-002
    { projectId: prj2.id, predecessorId: "seed-p2-1-1", successorId: "seed-p2-1-2", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj2.id, predecessorId: "seed-p2-1-2", successorId: "seed-p2-2-1", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj2.id, predecessorId: "seed-p2-2-1", successorId: "seed-p2-2-2", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj2.id, predecessorId: "seed-p2-2-2", successorId: "seed-p2-2-3", type: DependencyType.FS, lagDays: 0 },
    { projectId: prj2.id, predecessorId: "seed-p2-2-3", successorId: "seed-p2-3", type: DependencyType.FS, lagDays: 0 },
  ];

  for (const dep of dependencies) {
    await db.taskDependency.upsert({
      where: {
        predecessorId_successorId: {
          predecessorId: dep.predecessorId,
          successorId: dep.successorId,
        },
      },
      update: { type: dep.type, lagDays: dep.lagDays },
      create: dep,
    });
  }

  // 9. Seed Phase 2 Active Baseline on PRJ-2026-001 (showing +3d variance on 2.1.2 and 2.2)
  const baseline = await db.projectBaseline.upsert({
    where: { id: "seed-baseline-p1-v1" },
    update: {
      projectId: prj1.id,
      name: "V1.0 立项基线",
      description: "项目启动评审通过后锁定的初始排期与工期基线。",
      isActive: true,
      bacSnapshot: 850000,
      createdById: pmoUser.id,
    },
    create: {
      id: "seed-baseline-p1-v1",
      projectId: prj1.id,
      name: "V1.0 立项基线",
      description: "项目启动评审通过后锁定的初始排期与工期基线。",
      isActive: true,
      bacSnapshot: 850000,
      createdById: pmoUser.id,
    },
  });

  const p1Tasks = await db.wbsTask.findMany({ where: { projectId: prj1.id } });
  for (const t of p1Tasks) {
    const delayedByThreeDays = t.id === "seed-p1-2-1-2" || t.id === "seed-p1-2-2";
    const baseEnd =
      t.endDate && delayedByThreeDays ? addDays(t.endDate, -3) : t.endDate;
    await db.baselineTaskSnapshot.upsert({
      where: { baselineId_taskId: { baselineId: baseline.id, taskId: t.id } },
      update: {
        wbsCode: t.wbsCode,
        title: t.title,
        startDate: t.startDate,
        endDate: baseEnd,
        progress: delayedByThreeDays ? Math.max(0, t.progress - 10) : t.progress,
        estimatedHours: t.estimatedHours,
      },
      create: {
        baselineId: baseline.id,
        taskId: t.id,
        wbsCode: t.wbsCode,
        title: t.title,
        startDate: t.startDate,
        endDate: baseEnd,
        progress: delayedByThreeDays ? Math.max(0, t.progress - 10) : t.progress,
        estimatedHours: t.estimatedHours,
      },
    });
  }

  // 10. Seed Phase 2 RAID Items
  const raidItems = [
    {
      projectId: prj1.id,
      code: "RSK-001",
      type: RaidType.RISK,
      title: "历史账务双写切换期间可能出现短暂对账延迟",
      description: "峰值并发下异步对账队列积压风险。",
      status: RaidStatus.IN_PROGRESS,
      severity: ImpactLevel.HIGH,
      probability: ImpactLevel.MEDIUM,
      mitigationPlan: "上线前执行 3x 流量压测并增加动态消费者扩容告警。",
      ownerId: demoUser.id,
      dueDate: d(12),
    },
    {
      projectId: prj1.id,
      code: "ISS-001",
      type: RaidType.ISSUE,
      title: "压测环境 K8s 节点配额尚未批复",
      description: "基础架构团队审批排队，可能影响阶段 3 启动时间。",
      status: RaidStatus.OPEN,
      severity: ImpactLevel.CRITICAL,
      probability: null,
      mitigationPlan: "已升级至 PMO 总监协调本周五前完成临时资源池划拨。",
      ownerId: pmUser.id,
      dueDate: d(5),
    },
    {
      projectId: prj1.id,
      code: "CHG-001",
      type: RaidType.CHANGE,
      title: "API 网关新增灰度流量按租户权重路由需求",
      description: "业务方提出分批切流诉求，需评估 +3 人天工作量。",
      status: RaidStatus.MITIGATED,
      severity: ImpactLevel.MEDIUM,
      probability: null,
      mitigationPlan: "已纳入 Sprint 2.2 范围，结束时间顺延 3 天并保留基线差异追踪。",
      ownerId: devUser.id,
      dueDate: d(16),
    },
    {
      projectId: prj1.id,
      code: "DEC-001",
      type: RaidType.DECISION,
      title: "确认生产数据库采用双主热备 + 逻辑复制方案",
      description: "经架构委员会投票通过，保证 RTO < 5 分钟。",
      status: RaidStatus.CLOSED,
      severity: ImpactLevel.HIGH,
      probability: null,
      mitigationPlan: null,
      ownerId: pmoUser.id,
      dueDate: d(-2),
    },
    {
      projectId: prj2.id,
      code: "RSK-001",
      type: RaidType.RISK,
      title: "各子公司 ERP 指标口径差异导致数据清洗延期",
      description: "华东与华南区财务科目映射表尚未完全统一。",
      status: RaidStatus.OPEN,
      severity: ImpactLevel.HIGH,
      probability: ImpactLevel.HIGH,
      mitigationPlan: "每周三召开数据标准对齐会，优先锁定 TOP 20 经营核心指标。",
      ownerId: pmoUser.id,
      dueDate: d(8),
    },
  ];

  for (const item of raidItems) {
    await db.raidItem.upsert({
      where: { projectId_code: { projectId: item.projectId, code: item.code } },
      update: {
        type: item.type,
        title: item.title,
        description: item.description,
        status: item.status,
        severity: item.severity,
        probability: item.probability,
        mitigationPlan: item.mitigationPlan,
        ownerId: item.ownerId,
        dueDate: item.dueDate,
      },
      create: item,
    });
  }

  // 11. Seed Phase 2 Deliverables
  const deliverables = [
    {
      id: "seed-deliv-p1-1",
      projectId: prj1.id,
      taskId: "seed-p1-1-1",
      name: "微服务领域边界划分与架构设计说明书",
      category: "架构文档",
      version: "v1.2",
      status: DeliverableStatus.APPROVED,
      ownerId: demoUser.id,
      dueDate: d(-4),
      submittedAt: d(-5),
      artifactUrl: "https://github.com/zhongyichang1998/orbit-plan/blob/main/docs/architecture.md",
      notes: "架构评审委员会全票通过。",
    },
    {
      id: "seed-deliv-p1-2",
      projectId: prj1.id,
      taskId: "seed-p1-2-1-1",
      name: "订单幂等与分布式事务压测验证报告",
      category: "测试报告",
      version: "v1.0",
      status: DeliverableStatus.SUBMITTED,
      ownerId: devUser.id,
      dueDate: d(6),
      submittedAt: d(0),
      artifactUrl: null,
      notes: "等待项目经理确认签核。",
    },
    {
      id: "seed-deliv-p1-3",
      projectId: prj1.id,
      taskId: "seed-p1-2-1-2",
      name: "账务双写对账差异自动修复脚本",
      category: "代码交付",
      version: "v0.8",
      status: DeliverableStatus.IN_PROGRESS,
      ownerId: demoUser.id,
      dueDate: d(15),
      submittedAt: null,
      artifactUrl: null,
      notes: "联调中，已完成 55%。",
    },
    {
      id: "seed-deliv-p1-4",
      projectId: prj1.id,
      taskId: "seed-p1-3-1",
      name: "生产切流应急回滚预案手册",
      category: "运维手册",
      version: "v0.1",
      status: DeliverableStatus.NOT_STARTED,
      ownerId: pmUser.id,
      dueDate: d(32),
      submittedAt: null,
      artifactUrl: null,
      notes: null,
    },
    {
      id: "seed-deliv-p2-1",
      projectId: prj2.id,
      taskId: "seed-p2-1-1",
      name: "集团核心经营指标统一字典（V2）",
      category: "数据规范",
      version: "v2.0",
      status: DeliverableStatus.APPROVED,
      ownerId: pmoUser.id,
      dueDate: d(-1),
      submittedAt: d(-2),
      artifactUrl: null,
      notes: "财务与运营联合签字确认。",
    },
  ];

  for (const deliv of deliverables) {
    await db.deliverable.upsert({
      where: { id: deliv.id },
      update: {
        taskId: deliv.taskId,
        name: deliv.name,
        category: deliv.category,
        version: deliv.version,
        status: deliv.status,
        ownerId: deliv.ownerId,
        dueDate: deliv.dueDate,
        submittedAt: deliv.submittedAt,
        artifactUrl: deliv.artifactUrl,
        notes: deliv.notes,
      },
      create: deliv,
    });
  }

  // 12. Seed Phase 2 Weekly Status Reports
  const reports = [
    {
      id: "seed-report-p1-w1",
      projectId: prj1.id,
      periodLabel: "2026年第52周（12/21–12/27）",
      reportDate: d(0),
      overallRag: RagStatus.GREEN,
      scheduleRag: RagStatus.AMBER,
      scopeRag: RagStatus.GREEN,
      riskRag: RagStatus.AMBER,
      progressSnapshot: progressMap[prj1.id] ?? 63,
      summary: "阶段 1 已圆满完成并签核，核心微服务改造推进顺利，但账务双写与网关配置较基线出现 +3 天偏差，需关注压测环境配额审批。",
      accomplishments: "• 完成领域边界划分与服务拆分方案（100%）\n• 架构评审委员会正式签核通过\n• 订单幂等与分布式事务重构已合入主干",
      nextWeekPlan: "• 推进账务双写校验与异步对账至 85%\n• 完成 API 网关与服务网格灰度路由联调评审\n• 跟进 K8s 压测环境配额批复",
      blockers: "• [严重] ISS-001 压测环境 K8s 节点配额尚未批复，预计最晚本周五需 PMO 协调落实",
      authorId: pmUser.id,
    },
    {
      id: "seed-report-p2-w1",
      projectId: prj2.id,
      periodLabel: "2026年第52周（12/21–12/27）",
      reportDate: d(0),
      overallRag: RagStatus.AMBER,
      scheduleRag: RagStatus.AMBER,
      scopeRag: RagStatus.GREEN,
      riskRag: RagStatus.RED,
      progressSnapshot: progressMap[prj2.id] ?? 30,
      summary: "指标字典已定稿，但子公司 ERP 口径差异导致主数据血缘采集出现阻塞风险，整体亮黄灯预警。",
      accomplishments: "• 发布集团核心经营指标统一字典 V2.0\n• 启动 CDC 实时同步管道环境搭建",
      nextWeekPlan: "• 完成华东/华南区财务科目映射表核对\n• 推进主数据质量校验规则开发至 70%",
      blockers: "• [高] RSK-001 各子公司 ERP 指标口径差异需管理层确认统一规则",
      authorId: demoUser.id,
    },
  ];

  for (const report of reports) {
    await db.statusReport.upsert({
      where: { id: report.id },
      update: {
        periodLabel: report.periodLabel,
        reportDate: report.reportDate,
        overallRag: report.overallRag,
        scheduleRag: report.scheduleRag,
        scopeRag: report.scopeRag,
        riskRag: report.riskRag,
        progressSnapshot: report.progressSnapshot,
        summary: report.summary,
        accomplishments: report.accomplishments,
        nextWeekPlan: report.nextWeekPlan,
        blockers: report.blockers,
        authorId: report.authorId,
      },
      create: report,
    });
  }

  // 13. Seed Phase 3 Departments & Job Roles
  const deptEng = await db.department.upsert({
    where: { workspaceId_name: { workspaceId: enterpriseWs.id, name: "核心研发部" } },
    update: { code: "ENG", description: "负责交易核心、网关与基础架构研发" },
    create: {
      workspaceId: enterpriseWs.id,
      name: "核心研发部",
      code: "ENG",
      description: "负责交易核心、网关与基础架构研发",
    },
  });
  const deptData = await db.department.upsert({
    where: { workspaceId_name: { workspaceId: enterpriseWs.id, name: "数据智能部" } },
    update: { code: "DATA", description: "负责数据中台、实时湖仓与指标服务" },
    create: {
      workspaceId: enterpriseWs.id,
      name: "数据智能部",
      code: "DATA",
      description: "负责数据中台、实时湖仓与指标服务",
    },
  });
  const deptPmo = await db.department.upsert({
    where: { workspaceId_name: { workspaceId: enterpriseWs.id, name: "项目管理办公室 (PMO)" } },
    update: { code: "PMO", description: "负责战略组合治理、风险审计与标准流程" },
    create: {
      workspaceId: enterpriseWs.id,
      name: "项目管理办公室 (PMO)",
      code: "PMO",
      description: "负责战略组合治理、风险审计与标准流程",
    },
  });

  const roleArch = await db.jobRole.upsert({
    where: { workspaceId_name: { workspaceId: enterpriseWs.id, name: "首席架构师" } },
    update: { hourlyRate: 600, currency: "CNY" },
    create: { workspaceId: enterpriseWs.id, name: "首席架构师", hourlyRate: 600, currency: "CNY" },
  });
  const rolePmo = await db.jobRole.upsert({
    where: { workspaceId_name: { workspaceId: enterpriseWs.id, name: "PMO 总监" } },
    update: { hourlyRate: 550, currency: "CNY" },
    create: { workspaceId: enterpriseWs.id, name: "PMO 总监", hourlyRate: 550, currency: "CNY" },
  });
  const rolePm = await db.jobRole.upsert({
    where: { workspaceId_name: { workspaceId: enterpriseWs.id, name: "高级项目经理" } },
    update: { hourlyRate: 480, currency: "CNY" },
    create: { workspaceId: enterpriseWs.id, name: "高级项目经理", hourlyRate: 480, currency: "CNY" },
  });
  const roleDev = await db.jobRole.upsert({
    where: { workspaceId_name: { workspaceId: enterpriseWs.id, name: "高级研发工程师" } },
    update: { hourlyRate: 380, currency: "CNY" },
    create: { workspaceId: enterpriseWs.id, name: "高级研发工程师", hourlyRate: 380, currency: "CNY" },
  });

  // 14. Seed Resource Profiles
  const profiles = [
    {
      userId: demoUser.id,
      departmentId: deptEng.id,
      jobRoleId: roleArch.id,
      title: "交易核心技术负责人",
      weeklyCapacityHours: 40,
      hourlyRateOverride: null,
      skills: ["微服务", "云原生", "架构治理"],
    },
    {
      userId: pmoUser.id,
      departmentId: deptPmo.id,
      jobRoleId: rolePmo.id,
      title: "企业级 PMO 总监",
      weeklyCapacityHours: 40,
      hourlyRateOverride: null,
      skills: ["PPM", "风险管控", "敏捷转型"],
    },
    {
      userId: pmUser.id,
      departmentId: deptEng.id,
      jobRoleId: rolePm.id,
      title: "交付经理",
      weeklyCapacityHours: 40,
      hourlyRateOverride: null,
      skills: ["WBS", "关键路径", "交付管理"],
    },
    {
      userId: devUser.id,
      departmentId: deptData.id,
      jobRoleId: roleDev.id,
      title: "核心全栈/数据工程师",
      weeklyCapacityHours: 40,
      hourlyRateOverride: null,
      skills: ["TypeScript", "Go", "PostgreSQL", "CDC"],
    },
  ];

  for (const prof of profiles) {
    await db.resourceProfile.upsert({
      where: { workspaceId_userId: { workspaceId: enterpriseWs.id, userId: prof.userId } },
      update: {
        departmentId: prof.departmentId,
        jobRoleId: prof.jobRoleId,
        title: prof.title,
        weeklyCapacityHours: prof.weeklyCapacityHours,
        hourlyRateOverride: prof.hourlyRateOverride,
        skills: prof.skills,
        active: true,
      },
      create: { workspaceId: enterpriseWs.id, ...prof, active: true },
    });
  }

  // 15. Seed Resource Allocations (devUser intentionally overloaded at 32+16=48h/week = 120%)
  const thisMon = normalizeWeekStart(new Date());
  const addUtcDays = (base: Date, days: number) => new Date(base.getTime() + days * 86400000);

  const allocations = [
    {
      id: "seed-alloc-demo-p1",
      projectId: prj1.id,
      userId: demoUser.id,
      startDate: addUtcDays(thisMon, -7),
      endDate: addUtcDays(thisMon, 27),
      allocatedHoursPerWeek: 24,
      roleLabel: "首席架构师",
      notes: "负责双写方案与核心架构签核",
    },
    {
      id: "seed-alloc-demo-p2",
      projectId: prj2.id,
      userId: demoUser.id,
      startDate: addUtcDays(thisMon, 0),
      endDate: addUtcDays(thisMon, 34),
      allocatedHoursPerWeek: 12,
      roleLabel: "方案顾问",
      notes: "支撑驾驶舱聚合 API 评审",
    },
    {
      id: "seed-alloc-pmo-p2",
      projectId: prj2.id,
      userId: pmoUser.id,
      startDate: addUtcDays(thisMon, -7),
      endDate: addUtcDays(thisMon, 20),
      allocatedHoursPerWeek: 16,
      roleLabel: "PMO 督导",
      notes: "统筹跨子公司指标口径对齐",
    },
    {
      id: "seed-alloc-pmo-p3",
      projectId: prj3.id,
      userId: pmoUser.id,
      startDate: addUtcDays(thisMon, 7),
      endDate: addUtcDays(thisMon, 34),
      allocatedHoursPerWeek: 16,
      roleLabel: "合规负责人",
      notes: "推进等保三级测评筹备",
    },
    {
      id: "seed-alloc-pm-p1",
      projectId: prj1.id,
      userId: pmUser.id,
      startDate: addUtcDays(thisMon, -7),
      endDate: addUtcDays(thisMon, 34),
      allocatedHoursPerWeek: 32,
      roleLabel: "项目经理",
      notes: "全程把控 WBS 关键路径与里程碑",
    },
    {
      id: "seed-alloc-dev-p1",
      projectId: prj1.id,
      userId: devUser.id,
      startDate: addUtcDays(thisMon, -7),
      endDate: addUtcDays(thisMon, 20),
      allocatedHoursPerWeek: 32,
      roleLabel: "核心研发",
      notes: "订单幂等与网关配置开发",
    },
    {
      id: "seed-alloc-dev-p2",
      projectId: prj2.id,
      userId: devUser.id,
      startDate: addUtcDays(thisMon, 0),
      endDate: addUtcDays(thisMon, 20),
      allocatedHoursPerWeek: 16,
      roleLabel: "数据工程",
      notes: "主数据血缘采集与 CDC 管道（导致超负荷 120%）",
    },
    {
      id: "seed-alloc-placeholder-p2",
      projectId: prj2.id,
      userId: null,
      jobRoleId: roleDev.id,
      status: AllocationStatus.PROPOSED,
      startDate: addUtcDays(thisMon, 7),
      endDate: addUtcDays(thisMon, 34),
      allocatedHoursPerWeek: 24,
      roleLabel: "前端/可视化占位",
      notes: "二期驾驶舱看板增补资源申请（待 PMO 锁定具体人选）",
    },
  ];

  for (const a of allocations) {
    await db.resourceAllocation.upsert({
      where: { id: a.id },
      update: {
        projectId: a.projectId,
        userId: a.userId,
        jobRoleId: "jobRoleId" in a ? a.jobRoleId : null,
        status: "status" in a ? a.status : AllocationStatus.CONFIRMED,
        startDate: a.startDate,
        endDate: a.endDate,
        allocatedHoursPerWeek: a.allocatedHoursPerWeek,
        roleLabel: a.roleLabel,
        notes: a.notes,
      },
      create: { workspaceId: enterpriseWs.id, ...a },
    });
  }

  // 16. Seed Weekly Timesheets (last week APPROVED, this week SUBMITTED & DRAFT)
  const lastMon = addUtcDays(thisMon, -7);

  const tsLastDemo = await db.timesheet.upsert({
    where: {
      workspaceId_userId_weekStart: {
        workspaceId: enterpriseWs.id,
        userId: demoUser.id,
        weekStart: lastMon,
      },
    },
    update: {
      status: TimesheetStatus.APPROVED,
      totalHours: 40,
      submittedAt: addUtcDays(lastMon, 4),
      reviewedById: pmoUser.id,
      reviewedAt: addUtcDays(lastMon, 5),
      reviewComment: "工时填报准确，已批准计入项目成本。",
    },
    create: {
      workspaceId: enterpriseWs.id,
      userId: demoUser.id,
      weekStart: lastMon,
      status: TimesheetStatus.APPROVED,
      totalHours: 40,
      submittedAt: addUtcDays(lastMon, 4),
      reviewedById: pmoUser.id,
      reviewedAt: addUtcDays(lastMon, 5),
      reviewComment: "工时填报准确，已批准计入项目成本。",
    },
  });

  // 仅重建本次演示工时单的明细（显式限定所属演示企业空间）
  await db.timesheetEntry.deleteMany({
    where: { timesheetId: tsLastDemo.id, timesheet: { is: { workspaceId: enterpriseWs.id } } },
  });
  await db.timesheetEntry.createMany({
    data: [0, 1, 2, 3, 4].map((offset) => ({
      timesheetId: tsLastDemo.id,
      projectId: offset < 3 ? prj1.id : prj2.id,
      taskId: offset < 3 ? "seed-p1-1-1" : "seed-p2-1-1",
      workDate: addUtcDays(lastMon, offset),
      hours: 8,
      billable: true,
      costType: BudgetType.OPEX,
      unitRateSnapshot: 600,
      notes: offset < 3 ? "微服务领域边界梳理" : "指标字典评审与定稿",
    })),
  });

  // Seed ProjectMember rows (Stage 1 P0 project-level access boundary)
  const projectMembersData = [
    { projectId: personalProject.id, userId: demoUser.id, role: "PM" },
    { projectId: prj1.id, userId: pmUser.id, role: "PM" },
    { projectId: prj1.id, userId: pmoUser.id, role: "MEMBER" },
    { projectId: prj1.id, userId: demoUser.id, role: "MEMBER" },
    { projectId: prj1.id, userId: devUser.id, role: "MEMBER" },
    { projectId: prj2.id, userId: demoUser.id, role: "PM" },
    { projectId: prj2.id, userId: pmoUser.id, role: "MEMBER" },
    { projectId: prj2.id, userId: pmUser.id, role: "MEMBER" },
    { projectId: prj2.id, userId: devUser.id, role: "MEMBER" },
    { projectId: prj3.id, userId: pmoUser.id, role: "PM" },
    { projectId: prj3.id, userId: pmUser.id, role: "MEMBER" },
    { projectId: prj3.id, userId: devUser.id, role: "MEMBER" },
  ];
  for (const pmRow of projectMembersData) {
    await db.projectMember.upsert({
      where: { projectId_userId: { projectId: pmRow.projectId, userId: pmRow.userId } },
      update: { role: pmRow.role },
      create: pmRow,
    });
  }

  const tsThisDev = await db.timesheet.upsert({
    where: {
      workspaceId_userId_weekStart: {
        workspaceId: enterpriseWs.id,
        userId: devUser.id,
        weekStart: thisMon,
      },
    },
    update: {
      status: TimesheetStatus.SUBMITTED,
      totalHours: 42,
      submittedAt: addUtcDays(thisMon, 4),
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
    },
    create: {
      workspaceId: enterpriseWs.id,
      userId: devUser.id,
      weekStart: thisMon,
      status: TimesheetStatus.SUBMITTED,
      totalHours: 42,
      submittedAt: addUtcDays(thisMon, 4),
    },
  });

  // 仅重建本次演示工时单的明细（显式限定所属演示企业空间）
  await db.timesheetEntry.deleteMany({
    where: { timesheetId: tsThisDev.id, timesheet: { is: { workspaceId: enterpriseWs.id } } },
  });
  await db.timesheetEntry.createMany({
    data: [
      { timesheetId: tsThisDev.id, projectId: prj1.id, taskId: "seed-p1-2-1-1", workDate: addUtcDays(thisMon, 0), hours: 8, billable: true },
      { timesheetId: tsThisDev.id, projectId: prj1.id, taskId: "seed-p1-2-1-1", workDate: addUtcDays(thisMon, 1), hours: 8, billable: true },
      { timesheetId: tsThisDev.id, projectId: prj1.id, taskId: "seed-p1-2-2", workDate: addUtcDays(thisMon, 2), hours: 9, billable: true },
      { timesheetId: tsThisDev.id, projectId: prj1.id, taskId: "seed-p1-2-2", workDate: addUtcDays(thisMon, 3), hours: 9, billable: true },
      { timesheetId: tsThisDev.id, projectId: prj2.id, taskId: "seed-p2-1-2", workDate: addUtcDays(thisMon, 4), hours: 8, billable: true },
    ],
  });

  const tsThisDemo = await db.timesheet.upsert({
    where: {
      workspaceId_userId_weekStart: {
        workspaceId: enterpriseWs.id,
        userId: demoUser.id,
        weekStart: thisMon,
      },
    },
    update: {
      status: TimesheetStatus.DRAFT,
      totalHours: 24,
      submittedAt: null,
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
    },
    create: {
      workspaceId: enterpriseWs.id,
      userId: demoUser.id,
      weekStart: thisMon,
      status: TimesheetStatus.DRAFT,
      totalHours: 24,
    },
  });

  // 仅重建本次演示工时单的明细（显式限定所属演示企业空间）
  await db.timesheetEntry.deleteMany({
    where: { timesheetId: tsThisDemo.id, timesheet: { is: { workspaceId: enterpriseWs.id } } },
  });
  await db.timesheetEntry.createMany({
    data: [
      { timesheetId: tsThisDemo.id, projectId: prj1.id, taskId: "seed-p1-2-1-2", workDate: addUtcDays(thisMon, 0), hours: 8, billable: true, costType: BudgetType.OPEX },
      { timesheetId: tsThisDemo.id, projectId: prj1.id, taskId: "seed-p1-2-1-2", workDate: addUtcDays(thisMon, 1), hours: 8, billable: true, costType: BudgetType.OPEX },
      { timesheetId: tsThisDemo.id, projectId: prj2.id, taskId: "seed-p2-2-2", workDate: addUtcDays(thisMon, 2), hours: 8, billable: true, costType: BudgetType.OPEX },
    ],
  });

  // Seed project-split timesheet approvals
  const tsApprovalsData = [
    {
      timesheetId: tsLastDemo.id,
      projectId: prj1.id,
      status: TimesheetStatus.APPROVED,
      totalHours: 24,
      submittedAt: addUtcDays(lastMon, 4),
      reviewedById: pmoUser.id,
      reviewedAt: addUtcDays(lastMon, 5),
      reviewComment: "工时填报准确，已按 600 元/时固化入账。",
    },
    {
      timesheetId: tsLastDemo.id,
      projectId: prj2.id,
      status: TimesheetStatus.APPROVED,
      totalHours: 16,
      submittedAt: addUtcDays(lastMon, 4),
      reviewedById: pmoUser.id,
      reviewedAt: addUtcDays(lastMon, 5),
      reviewComment: "工时填报准确，已按 600 元/时固化入账。",
    },
    {
      timesheetId: tsThisDev.id,
      projectId: prj1.id,
      status: TimesheetStatus.SUBMITTED,
      totalHours: 34,
      submittedAt: addUtcDays(thisMon, 4),
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
    },
    {
      timesheetId: tsThisDev.id,
      projectId: prj2.id,
      status: TimesheetStatus.SUBMITTED,
      totalHours: 8,
      submittedAt: addUtcDays(thisMon, 4),
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
    },
    {
      timesheetId: tsThisDemo.id,
      projectId: prj1.id,
      status: TimesheetStatus.DRAFT,
      totalHours: 16,
      submittedAt: null,
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
    },
    {
      timesheetId: tsThisDemo.id,
      projectId: prj2.id,
      status: TimesheetStatus.DRAFT,
      totalHours: 8,
      submittedAt: null,
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
    },
  ];
  for (const pa of tsApprovalsData) {
    await db.timesheetProjectApproval.upsert({
      where: {
        timesheetId_projectId: { timesheetId: pa.timesheetId, projectId: pa.projectId },
      },
      update: pa,
      create: pa,
    });
  }

  // 17. Seed Phase 4 Portfolios & Programs
  const ptfCore = await db.portfolio.upsert({
    where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: "PTF-2026-CORE" } },
    update: {
      name: "核心技术架构升级组合",
      description: "围绕云原生、高可用底座与交易弹性扩容的年度战略投资组合。",
      strategicTheme: "技术自主与韧性架构",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      ownerId: pmoUser.id,
      fiscalYear: 2026,
      budgetCap: 3000000,
    },
    create: {
      id: "seed-ptf-core",
      workspaceId: enterpriseWs.id,
      code: "PTF-2026-CORE",
      name: "核心技术架构升级组合",
      description: "围绕云原生、高可用底座与交易弹性扩容的年度战略投资组合。",
      strategicTheme: "技术自主与韧性架构",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      ownerId: pmoUser.id,
      fiscalYear: 2026,
      budgetCap: 3000000,
    },
  });

  const ptfComp = await db.portfolio.upsert({
    where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: "PTF-2026-COMP" } },
    update: {
      name: "数据智能与合规治理组合",
      description: "聚焦集团经营分析中台建设及信息安全等保三级合规交付。",
      strategicTheme: "数据驱动与安全合规",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.AMBER,
      ownerId: demoUser.id,
      fiscalYear: 2026,
      budgetCap: 1800000,
    },
    create: {
      id: "seed-ptf-comp",
      workspaceId: enterpriseWs.id,
      code: "PTF-2026-COMP",
      name: "数据智能与合规治理组合",
      description: "聚焦集团经营分析中台建设及信息安全等保三级合规交付。",
      strategicTheme: "数据驱动与安全合规",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.AMBER,
      ownerId: demoUser.id,
      fiscalYear: 2026,
      budgetCap: 1800000,
    },
  });

  const prgCloud = await db.program.upsert({
    where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: "PRG-2026-CLOUD" } },
    update: {
      portfolioId: ptfCore.id,
      name: "云原生与高可用项目群",
      description: "统筹核心交易系统拆分、容器平台扩容与容灾演练专项。",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      managerId: pmUser.id,
      budgetCap: 1500000,
      startDate: d(-30),
      endDate: d(90),
    },
    create: {
      id: "seed-prg-cloud",
      workspaceId: enterpriseWs.id,
      portfolioId: ptfCore.id,
      code: "PRG-2026-CLOUD",
      name: "云原生与高可用项目群",
      description: "统筹核心交易系统拆分、容器平台扩容与容灾演练专项。",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.GREEN,
      managerId: pmUser.id,
      budgetCap: 1500000,
      startDate: d(-30),
      endDate: d(90),
    },
  });

  const prgData = await db.program.upsert({
    where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: "PRG-2026-DATA" } },
    update: {
      portfolioId: ptfComp.id,
      name: "数据底座与合规项目群",
      description: "覆盖集团数据中台二期指标体系与年度等保测评改造。",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.AMBER,
      managerId: pmoUser.id,
      budgetCap: 1200000,
      startDate: d(-20),
      endDate: d(120),
    },
    create: {
      id: "seed-prg-data",
      workspaceId: enterpriseWs.id,
      portfolioId: ptfComp.id,
      code: "PRG-2026-DATA",
      name: "数据底座与合规项目群",
      description: "覆盖集团数据中台二期指标体系与年度等保测评改造。",
      status: PortfolioStatus.ACTIVE,
      ragStatus: RagStatus.AMBER,
      managerId: pmoUser.id,
      budgetCap: 1200000,
      startDate: d(-20),
      endDate: d(120),
    },
  });

  // Link seeded enterprise projects to portfolios & programs
  await db.project.update({
    where: { id: prj1.id },
    data: { portfolioId: ptfCore.id, programId: prgCloud.id },
  });
  await db.project.update({
    where: { id: prj2.id },
    data: { portfolioId: ptfComp.id, programId: prgData.id },
  });
  await db.project.update({
    where: { id: prj3.id },
    data: { portfolioId: ptfComp.id, programId: prgData.id },
  });

  // 18. Seed Demand Requests (4 items)
  const demandsData = [
    {
      code: "DMD-001",
      title: "AI 智能客服知识库与工单分流平台",
      description: "构建企业级 RAG 知识检索，自动化处理 60% 常见客户咨询与故障定级。",
      businessCase: "预计年化节省人工客服成本 ¥680,000，平均响应时长从 45 分钟降至 3 分钟。",
      status: DemandStatus.REVIEWING,
      priority: Priority.HIGH,
      requesterId: pmUser.id,
      reviewerId: pmoUser.id,
      portfolioId: ptfCore.id,
      programId: prgCloud.id,
      estimatedBudget: 450000,
      expectedBenefit: 980000,
      strategicScore: 5,
      valueScore: 5,
      urgencyScore: 4,
      riskScore: 3,
      roleEstimates: [
        { jobRoleId: roleArch.id, personMonths: 0.5 },
        { jobRoleId: roleDev.id, personMonths: 2.5 },
      ],
      reviewNotes: "正在评估大模型私有化推理 GPU 预算与数据脱敏方案。",
    },
    {
      code: "DMD-002",
      title: "供应链供应商协同门户升级",
      description: "打通采购订单、对账发票与交付进度线上化闭环。",
      businessCase: "缩短采购结算周期 40%，降低手工对账错漏率。",
      status: DemandStatus.APPROVED,
      priority: Priority.HIGH,
      requesterId: demoUser.id,
      reviewerId: pmoUser.id,
      portfolioId: ptfComp.id,
      programId: prgData.id,
      estimatedBudget: 360000,
      expectedBenefit: 820000,
      strategicScore: 4,
      valueScore: 5,
      urgencyScore: 4,
      riskScore: 2,
      roleEstimates: [
        { jobRoleId: rolePm.id, personMonths: 0.5 },
        { jobRoleId: roleDev.id, personMonths: 2.0 },
      ],
      reviewNotes: "立项委员会全票通过，可随时一键转化为正式项目。",
    },
    {
      code: "DMD-003",
      title: "移动端项目审批与周报快填小程序",
      description: "支持管理层在飞书/企微端完成工时审批、立项评审与红黄灯周报速览。",
      businessCase: "提升工时填报按时率与管理层审批效率。",
      status: DemandStatus.SUBMITTED,
      priority: Priority.MEDIUM,
      requesterId: devUser.id,
      reviewerId: null,
      portfolioId: ptfCore.id,
      programId: prgCloud.id,
      estimatedBudget: 220000,
      expectedBenefit: 410000,
      strategicScore: 4,
      valueScore: 3,
      urgencyScore: 3,
      riskScore: 2,
      roleEstimates: [
        { jobRoleId: roleDev.id, personMonths: 1.5 },
      ],
      reviewNotes: null,
    },
    {
      code: "DMD-004",
      title: "旧版离线 BI 报表导出引擎重构",
      description: "重写遗留 Kettle 脚本及定时导出服务。",
      businessCase: "因数据中台二期已涵盖实时看板能力，ROI 偏低。",
      status: DemandStatus.REJECTED,
      priority: Priority.LOW,
      requesterId: devUser.id,
      reviewerId: pmoUser.id,
      portfolioId: ptfComp.id,
      programId: prgData.id,
      estimatedBudget: 280000,
      expectedBenefit: 190000,
      strategicScore: 2,
      valueScore: 2,
      urgencyScore: 2,
      riskScore: 4,
      reviewNotes: "与集团数据中台二期建设范围重叠，建议待二期上线后直接下线旧引擎。",
    },
  ];

  for (const dm of demandsData) {
    const weightedScore = computeDemandWeightedScore({
      strategicScore: dm.strategicScore,
      valueScore: dm.valueScore,
      urgencyScore: dm.urgencyScore,
      riskScore: dm.riskScore,
    });
    await db.demandRequest.upsert({
      where: { workspaceId_code: { workspaceId: enterpriseWs.id, code: dm.code } },
      update: { ...dm, weightedScore },
      create: {
        workspaceId: enterpriseWs.id,
        ...dm,
        weightedScore,
      },
    });
  }

  // 19. Seed Budget Lines (7 items across PRJ-2026-001/002/003)
  const budgetLinesData = [
    {
      id: "seed-bgt-p1-hw",
      projectId: prj1.id,
      name: "K8s 生产与压测节点扩容",
      type: BudgetType.CAPEX,
      category: BudgetCategory.HARDWARE,
      plannedAmount: 200000,
      notes: "含双可用区云主机与负载均衡资源",
    },
    {
      id: "seed-bgt-p1-sw",
      projectId: prj1.id,
      name: "APM 可观测性与网关企业授权",
      type: BudgetType.CAPEX,
      category: BudgetCategory.SOFTWARE,
      plannedAmount: 150000,
      notes: "年度许可证采购",
    },
    {
      id: "seed-bgt-p1-labor",
      projectId: prj1.id,
      name: "核心研发与架构人力预算",
      type: BudgetType.OPEX,
      category: BudgetCategory.LABOR,
      plannedAmount: 500000,
      notes: "关联工时审批自动归集实际人力成本",
    },
    {
      id: "seed-bgt-p2-sw",
      projectId: prj2.id,
      name: "湖仓一体存储与计算订阅",
      type: BudgetType.CAPEX,
      category: BudgetCategory.SOFTWARE,
      plannedAmount: 180000,
      notes: "年度 SaaS 计算包",
    },
    {
      id: "seed-bgt-p2-labor",
      projectId: prj2.id,
      name: "数据工程与开发人力预算",
      type: BudgetType.OPEX,
      category: BudgetCategory.LABOR,
      plannedAmount: 400000,
      notes: "含指标口径梳理与 API 联调",
    },
    {
      id: "seed-bgt-p3-vendor",
      projectId: prj3.id,
      name: "第三方等保测评机构服务费",
      type: BudgetType.OPEX,
      category: BudgetCategory.VENDOR,
      plannedAmount: 200000,
      notes: "含渗透测试与整改复测",
    },
    {
      id: "seed-bgt-p3-labor",
      projectId: prj3.id,
      name: "安全整改内部人力预算",
      type: BudgetType.OPEX,
      category: BudgetCategory.LABOR,
      plannedAmount: 120000,
      notes: "内部配合与基线加固",
    },
  ];

  for (const bl of budgetLinesData) {
    await db.budgetLine.upsert({
      where: { id: bl.id },
      update: bl,
      create: bl,
    });
  }

  // 20. Seed Manual Cost Entries (5 items across PRJ-2026-001/002)
  const costEntriesData = [
    {
      id: "seed-cost-p1-1",
      projectId: prj1.id,
      budgetLineId: "seed-bgt-p1-hw",
      title: "第一批云原生容器节点采购",
      type: BudgetType.CAPEX,
      category: BudgetCategory.HARDWARE,
      amount: 160000,
      incurredDate: d(-14),
      vendor: "星云云计算",
      notes: "已完成资源交付与验收",
      recordedById: pmUser.id,
    },
    {
      id: "seed-cost-p1-2",
      projectId: prj1.id,
      budgetLineId: "seed-bgt-p1-sw",
      title: "链路追踪 APM 企业版首期款",
      type: BudgetType.CAPEX,
      category: BudgetCategory.SOFTWARE,
      amount: 120000,
      incurredDate: d(-9),
      vendor: "观星科技",
      notes: "合同编号 SW-2026-018",
      recordedById: pmoUser.id,
    },
    {
      id: "seed-cost-p1-3",
      projectId: prj1.id,
      budgetLineId: "seed-bgt-p1-labor",
      title: "外部数据库专家双写评审咨询",
      type: BudgetType.OPEX,
      category: BudgetCategory.VENDOR,
      amount: 45000,
      incurredDate: d(-5),
      vendor: "极客数据库咨询",
      notes: "一次性架构评估报告",
      recordedById: pmUser.id,
    },
    {
      id: "seed-cost-p2-1",
      projectId: prj2.id,
      budgetLineId: "seed-bgt-p2-sw",
      title: "湖仓计算资源超额扩容账单",
      type: BudgetType.CAPEX,
      category: BudgetCategory.SOFTWARE,
      amount: 145000,
      incurredDate: d(-10),
      vendor: "星云云计算",
      notes: "因历史 ERP 全量清洗产生额外弹性开销",
      recordedById: demoUser.id,
    },
    {
      id: "seed-cost-p2-2",
      projectId: prj2.id,
      budgetLineId: "seed-bgt-p2-labor",
      title: "ETL 数据清洗外包驻场结算",
      type: BudgetType.OPEX,
      category: BudgetCategory.VENDOR,
      amount: 78000,
      incurredDate: d(-4),
      vendor: "数海软件服务",
      notes: "阶段性里程碑延期导致驻场延期加付",
      recordedById: demoUser.id,
    },
  ];

  for (const ce of costEntriesData) {
    await db.costEntry.upsert({
      where: { id: ce.id },
      update: ce,
      create: ce,
    });
  }

  // 21. Seed Historical EVM Snapshots (5 items: 3 for PRJ-2026-001, 2 for PRJ-2026-002)
  const evmSnapshotsData = [
    {
      id: "seed-evm-p1-w49",
      projectId: prj1.id,
      snapshotDate: d(-21),
      label: "W49 周快照",
      bac: 850000,
      pv: 170000,
      ev: 153000,
      ac: 145000,
      cpi: 1.055,
      spi: 0.9,
      eac: 805687.2,
      vac: 44312.8,
      notes: "项目启动阶段采购节奏平稳",
      createdById: pmUser.id,
    },
    {
      id: "seed-evm-p1-w50",
      projectId: prj1.id,
      snapshotDate: d(-14),
      label: "W50 周快照",
      bac: 850000,
      pv: 340000,
      ev: 340000,
      ac: 280000,
      cpi: 1.214,
      spi: 1,
      eac: 700164.74,
      vac: 149835.26,
      notes: "架构评审提前签核，进度回归基线",
      createdById: pmUser.id,
    },
    {
      id: "seed-evm-p1-w51",
      projectId: prj1.id,
      snapshotDate: d(-7),
      label: "W51 周快照",
      bac: 850000,
      pv: 476000,
      ev: 467500,
      ac: 325000,
      cpi: 1.438,
      spi: 0.982,
      eac: 591098.75,
      vac: 258901.25,
      notes: "核心服务拆分高效推进，成本余量充足",
      createdById: pmUser.id,
    },
    {
      id: "seed-evm-p2-w50",
      projectId: prj2.id,
      snapshotDate: d(-14),
      label: "W50 周快照",
      bac: 580000,
      pv: 174000,
      ev: 116000,
      ac: 145000,
      cpi: 0.8,
      spi: 0.667,
      eac: 725000,
      vac: -145000,
      notes: "子公司数据口径差异引起初步成本超支",
      createdById: pmoUser.id,
    },
    {
      id: "seed-evm-p2-w51",
      projectId: prj2.id,
      snapshotDate: d(-7),
      label: "W51 周快照",
      bac: 580000,
      pv: 261000,
      ev: 162400,
      ac: 223000,
      cpi: 0.728,
      spi: 0.622,
      eac: 796703.3,
      vac: -216703.3,
      notes: "外包清洗工作量增加，已纳入 PMO 重点督办",
      createdById: pmoUser.id,
    },
  ];

  for (const snap of evmSnapshotsData) {
    await db.evmSnapshot.upsert({
      where: { id: snap.id },
      update: snap,
      create: snap,
    });
  }

  // 22. Seed Phase 5 Audit Logs (6 items)
  const auditLogsData = [
    {
      id: "seed-audit-1",
      workspaceId: enterpriseWs.id,
      actorId: pmoUser.id,
      action: "PROJECT_CREATED",
      entityType: "PROJECT",
      entityId: prj1.id,
      entityLabel: "PRJ-2026-001",
      summary: "创建重点项目「核心交易系统云原生重构」并挂载至核心技术架构升级组合",
      metadata: { template: "WATERFALL", portfolioCode: "PTF-2026-CORE" },
      ipAddress: "10.20.1.12",
      createdAt: d(-25),
    },
    {
      id: "seed-audit-2",
      workspaceId: enterpriseWs.id,
      actorId: pmUser.id,
      action: "BASELINE_CREATED",
      entityType: "BASELINE",
      entityId: prj1.id,
      entityLabel: "PRJ-2026-001 · V1.0",
      summary: "固化「V1.0 立项基线」计划快照用于后续甘特偏差比对",
      metadata: { projectCode: "PRJ-2026-001", version: "V1.0" },
      ipAddress: "10.20.1.18",
      createdAt: d(-18),
    },
    {
      id: "seed-audit-3",
      workspaceId: enterpriseWs.id,
      actorId: pmoUser.id,
      action: "TIMESHEET_APPROVED",
      entityType: "TIMESHEET",
      entityId: tsLastDemo.id,
      entityLabel: "孙晓戈 · 上周工时",
      summary: "批准孙晓戈上周 40h 工时填报，自动计入项目实际人力成本",
      metadata: { totalHours: 40, billableHours: 40 },
      ipAddress: "10.20.1.12",
      createdAt: d(-2),
    },
    {
      id: "seed-audit-4",
      workspaceId: enterpriseWs.id,
      actorId: pmoUser.id,
      action: "DEMAND_APPROVED",
      entityType: "DEMAND",
      entityId: "DMD-002",
      entityLabel: "DMD-002",
      summary: "立项评审通过「供应链供应商协同门户升级」，等待一键转正式项目",
      metadata: { estimatedBudget: 360000, status: "APPROVED" },
      ipAddress: "10.20.1.12",
      createdAt: d(-3),
    },
    {
      id: "seed-audit-5",
      workspaceId: enterpriseWs.id,
      actorId: demoUser.id,
      action: "COST_RECORDED",
      entityType: "FINANCE",
      entityId: "seed-cost-p2-2",
      entityLabel: "PRJ-2026-002",
      summary: "登记费用支出「ETL 数据清洗外包驻场结算」¥78,000（OPEX / 外包）",
      metadata: { amount: 78000, type: "OPEX", vendor: "数海软件服务" },
      ipAddress: "10.20.1.5",
      createdAt: d(-4),
    },
    {
      id: "seed-audit-6",
      workspaceId: enterpriseWs.id,
      actorId: demoUser.id,
      action: "MEMBER_ROLE_UPDATED",
      entityType: "MEMBER",
      entityId: pmoUser.id,
      entityLabel: "pmo@orbitplan.local",
      summary: "将钟益昌的工作空间权限设置为 PMO（组合与立项治理）",
      metadata: { role: "PMO" },
      ipAddress: "10.20.1.5",
      createdAt: d(-10),
    },
  ];

  for (const log of auditLogsData) {
    await db.auditLog.upsert({
      where: { id: log.id },
      update: log,
      create: log,
    });
  }

  // 23. Seed Phase 5 Notifications (5 items for demoUser in enterpriseWs: 3 unread, 2 read)
  const notificationsData = [
    {
      id: "seed-notif-1",
      workspaceId: enterpriseWs.id,
      recipientId: demoUser.id,
      actorId: devUser.id,
      type: NotificationType.TIMESHEET_SUBMITTED,
      title: "张乾提交了本周工时单（42h）等待审批",
      body: "本周填报工时已超出标准产能 40h，请核对加班与项目归属后审批。",
      linkUrl: "/timesheets",
      entityType: "TIMESHEET",
      entityId: tsThisDev.id,
      readAt: null,
      createdAt: d(-1),
    },
    {
      id: "seed-notif-2",
      workspaceId: enterpriseWs.id,
      recipientId: demoUser.id,
      actorId: pmoUser.id,
      type: NotificationType.RAID_CRITICAL,
      title: "PRJ-2026-002 出现高优成本/进度偏差预警",
      body: "数据中台二期 CPI 低于健康阈值，请联合 PMO 复核外包驻场计划。",
      linkUrl: `/projects/${prj2.id}`,
      entityType: "PROJECT",
      entityId: prj2.id,
      readAt: null,
      createdAt: d(-1),
    },
    {
      id: "seed-notif-3",
      workspaceId: enterpriseWs.id,
      recipientId: demoUser.id,
      actorId: pmoUser.id,
      type: NotificationType.DEMAND_REVIEWED,
      title: "需求 DMD-002 已批准，可一键转化为正式项目",
      body: "「供应链供应商协同门户升级」已通过立项评审委员会审批，预算 ¥360,000。",
      linkUrl: "/portfolios",
      entityType: "DEMAND",
      entityId: "DMD-002",
      readAt: null,
      createdAt: d(-2),
    },
    {
      id: "seed-notif-4",
      workspaceId: enterpriseWs.id,
      recipientId: demoUser.id,
      actorId: pmUser.id,
      type: NotificationType.REPORT_PUBLISHED,
      title: "张博源发布了 PRJ-2026-001 最新健康度周报",
      body: "核心交易系统云原生重构本周整体维持绿灯，服务拆分按计划推进。",
      linkUrl: `/projects/${prj1.id}`,
      entityType: "PROJECT",
      entityId: prj1.id,
      readAt: d(-2),
      createdAt: d(-3),
    },
    {
      id: "seed-notif-5",
      workspaceId: enterpriseWs.id,
      recipientId: demoUser.id,
      actorId: pmoUser.id,
      type: NotificationType.TIMESHEET_REVIEWED,
      title: "你上周的工时单（40h）已批准通过",
      body: "审批意见：工时填报准确，已批准计入项目成本。",
      linkUrl: "/timesheets",
      entityType: "TIMESHEET",
      entityId: tsLastDemo.id,
      readAt: d(-5),
      createdAt: d(-5),
    },
  ];

  for (const notif of notificationsData) {
    await db.notification.upsert({
      where: { id: notif.id },
      update: notif,
      create: notif,
    });
  }

  // 24. Seed Phase 5 Webhook Endpoints (2 inactive demo templates) & Deliveries (3 historical logs)
  const webhooksData = [
    {
      id: "seed-wh-1",
      workspaceId: enterpriseWs.id,
      name: "飞书 PMO 治理群机器人",
      url: "https://example.com/webhooks/orbitplan-pmo",
      secret: "whsec_orbitplan_demo_pmo_template_0001",
      events: ["demand.converted", "raid.critical", "report.published"],
      active: false,
      description: "示例模板：填写真实 HTTPS 回调地址后启用",
      createdById: demoUser.id,
      lastTriggeredAt: d(-1),
      lastStatusCode: 200,
    },
    {
      id: "seed-wh-2",
      workspaceId: enterpriseWs.id,
      name: "财务 ERP 成本同步接口",
      url: "https://example.com/webhooks/orbitplan-erp",
      secret: "whsec_orbitplan_demo_erp_template_0002",
      events: ["timesheet.reviewed", "project.updated"],
      active: false,
      description: "示例模板：填写真实 HTTPS 回调地址后启用",
      createdById: demoUser.id,
      lastTriggeredAt: d(-2),
      lastStatusCode: 502,
    },
  ];

  for (const wh of webhooksData) {
    await db.webhookEndpoint.upsert({
      where: { id: wh.id },
      update: wh,
      create: wh,
    });
  }

  const webhookDeliveriesData = [
    {
      id: "seed-whd-1",
      endpointId: "seed-wh-1",
      workspaceId: enterpriseWs.id,
      event: "report.published",
      status: WebhookDeliveryStatus.SUCCESS,
      statusCode: 200,
      durationMs: 142,
      requestPayload: { event: "report.published", projectCode: "PRJ-2026-001", overallRag: "GREEN" },
      responseSnippet: '{"code":0,"msg":"ok"}',
      errorMessage: null,
      createdAt: d(-1),
    },
    {
      id: "seed-whd-2",
      endpointId: "seed-wh-1",
      workspaceId: enterpriseWs.id,
      event: "raid.critical",
      status: WebhookDeliveryStatus.SUCCESS,
      statusCode: 200,
      durationMs: 186,
      requestPayload: { event: "raid.critical", projectCode: "PRJ-2026-002", severity: "HIGH" },
      responseSnippet: '{"code":0,"msg":"ok"}',
      errorMessage: null,
      createdAt: d(-2),
    },
    {
      id: "seed-whd-3",
      endpointId: "seed-wh-2",
      workspaceId: enterpriseWs.id,
      event: "timesheet.reviewed",
      status: WebhookDeliveryStatus.FAILED,
      statusCode: 502,
      durationMs: 812,
      requestPayload: { event: "timesheet.reviewed", action: "APPROVE", totalHours: 40 },
      responseSnippet: "Bad Gateway",
      errorMessage: "目标网关返回 HTTP 502，请检查下游服务健康状态",
      createdAt: d(-2),
    },
  ];

  for (const del of webhookDeliveriesData) {
    await db.webhookDelivery.upsert({
      where: { id: del.id },
      update: del,
      create: del,
    });
  }

  // 18. Seed Stage 3 (P2) Workspace Holidays, User Time-Off & Cross-Project Milestone Dependency
  const holidaysData = [
    { date: new Date("2027-01-01T00:00:00.000Z"), name: "元旦假期", isWorkday: false },
    { date: new Date("2027-01-02T00:00:00.000Z"), name: "元旦调休", isWorkday: false },
    { date: new Date("2027-01-03T00:00:00.000Z"), name: "元旦调休", isWorkday: false },
  ];
  for (const h of holidaysData) {
    await db.workspaceHoliday.upsert({
      where: { workspaceId_date: { workspaceId: enterpriseWs.id, date: h.date } },
      update: { name: h.name, isWorkday: h.isWorkday },
      create: { workspaceId: enterpriseWs.id, date: h.date, name: h.name, isWorkday: h.isWorkday },
    });
  }

  await db.userTimeOff.upsert({
    where: { id: "seed-timeoff-dev-1" },
    update: {
      workspaceId: enterpriseWs.id,
      userId: devUser.id,
      startDate: new Date("2026-12-29T00:00:00.000Z"),
      endDate: new Date("2026-12-30T00:00:00.000Z"),
      reason: "年假调休",
    },
    create: {
      id: "seed-timeoff-dev-1",
      workspaceId: enterpriseWs.id,
      userId: devUser.id,
      startDate: new Date("2026-12-29T00:00:00.000Z"),
      endDate: new Date("2026-12-30T00:00:00.000Z"),
      reason: "年假调休",
    },
  });

  await db.taskDependency.upsert({
    where: {
      predecessorId_successorId: {
        predecessorId: "seed-p2-2-3",
        successorId: "seed-p3-3",
      },
    },
    update: {
      projectId: prj3.id,
      type: DependencyType.FS,
      lagDays: 0,
      isCrossProject: true,
    },
    create: {
      projectId: prj3.id,
      predecessorId: "seed-p2-2-3",
      successorId: "seed-p3-3",
      type: DependencyType.FS,
      lagDays: 0,
      isCrossProject: true,
    },
  });

  return {
    users: [demoUser.email, pmoUser.email, pmUser.email, devUser.email],
    workspaces: [personalWs.slug, enterpriseWs.slug],
    projects: projectIds.length,
  };
}
