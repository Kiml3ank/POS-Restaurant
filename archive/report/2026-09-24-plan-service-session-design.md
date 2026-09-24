# รอบขายเป็นของจุดขาย ไม่ใช่ของโต๊ะ + ป้าย "khu chế biến" (spec · ขั้นที่ 3 ของ feedback อาจารย์)

> **สถานะ:** spec รอผู้ใช้ตรวจ ยังไม่มีโค้ด
> **วันที่:** 2026-09-24
> **ที่มา:** `2026-09-22-advisor-feedback-fnb-scope.md` §3 · ทางที่ผู้ใช้อนุมัติในแชต 2026-09-24:
> **เปลี่ยนชื่อในโค้ด คงชื่อในฐาน · ไม่ทำให้โต๊ะเป็นค่าว่างได้** · สาขา git `feat/service-session`

## 1. เป้าหมาย

อาจารย์: ดีไซน์ต้องไม่หมุนรอบ `TableSession` — โครงคือ `Tenant → Branch → Service Session → Order → OrderItem`
และ **มีแต่ DINE_IN ที่ต้องมีโต๊ะ** · สถานีครัวเรียกให้กว้าง ("khu chế biến": ครัวร้อน · บาร์ · เคาน์เตอร์ขนม)

**ความหมายถูกอยู่แล้ว ชื่อหลอก:** กติกาของช่องทางอยู่ที่ `lib/sale-point.ts` ที่เดียว · เคาน์เตอร์ซื้อกลับเป็นแถว `kind = COUNTER`
แต่ตารางชื่อ `RestaurantTable` และรอบชื่อ `TableSession` · งานนี้ **เปลี่ยนชื่อให้ตรงความหมาย ไม่เปลี่ยนพฤติกรรม**

**ความสำเร็จ:** ในโค้ด/ERD/เล่ม รอบขายคือ `ServiceSession` ที่เป็นของ `SalePoint` (โต๊ะ · เคาน์เตอร์ · ช่องไรเดอร์) ·
ไม่มี migration ที่ย้ายข้อมูล (ฐานไม่เปลี่ยนเลย — drift ว่าง) · smoke 20 ชุดผ่านโดยไม่ผ่อนเงื่อนไขใด · จอไม่มีคำว่า "bếp"/"kitchen" เหลือ

## 2. สิ่งที่ตัดสินแล้ว

- **ชื่อใหม่ในโค้ด ชื่อเดิมในฐาน** ด้วย `@@map`/`@map` ของ Prisma — ไม่มี `ALTER TABLE` · ไม่มีความเสี่ยงต่อข้อมูล · สลับกลับได้ด้วย `git revert`
- **รอบขายยังต้องมีจุดขายเสมอ (ไม่ nullable)** — เมื่อตารางชื่อ `SalePoint` ประโยค "ทุกรอบเป็นของจุดที่ขาย · มีแต่จุด DINE_IN ที่เป็นโต๊ะ"
  ตรงกับที่อาจารย์ขอพอดี · ทำให้ว่างได้ = `session.salePointId!` กระจายทั่วโค้ดเพื่อฟีเจอร์ที่ไม่มี (ขายโดยไม่มีจุดขายเลย)
  → บันทึกในเล่มเป็น "ทางเลือกที่พิจารณาแล้วไม่เลือก"

## 3. ตารางเปลี่ยนชื่อ

| เดิม (โค้ด) | ใหม่ (โค้ด) | ฐาน (คงเดิม) |
|---|---|---|
| model `TableSession` | **`ServiceSession`** | `@@map("table_sessions")` |
| model `RestaurantTable` | **`SalePoint`** | `@@map("restaurant_tables")` |
| enum `TableSessionStatus` | **`ServiceSessionStatus`** | `@@map("TableSessionStatus")` |
| enum `TableStatus` | **`SalePointStatus`** | `@@map("TableStatus")` |
| `TableSession.tableId` · relation `table` | **`salePointId`** · `salePoint` | `@map("tableId")` |
| `Order.tableSessionId` · `tableSession` | **`serviceSessionId`** · `serviceSession` | `@map("tableSessionId")` |
| `Order.tableId` · `table` | **`salePointId`** · `salePoint` | `@map("tableId")` |
| `Payment.tableSessionId` · `tableSession` | **`serviceSessionId`** · `serviceSession` | `@map("tableSessionId")` |
| `Branch.tables` · `Branch.tableSessions` | **`salePoints`** · **`serviceSessions`** | (relation ไม่มีคอลัมน์) |
| relation อื่นที่ชี้สองโมเดลนี้ (Staff ฯลฯ) | ตั้งชื่อตามโมเดลใหม่ | — |
| `prisma.tableSession` · `prisma.restaurantTable` | `prisma.serviceSession` · `prisma.salePoint` | — |
| `lib/server/table-session.ts` | **`lib/server/service-session.ts`** | — |
| ฟังก์ชันที่มีคำว่า `TableSession` | แทนด้วย `ServiceSession` (`openOrJoinServiceSession` · `closeServiceSession` · `moveServiceSession` · `mergeServiceSessions` · `canMoveServiceSession` · `openServiceSession` · `readServiceSessionToken`) | — |

