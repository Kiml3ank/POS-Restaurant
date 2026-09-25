-- CreateEnum
CREATE TYPE "DeviceKind" AS ENUM ('MOBILE', 'TABLET', 'DESKTOP', 'OTHER');

-- CreateEnum
CREATE TYPE "OsFamily" AS ENUM ('IOS', 'ANDROID', 'WINDOWS', 'MAC', 'OTHER');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "customerDeviceId" TEXT;

-- CreateTable
CREATE TABLE "customer_devices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "deviceKind" "DeviceKind" NOT NULL,
    "osFamily" "OsFamily" NOT NULL,
    "locale" TEXT NOT NULL,
    "consentedAt" TIMESTAMP(3) NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_devices_tenantId_keyHash_key" ON "customer_devices"("tenantId", "keyHash");

-- CreateIndex
CREATE INDEX "orders_customerDeviceId_idx" ON "orders"("customerDeviceId");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customerDeviceId_fkey" FOREIGN KEY ("customerDeviceId") REFERENCES "customer_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_devices" ADD CONSTRAINT "customer_devices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

