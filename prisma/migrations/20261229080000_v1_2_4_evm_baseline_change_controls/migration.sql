-- CreateEnum
CREATE TYPE "ChangeApprovalStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'IMPLEMENTED');

-- AlterTable
ALTER TABLE "WbsTask" ALTER COLUMN "estimatedHours" DROP DEFAULT;

-- AlterTable
ALTER TABLE "BaselineTaskSnapshot" ADD COLUMN "isLeaf" BOOLEAN;

-- AlterTable
ALTER TABLE "ProjectBaseline" ADD COLUMN "bacSnapshot" DOUBLE PRECISION,
ADD COLUMN "changeRaidItemId" TEXT,
ADD COLUMN "rebaselineReason" TEXT,
ADD COLUMN "approvedById" TEXT;

-- AlterTable
ALTER TABLE "RaidItem" ADD COLUMN "changeApprovalStatus" "ChangeApprovalStatus",
ADD COLUMN "impactScheduleDays" INTEGER,
ADD COLUMN "impactBudget" DOUBLE PRECISION,
ADD COLUMN "changeReviewedById" TEXT,
ADD COLUMN "changeReviewedAt" TIMESTAMP(3),
ADD COLUMN "changeReviewNotes" TEXT;

-- AlterTable
ALTER TABLE "StatusReport" ADD COLUMN "approvedLaborCostSnapshot" DOUBLE PRECISION,
ADD COLUMN "pendingLaborCostSnapshot" DOUBLE PRECISION,
ADD COLUMN "cpiWithPendingSnapshot" DOUBLE PRECISION,
ADD COLUMN "unestimatedLeafCountSnapshot" INTEGER;

-- CreateTable
CREATE TABLE "BaselineBudgetSnapshot" (
    "id" TEXT NOT NULL,
    "baselineId" TEXT NOT NULL,
    "budgetLineId" TEXT,
    "name" TEXT NOT NULL,
    "type" "BudgetType" NOT NULL,
    "category" "BudgetCategory" NOT NULL,
    "plannedAmount" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "BaselineBudgetSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectBaseline_changeRaidItemId_idx" ON "ProjectBaseline"("changeRaidItemId");

-- CreateIndex
CREATE INDEX "BaselineBudgetSnapshot_baselineId_idx" ON "BaselineBudgetSnapshot"("baselineId");

-- AddForeignKey
ALTER TABLE "ProjectBaseline" ADD CONSTRAINT "ProjectBaseline_changeRaidItemId_fkey" FOREIGN KEY ("changeRaidItemId") REFERENCES "RaidItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectBaseline" ADD CONSTRAINT "ProjectBaseline_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidItem" ADD CONSTRAINT "RaidItem_changeReviewedById_fkey" FOREIGN KEY ("changeReviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BaselineBudgetSnapshot" ADD CONSTRAINT "BaselineBudgetSnapshot_baselineId_fkey" FOREIGN KEY ("baselineId") REFERENCES "ProjectBaseline"("id") ON DELETE CASCADE ON UPDATE CASCADE;
