# เมนูกลางของเชน — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เชนมีเมนูชุดเดียวที่ทุกร้านใช้ร่วม โดยของหมด/เปิดขาย/ราคาเป็นของแต่ละร้าน และร้านยังมีเมนูของตัวเองได้

**Architecture:** ตารางเมนูเดิมสี่ตารางได้ `tenantId` + `branchId` nullable (null = ของเชน) · ตารางค่าตั้งต่อร้านสองตาราง ·
`menu-scope.ts` เป็นด่านเดียวของ "ร้านนี้เห็นแถวไหน" · `menu-resolve.ts` เป็นด่านเดียวของ "ราคาจริง/ขายได้ไหม/สถานีไหน" ·
ทุกทางอ่านเมนู (ลูกค้า · POS · ตะกร้า · หลังร้าน · หน้าเชน) ผ่านสองไฟล์นี้

**Tech Stack:** Next.js 16.2 · Prisma 7 (`@/lib/generated/prisma/client`) · PostgreSQL 17 · tsx smoke scripts

**Spec:** `archive/report/2026-09-24-plan-chain-menu-design.md`

## Global Constraints

- เงินเป็นจำนวนเต็มหน่วยย่อยของสกุล · แปลงข้อความด้วย `parseMoneyInput(text, currency)` เท่านั้น · **ไม่แปลงอัตราแลกเปลี่ยน**
- ราคาเชนอยู่ในสกุล `Tenant.menuCurrency` · ราคาของร้าน/เมนูของร้านอยู่ในสกุล `Branch.currency`
- **ข้อยกเว้นเดียวข้ามสกุล: ส่วนต่างราคาตัวเลือก = 0** ใช้ได้ทุกสกุล (0 ไม่มีหน่วย) — ตัวเลือกฟรีของเชนเลือกได้ในร้านคนละสกุลโดยไม่ต้องตั้งราคา
  (refinement ของ spec §3.4 · ไม่งั้นร้านคนละสกุลต้องตั้งราคา 0 ให้ตัวเลือกฟรีทุกตัว)
- ร้านเห็นแถวผ่าน `menuScopeFor(branch)` เท่านั้น — ห้ามเขียน `{ branchId: staff.branchId }` กับตารางเมนูอีก
- ค่าตั้งต่อร้านเขียนด้วย `staff.branchId` เสมอ ไม่รับ branchId จากฟอร์ม
- สิทธิ์: แถวเชน = `canEditChainMenu()` (OWNER) · แถวร้าน + ค่าตั้งร้าน = `canEditMenu()` · ของหมด = `canToggleMenuAvailability()`
- AuditLog ในทรานแซกชันเดียวกับการแก้ · `metadata.scope` = `"chain"` | `"branch"` · เก็บราคาก่อน-หลัง
- `publishRealtimeEvent()` หลัง commit · แก้ของเชน = ทุกร้านในเชน · แก้ของร้าน/ค่าตั้ง = ร้านเดียว
- `lib/server/*` คืน `errorKey` ไม่คืนประโยค · คอมเมนต์ไทย · คีย์ใหม่ทั้ง `vi.ts` และ `en.ts`
- migration: `--create-only` → อ่าน/แก้ SQL → apply · หลัง generate/migrate รีสตาร์ท dev
- commit เฉพาะเมื่อผู้ใช้สั่ง — ขั้น "Commit" = `git add`
- สาขางาน `feat/chain-menu`

## Review Focus

1. **ตะกร้าเก่าที่ค้างอยู่ตอน migrate** — บรรทัด `DRAFT` ที่ใส่ไว้ก่อน migrate มี `unitPriceSnapshot` เดิม ส่งครัว/คิดเงินได้ปกติ (snapshot ไม่อ่านเมนูสด) → Task 1 Step 7 ตรวจด้วย smoke ชุดเดิม
2. **ร้านคนละสกุล + ตัวเลือกบังคับที่ทุกตัวมีราคา** — เมนูที่มีกลุ่ม `required` แต่ตัวเลือกไม่มีราคาสักตัวในร้านนั้น ลูกค้าจะติดหน้าเลือกตลอดกาล → resolve ต้องให้เมนูนั้น `no_price` → Task 2 เคส "กลุ่มบังคับไม่มีตัวเลือกที่ขายได้"
3. **เจ้าของกดของหมดบนแถวเชน** — ต้องเป็นของหมด *เฉพาะร้านที่ทำงานอยู่* ไม่ใช่หยุดขายทั้งเชน → Task 4 เคส "เจ้าของกดของหมดที่ HQ Q7 ยังขาย"
4. **ลบ/แก้รหัสสถานีที่เมนูเชนใช้** จากร้านหนึ่ง ต้องถูกปฏิเสธ แม้เมนูจะเป็นของเชนไม่ใช่ของร้าน → Task 4 เคสสถานี
5. **POS ของ Q7 ไม่มีสถานี DESSERT** — ของหวานต้องไม่โผล่บนจอสั่งของ Q7 และหลังร้าน Q7 บอกเหตุผล `no_station` → Task 3 เคส + Task 6 ภาพหน้าจอ

---

### Task 0: เตรียม

- [ ] `git switch -c feat/chain-menu` · `docker compose up -d` · หยุด dev server ถ้าเปิดอยู่
- [ ] baseline: `npm run smoke:i18n` + `npm run smoke:menu` ผ่าน (ยืนยันว่าเริ่มจากเขียว)

### Task 1: schema + migration + seed

**Files:** Modify `prisma/schema.prisma` · Create `prisma/migrations/<ts>_chain_menu/migration.sql` · Modify `prisma/seed.ts`

**Interfaces:** Produces — model fields ด้านล่าง (ทุก task ใช้) · relation `MenuItem.branchSettings` · `Modifier.branchSettings`

- [ ] **Step 1: schema** — แก้ตามนี้ (เฉพาะส่วนที่เปลี่ยน)

```prisma
model Tenant {
  // … ของเดิม …
  /// สกุลของราคาเมนูเชน (basePrice/priceDelta ของแถวที่ branchId = null) — ร้านคนละสกุลต้องตั้งราคาเอง
  menuCurrency   Currency
  menuCategories MenuCategory[]
  menuItems      MenuItem[]
  modifierGroups ModifierGroup[]
  modifiers      Modifier[]
}

model Branch {
  // … ของเดิม … เติม
  menuItemSettings MenuItemBranchSetting[]
  modifierSettings ModifierBranchSetting[]
}

model MenuCategory {
  tenantId String
  branchId String?   // null = ของเชน
  // … ของเดิม …
  tenant Tenant  @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  branch Branch? @relation(fields: [branchId], references: [id], onDelete: Cascade)
  @@index([tenantId, branchId, sortOrder])
  // ลบ @@index([branchId, sortOrder])
}

model MenuItem {
  tenantId    String
  branchId    String?
  stationCode String?   // แทน stationId · หาสถานีของร้านตอนสั่ง
  // ลบ stationId และ relation station
  tenant         Tenant                  @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  branch         Branch?                 @relation(fields: [branchId], references: [id], onDelete: Cascade)
  branchSettings MenuItemBranchSetting[]
  @@index([tenantId, branchId])
  // ลบ @@index([stationId]) · @@index([branchId, categoryId, sortOrder]) → @@index([categoryId, sortOrder])
}

model ModifierGroup { tenantId String · branchId String? · tenant relation · branch Branch? · @@index([tenantId, branchId]) }
model Modifier      { tenantId String · branchId String? · tenant relation · branch Branch? · branchSettings ModifierBranchSetting[] · @@index([tenantId, branchId]) }

model Station {
  // ลบ menuItems MenuItem[]
}

model MenuItemBranchSetting {
  menuItemId String
  branchId   String
  offered    Boolean  @default(true)
  soldOut    Boolean  @default(false)
  price      Int?
  updatedAt  DateTime @updatedAt

  menuItem MenuItem @relation(fields: [menuItemId], references: [id], onDelete: Cascade)
  branch   Branch   @relation(fields: [branchId], references: [id], onDelete: Cascade)

  @@id([menuItemId, branchId])
  @@index([branchId])
  @@map("menu_item_branch_settings")
}

model ModifierBranchSetting {
  modifierId String
  branchId   String
  soldOut    Boolean  @default(false)
  price      Int?
  updatedAt  DateTime @updatedAt

  modifier Modifier @relation(fields: [modifierId], references: [id], onDelete: Cascade)
  branch   Branch   @relation(fields: [branchId], references: [id], onDelete: Cascade)

  @@id([modifierId, branchId])
  @@index([branchId])
  @@map("modifier_branch_settings")
}
```

- [ ] **Step 2:** `npx prisma migrate dev --create-only --name chain_menu` → เปิด `migration.sql`
- [ ] **Step 3: เขียน SQL ใหม่ทั้งไฟล์ตามลำดับนี้** (generator จะ DROP `stationId` ก่อนคัดค่า และเติม NOT NULL ใส่ตารางที่มีแถว — ต้องแก้)

