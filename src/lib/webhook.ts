import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { WebhookEventDef } from "@/types/domain";

export const WEBHOOK_EVENT_CATALOG: WebhookEventDef[] = [
  { event: "*", label: "全部事件", description: "订阅工作空间内所有治理与业务事件" },
  { event: "project.created", label: "项目创建", description: "新建项目（含模板初始化）时触发" },
  { event: "project.updated", label: "项目变更", description: "项目状态、健康度或排期更新时触发" },
  { event: "project.deleted", label: "项目删除", description: "项目被永久删除时触发" },
  { event: "wbs.imported", label: "WBS 批量导入", description: "通过 CSV 批量导入任务后触发" },
  { event: "task.completed", label: "任务完成", description: "WBS 任务流转为已完成时触发" },
  { event: "raid.critical", label: "高优 RAID 预警", description: "新增高/严重等级风险或问题时触发" },
  { event: "report.published", label: "周报发布", description: "项目健康度周报发布后触发" },
  { event: "timesheet.submitted", label: "工时提交", description: "成员提交自然周工时单等待审批时触发" },
  { event: "timesheet.reviewed", label: "工时审批", description: "工时单被批准或驳回时触发" },
  { event: "demand.reviewed", label: "需求评审", description: "需求状态流转（提交/评审/批准/驳回）时触发" },
  { event: "demand.converted", label: "需求立项", description: "需求一键转化为正式项目后触发" },
  { event: "member.changed", label: "成员与权限变更", description: "工作空间成员新增、角色变更或移除时触发" },
];

export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("hex")}`;
}

export function maskWebhookSecret(secret: string): string {
  if (!secret) return "••••••••";
  const tail = secret.slice(-4);
  const prefix = secret.startsWith("whsec_") ? "whsec_" : "";
  return `${prefix}••••••••${tail}`;
}

export function signWebhookPayload(
  payload: string,
  secret: string,
  timestamp: string
): string {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(
  payload: string,
  secret: string,
  timestamp: string,
  signature: string
): boolean {
  if (!signature || !secret || !timestamp) return false;
  const expected = signWebhookPayload(payload, secret, timestamp);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(signature, "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function matchesWebhookEvent(subscribedEvents: string[], event: string): boolean {
  if (subscribedEvents.length === 0) return false;
  return subscribedEvents.some((pattern) => {
    if (pattern === "*") return true;
    if (pattern === event) return true;
    if (pattern.endsWith(".*")) {
      const prefix = pattern.slice(0, -1);
      return event.startsWith(prefix);
    }
    return false;
  });
}

function isPrivateIpv4(host: string): boolean {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const octets = match.slice(1).map((n) => Number.parseInt(n, 10));
  if (octets.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function isPrivateIpv6(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "::1" || host === "::" || host === "0:0:0:0:0:0:0:1") return true;
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return true;
  if (host.startsWith("::ffff:")) {
    const mapped = host.slice(7);
    if (isPrivateIpv4(mapped)) return true;
    // Also reject hex-mapped IPv4 like ::ffff:7f00:1
    if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/i.test(mapped)) return true;
  }
  return false;
}

export function validateWebhookUrl(
  rawUrl: string,
  options?: { allowLocal?: boolean }
): { ok: true; url: string } | { ok: false; error: string } {
  const allowLocal = options?.allowLocal ?? false;
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "请输入 Webhook 回调地址" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Webhook 地址格式无效" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Webhook 地址不允许包含内嵌账号或密码" };
  }

  if (parsed.protocol !== "https:" && !(allowLocal && parsed.protocol === "http:")) {
    return { ok: false, error: "生产环境仅允许使用 HTTPS 协议的回调地址" };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!allowLocal) {
    if (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal")
    ) {
      return { ok: false, error: "出于安全限制，不允许指向本地或内网域名" };
    }

    if (isPrivateIpv4(hostname) || isPrivateIpv6(hostname)) {
      return { ok: false, error: "出于安全限制，不允许指向私有 IP、回环或链路本地地址" };
    }
  }

  return { ok: true, url: parsed.toString() };
}
