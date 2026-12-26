-- AlterEnum
ALTER TYPE "ProjectStatus" ADD VALUE 'CANCELLED';

-- AlterTable
ALTER TABLE "BudgetLine" ADD COLUMN     "changeRaidItemId" TEXT;

-- AlterTable
ALTER TABLE "DemandRequest" ADD COLUMN     "reviewerRiskScore" INTEGER,
ADD COLUMN     "reviewerStrategicScore" INTEGER,
ADD COLUMN     "reviewerUrgencyScore" INTEGER,
ADD COLUMN     "reviewerValueScore" INTEGER,
ADD COLUMN     "reviewerWeightedScore" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Portfolio" ADD COLUMN     "ragOverrideReason" TEXT;

-- AlterTable
ALTER TABLE "Program" ADD COLUMN     "ragOverrideReason" TEXT;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "autoLaborCosting" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "autoScheduleDates" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "pausedAt" TIMESTAMP(3),
ADD COLUMN     "releasedBudget" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "TimesheetEntry" ADD COLUMN     "costType" "BudgetType" NOT NULL DEFAULT 'OPEX',
ADD COLUMN     "unitRateSnapshot" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "enforceDemandIntake" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "financialClosedThrough" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProjectMember" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimesheetProjectApproval" (
    "id" TEXT NOT NULL,
    "timesheetId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "TimesheetStatus" NOT NULL DEFAULT 'DRAFT',
    "totalHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimesheetProjectApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectMember_userId_idx" ON "ProjectMember"("userId");

-- CreateIndex
CREATE INDEX "ProjectMember_projectId_idx" ON "ProjectMember"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectMember_projectId_userId_key" ON "ProjectMember"("projectId", "userId");

-- CreateIndex
CREATE INDEX "TimesheetProjectApproval_projectId_status_idx" ON "TimesheetProjectApproval"("projectId", "status");

-- CreateIndex
CREATE INDEX "TimesheetProjectApproval_timesheetId_status_idx" ON "TimesheetProjectApproval"("timesheetId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TimesheetProjectApproval_timesheetId_projectId_key" ON "TimesheetProjectApproval"("timesheetId", "projectId");

-- AddForeignKey
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimesheetProjectApproval" ADD CONSTRAINT "TimesheetProjectApproval_timesheetId_fkey" FOREIGN KEY ("timesheetId") REFERENCES "Timesheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimesheetProjectApproval" ADD CONSTRAINT "TimesheetProjectApproval_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimesheetProjectApproval" ADD CONSTRAINT "TimesheetProjectApproval_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_changeRaidItemId_fkey" FOREIGN KEY ("changeRaidItemId") REFERENCES "RaidItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
