import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AuthContextDTO } from "@/types/domain";
import type { AiWbsDraftNode } from "@/lib/ai/types";

const requireApiAuthMock = vi.fn();
const canMutateProjectTasksMock = vi.fn();
const emitGovernanceEventMock = vi.fn();
const recalculateProjectRollupsMock = vi.fn();
const checkRateLimitSharedMock = vi.fn();

const projectFindFirstMock = vi.fn();
const wbsTaskFindFirstMock = vi.fn();
const wbsTaskFindManyMock = vi.fn();
const txCountMock = vi.fn();
const txFindFirstMock = vi.fn();
const txCreateMock = vi.fn();
const txFindManyMock = vi.fn();

const txMock = {
  wbsTask: {
    count: (...args: unknown[]) => txCountMock(...args),
    findFirst: (...args: unknown[]) => txFindFirstMock(...args),
    create: (...args: unknown[]) => txCreateMock(...args),
    findMany: (...args: unknown[]) => txFindManyMock(...args),
  },
};

vi.mock("@/lib/auth", () => ({
  requireApiAuth: (...args: unknown[]) => requireApiAuthMock(...args),
}));

vi.mock("@/lib/project-access", () => ({
  canMutateProjectTasks: (...args: unknown[]) => canMutateProjectTasksMock(...args),
}));

vi.mock("@/lib/governance", () => ({
  emitGovernanceEvent: (...args: unknown[]) => emitGovernanceEventMock(...args),
  getRequestAuditMeta: () => ({ ipAddress: "127.0.0.1", userAgent: "vitest" }),
}));

vi.mock("@/lib/wbs-rollup", () => ({
  recalculateProjectRollups: (...args: unknown[]) => recalculateProjectRollupsMock(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimitShared: (...args: unknown[]) => checkRateLimitSharedMock(...args),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    project: { findFirst: (...args: unknown[]) => projectFindFirstMock(...args) },
    wbsTask: {
      findFirst: (...args: unknown[]) => wbsTaskFindFirstMock(...args),
      findMany: (...args: unknown[]) => wbsTaskFindManyMock(...args),
    },
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  },
}));

import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  extractJsonText,
  getAiRuntimeConfig,
  requestAiJson,
} from "@/lib/ai/client";
import {
  buildRuleBasedAiWbs,
  extractGoalTopics,
  type AiWbsRuleInput,
} from "@/lib/ai/wbs-rules";
import {
  aiWbsDraftInputSchema,
  convertAiDraftToImportNodes,
  sanitizeAiWbsTree,
  summarizeAiWbsDraft,
  validateCustomWbsNodesStrict,
} from "@/lib/ai/wbs-generator";
import { POST as aiWbsDraftRoute } from "@/app/api/v1/projects/[projectId]/ai/wbs-draft/route";
import { POST as applyTemplateRoute } from "@/app/api/v1/projects/[projectId]/tasks/apply-template/route";

const BASE_ANCHOR = new Date("2027-01-04T00:00:00.000Z");

function makeAuth(): AuthContextDTO {
  return {
    user: {
      id: "u-pm",
      email: "pm@orbitplan.local",
      name: "项目经理",
      avatarUrl: null,
      locale: "zh-CN",
      mustChangePassword: false,
    },
    sessionId: "s-1",
    activeWorkspace: {
      id: "ws-1",
      name: "星轨科技",
      slug: "orbit",
      type: "ENTERPRISE",
      description: null,
      enforceDemandIntake: true,
      financialClosedThrough: null,
      role: "PROJECT_MANAGER",
      memberCount: 5,
      projectCount: 2,
    },
    role: "PROJECT_MANAGER",
    permissions: {
      canManageWorkspace: false,
      canManagePortfolio: false,
      canCreateProject: true,
      canEditTask: true,
      canApproveTimesheet: true,
    },
    workspaces: [],
  };
}

const targetProject = {
  id: "proj-1",
  code: "PRJ-1",
  name: "企业官网改版",
  description: "官网改版与多语言上线",
  startDate: new Date("2027-01-04T00:00:00.000Z"),
  endDate: new Date("2027-03-31T00:00:00.000Z"),
};

