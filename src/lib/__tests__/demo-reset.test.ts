import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextDTO } from "@/types/domain";

const state = vi.hoisted(() => {
  const sequence: string[] = [];
  const deleteCalls: Array<{ model: string; args: unknown }> = [];
  const rawCalls: Array<{ sql: string; values: unknown[] }> = [];
  const workspaceUpdateCalls: unknown[] = [];
  const forbiddenDeleteMany = vi.fn();
  const workspaceFindMany = vi.fn();
  const workspaceFindUnique = vi.fn();
  const seedSandboxes = vi.fn();
  const requireApiAuth = vi.fn();
  const rateLimitShared = vi.fn();

  // resetDemoSandboxes 允许按外键顺序清空的 17 张业务子表
  const resettableModels = [
    "webhookDelivery",
    "webhookEndpoint",
    "notification",
    "auditLog",
    "timesheet",
    "personalTodo",
    "resourceAllocation",
    "userTimeOff",
    "workspaceHoliday",
    "demandRequest",
    "project",
    "program",
    "portfolio",
    "resourceProfile",
    "jobRole",
    "department",
    "workspaceMember",
  ];
  // 绝对不允许被 deleteMany 清空的根对象
  const forbiddenModels = ["workspace", "user", "session"];

  const tx: Record<string, unknown> = {};
  for (const model of resettableModels) {
    tx[model] = {
      deleteMany: async (args: unknown) => {
        sequence.push(`delete:${model}`);
        deleteCalls.push({ model, args });
        return { count: 1 };
      },
    };
  }
  for (const model of forbiddenModels) {
    tx[model] = { deleteMany: forbiddenDeleteMany };
  }
  // Workspace 允许 updateMany（解除关账锁），但绝不允许被 deleteMany
  tx.workspace = {
    deleteMany: forbiddenDeleteMany,
    findMany: async (args: unknown) => workspaceFindMany(args),
    updateMany: async (args: unknown) => {
      sequence.push("update:workspace");
      workspaceUpdateCalls.push(args);
      return { count: 2 };
    },
  };
  tx.$executeRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    sequence.push("lock");
    rawCalls.push({ sql: strings.join(" ? "), values });
    return 1;
  };

  const prisma: Record<string, unknown> = {
    workspace: { findMany: workspaceFindMany, findUnique: workspaceFindUnique },
    user: { deleteMany: forbiddenDeleteMany },
    session: { deleteMany: forbiddenDeleteMany },
  };
  prisma.$transaction = function (
    this: unknown,
    run: (client: unknown) => unknown,
    options?: unknown
  ) {
    // 成员调用必须保留 this 绑定（真实 PrismaClient 会访问 this._engineConfig）
    if (this !== prisma) {
      throw new TypeError("Cannot read properties of undefined (reading '_engineConfig')");
    }
    sequence.push(`transaction:${JSON.stringify(options ?? null)}`);
    return Promise.resolve(run(tx));
  };

  return {
    sequence,
    deleteCalls,
    rawCalls,
    workspaceUpdateCalls,
    forbiddenDeleteMany,
    workspaceFindMany,
    workspaceFindUnique,
    seedSandboxes,
    requireApiAuth,
    rateLimitShared,
    prisma,
    resettableModels,
    forbiddenModels,
  };
});

vi.mock("@/lib/db", () => ({ prisma: state.prisma }));
vi.mock("@/lib/demo-seed-core", () => ({ seedDemoSandboxes: state.seedSandboxes }));
vi.mock("@/lib/auth", () => ({ requireApiAuth: state.requireApiAuth }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitShared: state.rateLimitShared }));

import {
  DEMO_WORKSPACE_SLUGS,
  isDemoWorkspaceSlug,
  resetDemoSandboxes,
  verifyCronSecret,
} from "@/lib/demo-reset";
import { GET as cronResetGet } from "@/app/api/v1/cron/reset-demo/route";
import { POST as workspaceResetPost } from "@/app/api/v1/workspaces/[workspaceId]/reset-demo/route";

const DEMO_WS_IDS = ["ws-personal", "ws-enterprise"];
const SEED_SUMMARY = {
  users: ["demo@orbitplan.local", "pmo@orbitplan.local", "pm@orbitplan.local", "dev@orbitplan.local"],
  workspaces: ["demo-personal", "orbit-tech-demo"],
  projects: 4,
};