```sql
-- 1. เจ้าของแถว: tenantId (เติมค่าก่อน NOT NULL) · branchId nullable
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

-- 2. สกุลของเมนูเชน = สกุลของร้านที่เก่าที่สุดของเชน
ALTER TABLE "tenants" ADD COLUMN "menuCurrency" "Currency";
UPDATE "tenants" t SET "menuCurrency" = (
  SELECT b."currency" FROM "branches" b WHERE b."tenantId" = t."id" ORDER BY b."createdAt" ASC LIMIT 1
);
UPDATE "tenants" SET "menuCurrency" = 'THB' WHERE "menuCurrency" IS NULL; -- เชนที่ยังไม่มีร้าน (ค่า default เดิมของ Branch.currency)
ALTER TABLE "tenants" ALTER COLUMN "menuCurrency" SET NOT NULL;

-- 3. สถานีด้วยรหัส — คัดค่าก่อนลบคอลัมน์
ALTER TABLE "menu_items" ADD COLUMN "stationCode" TEXT;
UPDATE "menu_items" m SET "stationCode" = s."code" FROM "stations" s WHERE s."id" = m."stationId";
ALTER TABLE "menu_items" DROP CONSTRAINT "menu_items_stationId_fkey";
DROP INDEX "menu_items_stationId_idx";
ALTER TABLE "menu_items" DROP COLUMN "stationId";

-- 4. ค่าตั้งต่อร้าน  (คัด CREATE TABLE / FK / INDEX ของสองตารางจากที่ generator สร้างมาวางตรงนี้)

-- 5. ย้ายเมนูของร้านที่เก่าที่สุด (ที่มีเมนู) ของแต่ละเชนขึ้นเป็นของเชน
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
UPDATE "menu_items" m SET "isAvailable" = true FROM "_chain_source" c WHERE c."branchId" = m."branchId" AND m."isAvailable" = false;

INSERT INTO "modifier_branch_settings" ("modifierId", "branchId", "soldOut", "updatedAt")
SELECT x."id", x."branchId", true, NOW()
FROM "modifiers" x JOIN "_chain_source" c ON c."branchId" = x."branchId"
WHERE x."isAvailable" = false;
UPDATE "modifiers" x SET "isAvailable" = true FROM "_chain_source" c WHERE c."branchId" = x."branchId" AND x."isAvailable" = false;

-- หมวด/กลุ่มที่ปิดอยู่คงความหมายเดิมไม่ได้ (ไม่มีค่าตั้งระดับหมวด) → กลายเป็น "ปิดทั้งเชน" · dev ไม่มีแถวแบบนี้ — บันทึกไว้ในรายงาน
UPDATE "menu_categories" t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";
UPDATE "menu_items"      t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";
UPDATE "modifier_groups" t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";
UPDATE "modifiers"       t SET "branchId" = NULL FROM "_chain_source" c WHERE c."branchId" = t."branchId";

-- 6. FK/INDEX ใหม่ (คัดจากที่ generator สร้าง: tenantId FK → tenants Cascade · index (tenantId, branchId…) · ลบ index เก่าของ branchId)
```

- [ ] **Step 4:** ก่อน apply นับ baseline: `docker exec posrestaurant-db-1 psql -U postgres -d pos -c 'select count(*) from menu_items; select count(*) from menu_items where "isAvailable"=false;'`
  (ชื่อ user/db ดูใน `.env` `DATABASE_URL`) → `npx prisma migrate dev` → `npx prisma generate`
- [ ] **Step 5: ตรวจหลัง apply**
  - `select count(*) from menu_items where "branchId" is null` = จำนวนเมนูทั้งหมดของ HQ · `where "stationCode" is null` = จำนวนเมนูที่เดิมไม่มีสถานี
  - `select count(*) from menu_item_branch_settings` = จำนวนที่เคย `isAvailable=false`
  - `select "slug","menuCurrency" from tenants` → `sen-vang | VND`
  - ตรวจ drift: `npx prisma migrate dev --create-only --name drift_check` → ได้ไฟล์ว่าง → ลบโฟลเดอร์
- [ ] **Step 6: seed** — `prisma/seed.ts`:
  - `STATIONS`/`MENU_ITEMS`: `stationId: "seed-station-hot"` → `stationCode: "HOT"` (`bar` → `"BAR"` · `dessert` → `"DESSERT"` · `null` คงเดิม) ด้วย `sed`
  - tenant upsert: `create`/`update` เติม `menuCurrency: "VND"`
  - category/group/modifier/item upsert: `create: { …, tenantId: tenant.id, branchId: null }` · `update` เติม `branchId: null` (seed ซ้ำบนฐานเก่าต้องย้ายขึ้นเชนด้วย)
  - คอมเมนต์ของ `SECOND_BRANCH` ที่บอก "ยังไม่มีเมนู" → "ใช้เมนูกลางของเชน · ไม่มีสถานี DESSERT จึงขายของหวานไม่ได้ (ตั้งใจ — โชว์กฎ `no_station`)"
  - `npm run db:seed` สำเร็จ · สั่งซ้ำได้
- [ ] **Step 7:** `npx tsc --noEmit 2>&1 | grep -oE "^[^ ]+\.tsx?" | sort -u > <workspace>/tsc-task1.txt` — **คาดว่าพัง** ใน `cart.ts` `menu.ts` `menu-admin.ts` `settings.ts` `chain.ts` smoke บางชุด (รายการนี้คือเช็กลิสต์ของ Task 2-5) · `git add prisma`

### Task 2: ด่านเดียว — `menu-scope.ts` + `menu-resolve.ts`

**Files:** Create `lib/server/menu-scope.ts` · `lib/server/menu-resolve.ts` · `scripts/smoke-chain-menu.ts` · Modify `package.json` (เพิ่ม `"smoke:chain-menu": "tsx --conditions=react-server scripts/smoke-chain-menu.ts"`)

**Interfaces — Produces:**
```ts
// menu-scope.ts
export type MenuBranch = { id: string; tenantId: string; currency: Currency };
export type MenuOwner = "chain" | "branch";
export function menuScopeFor(branch: Pick<MenuBranch, "id" | "tenantId">): { tenantId: string; OR: [{ branchId: null }, { branchId: string }] };
export function ownerScope(branch: Pick<MenuBranch, "id" | "tenantId">, owner: MenuOwner): { tenantId: string; branchId: string | null };
export function ownerOf(row: { branchId: string | null }): MenuOwner;

// menu-resolve.ts
export type SellReason = "chain_stopped" | "not_offered" | "sold_out" | "no_price" | "no_station";
export type ResolvedModifier = { id; name; sortOrder; owner: MenuOwner; price: number | null; chainPrice: number;
  setting: { soldOut: boolean; price: number | null } | null; isAvailable: boolean; sellable: boolean; reasons: SellReason[] };
export type ResolvedGroup = { id; name; required; minSelect; maxSelect; owner: MenuOwner; modifiers: ResolvedModifier[] };
export type ResolvedItem = { id; name; description; imageUrl; categoryId; sortOrder; owner: MenuOwner;
  isAvailable: boolean; basePrice: number; stationCode: string | null;
  setting: { offered: boolean; soldOut: boolean; price: number | null } | null;
  price: number | null; priceSource: "chain" | "branch" | "own"; stationId: string | null;
  sellable: boolean; reasons: SellReason[]; groups: ResolvedGroup[] };
export type ResolvedCategory = { id; name; sortOrder; owner: MenuOwner; isAvailable: boolean; items: ResolvedItem[] };
export async function resolveBranchMenu(branch: MenuBranch, db?: Db): Promise<ResolvedCategory[]>;
export async function resolveBranchMenuItem(branch: MenuBranch, menuItemId: string, db?: Db): Promise<ResolvedItem | null>;
```

- [ ] **Step 1: เทสต์ก่อน** — `scripts/smoke-chain-menu.ts` หัวข้อ A (resolve ล้วน ๆ) โครงเดียวกับ smoke อื่น (`check()` · `PREFIX = "SMK-CM"` · cleanup ลบแถวที่ชื่อขึ้นต้น PREFIX ทั้ง tenant + ค่าตั้งของมัน + AuditLog `menu.*` ที่ entityId อยู่ในชุด):

