import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvmMetricsDTO } from "@/types/domain";
import type { ProjectFinanceBundle } from "@/lib/project-finance";
import { ensureWeeklyEvmSnapshot } from "@/lib/project-finance";

type MockFn = ReturnType<typeof vi.fn>;

interface MockPrisma {
  _engineConfig: { engine: string };
  $transaction?: (this: MockPrisma, fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>;
  project: { findFirst: MockFn };
  evmSnapshot: { findFirst: MockFn; create: MockFn };
}

const mockState = vi.hoisted(() => {
  const projectFindFirst = vi.fn();
  const evmFindFirst = vi.fn();
  const evmCreate = vi.fn();
  const txExecuteRaw = vi.fn();
  const txFindFirst = vi.fn();
  const txCreate = vi.fn();
  const mockPrisma: MockPrisma = {
    _engineConfig: { engine: "mock-engine" },
    project: { findFirst: projectFindFirst },
    evmSnapshot: { findFirst: evmFindFirst, create: evmCreate },
  };
  mockPrisma.$transaction = function (this: MockPrisma, fn: (tx: unknown) => Promise<unknown>) {
    if (this !== mockPrisma) {
      throw new TypeError("Cannot read properties of undefined (reading '_engineConfig')");
    }
    if (!this._engineConfig) throw new TypeError("missing _engineConfig");
    const tx = {
      $executeRaw: txExecuteRaw,
      evmSnapshot: { findFirst: txFindFirst, create: txCreate },
    };
    return fn(tx);
  };
  return {
    mockPrisma,
    projectFindFirst,
    evmFindFirst,
    evmCreate,
    txExecuteRaw,
    txFindFirst,
    txCreate,
  };
});

vi.mock("@/lib/db", () => ({ prisma: mockState.mockPrisma }));

function makeBundle(): ProjectFinanceBundle {
  return {
    budgetLines: [],
    costEntries: [],
    evmSnapshots: [],
    evm: {
      bac: 850000,
      pv: 400000,
      ev: 380000,
      ac: 390000,
      cpi: 0.974,
      spi: 0.95,
      eac: 872000,
      vac: -22000,
    } as EvmMetricsDTO,
  };
}

const createdRow = {
  id: "snap-auto-1",
  projectId: "prj-1",
  snapshotDate: new Date("2027-01-06T10:00:00.000Z"),
  label: "2027-W01 自动周快照",
  bac: 850000,
  pv: 400000,
  ev: 380000,
  ac: 390000,
  cpi: 0.974,
  spi: 0.95,
  eac: 872000,
  vac: -22000,
  weekKey: "2027-01-04",
  isAuto: true,
  notes: "系统按周自动固化的 EVM 绩效快照（无需手工操作）",
  createdById: null,
  createdBy: null,
  createdAt: new Date("2027-01-06T10:00:00.000Z"),
};

describe("v1.3.1 ensureWeeklyEvmSnapshot 事务分支（保留 prisma this 绑定）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-06T10:00:00.000Z")); // 周三，UTC 周一为 2027-01-04
    mockState.projectFindFirst.mockReset().mockResolvedValue({ id: "prj-1", status: "ACTIVE" });
    mockState.evmFindFirst.mockReset();
    mockState.evmCreate.mockReset();
    mockState.txExecuteRaw.mockReset().mockResolvedValue(1);
    mockState.txFindFirst.mockReset();
    mockState.txCreate.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("通过成员调用进入 $transaction，先加咨询锁再创建纯 UTC ISO 周标签自动快照", async () => {
    mockState.txFindFirst.mockResolvedValue(null);
    mockState.txCreate.mockResolvedValue(createdRow);

    const result = await ensureWeeklyEvmSnapshot("ws-1", "prj-1", makeBundle());

    expect(result).not.toBeNull();
    expect(result?.id).toBe("snap-auto-1");
    expect(result?.label).toBe("2027-W01 自动周快照");
    expect(result?.weekKey).toBe("2027-01-04");
    expect(result?.isAuto).toBe(true);
    expect(result?.snapshotDate).toBe("2027-01-06T10:00:00.000Z");

    expect(mockState.txExecuteRaw).toHaveBeenCalledTimes(1);
    const rawCall = mockState.txExecuteRaw.mock.calls[0];
    const sqlParts = Array.isArray(rawCall[0]) ? rawCall[0].join("") : String(rawCall[0]);
    expect(sqlParts).toContain("pg_advisory_xact_lock");
    expect(rawCall[1]).toBe("evm_auto_snap:prj-1:2027-01-04");

    expect(mockState.txFindFirst).toHaveBeenCalledTimes(1);
    expect(mockState.txFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ projectId: "prj-1", OR: expect.any(Array) }),
      })
    );
    expect(mockState.txCreate).toHaveBeenCalledTimes(1);
    expect(mockState.txCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          projectId: "prj-1",
          isAuto: true,
          weekKey: "2027-01-04",
          label: "2027-W01 自动周快照",
        }),
      })
    );
    expect(mockState.evmFindFirst).not.toHaveBeenCalled();
    expect(mockState.evmCreate).not.toHaveBeenCalled();
  });

  it("本周已有快照时（tx.evmSnapshot.findFirst 命中）返回 null 且不调用 create", async () => {
    mockState.txFindFirst.mockResolvedValue({ id: "existing-snap" });

    const result = await ensureWeeklyEvmSnapshot("ws-1", "prj-1", makeBundle());

    expect(result).toBeNull();
    expect(mockState.txExecuteRaw).toHaveBeenCalledTimes(1);
    expect(mockState.txFindFirst).toHaveBeenCalledTimes(1);
    expect(mockState.txCreate).not.toHaveBeenCalled();
    expect(mockState.evmFindFirst).not.toHaveBeenCalled();
    expect(mockState.evmCreate).not.toHaveBeenCalled();
  });
});
