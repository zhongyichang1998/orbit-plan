import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireApiAuth } from "@/lib/auth";
import {
  serializeDepartment,
  serializeJobRole,
  serializeResourceProfile,
} from "@/lib/serializers";
import {
  redactJobRoleRates,
  redactProfileRates,
  shouldRedactResourceRates,
} from "@/lib/resource-redaction";

export const dynamic = "force-dynamic";

const upsertProfileSchema = z.object({
  userId: z.string().min(1, "缺少用户 ID"),
  departmentId: z.string().nullable().optional(),
  jobRoleId: z.string().nullable().optional(),
  title: z.string().trim().max(80).nullable().optional(),
  weeklyCapacityHours: z.coerce.number().min(1, "周产能需在 1~100 小时之间").max(100),
  hourlyRateOverride: z.union([z.coerce.number().min(0).max(100000), z.null()]).optional(),
  skills: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
  active: z.boolean().optional(),
});

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const redactRates = shouldRedactResourceRates(auth);

  const [members, rawProfiles, departments, jobRoles] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: { select: { id: true, name: true, email: true, avatarUrl: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.resourceProfile.findMany({
      where: { workspaceId },
      include: {
        department: { select: { id: true, name: true, code: true } },
        jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
      },
    }),
    prisma.department.findMany({
      where: { workspaceId },
      include: { _count: { select: { resourceProfiles: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.jobRole.findMany({
      where: { workspaceId },
      include: { _count: { select: { resourceProfiles: true } } },
      orderBy: redactRates ? [{ name: "asc" }] : [{ hourlyRate: "desc" }, { name: "asc" }],
    }),
  ]);

  const profileMap = new Map(rawProfiles.map((p) => [p.userId, p]));
  const profiles = members
    .map((m) =>
      serializeResourceProfile(
        { workspaceId: m.workspaceId, userId: m.userId, user: m.user },
        profileMap.get(m.userId) ?? null
      )
    )
    .map((profile) => redactProfileRates(profile, redactRates));

  return NextResponse.json({
    profiles,
    departments: departments.map(serializeDepartment),
    jobRoles: jobRoles
      .map(serializeJobRole)
      .map((role) => redactJobRoleRates(role, redactRates)),
    ...(redactRates ? { ratesRedacted: true } : {}),
  });
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canManagePortfolio) {
    return NextResponse.json({ error: "仅 PMO 及以上角色可编辑资源档案" }, { status: 403 });
  }

  const workspaceId = auth.activeWorkspace.id;

  try {
    const body = await req.json();
    const parsed = upsertProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const member = await prisma.workspaceMember.findFirst({
      where: { workspaceId, userId: parsed.data.userId },
      include: {
        user: { select: { id: true, name: true, email: true, avatarUrl: true } },
      },
    });
    if (!member) {
      return NextResponse.json({ error: "该成员不属于当前工作空间" }, { status: 404 });
    }

    if (parsed.data.departmentId) {
      const dept = await prisma.department.findFirst({
        where: { id: parsed.data.departmentId, workspaceId },
        select: { id: true },
      });
      if (!dept) {
        return NextResponse.json({ error: "所选部门不存在" }, { status: 400 });
      }
    }

    if (parsed.data.jobRoleId) {
      const role = await prisma.jobRole.findFirst({
        where: { id: parsed.data.jobRoleId, workspaceId },
        select: { id: true },
      });
      if (!role) {
        return NextResponse.json({ error: "所选岗位不存在" }, { status: 400 });
      }
    }

    const skills = parsed.data.skills
      ? Array.from(new Set(parsed.data.skills.map((s) => s.trim()).filter(Boolean)))
      : undefined;

    const upserted = await prisma.resourceProfile.upsert({
      where: { workspaceId_userId: { workspaceId, userId: parsed.data.userId } },
      create: {
        workspaceId,
        userId: parsed.data.userId,
        departmentId: parsed.data.departmentId ?? null,
        jobRoleId: parsed.data.jobRoleId ?? null,
        title: parsed.data.title ?? null,
        weeklyCapacityHours: parsed.data.weeklyCapacityHours,
        hourlyRateOverride:
          parsed.data.hourlyRateOverride === undefined ? null : parsed.data.hourlyRateOverride,
        skills: skills ?? [],
        active: parsed.data.active ?? true,
      },
      update: {
        ...(parsed.data.departmentId !== undefined
          ? { departmentId: parsed.data.departmentId }
          : {}),
        ...(parsed.data.jobRoleId !== undefined ? { jobRoleId: parsed.data.jobRoleId } : {}),
        ...(parsed.data.title !== undefined ? { title: parsed.data.title || null } : {}),
        weeklyCapacityHours: parsed.data.weeklyCapacityHours,
        ...(parsed.data.hourlyRateOverride !== undefined
          ? { hourlyRateOverride: parsed.data.hourlyRateOverride }
          : {}),
        ...(skills !== undefined ? { skills } : {}),
        ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
      },
      include: {
        department: { select: { id: true, name: true, code: true } },
        jobRole: { select: { id: true, name: true, hourlyRate: true, currency: true } },
      },
    });

    return NextResponse.json({
      profile: serializeResourceProfile(
        { workspaceId: member.workspaceId, userId: member.userId, user: member.user },
        upserted
      ),
    });
  } catch (error) {
    console.error("Upsert resource profile error:", error);
    return NextResponse.json({ error: "保存资源档案失败" }, { status: 500 });
  }
}