function makeAuth(overrides?: {
  role?: AuthContextDTO["role"];
  workspaceId?: string;
  slug?: string;
}): AuthContextDTO {
  const workspaceId = overrides?.workspaceId ?? "ws-personal";
  return {
    user: {
      id: "u-owner",
      email: "demo@orbitplan.local",
      name: "孙晓戈 · 总经理",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: workspaceId,
      name: "孙晓戈的个人空间",
      slug: overrides?.slug ?? "demo-personal",
      type: "PERSONAL",
      description: null,
      enforceDemandIntake: false,
      financialClosedThrough: null,
      role: overrides?.role ?? "OWNER",
      memberCount: 1,
      projectCount: 1,
    },
    role: overrides?.role ?? "OWNER",
    permissions: {
      canManageWorkspace: true,
      canManagePortfolio: false,
      canCreateProject: false,
      canEditTask: true,
      canApproveTimesheet: false,
    },
    workspaces: [],
  };
}

function readSource(relativePath: string): string {
  return readFileSync(path.resolve(process.cwd(), relativePath), "utf8");
}

beforeEach(() => {
  state.sequence.length = 0;
  state.deleteCalls.length = 0;
  state.rawCalls.length = 0;
  state.workspaceUpdateCalls.length = 0;
  state.forbiddenDeleteMany.mockReset();
  state.workspaceFindMany
    .mockReset()
    .mockResolvedValue(DEMO_WS_IDS.map((id) => ({ id })));
  state.workspaceFindUnique.mockReset().mockResolvedValue({ slug: "demo-personal" });
  state.seedSandboxes.mockReset().mockResolvedValue(SEED_SUMMARY);
  state.requireApiAuth.mockReset();
  state.rateLimitShared
    .mockReset()
    .mockResolvedValue({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
});

describe("演示沙箱白名单 isDemoWorkspaceSlug", () => {
  it("仅放行 demo-personal 与 orbit-tech-demo", () => {
    expect([...DEMO_WORKSPACE_SLUGS]).toEqual(["demo-personal", "orbit-tech-demo"]);
    for (const slug of DEMO_WORKSPACE_SLUGS) {
      expect(isDemoWorkspaceSlug(slug)).toBe(true);
    }
  });

  it("拒绝真实企业 slug、近似值与空值", () => {
    for (const slug of ["acme-inc", "orbit-tech", "demo-personal-x", "", " DEMO-PERSONAL "]) {
      expect(isDemoWorkspaceSlug(slug)).toBe(false);
    }
    expect(isDemoWorkspaceSlug(null)).toBe(false);
    expect(isDemoWorkspaceSlug(undefined)).toBe(false);
  });
});

describe("verifyCronSecret", () => {
  it("未配置 CRON_SECRET 或纯空白时返回 503（严禁无密钥裸跑）", () => {
    for (const secret of [undefined, "", "   "]) {
      const result = verifyCronSecret("Bearer anything", secret);
      expect(result).toEqual({
        ok: false,
        status: 503,
        error: "未配置 CRON_SECRET，已拒绝执行定时重置",
      });
    }
  });

  it("缺失或格式错误的 Authorization 返回 401", () => {
    for (const header of [null, "", "   ", "token-without-scheme", "Basic abc"]) {
      const result = verifyCronSecret(header, "cron-secret");
      expect(result.ok).toBe(false);
      expect(result).toMatchObject({ status: 401 });
    }
  });

  it("Bearer 后为空、长度不同或取值不同的令牌返回 401", () => {
    for (const header of ["Bearer", "Bearer ", "Bearer short", "Bearer cron-secreX"]) {
      const result = verifyCronSecret(header, "cron-secret");
      expect(result.ok).toBe(false);
      expect(result).toMatchObject({ status: 401 });
    }
  });

  it("正确 Bearer 令牌通过校验（大小写不敏感前缀）", () => {
    expect(verifyCronSecret("Bearer cron-secret", "cron-secret")).toEqual({ ok: true });
    expect(verifyCronSecret("bearer cron-secret", "cron-secret")).toEqual({ ok: true });
  });
});

describe("resetDemoSandboxes 源码红线", () => {
  const source = readSource("src/lib/demo-reset.ts");

  it("事务内先获取 pg_advisory_xact_lock 且复用 @/lib/db 单例", () => {
    expect(source).toContain("pg_advisory_xact_lock");
    expect(source).toContain('from "@/lib/db"');
    expect(source).not.toContain("new PrismaClient()");
  });

  it("每一条 deleteMany 都严格限定 workspaceId 白名单作用域", () => {
    const deleteManyLines = source
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.includes(".deleteMany("));
    expect(deleteManyLines).toHaveLength(17);
    for (const line of deleteManyLines) {
      expect(line).toMatch(/\.deleteMany\(\{ where: scope \}\);/);
    }
    expect(source).toContain("workspaceId: { in: demoWsIds }");
  });

  it("绝不删除 Workspace / User / Session 根对象", () => {
    for (const forbidden of ["workspace.deleteMany", "user.deleteMany", "session.deleteMany"]) {
      expect(source).not.toContain(forbidden);
    }
  });
});

describe("播种引擎与设置页源码红线", () => {
  const seedCoreSource = readSource("src/lib/demo-seed-core.ts");

  it("demo-seed-core 不含自带客户端与全局 prisma 调用", () => {
    expect(seedCoreSource).not.toContain("new PrismaClient");
    expect(seedCoreSource).not.toContain("prisma.");
  });

  it("demo-seed-core 还原关账锁与演示账号脏状态（头像 / 强制改密）", () => {
    // 两个演示空间 upsert 的 update + create 各一处 = 4 处
    expect(seedCoreSource.match(/financialClosedThrough: null/g)).toHaveLength(4);
    // 4 位演示账号 upsert 的 update 各一处
    expect(seedCoreSource.match(/mustChangePassword: false/g)).toHaveLength(4);
    expect(seedCoreSource.match(/avatarUrl: null/g)).toHaveLength(4);
  });

  it("设置页复用白名单单一事实源，不再重复定义 DEMO_SANDBOX_SLUGS", () => {
    const settingsSource = readSource("src/components/settings/workspace-settings-client.tsx");
    expect(settingsSource).toContain('import { isDemoWorkspaceSlug } from "@/lib/demo-accounts"');
    expect(settingsSource).toContain("isDemoWorkspaceSlug(auth.activeWorkspace.slug)");
    expect(settingsSource).not.toContain("DEMO_SANDBOX_SLUGS");
  });
});

describe("resetDemoSandboxes 行为", () => {
  it("先加咨询锁再按外键顺序清空 17 张子表，全部限定演示空间 id", async () => {
    const result = await resetDemoSandboxes();

    expect(state.sequence[0]).toBe('transaction:{"timeout":45000,"maxWait":10000}');
    expect(state.sequence[1]).toBe("lock");
    expect(state.rawCalls).toHaveLength(1);
    expect(state.rawCalls[0].sql).toContain("pg_advisory_xact_lock");
    expect(state.rawCalls[0].values).toEqual(["orbitplan:demo_sandbox_reset"]);

    expect(state.deleteCalls.map((call) => call.model)).toEqual([...state.resettableModels]);
    expect(state.deleteCalls).toHaveLength(17);
    for (const call of state.deleteCalls) {
      expect(call.args).toEqual({ where: { workspaceId: { in: DEMO_WS_IDS } } });
    }

    const transactionEntry = state.sequence.find((entry) => entry.startsWith("transaction:"));
    expect(transactionEntry).toBe('transaction:{"timeout":45000,"maxWait":10000}');
    expect(state.sequence.indexOf(transactionEntry as string)).toBeLessThan(
      state.sequence.indexOf("lock")
    );

    // 访客可能设过财务关账锁，重置必须显式解除
    expect(state.workspaceUpdateCalls).toEqual([
      { where: { id: { in: DEMO_WS_IDS } }, data: { financialClosedThrough: null } },
    ]);
    expect(state.sequence[state.sequence.length - 1]).toBe("update:workspace");

    expect(state.seedSandboxes).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, ...SEED_SUMMARY });
    expect(typeof result.resetAt).toBe("string");
    expect(Number.isNaN(Date.parse(result.resetAt))).toBe(false);
    expect(state.forbiddenDeleteMany).not.toHaveBeenCalled();
  });

  it("演示空间尚未创建时跳过清空与解除关账锁，但仍幂等播种", async () => {
    state.workspaceFindMany.mockResolvedValue([]);

    const result = await resetDemoSandboxes();

    expect(state.deleteCalls).toHaveLength(0);
    expect(state.workspaceUpdateCalls).toHaveLength(0);
    expect(state.rawCalls).toHaveLength(1);
    expect(state.seedSandboxes).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
  });
});

