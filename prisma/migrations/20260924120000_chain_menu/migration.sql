-- เมนูกลางของเชน (spec archive/report/2026-09-24-plan-chain-menu-design.md §8)
-- เขียนเองแทน SQL ที่ generator สร้าง: generator ลบ stationId ก่อนคัดค่า และเติม NOT NULL ใส่ตารางที่มีแถว

-- ── 0. index เก่าที่ผูกกับ branchId แบบ required / stationId ──────────────
ALTER TABLE "menu_items" DROP CONSTRAINT "menu_items_stationId_fkey";
DROP INDEX "menu_categories_branchId_sortOrder_idx";
DROP INDEX "menu_items_branchId_categoryId_sortOrder_idx";
DROP INDEX "menu_items_categoryId_idx";
DROP INDEX "menu_items_stationId_idx";
DROP INDEX "modifier_groups_branchId_idx";
DROP INDEX "modifiers_branchId_idx";

-- ── 1. เจ้าของแถว: tenantId (เติมค่าก่อน NOT NULL) · branchId nullable ──────
ALTER TABLE "menu_categories" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "menu_items"      ADD COLUMN "tenantId" TEXT;
ALTER TABLE "modifier_groups" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "modifiers"       ADD COLUMN "tenantId" TEXT;

UPDATE "menu_categories" t SET "tenantId" = b."tenantId" FROM "branches" b WHERE b."id" = t."branchId";
UPDATE "menu_items"      t SET "tenantId" = b."tenantId" FROM "branches" b WHERE b."id" = t."branchId";
UPDATE "modifier_groups" t SET "tenantId" = b."tenantId" FROM "branches" b WHERE b."id" = t."branchId";
UPDATE "modifiers"       t SET "tenantId" = b."tenantId" FROM "branches" b WHERE b."id" = t."branchId";

ALTER TABLE "menu_categories" ALTER COLUMN "tenantId" SET NOT NULL, ALTER COLUMN "branchId" DROP NOT NULL;
ALTER TABLE "menu_items"      ALTER COLUMN "tenantId" SET NOT NULL, ALTER COLUMN "branchId" DROP NOT NULL;
ALTER TABLE "modifier_groups" ALTER COLUMN "tenantId" SET NOT NULL, ALTER COLUMN "branchId" DROP NOT NULL;
ALTER TABLE "modifiers"       ALTER COLUMN "tenantId" SET NOT NULL, ALTER COLUMN "branchId" DROP NOT NULL;

-- ── 2. สกุลของเมนูเชน = สกุลของร้านที่เก่าที่สุดของเชน ─────────────────────
ALTER TABLE "tenants" ADD COLUMN "menuCurrency" "Currency";
UPDATE "tenants" t SET "menuCurrency" = (
  SELECT b."currency" FROM "branches" b WHERE b."tenantId" = t."id" ORDER BY b."createdAt" ASC LIMIT 1
);
-- เชนที่ยังไม่มีร้านเลย → ค่า default เดิมของ Branch.currency
UPDATE "tenants" SET "menuCurrency" = 'THB' WHERE "menuCurrency" IS NULL;
ALTER TABLE "tenants" ALTER COLUMN "menuCurrency" SET NOT NULL;

-- ── 3. สถานีด้วยรหัส — คัดค่าก่อนลบคอลัมน์ ────────────────────────────────
ALTER TABLE "menu_items" ADD COLUMN "stationCode" TEXT;
UPDATE "menu_items" m SET "stationCode" = s."code" FROM "stations" s WHERE s."id" = m."stationId";
ALTER TABLE "menu_items" DROP COLUMN "stationId";

-- ── 4. ค่าตั้งต่อร้าน ──────────────────────────────────────────────────────
CREATE TABLE "menu_item_branch_settings" (
    "menuItemId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "offered" BOOLEAN NOT NULL DEFAULT true,
    "soldOut" BOOLEAN NOT NULL DEFAULT false,
    "price" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_item_branch_settings_pkey" PRIMARY KEY ("menuItemId","branchId")
);

