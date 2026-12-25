-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('PROPOSED', 'CONFIRMED');

-- AlterTable
ALTER TABLE "DemandRequest" ADD COLUMN     "roleEstimates" JSONB;

-- AlterTable
ALTER TABLE "EvmSnapshot" ADD COLUMN     "isAuto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "weekKey" TEXT;

-- AlterTable
ALTER TABLE "ResourceAllocation" ADD COLUMN     "jobRoleId" TEXT,
ADD COLUMN     "status" "AllocationStatus" NOT NULL DEFAULT 'CONFIRMED',
ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "StatusReport" ADD COLUMN     "cpiSnapshot" DOUBLE PRECISION,
ADD COLUMN     "evmHealthSnapshot" TEXT,
ADD COLUMN     "ragOverrideReason" TEXT,
ADD COLUMN     "spiSnapshot" DOUBLE PRECISION;

-- CreateIndex
CREATE INDEX "EvmSnapshot_projectId_weekKey_idx" ON "EvmSnapshot"("projectId", "weekKey");

-- CreateIndex
CREATE INDEX "ResourceAllocation_workspaceId_jobRoleId_idx" ON "ResourceAllocation"("workspaceId", "jobRoleId");

-- CreateIndex
CREATE INDEX "ResourceAllocation_workspaceId_status_idx" ON "ResourceAllocation"("workspaceId", "status");

-- AddForeignKey
ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_jobRoleId_fkey" FOREIGN KEY ("jobRoleId") REFERENCES "JobRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
