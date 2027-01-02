/**
 * OpenAI 兼容双引擎 AI 客户端（v1.4-3a）。
 * 默认对接 DeepSeek 兼容地址；零新增依赖（Node 原生 fetch + 现有 zod）。
 * 红线：严禁打印、返回或向客户端暴露 apiKey / Authorization 头 / 用户原始业务内容。
 */
import type { z } from "zod";

export const DEFAULT_AI_BASE_URL = "https://api.deepseek.com/v1";
export const DEFAULT_AI_MODEL = "deepseek-chat";
export const DEFAULT_AI_TIMEOUT_MS = 25000;

export interface AiRuntimeConfig {
  /** 是否可用于真实网络调用（有 Key 且 baseUrl 合法）。 */
  configured: boolean;
  baseUrl: string;
  model: string;
  /** 仅服务端内存中使用，禁止序列化到任何响应或日志。 */
  apiKey: string | null;
  invalidUrl: boolean;
}

const ALLOWED_BASE_URL = /^(https:\/\/[^\s]+|http:\/\/localhost(:\d+)?(\/[^\s]*)?|http:\/\/127\.0\.0\.1(:\d+)?(\/[^\s]*)?)$/;

function trimEnv(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/** 解析运行期配置（纯函数，便于单测注入 env，不读全局单例）。 */
export function getAiRuntimeConfig(env: NodeJS.ProcessEnv = process.env): AiRuntimeConfig {
  const apiKey = trimEnv(env.ORBIT_AI_API_KEY);
  const rawBaseUrl = trimEnv(env.ORBIT_AI_BASE_URL);
  const rawModel = trimEnv(env.ORBIT_AI_MODEL);
  const baseUrl = (rawBaseUrl || DEFAULT_AI_BASE_URL).replace(/\/+$/, "");
  const model = rawModel || DEFAULT_AI_MODEL;
  const invalidUrl = !ALLOWED_BASE_URL.test(baseUrl);
  if (!apiKey || invalidUrl) {
    return { configured: false, baseUrl, model, apiKey: null, invalidUrl };
  }
  return { configured: true, baseUrl, model, apiKey, invalidUrl: false };
}

/** 剥离 ```json 围栏与前后解释文字，取最外层 JSON 对象子串。 */
export function extractJsonText(raw: string): string {
  let text = typeof raw === "string" ? raw.trim() : "";
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced && fenced[1].trim()) text = fenced[1].trim();
  if (text.startsWith("{") && text.endsWith("}")) return text;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  return text;
}

export type AiRequestFailureReason =
  | "unconfigured"
  | "invalid_url"
  | "http_error"
  | "timeout"
  | "network_error"
  | "invalid_json"
  | "schema_mismatch";

export type AiRequestResult<T> =
  | { ok: true; engine: "llm"; model: string; data: T }
  | { ok: false; reason: AiRequestFailureReason; status: number | null };

export interface AiJsonRequestParams<T> {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}

interface ChatCompletionPayload {
  choices?: Array<{ message?: { content?: unknown } }>;
}

/**
 * 发起一次 JSON 模式补全请求并做 schema 校验。
 * 所有失败分支都返回结构化 reason（不抛未捕获异常），调用方据此平滑降级。
 */
export async function requestAiJson<T>(
  params: AiJsonRequestParams<T>
): Promise<AiRequestResult<T>> {
  const config = getAiRuntimeConfig(params.env);
  if (!config.configured) {
    return { ok: false, reason: config.invalidUrl ? "invalid_url" : "unconfigured", status: null };
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: params.temperature ?? 0.2,
        max_tokens: params.maxTokens ?? 4000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: params.systemPrompt },
          { role: "user", content: params.userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(params.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    if (name === "AbortError" || name === "TimeoutError") {
      console.error("[ai/client] timeout");
      return { ok: false, reason: "timeout", status: null };
    }
    console.error("[ai/client] network_error", name);
    return { ok: false, reason: "network_error", status: null };
  }

  if (!res.ok) {
    console.error("[ai/client] http_error", res.status);
    return { ok: false, reason: "http_error", status: res.status };
  }

  let payload: ChatCompletionPayload;
  try {
    payload = (await res.json()) as ChatCompletionPayload;
  } catch {
    console.error("[ai/client] invalid_json");
    return { ok: false, reason: "invalid_json", status: null };
  }

  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    console.error("[ai/client] empty_content");
    return { ok: false, reason: "invalid_json", status: null };
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(extractJsonText(content));
  } catch {
    console.error("[ai/client] invalid_json");
    return { ok: false, reason: "invalid_json", status: null };
  }

  const validated = params.schema.safeParse(decoded);
  if (!validated.success) {
    console.error("[ai/client] schema_mismatch", validated.error.issues.length);
    return { ok: false, reason: "schema_mismatch", status: null };
  }

  return { ok: true, engine: "llm", model: config.model, data: validated.data };
}