**คงชื่อเดิมโดยตั้งใจ** (มีเหตุผลภายนอกโค้ด):
- `tableCode` + URL `/t/<code>` — **QR ที่พิมพ์ติดโต๊ะไปแล้ว** ห้ามเปลี่ยน
- cookie `pos_table_session` — cookie ของลูกค้าที่นั่งอยู่ตอน deploy ต้องใช้ต่อได้
- รูปแบบ realtime event (`tableId` ในข้อความ · `?table=` ใน URL ของ SSE) — สัญญาระหว่าง server กับหน้าที่เปิดค้าง
- คีย์ i18n (`pos.table.*` ฯลฯ) — ชื่อคีย์ไม่ขึ้นจอ
- ฟังก์ชันที่ไม่มีคำว่า `TableSession` ในชื่อ (`getPosTables` · `upsertTable` · `deleteTable` · `rotateTableCode` · `showsInTableMap` ·
  `getTableBill` · `openTableByStaff`) และไฟล์ `table-move.ts` (ย้าย/รวมทำได้เฉพาะ DINE_IN — "โต๊ะ" ถูกความหมาย) — ไม่ไล่เปลี่ยน
  (raw SQL ที่แตะสองตารางนี้: ไม่มี — ตรวจแล้ว มีแค่ `pg_notify`)
- ชื่อตัวแปรท้องถิ่น (`table` · `session`) — ไม่ไล่เปลี่ยน

## 4. ป้ายบนจอ: "bếp" → "chế biến"

| ความหมาย | vi เดิม | vi ใหม่ | en ใหม่ |
|---|---|---|---|
| สถานี (Station) | khu bếp | **khu chế biến** | **prep station** |
| จอ KDS | Màn hình bếp | **Màn hình chế biến** | **Prep display** |
| สถานะของที่รอทำ | Chờ bếp | **Chờ chế biến** | **Waiting for prep** |
| กำลังทำ | Bếp đang làm | **Đang chế biến** | **In prep** |
| ส่งเข้าครัว (ปุ่ม/ข้อความ) | gửi bếp | **gửi chế biến** | **send to prep** |

- กฎ: **`vi.ts` ไม่มีคำว่า "bếp"** · **`en.ts` ไม่มีคำว่า "kitchen"** — ตรึงด้วย `smoke:i18n` หัวข้อ 6
- ประโยคที่เปลี่ยนแล้วอ่านไม่เป็นธรรมชาติ ให้เรียบเรียงใหม่ ไม่แทนคำแบบกลไก (อ่าน diff ทีละบรรทัด)
- **ชื่อสถานีใน seed ("Bếp nóng" · "Bếp bánh") คงเดิม** — เป็นชื่อเฉพาะของสถานีที่ร้านตั้งเอง ไม่ใช่คำของระบบ
- ชื่อ route (`/kds`) · ชื่อไฟล์ · ชื่อจอใน RBAC (`"kds"`) คงเดิม

## 5. การตรวจ

- **ฐานไม่เปลี่ยน:** `prisma migrate diff --from-config-datasource --to-schema` → ว่าง (ไม่มี migration ใหม่เลย)
- `tsc` เป็นเช็กลิสต์ของการเปลี่ยนชื่อ (ใช้ชื่อเก่าที่ไหน = error) · `eslint` · `build`
- smoke 20 ชุด — ปรับเฉพาะชื่อที่เรียก (import/accessor/field) · **ห้ามแก้ค่าที่คาดหวังหรือเงื่อนไข** · จำนวนเคสต้องเท่าเดิม + เคสใหม่ของหัวข้อ 4
- `grep -rnwE "TableSession|RestaurantTable|tableSessionId" app lib scripts components prisma/seed.ts` เหลือเฉพาะคอมเมนต์ที่อธิบายชื่อฐาน
- วัดจอสองภาษา: จอครัว · POS · ลูกค้า · หลังร้านตั้งค่า (ป้าย "khu chế biến") + ภาพหน้าจอเปิดดูจริง
- ลูกค้าที่มี cookie `pos_table_session` ใบเดิมยังสั่งได้ (สคริปต์ `dev:session` ออก token ก่อน deploy → curl หลัง build ใหม่)

## 6. เอกสาร

- `CLAUDE.md` · `lib/server/CLAUDE.md` · `app/CLAUDE.md` · `scripts/CLAUDE.md` · `prisma/CLAUDE.md` — แทนชื่อโมเดล/ฟังก์ชันเก่า + ตารางชื่อโค้ด↔ฐาน ใน `prisma/CLAUDE.md`
- `docs/do-an-2/phan-2-chuong-2-mo-ta-bai-toan.md` — ใช้ชื่อใหม่ + ย่อหน้า "ทางเลือกที่ไม่เลือก: รอบขายที่ไม่มีจุดขาย"
- รายงาน `archive/report/2026-09-24-service-session.md`

## 7. ไม่อยู่ในขั้นนี้

- ทำ `salePointId` เป็นค่าว่างได้ · เปลี่ยนชื่อตาราง/คอลัมน์ในฐาน · เปลี่ยนชื่อ route `/kds`
- ขั้นที่ 4 เก็บข้อมูลเครื่องลูกค้า — **จะผูกกับ `ServiceSession` ชื่อใหม่** (เหตุผลที่ต้องทำขั้นนี้ก่อน)

## 8. ความเสี่ยง

- **จำนวนจุดแก้เยอะ (~600 จุด ~60 ไฟล์)** → ให้ tsc เป็นคนหา · ทำทีละชั้น (schema → lib/server → app → scripts) · commit ไม่ได้จนกว่า tsc ผ่าน
- `include`/`select` ที่ใช้ชื่อ relation เป็นสตริงซ้อนลึก tsc จับได้ · **แต่ `Prisma.sql`/raw query ที่เขียนชื่อคอลัมน์เอง** tsc จับไม่ได้ → grep `\$queryRaw|\$executeRaw|Prisma.sql` ก่อนเริ่ม
- ชื่อ index/FK ที่ Prisma สร้างอิงชื่อฐาน → ไม่ควรเปลี่ยน · ถ้า drift ไม่ว่าง = ใส่ `map:` ให้ constraint นั้น
