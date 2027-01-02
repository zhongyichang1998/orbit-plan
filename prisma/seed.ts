import { PrismaClient } from "@prisma/client";
import { seedDemoSandboxes } from "../src/lib/demo-seed-core";

const prisma = new PrismaClient();

// CLI 薄壳：真正的幂等播种逻辑位于 src/lib/demo-seed-core.ts，与 Serverless 定时/手动重置共用同一份实现。
async function main() {
  const summary = await seedDemoSandboxes(prisma);
  console.log("演示沙箱播种完成：", summary);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