```ts
const hq = await seedHqBranch();
const q7 = await prisma.branch.findFirstOrThrow({ where: { code: SEED_SECOND_CODE, tenant: { slug: SEED_TENANT_SLUG } } });
// สร้างข้อมูลทดสอบตรงผ่าน prisma (ยังไม่พึ่ง menu-admin)
const cat = await prisma.menuCategory.create({ data: { tenantId: hq.tenantId, branchId: null, name: `${PREFIX} หมวดเชน` } });
const chainItem = await prisma.menuItem.create({ data: { tenantId: hq.tenantId, branchId: null, categoryId: cat.id, name: `${PREFIX} เชน`, basePrice: 50_000, stationCode: "HOT" } });
const dessert = await prisma.menuItem.create({ data: { tenantId: hq.tenantId, branchId: null, categoryId: cat.id, name: `${PREFIX} หวาน`, basePrice: 30_000, stationCode: "DESSERT" } });
const q7Own = await prisma.menuItem.create({ data: { tenantId: hq.tenantId, branchId: q7.id, categoryId: cat.id, name: `${PREFIX} ของ Q7`, basePrice: 40_000, stationCode: "BAR" } });

const find = async (branch, id) => (await resolveBranchMenu(branch)).flatMap((c) => c.items).find((i) => i.id === id);

check("A1 เมนูเชนขายได้ทั้ง HQ และ Q7 ด้วยราคาเชน", (await find(hq, chainItem.id))?.price === 50_000 && (await find(q7, chainItem.id))?.sellable === true);
check("A2 สถานีของแต่ละร้านหาจากรหัส", (await find(hq, chainItem.id))?.stationId === "seed-station-hot" && (await find(q7, chainItem.id))?.stationId === "seed-q7-station-hot");
check("A3 Q7 ไม่มีสถานี DESSERT → no_station", (await find(q7, dessert.id))?.reasons.includes("no_station") === true && (await find(hq, dessert.id))?.sellable === true);
check("A4 เมนูของ Q7 ไม่โผล่ที่ HQ", (await find(hq, q7Own.id)) === undefined && (await find(q7, q7Own.id))?.priceSource === "own");
await prisma.menuItemBranchSetting.create({ data: { menuItemId: chainItem.id, branchId: q7.id, soldOut: true } });
check("A5 ของหมดที่ Q7 ไม่กระทบ HQ", (await find(q7, chainItem.id))?.reasons.includes("sold_out") === true && (await find(hq, chainItem.id))?.sellable === true);
await prisma.menuItemBranchSetting.update({ where: { menuItemId_branchId: { menuItemId: chainItem.id, branchId: q7.id } }, data: { soldOut: false, offered: false } });
check("A6 ไม่เปิดขายที่ Q7 → not_offered", (await find(q7, chainItem.id))?.reasons.includes("not_offered") === true);
await prisma.menuItemBranchSetting.update({ where: { menuItemId_branchId: { menuItemId: chainItem.id, branchId: q7.id } }, data: { offered: true, price: 55_000 } });
check("A7 ราคาของร้านทับราคาเชน", (await find(q7, chainItem.id))?.price === 55_000 && (await find(q7, chainItem.id))?.priceSource === "branch" && (await find(hq, chainItem.id))?.price === 50_000);
await prisma.menuItem.update({ where: { id: chainItem.id }, data: { isAvailable: false } });
check("A8 เจ้าของหยุดขายทั้งเชน → chain_stopped ทั้งสองร้าน", (await find(hq, chainItem.id))?.reasons.includes("chain_stopped") === true && (await find(q7, chainItem.id))?.reasons.includes("chain_stopped") === true);
await prisma.menuItem.update({ where: { id: chainItem.id }, data: { isAvailable: true } });
// ร้านคนละสกุล: ใช้ branch object ที่แก้ currency ในหน่วยความจำ (ไม่แตะแถว Q7 จริง)
const q7Lak = { ...q7, currency: "LAK" as const };
check("A9 ร้านคนละสกุลไม่มีราคาเชน → no_price (แต่ราคาร้านที่ตั้งไว้ใช้ได้)", (await find(q7Lak, dessert.id))?.reasons.includes("no_price") === true && (await find(q7Lak, chainItem.id))?.price === 55_000);
// ตัวเลือก
const group = await prisma.modifierGroup.create({ data: { tenantId: hq.tenantId, branchId: null, name: `${PREFIX} กลุ่ม`, required: true, minSelect: 1, maxSelect: 1 } });
const free = await prisma.modifier.create({ data: { tenantId: hq.tenantId, branchId: null, modifierGroupId: group.id, name: `${PREFIX} ฟรี`, priceDelta: 0 } });
const paid = await prisma.modifier.create({ data: { tenantId: hq.tenantId, branchId: null, modifierGroupId: group.id, name: `${PREFIX} เสียเงิน`, priceDelta: 10_000 } });
await prisma.menuItemModifierGroup.create({ data: { menuItemId: chainItem.id, modifierGroupId: group.id } });
const mods = async (branch) => (await find(branch, chainItem.id))!.groups[0].modifiers;
check("A10 ตัวเลือกฟรีใช้ได้ข้ามสกุล · ตัวเลือกเสียเงินไม่มีราคา", (await mods(q7Lak)).find((m) => m.id === free.id)?.sellable === true && (await mods(q7Lak)).find((m) => m.id === paid.id)?.reasons.includes("no_price") === true);
await prisma.modifierBranchSetting.create({ data: { modifierId: paid.id, branchId: q7.id, price: 12_000 } });
check("A11 ราคาตัวเลือกของร้านทับของเชน", (await mods(q7)).find((m) => m.id === paid.id)?.price === 12_000 && (await mods(hq)).find((m) => m.id === paid.id)?.price === 10_000);
await prisma.modifierBranchSetting.update({ where: { modifierId_branchId: { modifierId: free.id, branchId: q7.id } }, data: { soldOut: true } }).catch(async () =>
  prisma.modifierBranchSetting.create({ data: { modifierId: free.id, branchId: q7.id, soldOut: true } }));
await prisma.modifierBranchSetting.update({ where: { modifierId_branchId: { modifierId: paid.id, branchId: q7.id } }, data: { soldOut: true } });
check("A12 กลุ่มบังคับที่ไม่มีตัวเลือกขายได้เหลือเลย → เมนูขายไม่ได้ (sold_out)", (await find(q7, chainItem.id))?.sellable === false && (await find(hq, chainItem.id))?.sellable === true);
check("A13 resolveBranchMenuItem ตรงกับตัวในลิสต์", (await resolveBranchMenuItem(hq, chainItem.id))?.price === (await find(hq, chainItem.id))?.price && (await resolveBranchMenuItem(hq, q7Own.id)) === null);
```

- [ ] **Step 2:** `npm run smoke:chain-menu` → FAIL (โมดูลยังไม่มี — import พัง)
- [ ] **Step 3: `lib/server/menu-scope.ts`**

```ts
import "server-only";

import type { Currency } from "@/lib/generated/prisma/enums";

/**
 * ด่านเดียวของ "ร้านนี้มองเห็นแถวเมนูไหน" (spec เมนูกลางของเชน §3.1)
 *
 * แถวเมนูมีเจ้าของสองแบบ: `branchId = null` = ของเชน (ทุกร้านในเชนเห็น) ·
 * `branchId` มีค่า = ของร้านนั้นร้านเดียว — กฎ "ทุก query กรอง staff.branchId" ของตารางอื่น
 * **ใช้กับตารางเมนูไม่ได้แล้ว** (จะมองไม่เห็นเมนูเชนทั้งหมด) ห้ามเขียนเงื่อนไขนี้เองที่อื่น
 */
export type MenuBranch = { id: string; tenantId: string; currency: Currency };
export type MenuOwner = "chain" | "branch";

export function menuScopeFor(branch: Pick<MenuBranch, "id" | "tenantId">) {
  return {
    tenantId: branch.tenantId,
    OR: [{ branchId: null }, { branchId: branch.id }] as [{ branchId: null }, { branchId: string }],
  };
}

/** แถวของเจ้าของคนเดียว — ใช้ตอนเรียงลำดับ/หาเลขลำดับถัดไป (ของเชนเรียงกับของเชน ของร้านเรียงกับของร้าน) */
export function ownerScope(branch: Pick<MenuBranch, "id" | "tenantId">, owner: MenuOwner) {
  return { tenantId: branch.tenantId, branchId: owner === "chain" ? null : branch.id };
}

export function ownerOf(row: { branchId: string | null }): MenuOwner {
  return row.branchId === null ? "chain" : "branch";
}
```

- [ ] **Step 4: `lib/server/menu-resolve.ts`**

