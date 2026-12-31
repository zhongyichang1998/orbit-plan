import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {},
}));

import {
  applyProjectUpdateTransaction,
  type PreparedProjectLifecycleFields,
  type ProjectUpdateParsedData,
} from "@/lib/project-lifecycle";

function d(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

interface FakeTask {
  id: string;
  parentId: string | null;
  type: string;
  status: string;
  progress: number;
  wbsCode: string;
  sortOrder: number;
  estimatedHours: number | null;
  startDate: Date | null;
  endDate: Date | null;
  createdAt: Date;
  assignee: { id: string; name: string; email: string } | null;
}

function makeTx(project: Record<string, unknown>, tasks: FakeTask[]) {
  const log: string[] = [];
  const taskMap = new Map(tasks.map((t) => [t.id, { ...t }]));
  const projectRow: Record<string, unknown> = { ...project };

  const tx = {
    wbsTask: {
      findMany: async () => Array.from(taskMap.values()),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        log.push(`wbsTask.update:${where.id}`);
        Object.assign(taskMap.get(where.id)!, data);
        return taskMap.get(where.id);
      },
    },
    project: {
      findUnique: async () => {
        log.push("project.findUnique");
        return projectRow;
      },
      update: async ({ data }: { data: Record<string, unknown> }) => {
        log.push(`project.update:${Object.keys(data).join(",")}`);
        Object.assign(projectRow, data);
        return projectRow;
      },
      findUniqueOrThrow: async () => ({
        ...projectRow,
        owner: null,
        portfolio: null,
        program: null,
        sourceDemand: null,
        tasks: Array.from(taskMap.values()).map((t) => ({ type: t.type, status: t.status })),
      }),
    },
    resourceAllocation: {
      deleteMany: async () => ({ count: 0 }),
      updateMany: async () => ({ count: 0 }),
    },
  };

  return { tx, log, taskMap, projectRow };
}

const lifecycle: PreparedProjectLifecycleFields = {
  isCancelled: false,
  isReactivatingFromCancelled: false,
  isResuming: true,
};

function baseParams(
  parsedData: ProjectUpdateParsedData,
  endDate?: Date | null,
  autoScheduleDates = false
) {
  return {
    projectId: "prj-1",
    parsedData,
    existing: {
      status: "ON_HOLD",
      pausedAt: d("2027-02-20"),
      autoScheduleDates,
      createdAt: d("2027-01-01"),
    },
    resolvedPortfolioId: null,
    resolvedProgramId: null,
    startDate: undefined,
    endDate,
    lifecycle,
    now: d("2027-03-25"),
  };
}

function makeTasks(): FakeTask[] {
  return [
    {
      id: "t-1",
      parentId: null,
      type: "TASK",
      status: "IN_PROGRESS",
      progress: 40,
      wbsCode: "1",
      sortOrder: 0,
      estimatedHours: 40,
      startDate: d("2027-03-11"),
      endDate: d("2027-03-20"),
      createdAt: d("2027-01-01"),
      assignee: { id: "u-1", name: "成员", email: "u1@test.local" },
    },
    {
      id: "t-done",
      parentId: null,
      type: "TASK",
      status: "DONE",
      progress: 100,
      wbsCode: "2",
      sortOrder: 1,
      estimatedHours: 10,
      startDate: d("2027-03-01"),
      endDate: d("2027-03-05"),
      createdAt: d("2027-01-01"),
      assignee: null,
    },
  ];
}

describe("project resume shift (AUDIT-P1-10)", () => {
  it("shifts project endDate with incomplete tasks (+10d) when autoScheduleDates is off", async () => {
    const { tx, taskMap, projectRow } = makeTx(
      {
        id: "prj-1",
        status: "ON_HOLD",
        autoScheduleDates: false,
        progress: 40,
        startDate: d("2027-03-01"),
        endDate: d("2027-03-20"),
      },
      makeTasks()
    );

    const result = await applyProjectUpdateTransaction(
      tx as never,
      baseParams({ status: "ACTIVE", shiftIncompleteTasks: true, resumeShiftDays: 10 })
    );

    expect(result.shiftDays).toBe(10);
    expect(result.shiftedTaskCount).toBe(1);

    // 未完成任务 03-20 -> 03-30，DONE 任务不动
    expect(taskMap.get("t-1")!.endDate?.toISOString().slice(0, 10)).toBe("2027-03-30");
    expect(taskMap.get("t-1")!.startDate?.toISOString().slice(0, 10)).toBe("2027-03-21");
    expect(taskMap.get("t-done")!.endDate?.toISOString().slice(0, 10)).toBe("2027-03-05");

    // 项目 endDate 与任务同步顺延 03-20 -> 03-30
    expect((projectRow.endDate as Date).toISOString().slice(0, 10)).toBe("2027-03-30");
    expect(result.projectRow.endDate?.toISOString().slice(0, 10)).toBe("2027-03-30");
  });

  it("keeps an explicitly requested endDate instead of auto-shifting it", async () => {
    const { tx, projectRow } = makeTx(
      {
        id: "prj-1",
        status: "ON_HOLD",
        autoScheduleDates: false,
        progress: 40,
        startDate: d("2027-03-01"),
        endDate: d("2027-03-20"),
      },
      makeTasks()
    );

    await applyProjectUpdateTransaction(
      tx as never,
      baseParams(
        {
          status: "ACTIVE",
          shiftIncompleteTasks: true,
          resumeShiftDays: 10,
          endDate: "2027-04-15",
        },
        d("2027-04-15")
      )
    );

    // 请求显式指定 endDate 时以请求为准，不再额外顺延
    expect((projectRow.endDate as Date).toISOString().slice(0, 10)).toBe("2027-04-15");
  });

  it("lets autoScheduleDates rollups own project dates when enabled", async () => {
    const { tx, projectRow } = makeTx(
      {
        id: "prj-1",
        status: "ON_HOLD",
        autoScheduleDates: true,
        progress: 40,
        startDate: d("2027-03-01"),
        endDate: d("2027-03-20"),
      },
      makeTasks()
    );

    await applyProjectUpdateTransaction(
      tx as never,
      baseParams({ status: "ACTIVE", shiftIncompleteTasks: true, resumeShiftDays: 10 }, undefined, true)
    );

    // 自动日期汇总开启时由 rollup 包络接管（顺延后任务最晚 03-30）
    expect((projectRow.endDate as Date).toISOString().slice(0, 10)).toBe("2027-03-30");
  });
});