describe("POST /api/v1/workspaces/[workspaceId]/reset-demo", () => {
  function makeRequest(): NextRequest {
    return new NextRequest("http://localhost:3000/api/v1/workspaces/ws-personal/reset-demo", {
      method: "POST",
    });
  }

  function contextFor(workspaceId: string) {
    return { params: Promise.resolve({ workspaceId }) };
  }

  it("未登录直接返回鉴权响应", async () => {
    state.requireApiAuth.mockResolvedValue({
      auth: null,
      response: NextResponse.json({ error: "请先登录" }, { status: 401 }),
    });

    const res = await workspaceResetPost(makeRequest(), contextFor("ws-personal"));

    expect(res.status).toBe(401);
    expect(state.deleteCalls).toHaveLength(0);
    expect(state.seedSandboxes).not.toHaveBeenCalled();
  });

  it("非 OWNER 角色拦截为 403", async () => {
    state.requireApiAuth.mockResolvedValue({ auth: makeAuth({ role: "PMO" }), response: null });

    const res = await workspaceResetPost(makeRequest(), contextFor("ws-personal"));

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ error: "仅演示空间所有者可执行一键重置" });
    expect(state.deleteCalls).toHaveLength(0);
  });

  it("workspaceId 与当前活动空间不一致时拦截为 403", async () => {
    state.requireApiAuth.mockResolvedValue({ auth: makeAuth(), response: null });

    const res = await workspaceResetPost(makeRequest(), contextFor("ws-other"));

    expect(res.status).toBe(403);
    expect(state.deleteCalls).toHaveLength(0);
  });

  it("OWNER 但空间不是演示沙箱时拦截为 403（双保险防误删真实数据）", async () => {
    state.requireApiAuth.mockResolvedValue({
      auth: makeAuth({ workspaceId: "ws-real", slug: "acme-inc" }),
      response: null,
    });
    state.workspaceFindUnique.mockResolvedValue({ slug: "acme-inc" });

    const res = await workspaceResetPost(makeRequest(), contextFor("ws-real"));

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ error: "仅演示沙箱空间支持一键重置" });
    expect(state.deleteCalls).toHaveLength(0);
    expect(state.seedSandboxes).not.toHaveBeenCalled();
  });

  it("防连点限流超限返回 429 并附中文提示", async () => {
    state.requireApiAuth.mockResolvedValue({ auth: makeAuth(), response: null });
    state.rateLimitShared.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 231,
    });

    const res = await workspaceResetPost(makeRequest(), contextFor("ws-personal"));

    expect(res.status).toBe(429);
    await expect(res.json()).resolves.toMatchObject({
      retryAfterSeconds: 231,
      error: expect.stringContaining("重置过于频繁"),
    });
    expect(state.rateLimitShared).toHaveBeenCalledWith(
      "demo_reset:global",
      expect.objectContaining({ limit: 2, windowMs: 300000 })
    );
    expect(state.deleteCalls).toHaveLength(0);
  });

  it("演示空间 OWNER 重置成功返回 200", async () => {
    state.requireApiAuth.mockResolvedValue({ auth: makeAuth(), response: null });

    const res = await workspaceResetPost(makeRequest(), contextFor("ws-personal"));
    const body = (await res.json()) as Record<string, unknown>;

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({ ok: true, trigger: "manual", ...SEED_SUMMARY });
    expect(state.deleteCalls).toHaveLength(17);
    expect(state.seedSandboxes).toHaveBeenCalledTimes(1);
  });
});