CREATE TABLE "modifier_branch_settings" (
    "modifierId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "soldOut" BOOLEAN NOT NULL DEFAULT false,
    "price" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modifier_branch_settings_pkey" PRIMARY KEY ("modifierId","branchId")
);

-- ── 5. ย้ายเมนูของร้านที่เก่าที่สุด (ที่มีเมนู) ของแต่ละเชนขึ้นเป็นของเชน ─────
CREATE TEMP TABLE "_chain_source" AS
SELECT DISTINCT ON (b."tenantId") b."tenantId", b."id" AS "branchId"
FROM "branches" b
WHERE EXISTS (SELECT 1 FROM "menu_items" m WHERE m."branchId" = b."id")
ORDER BY b."tenantId", b."createdAt" ASC;

-- ของหมดที่ร้านนั้น → ค่าตั้งของร้านนั้น (ไม่ใช่หยุดขายทั้งเชน)
INSERT INTO "menu_item_branch_settings" ("menuItemId", "branchId", "offered", "soldOut", "updatedAt")
SELECT m."id", m."branchId", true, true, NOW()
FROM "menu_items" m JOIN "_chain_source" c ON c."branchId" = m."branchId"
WHERE m."isAvailable" = false;
UPDATE "menu_items" m SET "isAvailable" = true
FROM "_chain_source" c WHERE c."branchId" = m."branchId" AND m."isAvailable" = false;

INSERT INTO "modifier_branch_settings" ("modifierId", "branchId", "soldOut", "updatedAt")
SELECT x."id", x."branchId", true, NOW()
FROM "modifiers" x JOIN "_chain_source" c ON c."branchId" = x."branchId"
WHERE x."isAvailable" = false;
UPDATE "modifiers" x SET "isAvailable" = true
FROM "_chain_source" c WHERE c."branchId" = x."branchId" AND x."isAvailable" = false;

-- หมวด/กลุ่มที่ปิดอยู่ไม่มีค่าตั้งต่อร้าน → กลายเป็น "ปิดทั้งเชน" (บันทึกไว้ในรายงาน)
UPDATE "menu_categories" t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";
UPDATE "menu_items"      t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";
UPDATE "modifier_groups" t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";
UPDATE "modifiers"       t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";

DROP TABLE "_chain_source";

-- ── 6. index + FK ใหม่ ─────────────────────────────────────────────────────
CREATE INDEX "menu_item_branch_settings_branchId_idx" ON "menu_item_branch_settings"("branchId");
CREATE INDEX "modifier_branch_settings_branchId_idx" ON "modifier_branch_settings"("branchId");
CREATE INDEX "menu_categories_tenantId_branchId_sortOrder_idx" ON "menu_categories"("tenantId", "branchId", "sortOrder");
CREATE INDEX "menu_items_tenantId_branchId_idx" ON "menu_items"("tenantId", "branchId");
CREATE INDEX "menu_items_categoryId_sortOrder_idx" ON "menu_items"("categoryId", "sortOrder");
CREATE INDEX "modifier_groups_tenantId_branchId_idx" ON "modifier_groups"("tenantId", "branchId");
CREATE INDEX "modifiers_tenantId_branchId_idx" ON "modifiers"("tenantId", "branchId");

ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "modifier_groups" ADD CONSTRAINT "modifier_groups_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "modifiers" ADD CONSTRAINT "modifiers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "menu_item_branch_settings" ADD CONSTRAINT "menu_item_branch_settings_menuItemId_fkey" FOREIGN KEY ("menuItemId") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "menu_item_branch_settings" ADD CONSTRAINT "menu_item_branch_settings_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "modifier_branch_settings" ADD CONSTRAINT "modifier_branch_settings_modifierId_fkey" FOREIGN KEY ("modifierId") REFERENCES "modifiers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "modifier_branch_settings" ADD CONSTRAINT "modifier_branch_settings_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