```ts
import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/server/db";
import { menuScopeFor, ownerOf, type MenuBranch, type MenuOwner } from "@/lib/server/menu-scope";

/**
 * ด่านเดียวที่ตัดสิน "ร้านนี้ขายเมนูนี้ได้ไหม ราคาเท่าไหร่ ส่งครัวไหน" (spec §4)
 *
 * ทุกทางที่อ่านเมนูผ่านที่นี่: หน้าลูกค้า · POS · ตะกร้า · หลังร้าน · หน้าเชน
 * — ที่เดียวที่อ่านค่าตั้งต่อร้าน · ที่เดียวที่เลือกราคา · ที่เดียวที่หาสถานีจากรหัส
 * ถ้ามีสองที่คิดราคา หน้าจอจะโชว์ราคาหนึ่งแต่ตะกร้าเก็บอีกราคา (บทเรียนเดียวกับ calculateBill())
 */
export type SellReason = "chain_stopped" | "not_offered" | "sold_out" | "no_price" | "no_station";

type Db = Prisma.TransactionClient | typeof prisma;

function itemInclude(branchId: string) {
  return {
    category: { select: { id: true, branchId: true, isAvailable: true } },
    branchSettings: { where: { branchId } },
    modifierGroups: {
      where: { modifierGroup: { isActive: true } },
      orderBy: { sortOrder: "asc" },
      include: {
        modifierGroup: {
          include: {
            modifiers: {
              orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
              include: { branchSettings: { where: { branchId } } },
            },
          },
        },
      },
    },
  } satisfies Prisma.MenuItemInclude;
}

type ItemRow = Prisma.MenuItemGetPayload<{ include: ReturnType<typeof itemInclude> }>;

type Context = { branch: MenuBranch; sameCurrency: boolean; stations: Map<string, string> };

async function loadContext(branch: MenuBranch, db: Db): Promise<Context> {
  const [tenant, stations] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: branch.tenantId }, select: { menuCurrency: true } }),
    db.station.findMany({ where: { branchId: branch.id, isActive: true }, select: { id: true, code: true } }),
  ]);

  return {
    branch,
    sameCurrency: tenant.menuCurrency === branch.currency,
    stations: new Map(stations.map((station) => [station.code, station.id])),
  };
}

/** ของที่ปิด (isAvailable = false) มีความหมายตามเจ้าของแถว: ของเชน = หยุดทั้งเชน · ของร้าน = ของหมดที่ร้าน */
function closedReason(owner: MenuOwner): SellReason {
  return owner === "chain" ? "chain_stopped" : "sold_out";
}

function resolveModifier(row: ItemRow["modifierGroups"][number]["modifierGroup"]["modifiers"][number], ctx: Context) {
  const owner = ownerOf(row);
  const setting = owner === "chain" ? (row.branchSettings[0] ?? null) : null;
  const reasons: SellReason[] = [];

  if (!row.isAvailable) reasons.push(closedReason(owner));
  if (setting?.soldOut) reasons.push("sold_out");

  /**
   * ราคาเชนใช้ได้เมื่อสกุลตรงกัน — **ยกเว้น 0** ซึ่งไม่มีหน่วย (ตัวเลือกฟรีของเชนเลือกได้ทุกร้าน)
   * ไม่แปลงอัตราแลกเปลี่ยนเด็ดขาด
   */
  const price =
    owner === "branch"
      ? row.priceDelta
      : (setting?.price ?? (ctx.sameCurrency || row.priceDelta === 0 ? row.priceDelta : null));

  if (price === null) reasons.push("no_price");

  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    owner,
    isAvailable: row.isAvailable,
    chainPrice: row.priceDelta,
    setting: setting ? { soldOut: setting.soldOut, price: setting.price } : null,
    price,
    sellable: reasons.length === 0,
    reasons,
  };
}

export type ResolvedModifier = ReturnType<typeof resolveModifier>;

function resolveItem(row: ItemRow, ctx: Context) {
  const owner = ownerOf(row);
  const setting = owner === "chain" ? (row.branchSettings[0] ?? null) : null;
  const reasons: SellReason[] = [];

  if (!row.category.isAvailable) reasons.push(closedReason(ownerOf(row.category)));
  if (!row.isAvailable) reasons.push(closedReason(owner));
  if (setting && !setting.offered) reasons.push("not_offered");
  if (setting?.soldOut) reasons.push("sold_out");

  const price =
    owner === "branch" ? row.basePrice : (setting?.price ?? (ctx.sameCurrency ? row.basePrice : null));

  if (price === null) reasons.push("no_price");

  let stationId: string | null = null;

  if (row.stationCode !== null) {
    stationId = ctx.stations.get(row.stationCode) ?? null;
    // ไม่ปล่อยให้ของที่ต้องผ่านครัวถูกขายในร้านที่ไม่มีครัวรับ (ของจะไม่ขึ้นจอใครเลย)
    if (stationId === null) reasons.push("no_station");
  }

  const groups = row.modifierGroups.map(({ modifierGroup: group }) => ({
    id: group.id,
    name: group.name,
    required: group.required,
    minSelect: group.minSelect,
    maxSelect: group.maxSelect,
    owner: ownerOf(group),
    modifiers: group.modifiers.map((modifier) => resolveModifier(modifier, ctx)),
  }));

  /**
   * กลุ่มที่ต้องเลือกอย่างน้อย N แต่ร้านนี้เหลือตัวเลือกที่ขายได้ไม่ถึง N
   * = ลูกค้าติดหน้าเลือกตลอดกาล → ถือว่าเมนูขายไม่ได้ตั้งแต่ต้น
   */
  const stuck = groups.some(
    (group) =>
      group.modifiers.filter((modifier) => modifier.sellable).length <
      Math.max(group.minSelect, group.required ? 1 : 0),
  );

  if (stuck && !reasons.includes("sold_out")) reasons.push("sold_out");

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    imageUrl: row.imageUrl,
    categoryId: row.categoryId,
    sortOrder: row.sortOrder,
    owner,
    isAvailable: row.isAvailable,
    basePrice: row.basePrice,
    stationCode: row.stationCode,
    setting: setting ? { offered: setting.offered, soldOut: setting.soldOut, price: setting.price } : null,
    price,
    priceSource: (owner === "branch" ? "own" : setting?.price != null ? "branch" : "chain") as
      | "chain"
      | "branch"
      | "own",
    stationId,
    sellable: reasons.length === 0,
    reasons,
    groups,
  };
}

export type ResolvedItem = ReturnType<typeof resolveItem>;
export type ResolvedGroup = ResolvedItem["groups"][number];

/** เรียงของเชนก่อนของร้าน แล้วตามลำดับ — ตรงกับการเรียงของปุ่มขึ้น/ลงในหลังร้าน */
const ORDER = [
  { branchId: { sort: "asc", nulls: "first" } },
  { sortOrder: "asc" },
  { name: "asc" },
] satisfies Prisma.MenuItemOrderByWithRelationInput[];

/** ทั้งเมนูของร้าน (รวมของที่ขายไม่ได้ — หลังร้านต้องเห็น · หน้าลูกค้ากรอง `sellable` เอง) */
export async function resolveBranchMenu(branch: MenuBranch, db: Db = prisma) {
  const [ctx, categories] = await Promise.all([
    loadContext(branch, db),
    db.menuCategory.findMany({
      where: menuScopeFor(branch),
      orderBy: ORDER,
      include: {
        items: { where: menuScopeFor(branch), orderBy: ORDER, include: itemInclude(branch.id) },
      },
    }),
  ]);

  return categories.map((category) => ({
    id: category.id,
    name: category.name,
    sortOrder: category.sortOrder,
    owner: ownerOf(category),
    isAvailable: category.isAvailable,
    items: category.items.map((item) => resolveItem(item, ctx)),
  }));
}

export type ResolvedCategory = Awaited<ReturnType<typeof resolveBranchMenu>>[number];

/** เมนูรายการเดียว — null เมื่อร้านนี้มองไม่เห็นแถวนั้น (id ของร้านอื่น/เชนอื่น) */
export async function resolveBranchMenuItem(branch: MenuBranch, menuItemId: string, db: Db = prisma) {
  const [ctx, row] = await Promise.all([
    loadContext(branch, db),
    db.menuItem.findFirst({
      where: { id: menuItemId, ...menuScopeFor(branch) },
      include: itemInclude(branch.id),
    }),
  ]);

  return row ? resolveItem(row, ctx) : null;
}
```

(กลุ่มที่ `modifierGroups.modifierGroup` ถูกกรองด้วย `menuScopeFor` ไม่ได้ในชั้น include — ความถูกต้องมาจากกฎตอนผูก (Task 4: ผูกได้เฉพาะกลุ่มในขอบเขต) ·
ถ้า `orderBy` แบบ `nulls` ไม่ผ่าน tsc ให้ดู `node_modules/.prisma`/เอกสาร Prisma 7 ของ `SortOrderInput` แล้วลงเป็น ruling)

- [ ] **Step 5:** `npm run smoke:chain-menu` → หัวข้อ A PASS 13/13
- [ ] **Step 6:** `git add lib/server/menu-scope.ts lib/server/menu-resolve.ts scripts/smoke-chain-menu.ts package.json`

### Task 3: ลูกค้า · POS · ตะกร้า ใช้ตัว resolve