function postReq(path: string, body: Record<string, unknown>) {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function draftNode(overrides: Partial<AiWbsDraftNode> & { title: string }): AiWbsDraftNode {
  return {
    description: null,
    type: "TASK",
    priority: "MEDIUM",
    estimatedHours: 8,
    startDate: "2027-01-05",
    endDate: "2027-01-06",
    children: [],
    ...overrides,
  };
}

function flatten(nodes: AiWbsDraftNode[]): AiWbsDraftNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

describe("AI 运行期配置与 JSON 抽取", () => {
  it("未配置 ORBIT_AI_API_KEY 时标记 unconfigured 并使用默认 DeepSeek 兼容地址", () => {
    const config = getAiRuntimeConfig({} as unknown as NodeJS.ProcessEnv);
    expect(config.configured).toBe(false);
    expect(config.apiKey).toBeNull();
    expect(config.baseUrl).toBe(DEFAULT_AI_BASE_URL);
    expect(DEFAULT_AI_BASE_URL).toBe("https://api.deepseek.com/v1");
    expect(config.model).toBe(DEFAULT_AI_MODEL);
    expect(DEFAULT_AI_MODEL).toBe("deepseek-chat");
  });

  it("非法 baseUrl（ftp/非 http 协议）不抛异常，直接降级为未配置", () => {
    const config = getAiRuntimeConfig({
      ORBIT_AI_API_KEY: "sk-test",
      ORBIT_AI_BASE_URL: "ftp://example.com/v1",
    } as unknown as NodeJS.ProcessEnv);
    expect(config.configured).toBe(false);
    expect(config.invalidUrl).toBe(true);
    expect(config.apiKey).toBeNull();
  });

  it("合法自定义 baseUrl 会去除末尾斜杠并允许本地调试地址", () => {
    const remote = getAiRuntimeConfig({
      ORBIT_AI_API_KEY: "sk-test",
      ORBIT_AI_BASE_URL: "https://ai.example.com/v1/",
      ORBIT_AI_MODEL: " custom-model ",
    } as unknown as NodeJS.ProcessEnv);
    expect(remote.configured).toBe(true);
    expect(remote.baseUrl).toBe("https://ai.example.com/v1");
    expect(remote.model).toBe("custom-model");

    const local = getAiRuntimeConfig({
      ORBIT_AI_API_KEY: "sk-test",
      ORBIT_AI_BASE_URL: "http://127.0.0.1:11434/v1",
    } as unknown as NodeJS.ProcessEnv);
    expect(local.configured).toBe(true);
  });

  it("extractJsonText 剥离 ```json 围栏与前后解释文字", () => {
    expect(extractJsonText('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(extractJsonText('好的，结果如下：\n{"a":1,"b":[2]}\n以上。')).toBe('{"a":1,"b":[2]}');
    expect(extractJsonText('  {"a":1}  ')).toBe('{"a":1}');
  });
});

describe("requestAiJson 双引擎调用", () => {
  const schema = z.object({ answer: z.string().min(1) });

  it("未配置 Key 时零网络调用直接返回 unconfigured", async () => {
    const fetchImpl = vi.fn();
    const result = await requestAiJson({
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      env: {} as NodeJS.ProcessEnv,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("unconfigured");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("合法响应经 schema 校验后返回 engine: llm 与模型名", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: '```json\n{"answer":"ok"}\n```' } }] }),
        { status: 200 }
      )
    );
    const result = await requestAiJson({
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      env: { ORBIT_AI_API_KEY: "sk-test" } as unknown as NodeJS.ProcessEnv,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.engine).toBe("llm");
      expect(result.model).toBe(DEFAULT_AI_MODEL);
      expect(result.data.answer).toBe("ok");
    }
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_AI_BASE_URL}/chat/completions`);
    expect(String((init.headers as Record<string, string>).Authorization)).toBe("Bearer sk-test");
  });

  it("HTTP 500 / schema 不匹配 / 超时分别返回 http_error、schema_mismatch、timeout", async () => {
    const httpError = await requestAiJson({
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      fetchImpl: (async () => new Response("boom", { status: 500 })) as unknown as typeof fetch,
      env: { ORBIT_AI_API_KEY: "sk-test" } as unknown as NodeJS.ProcessEnv,
    });
    expect(httpError.ok).toBe(false);
    if (!httpError.ok) {
      expect(httpError.reason).toBe("http_error");
      expect(httpError.status).toBe(500);
    }

    const mismatch = await requestAiJson({
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: '{"answer":1}' } }] }), {
          status: 200,
        })) as unknown as typeof fetch,
      env: { ORBIT_AI_API_KEY: "sk-test" } as unknown as NodeJS.ProcessEnv,
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.reason).toBe("schema_mismatch");

    const aborted = Object.assign(new Error("aborted"), { name: "AbortError" });
    const timeout = await requestAiJson({
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      fetchImpl: (async () => {
        throw aborted;
      }) as unknown as typeof fetch,
      env: { ORBIT_AI_API_KEY: "sk-test" } as unknown as NodeJS.ProcessEnv,
    });
    expect(timeout.ok).toBe(false);
    if (!timeout.ok) expect(timeout.reason).toBe("timeout");
  });
});

describe("sanitizeAiWbsTree 树清洗", () => {
  it("里程碑强制剥离子节点、零工时且起止同日", () => {
    const nodes = sanitizeAiWbsTree(
      [
        {
          title: "上线里程碑",
          type: "MILESTONE",
          estimatedHours: 40,
          startDate: "2027-01-10",
          endDate: "2027-01-20",
          children: [{ title: "不该存在的子节点", type: "TASK", estimatedHours: 8 }],
        },
      ],
      BASE_ANCHOR
    );
    expect(nodes).toHaveLength(1);
    expect(nodes[0].type).toBe("MILESTONE");
    expect(nodes[0].children).toHaveLength(0);
    expect(nodes[0].estimatedHours).toBe(0);
    expect(nodes[0].startDate).toBe("2027-01-10");
    expect(nodes[0].endDate).toBe("2027-01-10");
  });

  it("非里程碑叶子缺失或 0 工时被补正为正工时，避免触发缺估算治理红线", () => {
    const nodes = sanitizeAiWbsTree(
      [
        { title: "无工时任务", type: "TASK", estimatedHours: 0 },
        { title: "缺工时字段", type: "TASK" },
        { title: "负工时任务", type: "TASK", estimatedHours: -5 },
      ],
      BASE_ANCHOR
    );
    expect(nodes).toHaveLength(3);
    for (const node of nodes) {
      expect(node.type).toBe("TASK");
      expect(node.estimatedHours).toBeGreaterThan(0);
    }
  });

  it("深度超过 3 层与总节点超过 60 个被安全截断", () => {
    const deep = {
      title: "L1",
      type: "PHASE",
      children: [
        {
          title: "L2",
          type: "PHASE",
          children: [
            { title: "L3", type: "PHASE", children: [{ title: "L4", type: "TASK", estimatedHours: 8 }] },
          ],
        },
      ],
    };
    const deepNodes = sanitizeAiWbsTree([deep], BASE_ANCHOR);
    expect(flatten(deepNodes).map((n) => n.title)).toEqual(["L1", "L2", "L3"]);

    const wide = Array.from({ length: 80 }, (_, i) => ({
      title: `任务 ${i + 1}`,
      type: "TASK",
      estimatedHours: 8,
    }));
    const wideNodes = sanitizeAiWbsTree(wide, BASE_ANCHOR);
    expect(wideNodes).toHaveLength(60);
  });

  it("父节点工时与日期包络自底向上聚合，父节点转为 PHASE", () => {
    const nodes = sanitizeAiWbsTree(
      [
        {
          title: "阶段",
          type: "TASK",
          startDate: "2027-02-01",
          endDate: "2027-02-02",
          children: [
            { title: "任务 A", type: "TASK", estimatedHours: 10, startDate: "2027-01-20", endDate: "2027-01-21" },
            { title: "任务 B", type: "TASK", estimatedHours: 14, startDate: "2027-01-25", endDate: "2027-01-28" },
          ],
        },
      ],
      BASE_ANCHOR
    );
    expect(nodes[0].type).toBe("PHASE");
    expect(nodes[0].estimatedHours).toBe(24);
    expect(nodes[0].startDate).toBe("2027-01-20");
    expect(nodes[0].endDate).toBe("2027-01-28");
  });
});

describe("buildRuleBasedAiWbs 规则降级引擎", () => {
  const styles = ["STANDARD_5_PHASE", "AGILE", "WATERFALL", "LAUNCH_CAMPAIGN"] as const;

  it.each(styles)("%s 风格生成 ≥10 节点、含里程碑且日期纯 UTC 有序", (style) => {
    const input: AiWbsRuleInput = {
      goal: "企业官网改版上线，含多语言与CMS迁移",
      style,
      baseStartDate: BASE_ANCHOR,
      durationWeeks: 8,
      teamSize: 5,
    };
    const result = buildRuleBasedAiWbs(input);
    const nodes = sanitizeAiWbsTree(result.rawNodes, BASE_ANCHOR);
    const all = flatten(nodes);

    expect(all.length).toBeGreaterThanOrEqual(10);
    expect(all.some((node) => node.type === "MILESTONE")).toBe(true);
    expect(all.some((node) => node.type === "PHASE")).toBe(true);

    for (const node of all) {
      expect(node.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(node.endDate >= node.startDate).toBe(true);
      if (node.type === "MILESTONE") {
        expect(node.estimatedHours).toBe(0);
        expect(node.endDate).toBe(node.startDate);
      }
      if (node.type === "TASK") expect(node.estimatedHours).toBeGreaterThanOrEqual(1);
    }

    const topics = extractGoalTopics(input.goal);
    expect(topics.length).toBeGreaterThan(0);
    expect(all.some((node) => node.title.includes(topics[0]))).toBe(true);
  });

  it("周期与团队规模影响叶子工时估算且不低于 4 小时", () => {
    const topics = extractGoalTopics("官网改版上线");
    expect(topics.length).toBeGreaterThan(0);
    const small = buildRuleBasedAiWbs({
      goal: "官网改版上线",
      style: "STANDARD_5_PHASE",
      baseStartDate: BASE_ANCHOR,
      durationWeeks: 2,
      teamSize: 1,
    });
    const leafHours = flatten(sanitizeAiWbsTree(small.rawNodes, BASE_ANCHOR)).filter(
      (node) => node.type === "TASK"
    );
    expect(leafHours.length).toBeGreaterThan(0);
    for (const node of leafHours) expect(node.estimatedHours).toBeGreaterThanOrEqual(4);
    expect(summarizeAiWbsDraft(sanitizeAiWbsTree(small.rawNodes, BASE_ANCHOR)).spanDays).toBeLessThanOrEqual(14);
  });
});

describe("validateCustomWbsNodesStrict 严格校验", () => {
  it("合法树通过并可直接转换为导入节点", () => {
    const result = validateCustomWbsNodesStrict([
      draftNode({
        title: "阶段一",
        type: "PHASE",
        children: [draftNode({ title: "任务一" }), draftNode({ title: "里程碑一", type: "MILESTONE", estimatedHours: 0, endDate: "2027-01-05" })],
      }),
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const imported = convertAiDraftToImportNodes(result.nodes);
      expect(imported[0].startDate).toBeInstanceOf(Date);
      expect(imported[0].startDate?.toISOString()).toBe("2027-01-05T00:00:00.000Z");
      expect(imported[0].children[1].estimatedHours).toBe(0);
    }
  });

  it("里程碑带子节点、超 60 节点、深超 3 层、结束早于开始均返回明确中文错误", () => {
    const milestoneWithChild = validateCustomWbsNodesStrict([
      draftNode({ title: "里程碑", type: "MILESTONE", estimatedHours: 0, children: [draftNode({ title: "子任务" })] }),
    ]);
    expect(milestoneWithChild).toEqual({ ok: false, error: "里程碑节点不能包含子节点" });

    const tooMany = validateCustomWbsNodesStrict(
      Array.from({ length: 61 }, (_, i) => draftNode({ title: `任务 ${i + 1}` }))
    );
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.error).toContain("最多支持 60 个节点");

    const tooDeep = validateCustomWbsNodesStrict([
      draftNode({
        title: "L1",
        type: "PHASE",
        children: [
          draftNode({
            title: "L2",
            type: "PHASE",
            children: [draftNode({ title: "L3", type: "PHASE", children: [draftNode({ title: "L4" })] })],
          }),
        ],
      }),
    ]);
    expect(tooDeep.ok).toBe(false);
    if (!tooDeep.ok) expect(tooDeep.error).toContain("最多支持 3 层结构");

    const reversed = validateCustomWbsNodesStrict([
      draftNode({ title: "日期倒挂", startDate: "2027-02-10", endDate: "2027-02-01" }),
    ]);
    expect(reversed.ok).toBe(false);
    if (!reversed.ok) expect(reversed.error).toBe("节点结束日期不能早于开始日期");
  });
});

describe("POST /api/v1/projects/[projectId]/ai/wbs-draft", () => {
  beforeAll(() => {
    delete process.env.ORBIT_AI_API_KEY;
    delete process.env.ORBIT_AI_BASE_URL;
    delete process.env.ORBIT_AI_MODEL;
  });

  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    canMutateProjectTasksMock.mockResolvedValue({ ok: true, isProjectManager: true, ownerId: "u-pm" });
    checkRateLimitSharedMock.mockResolvedValue({ allowed: true, remaining: 9, retryAfterSeconds: 0 });
    projectFindFirstMock.mockResolvedValue(targetProject);
    wbsTaskFindManyMock.mockResolvedValue([{ title: "既有阶段" }]);
  });

  it("未登录返回 401", async () => {
    requireApiAuthMock.mockResolvedValue({
      auth: null,
      response: Response.json({ error: "未登录" }, { status: 401 }),
    });
    const res = await aiWbsDraftRoute(
      postReq("/api/v1/projects/proj-1/ai/wbs-draft", { goal: "官网改版上线" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(401);
  });

  it("无写权限返回 403，跨空间返回 404", async () => {
    canMutateProjectTasksMock.mockResolvedValue({ ok: false, error: "当前只读角色无权修改项目任务", status: 403 });
    const forbidden = await aiWbsDraftRoute(
      postReq("/api/v1/projects/proj-1/ai/wbs-draft", { goal: "官网改版上线" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(forbidden.status).toBe(403);

    canMutateProjectTasksMock.mockResolvedValue({ ok: true, isProjectManager: true, ownerId: "u-pm" });
    projectFindFirstMock.mockResolvedValue(null);
    const notFound = await aiWbsDraftRoute(
      postReq("/api/v1/projects/other/ai/wbs-draft", { goal: "官网改版上线" }),
      { params: Promise.resolve({ projectId: "other" }) }
    );
    expect(notFound.status).toBe(404);
  });

  it("共享限流触发返回 429 并附 Retry-After", async () => {
    checkRateLimitSharedMock.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 120 });
    const res = await aiWbsDraftRoute(
      postReq("/api/v1/projects/proj-1/ai/wbs-draft", { goal: "官网改版上线" }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("120");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(checkRateLimitSharedMock).toHaveBeenCalledWith("ai:wbs:u-pm", { limit: 10, windowMs: 300000 });
  });

  it("未配置密钥时自动降级为内置规则引擎返回 200，且不落库", async () => {
    const res = await aiWbsDraftRoute(
      postReq("/api/v1/projects/proj-1/ai/wbs-draft", {
        goal: "企业官网改版上线",
        style: "STANDARD_5_PHASE",
        baseStartDate: "2027-02-01T00:00:00.000Z",
        durationWeeks: 6,
        teamSize: 4,
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const payload = await res.json();
    expect(payload.ok).toBe(true);
    expect(payload.engine).toBe("rules");
    expect(payload.model).toBeNull();
    expect(payload.fallbackReason).toContain("未配置模型密钥");
    expect(payload.baseStartDate).toBe("2027-02-01");
    expect(payload.nodes.length).toBeGreaterThan(0);
    expect(payload.stats.totalNodes).toBeGreaterThanOrEqual(10);
    expect(wbsTaskFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: "proj-1", parentId: null }, take: 20 })
    );
  });
});

describe("POST /api/v1/projects/[projectId]/tasks/apply-template (mode: custom)", () => {
  beforeEach(() => {
    requireApiAuthMock.mockResolvedValue({ auth: makeAuth(), response: null });
    canMutateProjectTasksMock.mockResolvedValue({ ok: true, isProjectManager: true, ownerId: "u-pm" });
    recalculateProjectRollupsMock.mockResolvedValue(42);
    projectFindFirstMock.mockResolvedValue(targetProject);
    txCountMock.mockResolvedValue(0);
    txFindManyMock.mockResolvedValue([]);
    let seq = 0;
    txCreateMock.mockImplementation(async (args: { data: { wbsCode: string } }) => {
      seq += 1;
      return { id: `new-${seq}`, wbsCode: args.data.wbsCode };
    });
  });

  const customTree = [
    draftNode({
      title: "AI 阶段",
      type: "PHASE",
      children: [
        draftNode({ title: "AI 任务一" }),
        draftNode({ title: "AI 里程碑", type: "MILESTONE", estimatedHours: 0, endDate: "2027-01-05" }),
      ],
    }),
  ];

  it("挂载到里程碑父节点返回 400", async () => {
    wbsTaskFindFirstMock.mockResolvedValue({ id: "m-1", type: "MILESTONE" });
    const res = await applyTemplateRoute(
      postReq("/api/v1/projects/proj-1/tasks/apply-template", {
        mode: "custom",
        customNodes: customTree,
        appendMode: "child",
        parentId: "m-1",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("里程碑节点不能包含子节点");
    expect(txCreateMock).not.toHaveBeenCalled();
  });

  it("节点内里程碑带子节点返回 400", async () => {
    const res = await applyTemplateRoute(
      postReq("/api/v1/projects/proj-1/tasks/apply-template", {
        mode: "custom",
        customNodes: [
          draftNode({
            title: "坏里程碑",
            type: "MILESTONE",
            estimatedHours: 0,
            children: [draftNode({ title: "非法子任务" })],
          }),
        ],
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("里程碑节点不能包含子节点");
    expect(txCreateMock).not.toHaveBeenCalled();
  });

  it("合法 customNodes 复用导入事务与回滚重算返回 201", async () => {
    const res = await applyTemplateRoute(
      postReq("/api/v1/projects/proj-1/tasks/apply-template", {
        mode: "custom",
        customNodes: customTree,
        customSource: "ai_llm",
      }),
      { params: Promise.resolve({ projectId: "proj-1" }) }
    );
    expect(res.status).toBe(201);
    const payload = await res.json();
    expect(payload.mode).toBe("custom");
    expect(payload.customSource).toBe("ai_llm");
    expect(payload.createdCount).toBe(3);
    expect(txCreateMock).toHaveBeenCalledTimes(3);
    expect(recalculateProjectRollupsMock).toHaveBeenCalledWith(txMock, "proj-1");

    const created = txCreateMock.mock.calls.map((call) => (call[0] as { data: Record<string, unknown> }).data);
    for (const data of created) {
      expect(data.status).toBe("TODO");
      expect(data.progress).toBe(0);
      expect(data.assigneeId).toBeNull();
    }
    const milestone = created.find((data) => data.type === "MILESTONE");
    expect(milestone?.estimatedHours).toBe(0);
    expect((milestone?.startDate as Date).toISOString()).toBe((milestone?.endDate as Date).toISOString());

    const event = emitGovernanceEventMock.mock.calls.at(-1)?.[0];
    expect(event.audit).toMatchObject({
      action: "TASK_IMPORTED",
      metadata: expect.objectContaining({ mode: "custom", customSource: "ai_llm", createdCount: 3 }),
    });
    expect(event.audit.summary).toContain("AI 模型增强");
    expect(event.webhook).toMatchObject({ event: "wbs.imported", data: { source: "custom", importedCount: 3 } });
  });
});

describe("工时上限口径对齐（复审修复回归）", () => {
  it("规则引擎极限参数产出的草案 100% 通过严格写入校验，叶子工时不超过 2000", () => {
    for (const [durationWeeks, teamSize] of [[26, 20], [52, 50]] as const) {
      const result = buildRuleBasedAiWbs({
        goal: "企业官网改版上线",
        style: "STANDARD_5_PHASE",
        baseStartDate: BASE_ANCHOR,
        durationWeeks,
        teamSize,
      });
      const nodes = sanitizeAiWbsTree(result.rawNodes, BASE_ANCHOR);
      const validated = validateCustomWbsNodesStrict(nodes);
      expect(validated.ok).toBe(true);
      for (const node of flatten(nodes)) {
        if (node.type === "TASK") expect(node.estimatedHours).toBeLessThanOrEqual(2000);
      }
    }
  });

  it("多叶子之和超过 2000h 的阶段节点可通过校验，单叶子 2500h 仍被严格拒绝", () => {
    const nodes = sanitizeAiWbsTree(
      [
        {
          title: "重型阶段",
          type: "PHASE",
          children: [1000, 1000, 1000].map((hours, index) => ({
            title: `重型任务${index + 1}`,
            type: "TASK",
            estimatedHours: hours,
          })),
        },
      ],
      BASE_ANCHOR
    );
    expect(nodes[0].estimatedHours).toBe(3000);
    expect(validateCustomWbsNodesStrict(nodes).ok).toBe(true);

    const rejected = validateCustomWbsNodesStrict([
      draftNode({ title: "超限叶子", estimatedHours: 2500 }),
    ]);
    expect(rejected).toEqual({ ok: false, error: "叶子任务估算工时最多 2000 小时" });
  });

  it("里程碑带大量假子节点时不抢占其余兄弟节点的 60 节点配额", () => {
    const fakeChildren = Array.from({ length: 50 }, (_, i) => ({
      title: `假子节点${i + 1}`,
      type: "TASK",
      estimatedHours: 8,
    }));
    const siblings = Array.from({ length: 59 }, (_, i) => ({
      title: `任务 ${i + 1}`,
      type: "TASK",
      estimatedHours: 8,
    }));
    const nodes = sanitizeAiWbsTree(
      [{ title: "混合里程碑", type: "MILESTONE", children: fakeChildren }, ...siblings],
      BASE_ANCHOR
    );
    expect(nodes).toHaveLength(60);
    expect(nodes[0].type).toBe("MILESTONE");
    expect(nodes[0].children).toHaveLength(0);
    expect(nodes.at(-1)?.title).toBe("任务 59");
  });

  it("越界参数返回中文校验文案而非英文 Zod 默认提示", () => {
    const tooShort = aiWbsDraftInputSchema.safeParse({ goal: "官网改版上线", durationWeeks: 0 });
    expect(tooShort.success).toBe(false);
    if (!tooShort.success) expect(tooShort.error.issues[0]?.message).toBe("周期最少 1 周");

    const tooLarge = aiWbsDraftInputSchema.safeParse({ goal: "官网改版上线", teamSize: 99 });
    expect(tooLarge.success).toBe(false);
    if (!tooLarge.success) expect(tooLarge.error.issues[0]?.message).toBe("团队人数最多 50 人");

    const notInteger = aiWbsDraftInputSchema.safeParse({ goal: "官网改版上线", teamSize: 3.5 });
    expect(notInteger.success).toBe(false);
    if (!notInteger.success) expect(notInteger.error.issues[0]?.message).toBe("团队人数必须为整数");
  });
});
