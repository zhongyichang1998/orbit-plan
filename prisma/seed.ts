import { PrismaClient, WorkspaceRole, WorkspaceType } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const demoUser = await prisma.user.upsert({
    where: { email: "demo@orbitplan.local" },
    update: {
      name: "张明 · 演示账号",
      locale: "zh-CN",
    },
    create: {
      email: "demo@orbitplan.local",
      name: "张明 · 演示账号",
      locale: "zh-CN",
    },
  });

  const personalWorkspace = await prisma.workspace.upsert({
    where: { slug: "demo-personal" },
    update: {
      name: "张明的个人空间",
      type: WorkspaceType.PERSONAL,
      description: "用于个人日常待办、周计划与轻量化目标管理。",
    },
    create: {
      name: "张明的个人空间",
      slug: "demo-personal",
      type: WorkspaceType.PERSONAL,
      description: "用于个人日常待办、周计划与轻量化目标管理。",
    },
  });

  const enterpriseWorkspace = await prisma.workspace.upsert({
    where: { slug: "orbit-tech-demo" },
    update: {
      name: "星轨科技（演示企业）",
      type: WorkspaceType.ENTERPRISE,
      description: "企业级项目管理（PM）与项目组合管理（PPM）演示工作空间。",
    },
    create: {
      name: "星轨科技（演示企业）",
      slug: "orbit-tech-demo",
      type: WorkspaceType.ENTERPRISE,
      description: "企业级项目管理（PM）与项目组合管理（PPM）演示工作空间。",
    },
  });

  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_userId: {
        workspaceId: personalWorkspace.id,
        userId: demoUser.id,
      },
    },
    update: { role: WorkspaceRole.OWNER },
    create: {
      workspaceId: personalWorkspace.id,
      userId: demoUser.id,
      role: WorkspaceRole.OWNER,
    },
  });

  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_userId: {
        workspaceId: enterpriseWorkspace.id,
        userId: demoUser.id,
      },
    },
    update: { role: WorkspaceRole.OWNER },
    create: {
      workspaceId: enterpriseWorkspace.id,
      userId: demoUser.id,
      role: WorkspaceRole.OWNER,
    },
  });

  console.log("Seed completed:", {
    user: demoUser.email,
    workspaces: [personalWorkspace.slug, enterpriseWorkspace.slug],
  });
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