describe("GET /api/v1/cron/reset-demo", () => {
  function makeRequest(authorization?: string): NextRequest {
    return new NextRequest("http://localhost:3000/api/v1/cron/reset-demo", {
      method: "GET",
      headers: authorization ? { authorization } : undefined,
    });
  }

  it("未配置 CRON_SECRET 时返回 503 且不执行重置", async () => {
    const previous = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      const res = await cronResetGet(makeRequest("Bearer whatever"));
      expect(res.status).toBe(503);
      await expect(res.json()).resolves.toMatchObject({
        error: "未配置 CRON_SECRET，已拒绝执行定时重置",
      });
      expect(state.deleteCalls).toHaveLength(0);
      expect(state.seedSandboxes).not.toHaveBeenCalled();
    } finally {
      if (previous !== undefined) process.env.CRON_SECRET = previous;
    }
  });

  it("错误令牌返回 401 且不执行重置", async () => {
    const previous = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "cron-secret";
    try {
      const res = await cronResetGet(makeRequest("Bearer wrong-token"));
      expect(res.status).toBe(401);
      await expect(res.json()).resolves.toMatchObject({ error: "定时任务凭证无效" });
      expect(state.deleteCalls).toHaveLength(0);
      expect(state.seedSandboxes).not.toHaveBeenCalled();
    } finally {
      if (previous !== undefined) process.env.CRON_SECRET = previous;
    }
  });

  it("正确令牌触发 resetDemoSandboxes 并返回 200", async () => {
    const previous = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "cron-secret";
    try {
      const res = await cronResetGet(makeRequest("Bearer cron-secret"));
      const body = (await res.json()) as Record<string, unknown>;

      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(body).toMatchObject({ ok: true, trigger: "cron", ...SEED_SUMMARY });
      expect(state.deleteCalls).toHaveLength(17);
      expect(state.seedSandboxes).toHaveBeenCalledTimes(1);
    } finally {
      if (previous !== undefined) process.env.CRON_SECRET = previous;
    }
  });
});
