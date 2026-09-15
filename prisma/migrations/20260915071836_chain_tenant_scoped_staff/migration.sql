-- เชน: เจ้าของเดียวหลายสาขา (archive/report/2026-09-14-plan-chain-design.md §5.1)
--
-- เขียนเองแทน SQL ที่ generator สร้าง เพราะของที่สร้างให้เพิ่มคอลัมน์ NOT NULL ตรง ๆ
-- ซึ่งล้มกับตารางที่มีแถวอยู่แล้ว — ที่นี่เติมค่าก่อนแล้วค่อยตั้ง NOT NULL

-- 1. รหัสเชน — เติมด้วย id (ไม่ซ้ำแน่นอน) · seed เปลี่ยนเป็น "sen-vang" ทีหลัง
ALTER TABLE "tenants" ADD COLUMN "slug" TEXT;
UPDATE "tenants" SET "slug" = "id";
ALTER TABLE "tenants" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- 2. พนักงานผูกกับเชน · รหัสพนักงานไม่ซ้ำทั้งเชน
ALTER TABLE "staff" ADD COLUMN "tenantId" TEXT;
UPDATE "staff" SET "tenantId" = "branches"."tenantId"
  FROM "branches" WHERE "branches"."id" = "staff"."branchId";
ALTER TABLE "staff" ALTER COLUMN "tenantId" SET NOT NULL;
DROP INDEX "staff_branchId_code_key";
-- ⚠ ล้มตรงนี้ = มีรหัสพนักงานซ้ำข้ามสาขาในเชนเดียวกันอยู่แล้ว ต้องแก้ข้อมูลก่อน ห้ามเดาให้
CREATE UNIQUE INDEX "staff_tenantId_code_key" ON "staff"("tenantId", "code");
ALTER TABLE "staff" ADD CONSTRAINT "staff_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. ตัวนับ PIN ผิดนับต่อเชน — แถวเดิมเป็นข้อมูลชั่วคราว (หน้าต่าง 30 นาที) ไม่ใช่ประวัติ
DELETE FROM "staff_login_throttle";
ALTER TABLE "staff_login_throttle" DROP CONSTRAINT "staff_login_throttle_branchId_fkey";
DROP INDEX "staff_login_throttle_branchId_staffCode_key";
ALTER TABLE "staff_login_throttle" DROP COLUMN "branchId";
ALTER TABLE "staff_login_throttle" ADD COLUMN "tenantId" TEXT NOT NULL;
CREATE UNIQUE INDEX "staff_login_throttle_tenantId_staffCode_key"
  ON "staff_login_throttle"("tenantId", "staffCode");
ALTER TABLE "staff_login_throttle" ADD CONSTRAINT "staff_login_throttle_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
