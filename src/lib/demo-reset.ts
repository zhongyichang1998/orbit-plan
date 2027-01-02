import { timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import { DEMO_WORKSPACE_SLUGS, isDemoWorkspaceSlug } from "@/lib/demo-accounts";
import { seedDemoSandboxes, type DemoSeedSummary } from "@/lib/demo-seed-core";

// 白名单唯一事实源位于 @/lib/demo-accounts（客户端与设置页复用同一份），此处仅做转发。
export { DEMO_WORKSPACE_SLUGS, isDemoWorkspaceSlug };

export const DEMO_USER_EMAILS = [
  "demo@orbitplan.local",
  "pmo@orbitplan.local",
  "pm@orbitplan.local",
  "dev@orbitplan.local",
] as const;

export const DEMO_RESET_ADVISORY_LOCK_KEY = "orbitplan:demo_sandbox_reset";
// 路由 maxDuration = 60s，事务留 15s 给回滚与响应
export const DEMO_RESET_TRANSACTION_OPTIONS = { timeout: 45000, maxWait: 10000 } as const;

export interface DemoResetResult extends DemoSeedSummary {
  ok: true;
  resetAt: string;
}

export type CronSecretCheck =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

/**
 * 校验 Vercel Cron 的 Authorization: Bearer <CRON_SECRET>。
 * 未配置密钥时一律拒绝（503），避免无鉴权的裸跑重置；令牌比较使用定长安全比较。
 */
export function verifyCronSecret(
  authHeader: string | null,
  expectedSecret: string | undefined
): CronSecretCheck {
  const secret = expectedSecret?.trim();
  if (!secret) {
    return { ok: false, status: 503, error: "未配置 CRON_SECRET，已拒绝执行定时重置" };
  }

  const header = authHeader?.trim() ?? "";
  const scheme = "bearer ";
  if (!header.toLowerCase().startsWith(scheme)) {
    return { ok: false, status: 401, error: "定时任务凭证缺失或格式错误" };
  }

  const token = header.slice(scheme.length);
  if (!token) {
    return { ok: false, status: 401, error: "定时任务凭证缺失或格式错误" };
  }
  const tokenBuffer = Buffer.from(token, "utf8");
  const secretBuffer = Buffer.from(secret, "utf8");
  if (tokenBuffer.length !== secretBuffer.length || !timingSafeEqual(tokenBuffer, secretBuffer)) {
    return { ok: false, status: 401, error: "定时任务凭证无效" };
  }

  return { ok: true };
}

/**
 * 严格白名单隔离的演示沙箱重置：按外键顺序清空两个演示空间内的业务子表，
 * 再幂等还原初始演示数据。不删除 Workspace / User / Session，
 * 因此当前登录态保持有效，且不会触碰任何真实注册用户的数据。
 */
export async function resetDemoSandboxes(db: PrismaClient = prisma): Promise<DemoResetResult> {
  return db.$transaction(async (tx) => {
    // 并发防撞：同秒内并发的 cron 与手动重置串行执行，避免唯一约束冲突
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${DEMO_RESET_ADVISORY_LOCK_KEY}))`;

    // 锁定后再读取演示空间，避免锁前快照与并发重置产生竞态
    const demoWorkspaces = await tx.workspace.findMany({
      where: { slug: { in: [...DEMO_WORKSPACE_SLUGS] } },
      select: { id: true },
    });
    const demoWsIds = demoWorkspaces.map((workspace) => workspace.id);
    const scope = { workspaceId: { in: demoWsIds } };

    if (demoWsIds.length > 0) {
      await tx.webhookDelivery.deleteMany({ where: scope });
      await tx.webhookEndpoint.deleteMany({ where: scope });
      await tx.notification.deleteMany({ where: scope });
      await tx.auditLog.deleteMany({ where: scope });
      await tx.timesheet.deleteMany({ where: scope });
      await tx.personalTodo.deleteMany({ where: scope });
      await tx.resourceAllocation.deleteMany({ where: scope });
      await tx.userTimeOff.deleteMany({ where: scope });
      await tx.workspaceHoliday.deleteMany({ where: scope });
      await tx.demandRequest.deleteMany({ where: scope });
      await tx.project.deleteMany({ where: scope });
      await tx.program.deleteMany({ where: scope });
      await tx.portfolio.deleteMany({ where: scope });
      await tx.resourceProfile.deleteMany({ where: scope });
      await tx.jobRole.deleteMany({ where: scope });
      await tx.department.deleteMany({ where: scope });
      await tx.workspaceMember.deleteMany({ where: scope });
      // 访客可能把演示空间设成财务关账锁，重置时一并解除，避免演示沙箱被永久锁死
      await tx.workspace.updateMany({
        where: { id: { in: demoWsIds } },
        data: { financialClosedThrough: null },
      });
    }

    const summary = await seedDemoSandboxes(tx);
    return { ok: true as const, resetAt: new Date().toISOString(), ...summary };
  }, DEMO_RESET_TRANSACTION_OPTIONS);
}