**Files:** Modify `lib/server/menu.ts` · `lib/server/cart.ts` · `app/(customer)/t/[tableCode]/page.tsx` · `app/(customer)/t/[tableCode]/item/[itemId]/page.tsx` ·
`app/(pos)/pos/_components/sale-point-screen.tsx` · `app/(pos)/pos/table/[tableId]/menu/[itemId]/page.tsx` · `app/(pos)/pos/counter/[sessionId]/menu/[itemId]/page.tsx` ·
`lib/i18n/{vi,en}.ts` · `scripts/smoke-chain-menu.ts` (หัวข้อ B) · smoke ที่ tsc ฟ้อง

**Interfaces:** Consumes `resolveBranchMenu` `resolveBranchMenuItem` `MenuBranch` · Produces
`getCustomerMenu(branch: MenuBranch)` · `getCustomerMenuItem(branch: MenuBranch, id)` — **รูปผลลัพธ์เดิมทุกฟิลด์** (`basePrice` = ราคาที่คิดจริง ·
`modifierGroups[].modifierGroup.modifiers[].priceDelta` = ราคาที่คิดจริง) เพื่อไม่ต้องแก้ `item-options-form.tsx`

- [ ] **Step 1: เทสต์ก่อน** — หัวข้อ B ใน smoke-chain-menu:
  - B1 `getCustomerMenu(q7)` ไม่มีของหวาน (`dessert.id`) แต่ `getCustomerMenu(hq)` มี
  - B2 `getCustomerMenuItem(q7, chainItem.id).basePrice` = ราคาร้าน (55_000) หลังตั้งราคา
  - B3 เปิดรอบโต๊ะ Q7 (`openOrJoinTableSession` โต๊ะ `seed-q7-table-c3`) → `addToCart` เมนูเชน + ตัวเลือก → `OrderItem.unitPriceSnapshot` = 55_000 ·
    `stationId` = `"seed-q7-station-hot"` · `priceDeltaSnapshot` ของตัวเลือก = 12_000 (ค่าจาก resolve ไม่ใช่ตัวเลขในเทสต์: อ่านจาก `resolveBranchMenuItem`)
  - B4 `addToCart` ของหวานที่ Q7 → `errorKey === "error.item_no_station"`
  - B5 `addToCart` ของ Q7 (`q7Own.id`) ที่ HQ → `"error.item_unavailable"` (มองไม่เห็น)
  - ล้างรอบ/ออร์เดอร์ของ C3 ใน cleanup (ลำดับ ออร์เดอร์ → ใบเสร็จ → การรับเงิน → รอบ)
- [ ] **Step 2:** รัน → FAIL (signature ยังเป็น branchId)
- [ ] **Step 3: `menu.ts`** — แทนสองฟังก์ชัน:

```ts
export async function getCustomerMenu(branch: MenuBranch) {
  const categories = await resolveBranchMenu(branch);

  // หมวดที่เมนูข้างในขายไม่ได้ทั้งหมวดไม่ต้องแสดงหัวข้อค้างไว้ให้ลูกค้างง
  return categories
    .map((category) => ({
      id: category.id,
      name: category.name,
      items: category.items
        .filter((item) => item.sellable)
        .map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          imageUrl: item.imageUrl,
          basePrice: item.price!, // sellable ⇒ มีราคา
          hasOptions: item.groups.length > 0,
        })),
    }))
    .filter((category) => category.items.length > 0);
}

export async function getCustomerMenuItem(branch: MenuBranch, menuItemId: string) {
  const item = await resolveBranchMenuItem(branch, menuItemId);

  if (!item || !item.sellable) {
    return null;
  }

  return {
    id: item.id,
    name: item.name,
    description: item.description,
    imageUrl: item.imageUrl,
    basePrice: item.price!,
    modifierGroups: item.groups.map((group) => ({
      modifierGroupId: group.id,
      modifierGroup: {
        id: group.id,
        name: group.name,
        required: group.required,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
        modifiers: group.modifiers
          .filter((modifier) => modifier.sellable)
          .map((modifier) => ({ id: modifier.id, name: modifier.name, priceDelta: modifier.price! })),
      },
    })),
  };
}
```
  ถ้า tsc ฟ้องว่าผู้เรียกใช้ฟิลด์อื่น (เช่น `category.name`) ให้เติมฟิลด์นั้นใน object นี้ ไม่แก้ผู้เรียก · อัปเดตคอมเมนต์หัวไฟล์ (กฎข้อ 1 ย้ายไปอยู่ที่ resolve)
- [ ] **Step 4: ผู้เรียก** — ส่ง branch object แทน id: ลูกค้า `context.branch` / `branch` (มี `tenantId` `currency` อยู่แล้ว) · POS `staff.branch`
- [ ] **Step 5: `cart.ts` `addToCart`** — แทนบล็อก `prisma.menuItem.findFirst(...)` จนถึง `chosen.push(...)`:

```ts
  const branch = await prisma.branch.findUniqueOrThrow({
    where: { id: input.branchId },
    select: { id: true, tenantId: true, currency: true },
  });
  // ราคา/สถานี/ขายได้ไหม ตัดสินที่ menu-resolve.ts ที่เดียว — ไม่มีตัวเลขจาก client
  const menuItem = await resolveBranchMenuItem(branch, input.menuItemId);

  if (!menuItem) {
    return { ok: false, errorKey: "error.item_unavailable" as const };
  }

  if (!menuItem.sellable) {
    return { ok: false, errorKey: SELL_REASON_ERROR[menuItem.reasons[0]] };
  }

  const remaining = new Set(input.modifierIds);
  const chosen: { id: string; name: string; priceDelta: number }[] = [];

  for (const group of menuItem.groups) {
    const picked = group.modifiers.filter((modifier) => modifier.sellable && remaining.has(modifier.id));
    // … กฎ required/min/max เดิมทุกบรรทัด (ใช้ group.required/minSelect/maxSelect/name) …
    for (const modifier of picked) {
      chosen.push({ id: modifier.id, name: modifier.name, priceDelta: modifier.price! });
      remaining.delete(modifier.id);
    }
  }
```
  เพิ่มใกล้หัวไฟล์:
```ts
/** เหตุผลที่ขายไม่ได้ → ข้อความที่คนสั่งเข้าใจได้ (ร้านไม่มีราคา/ไม่มีครัว บอกให้เรียกพนักงาน) */
const SELL_REASON_ERROR = {
  chain_stopped: "error.item_unavailable",
  not_offered: "error.item_unavailable",
  sold_out: "error.item_unavailable",
  no_price: "error.item_no_price",
  no_station: "error.item_no_station",
} as const satisfies Record<SellReason, MessageKey>;
```
  ใน `orderItem.create`: `stationId: menuItem.stationId` · `unitPriceSnapshot: menuItem.price!` · `lineTotalOf(menuItem.price!, …)`
  (ส่วนอื่นของ cart ไม่แตะ — บรรทัดเดิมใช้ snapshot ของตัวเอง)
- [ ] **Step 6: i18n** —
  vi `"error.item_no_price": "Món này chưa có giá ở nhà hàng này — vui lòng gọi nhân viên"` · `"error.item_no_station": "Nhà hàng này chưa có khu bếp làm món này — vui lòng gọi nhân viên"`
  en `"error.item_no_price": "This item has no price at this restaurant yet — please ask a staff member"` · `"error.item_no_station": "This restaurant has no kitchen station for this item — please ask a staff member"`
- [ ] **Step 7:** `npx tsc --noEmit` — ไฟล์ของ Task นี้ต้องไม่มี error (ที่เหลือ: `menu-admin.ts` `settings.ts` `chain.ts` app หลังร้าน smoke-menu/chain)
  · `npm run smoke:chain-menu` A+B PASS · `npm run smoke:order` `smoke:pos` `smoke:kds` `smoke:bill` `smoke:payment` `smoke:takeaway` ผ่าน
  (smoke พวกนี้อ่านเมนู seed ที่ตอนนี้เป็นของเชน — ถ้าเทสต์ไหนสร้างเมนูเองด้วย `branchId` ต้องเติม `tenantId` · ห้ามผ่อนกฎของโค้ด)
- [ ] **Step 8:** `git add -A lib app scripts`

### Task 4: หลังร้านชั้นธุรกิจ — สิทธิ์ · เจ้าของแถว · ค่าตั้งร้าน · สถานี

**Files:** Modify `lib/rbac.ts` · `lib/server/menu-admin.ts` · `lib/server/settings.ts` · `lib/server/chain.ts` · `scripts/smoke-menu.ts` · `scripts/smoke-chain.ts` · `scripts/smoke-chain-menu.ts` (หัวข้อ C) · `lib/i18n/{vi,en}.ts`

