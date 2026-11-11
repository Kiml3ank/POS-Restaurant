-- CreateEnum
CREATE TYPE "DemoPayStatus" AS ENUM ('PENDING', 'PAID');

-- CreateTable
CREATE TABLE "demo_pay_requests" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "serviceSessionId" TEXT NOT NULL,
    "salePointId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" "Currency" NOT NULL,
    "status" "DemoPayStatus" NOT NULL DEFAULT 'PENDING',
    "requestedByStaffId" TEXT,
    "paymentId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "demo_pay_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "demo_pay_requests_token_key" ON "demo_pay_requests"("token");

-- CreateIndex
CREATE UNIQUE INDEX "demo_pay_requests_paymentId_key" ON "demo_pay_requests"("paymentId");

-- CreateIndex
CREATE INDEX "demo_pay_requests_serviceSessionId_status_idx" ON "demo_pay_requests"("serviceSessionId", "status");

-- AddForeignKey
ALTER TABLE "demo_pay_requests" ADD CONSTRAINT "demo_pay_requests_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_pay_requests" ADD CONSTRAINT "demo_pay_requests_serviceSessionId_fkey" FOREIGN KEY ("serviceSessionId") REFERENCES "table_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_pay_requests" ADD CONSTRAINT "demo_pay_requests_requestedByStaffId_fkey" FOREIGN KEY ("requestedByStaffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_pay_requests" ADD CONSTRAINT "demo_pay_requests_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
