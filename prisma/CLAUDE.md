# prisma — schema · migration · seed

โหลดเมื่อทำงานในโฟลเดอร์นี้ · กฎทั้งระบบอยู่ที่ `CLAUDE.md` ราก

## Prisma 7 ต่างจากที่ e-book เขียน

1. datasource ไม่มี `url` ใน `schema.prisma` — อยู่ที่ `prisma.config.ts` ซึ่งต้อง `import "dotenv/config"` บรรทัดแรก
2. generator เป็น `provider = "prisma-client"` output `lib/generated/prisma` → import จาก `@/lib/generated/prisma/client`
3. `new PrismaClient()` ต้องได้ adapter เสมอ (`new PrismaPg({ connectionString })`) ไม่งั้น `instantiated without any options`

## migration

- **สร้างด้วย `--create-only` แล้วอ่าน SQL ก่อน apply เสมอ**
- เปลี่ยนชนิดคอลัมน์ต้องเขียน cast เอง (generator เลือก DROP+CREATE ซึ่งล้างค่าเดิม — เกิดกับ `Branch.currency` String→enum)
- เพิ่มคอลัมน์ NOT NULL ให้ตารางที่มีแถว: เติมค่าก่อนแล้วค่อย `SET NOT NULL`
- partial unique index ประกาศใน schema ไม่ได้ ต้องเขียน SQL เอง (`shifts (branchId) WHERE status = 'OPEN'`)
- **ตรวจ drift:** `migrate dev --create-only --name drift_check` — ไม่มี drift จะได้โฟลเดอร์ที่มีแค่
  `-- This is an empty migration.` (ไม่ได้พิมพ์ "Already in sync") → อ่านแล้วลบโฟลเดอร์ทิ้ง
- หลัง migrate/generate ถ้า dev server เปิดอยู่ต้องรีสตาร์ท · หลัง migration ที่เพิ่มข้อมูลเชน/สาขาต้อง `npm run db:seed`

## เหตุผลของ schema ที่อ่านจากโค้ดไม่ออก

- เงินทุกคอลัมน์เป็น `Int` หน่วยย่อยของสกุลสาขา · อัตราเป็น basis points (`…Bp`)
- **ชื่อในโค้ด ≠ ชื่อในฐาน (ขั้นที่ 3 · `@@map`/`@map`)** — `ServiceSession` = ตาราง `table_sessions` · `SalePoint` = `restaurant_tables` ·
  `ServiceSessionStatus` = enum `TableSessionStatus` · `SalePointStatus` = `TableStatus` · `salePointId` = คอลัมน์ `tableId` ·
  `serviceSessionId` = `tableSessionId` — **ห้ามลบ `@map`** (ฐานจะถูกสั่ง rename/drop) · raw SQL ต้องใช้ชื่อฐาน
- `tableCode` unique **ทั้งระบบ** (resolve จาก URL ก่อนรู้สาขา) และหมุนได้
  · `Tenant.slug` unique ทั้งระบบด้วยเหตุผลเดียวกัน และไม่ใช่ความลับ
- `Station` เป็นตารางไม่ใช่ enum (แต่ละสาขาจัดครัวต่างกัน)
- คอลัมน์ `…Snapshot` = ค่า ณ เวลาสั่ง ห้าม join อ่านเมนูสด · `Order`/`Payment`/`Receipt` snapshot อัตราและผู้ขายไว้
- `Staff.tenantId` ซ้ำกับ `branch.tenantId` โดยตั้งใจ (unique ข้ามตารางไม่ได้) — ตัวสร้างพนักงานต้องตั้งจากสาขาเดียวกันเสมอ
- **นโยบาย `onDelete`:** Cascade เฉพาะสายเจ้าของที่ไม่มีเงินผูก · Restrict ทุกจุดที่ชนประวัติบิล (เมนูที่เคยถูกสั่งใช้
  `isAvailable=false` แทนการลบ) · SetNull เฉพาะ attribution · **⚠ `ServiceSession.salePointId` เป็น Cascade** — ลบโต๊ะต้องนับรอบเอง
- **ตารางเมนูสี่ตาราง: `branchId = null` = ของเชน** · `MenuItem.stationCode` (รหัส ไม่ใช่ FK — สถานีเป็นของร้าน) ·
  `Tenant.menuCurrency` = สกุลของราคาเชน · ค่าตั้งต่อร้านอยู่ใน `menu_item_branch_settings` / `modifier_branch_settings` (Cascade ได้ ไม่มีเงินผูก)