**Interfaces — Produces (Task 5 ใช้):**
```ts
// rbac.ts
export function canEditChainMenu(role: StaffRole): boolean; // role === "OWNER"
// menu-admin.ts (ทุกตัวรับ staff: CurrentStaff)
getMenuTree(branch: MenuBranch): Promise<ResolvedCategory[]>
getMenuItemForEdit(branch: MenuBranch, menuItemId: string | null): Promise<null | {
  item: (MenuItem & { modifierGroups: { modifierGroupId: string }[] }) | null;
  resolved: ResolvedItem | null;
  owner: MenuOwner | null;
  categories: { id; name; isAvailable; owner: MenuOwner }[];
  stations: { code: string; name: string }[];
  groups: { id; name; isActive; required; owner: MenuOwner }[];
  menuCurrency: Currency;
}>
getModifierGroups(branch) · getModifierGroup(branch, id)   // modifiers มี branchSettings ของร้านนี้ + owner
upsertCategory(staff, { id, name, owner?: MenuOwner })
upsertMenuItem(staff, { id, name, description, categoryId, stationCode: string | null, imageUrl, basePriceText, owner?: MenuOwner })
upsertModifierGroup(staff, { …เดิม…, owner?: MenuOwner })
setMenuItemBranchSetting(staff, menuItemId, { offered: boolean; priceText: string }): Promise<MenuAdminResult>
setModifierBranchPrice(staff, modifierId, priceText: string): Promise<MenuAdminResult>
setChainStopped(staff, entity: "menuItem" | "modifier", id, stopped: boolean): Promise<MenuAdminResult>
```
`owner` ใช้ตอนสร้างเท่านั้น (แก้ของเดิมอ่านจากแถว · เปลี่ยนเจ้าของไม่ได้) · ไม่ส่ง = `"branch"`

- [ ] **Step 1: เทสต์ก่อน** — หัวข้อ C ใน smoke-chain-menu (`owner` = `seed-staff-owner` · `q7Manager` = `seed-q7-manager` · `kitchen` = `seed-staff-kitchen` · โหลดด้วย `include: { branch: true }` เหมือน smoke-menu):
  - C1 `canEditChainMenu`: OWNER true · MANAGER/CASHIER/SERVER/KITCHEN false
  - C2 `upsertMenuItem(q7Manager, { owner: "chain", … })` → `error.cannot_edit_chain_menu` · `upsertMenuItem(q7Manager, { id: chainItem.id, … })` → `error.cannot_edit_chain_menu`
  - C3 `upsertMenuItem(owner, { owner: "chain", categoryId: cat.id, stationCode: "HOT", basePriceText: "60.000", … })` → สร้างได้ · `branchId === null` · `tenantId` = เชน · AuditLog `metadata.scope === "chain"`
  - C3b เจ้าของแก้ราคาเมนูเชนที่เพิ่งสร้าง (`upsertMenuItem(owner, { id, …, basePriceText: "62.000" })`) → `resolveBranchMenuItem` ทั้ง HQ และ Q7 ได้ `62_000`
    (Q7 ยังไม่มีราคาของร้านสำหรับเมนูนี้) · announce ส่ง `menu.changed` ให้ **ทั้งสองร้าน** (subscribe ด้วย `subscribeToBranch()` แล้ว `stopRealtime()` ตอนจบ)
  - C4 `setMenuItemBranchSetting(q7Manager, chainItem.id, { offered: true, priceText: "58.000" })` → ok · แถวค่าตั้ง `branchId === q7.id` · `price === 58_000` · AuditLog `before.price === 55_000`
  - C5 `setMenuItemBranchSetting(q7Manager, chainItem.id, { offered: true, priceText: "" })` → `price === null` (กลับไปใช้ราคาเชน)
  - C6 `setAvailability(kitchenHq, "menuItem", chainItem.id, false)` → แถวค่าตั้ง **HQ** `soldOut = true` · `chainItem.isAvailable` ยัง true · resolve Q7 ยัง sellable
  - C7 `setAvailability(kitchenHq, "category", cat.id, false)` (หมวดเชน) → `error.cannot_edit_chain_menu`
  - C8 `setChainStopped(owner, "menuItem", chainItem.id, true)` → `isAvailable = false` ทั้งเชน · `setChainStopped(q7Manager, …)` → ปฏิเสธ
  - C9 ผู้จัดการ Q7 สร้างเมนูของร้าน (`owner` ไม่ส่ง) ใส่หมวดเชนได้ → `branchId === q7.id` · ราคาอ่านด้วยสกุล Q7
  - C10 เจ้าของสร้างเมนูเชนในหมวดของร้าน (สร้างหมวดของ Q7 ก่อน) → `error.chain_item_needs_chain_category`
  - C11 `setMenuItemModifierGroups(owner, chainItem.id, [กลุ่มของร้าน Q7])` → `error.modifier_groups_foreign`
  - C12 สถานี: `deleteStation(ownerAtHq, "seed-station-dessert")` → `error.station_has_items` (เมนู seed ใช้ `DESSERT`) · แก้รหัสสถานี HOT ของ HQ เป็นรหัสอื่น → `error.station_code_in_use`
    (ใช้ฟังก์ชันจริงใน `settings.ts` — ดูชื่อ/signature ในไฟล์ก่อนเขียน)
  - C13 `moveSortOrder(q7Manager, "menuItem", chainItem.id, "up")` → `error.cannot_edit_chain_menu`
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3: `rbac.ts`** — ต่อจาก `canEditMenu`:

```ts
/**
 * สร้าง/แก้/ลบ/หยุดขาย **เมนูกลางของเชน** (spec เมนูกลางของเชน §5)
 *
 * แคบกว่า canEditMenu() เพราะแก้แถวเชนหนึ่งครั้ง = เปลี่ยนสิ่งที่ลูกค้าทุกร้านจ่าย —
 * ผู้จัดการร้านหนึ่งต้องไม่ขึ้นราคาให้อีกร้าน · ตั้งราคาของร้านตัวเองได้ผ่าน canEditMenu()
 * ชุดเดียวกับ canManageChain() แต่แยกฟังก์ชันไว้ เพราะบังเอิญตรงกันตอนนี้ ไม่ใช่ตรงกันโดยนิยาม
 */
export function canEditChainMenu(role: StaffRole): boolean {
  return role === "OWNER";
}
```

- [ ] **Step 4: `menu-admin.ts`** — แก้ตามกฎเหล่านี้ (ไล่ทุกฟังก์ชัน · tsc ช่วยชี้ที่ใช้ `branchId`/`stationId`)
  - หัวไฟล์กฎข้อ 2 → "ทุก query กรองด้วย `menuScopeFor(staff.branch)` · แถวเชนแก้ได้เฉพาะ `canEditChainMenu` · ค่าตั้งร้านเขียนด้วย `staff.branchId` เสมอ"
  - helper ใหม่:
```ts
/** แถวของใคร → ต้องมีสิทธิ์อะไร (ของเชนแก้ครั้งเดียวกระทบทุกร้าน จึงแคบกว่า) */
function canEditOwner(staff: CurrentStaff, owner: MenuOwner): boolean {
  return owner === "chain" ? canEditChainMenu(staff.role) : canEditMenu(staff.role);
}

/** สกุลของราคาที่กำลังพิมพ์ — ราคาเชนอยู่ในสกุลของเชน ไม่ใช่สกุลของร้านที่เจ้าของบังเอิญยืนอยู่ */
async function priceCurrency(staff: CurrentStaff, owner: MenuOwner): Promise<Currency> {
  if (owner === "branch") return staff.branch.currency;
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: staff.branch.tenantId }, select: { menuCurrency: true } });
  return tenant.menuCurrency;
}
```
  - `findEntity(branch, entity, id)` → where `{ id, ...menuScopeFor(branch) }` · คืน `{ name, available, owner }`
  - `setAvailability`: หลังตรวจ `canToggleMenuAvailability` + `findEntity` —
    เมนู/ตัวเลือก **ของเชน** → `upsert` ค่าตั้งของ `staff.branchId` (`soldOut: !next`) · audit `menu.${entity}.availability` + `scope: "branch"` · announce ร้านเดียว ·
    หมวด/กลุ่ม **ของเชน** → ต้อง `canEditChainMenu` ไม่งั้น `error.cannot_edit_chain_menu` · แก้แถว · audit `scope: "chain"` · announce ทั้งเชน ·
    แถวของร้าน → เหมือนเดิม (`scope: "branch"`)
  - `moveSortOrder`: `canEditOwner(staff, found.owner)` (ไม่งั้น `error.cannot_edit_chain_menu` สำหรับของเชน · `error.cannot_reorder_menu` สำหรับของร้าน) ·
    `loadSiblings` กรองด้วย `ownerScope(staff.branch, owner)` + parent เดิม
  - `upsertCategory`/`upsertModifierGroup`/`upsertMenuItem`: `owner = existing ? ownerOf(existing) : (input.owner ?? "branch")` → `canEditOwner` ·
    แถวใหม่ `{ tenantId: staff.branch.tenantId, branchId: owner === "chain" ? null : staff.branchId }` (ตัวเลือกใหม่ในกลุ่มใช้เจ้าของเดียวกับกลุ่ม) ·
    ราคาอ่านด้วย `await priceCurrency(staff, owner)` · `nextSortOrder` ใช้ `ownerScope`
  - `upsertMenuItem` เพิ่ม: หมวดต้องอยู่ใน scope · **เมนูเชนต้องอยู่ในหมวดเชน** (`error.chain_item_needs_chain_category`) ·
    `stationCode` (trim · ว่าง = null) ต้องเป็นรหัสของสถานีที่เปิดอยู่ในร้านที่ทำงาน (`error.station_not_found`) · audit before/after ใช้ `stationCode` + `scope`
  - `setMenuItemModifierGroups`: สิทธิ์ตามเจ้าของเมนู · กลุ่มต้องอยู่ใน scope · เมนูเชน → กลุ่มต้องเป็นของเชนทุกตัว (ไม่งั้น `error.modifier_groups_foreign`)
  - `deleteMenuEntity`: สิทธิ์ตามเจ้าของ (`canEditOwner`) · `reasonCannotDelete` เดิม (นับทุกร้านอยู่แล้ว)
  - `announceMenuChanged(staff, owner)`: `"chain"` → ส่ง `menu.changed` ให้ทุก `branch` ของ `tenantId` · `"branch"` → ร้านเดียว
  - ใหม่ `setMenuItemBranchSetting`:
```ts
export async function setMenuItemBranchSetting(
  staff: CurrentStaff,
  menuItemId: string,
  input: { offered: boolean; priceText: string },
): Promise<MenuAdminResult> {
  if (!canEditMenu(staff.role)) return { ok: false, errorKey: "error.cannot_edit_item" as const };

  const item = await prisma.menuItem.findFirst({
    where: { id: menuItemId, ...menuScopeFor(staff.branch) },
    select: { id: true, name: true, branchId: true, branchSettings: { where: { branchId: staff.branchId } } },
  });
  if (!item) return { ok: false, errorKey: "error.item_not_found" as const };
  // เมนูของร้านมีราคา/สถานะของตัวเองอยู่แล้ว — ค่าตั้งมีไว้ทับของเชนเท่านั้น
  if (item.branchId !== null) return { ok: false, errorKey: "error.not_chain_item" as const };

  const text = input.priceText.trim();
  const price = text === "" ? null : parseMoneyInput(text, staff.branch.currency);
  if (text !== "" && price === null) return { ok: false, errorKey: "error.price_invalid" as const };
  if (price !== null && price < 0) return { ok: false, errorKey: "error.price_negative" as const };

  const before = item.branchSettings[0] ?? null;

  await prisma.$transaction(async (tx) => {
    await tx.menuItemBranchSetting.upsert({
      where: { menuItemId_branchId: { menuItemId: item.id, branchId: staff.branchId } },
      create: { menuItemId: item.id, branchId: staff.branchId, offered: input.offered, price },
      update: { offered: input.offered, price },
    });
    await writeAudit(tx, staff, "menu.menuItem.branch_setting", "menuItem", item.id, {
      scope: "branch",
      name: item.name,
      before: { offered: before?.offered ?? true, price: before?.price ?? null },
      after: { offered: input.offered, price },
    });
  });

  await announceMenuChanged(staff, "branch");
  return { ok: true };
}
```
  - ใหม่ `setModifierBranchPrice` — รูปเดียวกัน (ตาราง `modifierBranchSetting` · ติดลบได้เหมือน `priceDelta` · action `menu.modifier.branch_setting`)
  - ใหม่ `setChainStopped(staff, entity, id, stopped)` — `canEditChainMenu` · แถวต้องเป็นของเชนใน scope · `isAvailable: !stopped` · audit `menu.${entity}.chain_stop` `scope: "chain"` · announce ทั้งเชน
  - `getMenuTree(branch)` → `resolveBranchMenu(branch)` · `getMenuItemForEdit` / `getModifierGroups` / `getModifierGroup` ตาม Interfaces (stations = `{ code, name }` ของร้าน `isActive`)
- [ ] **Step 5: `settings.ts`** — สถานี:
  - ลบสถานี: แทน `prisma.menuItem.count({ where: { stationId } })` ด้วย
    `prisma.menuItem.count({ where: { stationCode: station.code, ...menuScopeFor(actor.branch) } })`
  - แก้สถานีที่มีอยู่แล้ว **และรหัสเปลี่ยน**: นับแบบเดียวกันด้วยรหัสเดิม > 0 → `fail(countKey("error.station_code_in_use", n), { code: existing.code, count: n })`
- [ ] **Step 6: `chain.ts`** — `menuItemCount` = `(await resolveBranchMenu(branch)).flatMap((c) => c.items).filter((i) => i.sellable).length`
  (branch ต้องมี `tenantId` `currency` — select เพิ่มถ้าขาด) · คอมเมนต์: "นับที่ขายได้จริงในร้านนั้น (spec §6)"
- [ ] **Step 7: i18n** (vi / en):
  - `error.cannot_edit_chain_menu`: "Chỉ chủ chuỗi mới sửa được thực đơn chung của chuỗi" / "Only the chain owner can edit the chain menu"
  - `error.chain_item_needs_chain_category`: "Món của chuỗi phải nằm trong danh mục của chuỗi" / "A chain item must be in a chain category"
  - `error.not_chain_item`: "Món riêng của nhà hàng không có giá riêng — hãy sửa giá của món" / "Restaurant-only items have no override — edit the item's price instead"
  - `error.station_code_in_use.one` / `.other`: "Mã {code} đang được {count} món dùng — đổi mã sẽ làm món đó không vào bếp" / "Code {code} is used by {count} item(s) — changing it would stop them reaching the kitchen"
- [ ] **Step 8: smoke เดิม** — `smoke-menu.ts`: `stationId: null` → `stationCode: null` · `getCustomerMenu(branch.id)`/`getMenuTree(branch.id)`/`getModifierGroup(branch.id, …)` → ส่ง branch ·
  cleanup เปลี่ยน `where: { branchId }` เป็น `where: { tenantId: branch.tenantId, name: { startsWith: PREFIX } }` ·
  เคส `crossBranch` (พนักงานร้านอื่นแก้หมวดของ HQ) — หมวดที่ owner สร้างด้วย `owner` ไม่ส่ง = ของร้าน HQ จึงยังถูกปฏิเสธ (คงความหมายเดิม) ·
  เคสที่อ่าน `adminTree` ใช้รูปของ `ResolvedCategory` · `smoke-chain.ts:582` สร้างเมนูร้านทดสอบ → เติม `tenantId`
- [ ] **Step 9:** `npx tsc --noEmit` (เหลือ error เฉพาะ `app/(admin)` หลังร้าน) · `npm run smoke:chain-menu` A+B+C · `smoke:menu` · `smoke:settings` · `smoke:chain` ผ่าน
- [ ] **Step 10:** `git add -A lib scripts`

### Task 5: หน้าจอหลังร้าน + ป้าย AuditLog

**Files:** Modify `app/(admin)/admin/menu/page.tsx` · `menu/item/[id]/page.tsx` · `menu/category/[id]/page.tsx` · `modifiers/page.tsx` · `modifiers/[id]/page.tsx` ·
`_components/menu-forms.tsx` · `actions.ts` · `lib/audit-log.ts` · `lib/i18n/{vi,en}.ts`

**Interfaces:** Consumes ทุกอย่างใน Produces ของ Task 4

- [ ] **Step 1: `actions.ts`**
  - `saveMenuItemAction`: `stationId` → `stationCode: optionalText(formData.get("stationCode"))` · `owner: formData.get("owner") === "chain" ? "chain" : "branch"`
    (owner จากฟอร์มปลอดภัย — ฟังก์ชันตรวจสิทธิ์ตาม owner เอง และใช้แค่ตอนสร้าง)
  - `saveCategoryAction` / `saveModifierGroupAction`: ส่ง `owner` แบบเดียวกัน
  - ใหม่ `saveMenuItemBranchSettingAction` (`menuItemId` · `offered` = checkbox `"on"` · `price` ข้อความ) → `setMenuItemBranchSetting` → `refresh()` + `msg.saved`
  - ใหม่ `saveModifierBranchPriceAction` (`modifierId` · `price`) · ใหม่ `setChainStoppedAction` (`entity` · `id` · `stopped`)
