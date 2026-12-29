-- AlterTable
ALTER TABLE "PersonalTodo" ADD COLUMN "linkedTaskId" TEXT;

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "PersonalTodo_linkedTaskId_idx" ON "PersonalTodo"("linkedTaskId");

-- CreateIndex
CREATE INDEX "RateLimitBucket_resetAt_idx" ON "RateLimitBucket"("resetAt");

-- AddForeignKey
ALTER TABLE "PersonalTodo" ADD CONSTRAINT "PersonalTodo_linkedTaskId_fkey" FOREIGN KEY ("linkedTaskId") REFERENCES "WbsTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;