- `AuditLog` เขียนอย่างเดียว · `StaffSession` คือตัวตัดสินว่า session ใช้ได้ (cookie เก็บแค่ `jti`)
- `MenuImage` (2026-09-26) เก็บ bytes รูปเมนูใน `BYTEA` — ไม่ใช่ `public/` (Next เสิร์ฟเฉพาะไฟล์ตอน build · Vercel ไม่มีดิสก์) ·
  ไม่มี FK ไป `MenuItem` (ผูกผ่าน URL ใน `imageUrl`) · Tenant → Cascade · คนอัป → SetNull · **query ที่ไม่ได้เสิร์ฟไฟล์ห้าม select `data`**
- `CustomerDevice` (ขั้นที่ 4) = เครื่องลูกค้าที่ **ยินยอมแล้ว** ต่อเชน · unique `(tenantId, keyHash)` · `keyHash` = SHA-256 ของกุญแจใน cookie
  · **ไม่มีคอลัมน์ user-agent/IP โดยตั้งใจ** ห้ามเพิ่ม · `Order.customerDeviceId` SetNull (ลบเครื่องแล้วบิลอยู่ครบ) · Tenant → Cascade

- **`Promotion` (2026-09-29)** ของเชนเสมอ · ตารางเชื่อม `PromotionItem`/`PromotionCategory`/`PromotionBranch` Cascade ได้ (ไม่มีเงินผูก) ·
  `OrderItem.promotionId` SetNull + `promotionNameSnapshot` + `unitDiscount` (default 0 — แถวเก่าถูกต้องโดยไม่ต้องย้ายข้อมูล) ·
  `startDay`/`endDay` เป็นสตริง "YYYY-MM-DD" ตามวันของร้าน · `weekdays` bitmask จันทร์=1 … อาทิตย์=64 · `endMinute` ไม่รวม

## seed (`prisma/seed.ts`)

- upsert ตาม id ตายตัว สั่งซ้ำได้ · hash PIN ด้วย `hashPin()` จาก `lib/server/pin.ts` (รันผ่าน tsx react-server)
- เชน `sen-vang` · สาขา `HQ` + `Q7` · แถว `DocumentCounter` ทุกชุดใน `DOCUMENT_SERIES` (ขาดแล้วรับเงินครั้งแรกล้ม)
- `sortOrder` ของตัวเลือกมาจากลำดับในอาร์เรย์ — **ตัวเลือกใหม่ต่อท้ายเสมอ** · "ไม่มีสถานีครัว" = `stationCode = null` ไม่ใช่แถว
- **เมนูใน seed เป็นของเชน** (`branchId: null` · `tenantId`) · `Tenant.menuCurrency = VND` · Q7 ไม่มีสถานี DESSERT โดยตั้งใจ (ของหวานขายไม่ได้ที่ Q7)
- ชื่อหลักของข้อมูลเมนูเป็นภาษาอังกฤษ (เวียดนาม/ลาวอยู่ใน `translations`) · บิลเก่าไม่กระทบเพราะเก็บ `nameSnapshot`
- คำแปลจาน: อังกฤษใน `MENU_EN` (seed.ts) + ไทย/ลาว/จีน/เกาหลีใน `seed-dish-translations.ts` (ครบ 31 จาน · 2026-11-07) ·
  **seed เขียนทับ `translations` ทุกครั้ง** — คำที่แก้ในหลังร้านหายเมื่อสั่ง `db:seed` ซ้ำ · จานใหม่ใน seed ต้องเพิ่มคำแปลทั้งสองไฟล์
- `Modifier.imageUrl` (2026-12-21) = URL `/api/menu-images/<id>` แบบเดียวกับ `MenuItem.imageUrl` · ไอคอนระดับเผ็ด/หวานก็เก็บเป็นรูป (ไม่มีคอลัมน์ไอคอน) · seed ไม่เติมรูป — ใช้ `scripts/import-modifier-images.ts`
- `MenuImage.isCutout` (2026-12-21) = รูปตัดพื้นหลัง คำนวณตอน `saveMenuImage()` เท่านั้น (ไม่รับจากฟอร์ม) · รูปเก่าก่อน migration เป็น false ทั้งหมด