- [ ] **Step 2: `/admin/menu`** — ใช้ `getMenuTree(staff.branch)` (ได้ `ResolvedCategory[]`):
  - หัวหมวด: ป้าย `admin.menu.ownerChain`/`admin.menu.ownerBranch` · ปุ่มแก้/เลื่อน/ปิดหมวด โชว์เมื่อ `canEditOwner` (ใช้ `canEditChainMenu`/`canEditMenu` จาก rbac ตาม `category.owner`)
  - แถวเมนู: ป้ายเจ้าของ · ราคา `formatMoney(item.price, currency)` หรือ `t("admin.menu.noPrice")` ถ้า null · ป้าย `admin.menu.priceOverride` เมื่อ `priceSource === "branch"` ·
    สถานี: ชื่อสถานีจาก `stationCode` (ส่งรายการ `{code,name}` ของร้านมาจาก page) หรือ `admin.menu.noStation` ·
    เหตุผลที่ขายไม่ได้: `item.reasons.map((r) => t(\`menu.reason.${r}\`))` เป็น `tag` · `AvailabilityToggle available={!item.reasons.includes("sold_out")}` สำหรับของเชน / `item.isAvailable` สำหรับของร้าน
  - ปุ่มเพิ่ม: เจ้าของเห็นสองปุ่ม "Thêm món chung" (`/admin/menu/item/new?owner=chain`) · "Thêm món riêng" (`?owner=branch`) · ผู้จัดการเห็นแค่ของร้าน (เหมือนหมวด)
- [ ] **Step 3: หน้าเมนู `/admin/menu/item/[id]`** — อ่าน `searchParams.owner` ตอนสร้าง ·
  `redirect("/admin/menu")` เมื่อ **ไม่มีสิทธิ์ทั้งสองอย่าง** (`!canEditMenu`) · ส่วนข้อมูลเมนู: ถ้า `owner === "chain" && !canEditChainMenu` → แสดงแบบอ่านอย่างเดียว
  (ชื่อ · ราคาเชน `formatMoney(item.basePrice, menuCurrency)` · สถานี · กลุ่ม) ไม่ render ฟอร์ม · ป้ายสกุลราคาในฟอร์มใช้ `menuCurrency` เมื่อเป็นของเชน ·
  dropdown สถานี `name="stationCode"` ค่าเป็น `code` ·
  **กล่องใหม่ "Tại nhà hàng này"** (เฉพาะของเชน · ต้อง `canEditMenu`): checkbox `offered` · ช่องราคาของร้าน (ว่าง = ใช้ราคาเชน · placeholder = ราคาเชนถ้าสกุลตรง) ·
  บรรทัดสถานะ `menu.reason.*` ของร้านนี้ · ปุ่มบันทึก → `saveMenuItemBranchSettingAction` ·
  กล่อง "Ngừng bán toàn chuỗi" (เฉพาะ `canEditChainMenu` + ของเชน) → `setChainStoppedAction`
- [ ] **Step 4: หน้าหมวด / กลุ่มตัวเลือก** — ส่ง `owner` จาก `?owner=` ตอนสร้าง · ของเชนที่แก้ไม่ได้ → อ่านอย่างเดียว ·
  `/admin/modifiers/[id]` ของเชน: ใต้ฟอร์มกลุ่ม เพิ่มกล่อง "Giá tại nhà hàng này" หนึ่งแถวต่อตัวเลือก (ชื่อ · ราคาเชน · ช่องราคาร้าน) → `saveModifierBranchPriceAction`
- [ ] **Step 5: `lib/audit-log.ts`** — ตาราง `AUDIT_ACTION_KEYS` ใช้ชื่อ action ที่ `menu-admin.ts` **เขียนจริง** (ของเดิมใส่ `menu.item.upsert` ซึ่งไม่มีใครเขียน → แถวเมนูขึ้นชื่อดิบมาตลอด):
  `menu.menuItem.create|update|groups|availability|reorder|delete|branch_setting|chain_stop` · `menu.category.*` · `menu.modifierGroup.*` · `menu.modifier.*` ที่มีจริง
  → คีย์เดิม (`audit.action.menu_item_upsert` ฯลฯ) + ใหม่ `audit.action.menu_branch_setting` ("Giá / trạng thái bán tại nhà hàng" / "Restaurant price / on-sale setting") ·
  `audit.action.menu_chain_stop` ("Ngừng bán toàn chuỗi" / "Stopped across the chain") · ลบ 6 บรรทัดชื่อผิดเดิม
- [ ] **Step 6: i18n หน้าจอ** (vi / en):
  `admin.menu.ownerChain` "Chuỗi"/"Chain" · `admin.menu.ownerBranch` "Riêng"/"This restaurant" · `admin.menu.priceOverride` "Giá riêng"/"Own price" ·
  `admin.menu.noPrice` "Chưa có giá"/"No price" · `admin.menu.addChainItem` "Thêm món chung"/"Add chain item" · `admin.menu.addBranchItem` "Thêm món riêng"/"Add restaurant item" ·
  `admin.menu.addChainCategory` · `admin.menu.addBranchCategory` (ทำนองเดียวกัน) ·
  `admin.item.branchTitle` "Tại nhà hàng này"/"At this restaurant" · `admin.item.offered` "Bán món này"/"Sell this item" ·
  `admin.item.branchPrice` "Giá tại nhà hàng này (để trống = giá của chuỗi)"/"Price here (blank = chain price)" ·
  `admin.item.chainReadOnly` "Món của chuỗi — chỉ chủ chuỗi sửa được"/"Chain item — only the chain owner can edit" ·
  `admin.item.chainStopTitle` "Ngừng bán toàn chuỗi"/"Stop selling in every restaurant" · `admin.item.chainStop` / `admin.item.chainResume` ·
  `admin.modifier.branchPrices` "Giá tại nhà hàng này"/"Prices at this restaurant" ·
  `menu.reason.chain_stopped` "Chuỗi ngừng bán"/"Stopped by chain" · `menu.reason.not_offered` "Không bán ở đây"/"Not sold here" ·
  `menu.reason.sold_out` "Hết hàng"/"Sold out" · `menu.reason.no_price` "Chưa có giá"/"No price" · `menu.reason.no_station` "Không có khu bếp"/"No kitchen station"
- [ ] **Step 7:** `npx tsc --noEmit` ผ่านทั้งโปรเจกต์ · `npx eslint app lib components scripts` 0 error · `npm run smoke:i18n` ผ่าน
- [ ] **Step 8:** `git add -A app lib`

### Task 6: ตรวจทั้งหมด · จอจริง · เอกสาร

- [ ] **Step 1:** `npm run build` · smoke ทั้ง **20 ชุด** (19 เดิม + `smoke:chain-menu`) รวม PASS/FAIL
- [ ] **Step 2: วัดจอสองภาษา** (build จริง port 3002) — cookie `001 admin` (HQ) · `101 admin` (Q7) · `102 pos` (Q7):
  `/admin/menu` (HQ + Q7) · `/admin/menu/item/<เมนูเชน>` (001 และ 101) · `/admin/menu/item/new?owner=branch` (101) · `/admin/modifiers/<กลุ่มเชน>` ·
  `/pos` → หน้าโต๊ะ Q7 `seed-q7-table-c1` · `/t/q7c1hx` (ลูกค้า Q7)
- [ ] **Step 3: ภาพหน้าจอเปิดดูจริง** — หลังร้าน Q7 เห็นป้าย Chuỗi · ของหวานมีเหตุผล "Không có khu bếp" · ผู้จัดการ Q7 เห็นเมนูเชนแบบอ่านอย่างเดียว + กล่อง "Tại nhà hàng này" ·
  POS/ลูกค้า Q7 ไม่มีของหวาน · ราคาร้านที่ตั้งทดสอบโผล่ถูกที่ (ตั้งผ่านจอแล้วล้างกลับ)
- [ ] **Step 4: เอกสาร** —
  `CLAUDE.md` §2 ข้อ "ทุกตารางที่ผูกร้านมี `branchId` · ทุก query กรอง `staff.branchId`" เติม "**ยกเว้นตารางเมนู: กรองด้วย `menuScopeFor()` · ราคา/ขายได้ไหมตัดสินที่ `menu-resolve.ts` ที่เดียว**" ·
  `lib/server/CLAUDE.md` หัวข้อเมนู: กฎเจ้าของแถว · ค่าตั้งร้าน · สถานีด้วยรหัส · สกุลเงินเมนู (ข้อยกเว้น 0) · และแก้บรรทัดล้าสมัย "บอกบนจอตรง ๆ ว่ายังไม่มีแทน" ให้ตรงกฎใหม่ของ `app/CLAUDE.md` ·
  `prisma/CLAUDE.md`: `branchId = null` ของตารางเมนู = ของเชน · `MenuItem.stationCode` · `Tenant.menuCurrency` · seed เมนูเป็นของเชน ·
  รายงาน `archive/report/2026-09-24-chain-menu.md` · `CLAUDE.md` §6-7 (ขั้นที่ 2 ✅ · ถัดไปขั้นที่ 3)
- [ ] **Step 5:** รายงานผู้ใช้ · ขอคำสั่ง commit/merge
