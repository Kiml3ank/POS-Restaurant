# รอบขายเป็นของจุดขาย + ป้าย "khu chế biến" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (ผู้ใช้เลือก native แล้ว). Steps use checkbox (`- [ ]`) syntax.

**Goal:** โค้ด/ERD เรียกรอบขายว่า `ServiceSession` ของ `SalePoint` (ฐานไม่เปลี่ยน) และจอไม่มีคำว่า bếp/kitchen

**Architecture:** เปลี่ยนชื่อที่ชั้น Prisma ด้วย `@@map`/`@map` แล้วให้ `tsc` ไล่ทุกจุดที่ใช้ชื่อเก่า · ป้ายจอแก้ใน `lib/i18n` + เคสตรึงใน `smoke:i18n`

**Spec:** `archive/report/2026-09-24-plan-service-session-design.md`

## Global Constraints

- **ฐานข้อมูลไม่เปลี่ยน** — ไม่มีโฟลเดอร์ migration ใหม่ · `migrate diff --from-config-datasource --to-schema` ต้องว่าง
- คงชื่อ: `tableCode` · URL `/t/<code>` · cookie `pos_table_session` · realtime event (`tableId` · `?table=`) · คีย์ i18n · route `/kds` · `table-move.ts`
- smoke: เปลี่ยนเฉพาะชื่อ (import/accessor/field) **ห้ามแก้ค่าคาดหวัง/เงื่อนไข** · จำนวนเคสเดิมต้องเท่าเดิม
- ชื่อสถานีใน seed ("Bếp nóng" ฯลฯ) คงเดิม
- ไม่ commit ระหว่าง task · สาขา `feat/service-session`

## Review Focus

1. **Cookie ใบเดิมของลูกค้า** ต้องใช้ต่อได้หลัง deploy (ชื่อ cookie/รูป token ไม่เปลี่ยน) → Task 4 Step 3
2. **ประโยค vi ที่แทนคำแล้วแปลก** ("gửi chế biến" ในบริบทที่ควรเป็น "gửi đi chế biến") → Task 1 Step 4 อ่าน diff ทีละบรรทัด
3. **index/FK name drift** เมื่อเปลี่ยนชื่อ field → Task 2 Step 3 (drift ต้องว่าง)
4. **realtime event ยังมี `tableId`** — ห้ามถูกเปลี่ยนตามไปโดย find/replace → Task 3 Step 4 grep `lib/realtime-events.ts` ไม่ถูกแตะ
5. **include/select ที่ใช้ชื่อ relation `table`/`tableSession`** ในไฟล์ที่ใช้ร่วมกัน (`bill-screen.tsx` · `receipt-document.tsx`) — tsc จับได้ แต่ต้องดูจอจริง → Task 4 ภาพหน้าจอ

---

### Task 0: เตรียม

- [ ] `git switch -c feat/service-session` · หยุด dev server ถ้าเปิดอยู่

### Task 1: ป้าย "bếp" → "chế biến" (vi) · "kitchen" → "prep" (en)

**Files:** `scripts/smoke-i18n.ts` (หัวข้อ 6) · `lib/i18n/vi.ts` · `lib/i18n/en.ts`

- [ ] **Step 1: เคสที่ต้องพังก่อน** — ต่อท้ายหัวข้อ 6:
```ts
  /**
   * สถานี/จอทำอาหารเรียกให้กว้างกว่า "ครัว" (feedback อาจารย์ ขั้นที่ 3) — ร้านชานม/เบเกอรี่ไม่มี "bếp"
   * ชื่อสถานีที่ร้านตั้งเอง ("Bếp nóng") เป็นข้อมูล ไม่อยู่ในพจนานุกรม จึงไม่โดนกฎนี้
   */
  const kitchenVi = viKeys.filter((key) => /bếp/i.test(viRecord[key]));
  check("vi: ไม่มีคำว่า bếp (ใช้ chế biến)", kitchenVi.length === 0, kitchenVi.join(", "));
  const kitchenEn = enKeys.filter((key) => /kitchen/i.test(enRecord[key]));
  check("en: ไม่มีคำว่า kitchen (ใช้ prep)", kitchenEn.length === 0, kitchenEn.join(", "));
```
- [ ] **Step 2:** `npm run smoke:i18n` → FAIL 2 (vi ~66 คีย์ · en ~52 คีย์)
- [ ] **Step 3: แก้คำ** — ไล่ `grep -n "bếp" lib/i18n/vi.ts` / `grep -ni kitchen lib/i18n/en.ts` **แก้ทีละบรรทัดด้วยมือตามตาราง spec §4**
  (ไม่ใช้ find/replace แบบกลไก — คำนำหน้า/ลำดับคำต่างกันตามประโยค) · ใช้สคริปต์แทนได้เฉพาะคู่ที่ตายตัว: `khu bếp`→`khu chế biến` ·
  `Khu bếp`→`Khu chế biến` · `Màn hình bếp`→`Màn hình chế biến` · `màn hình bếp`→`màn hình chế biến` · `Chờ bếp`→`Chờ chế biến` ·
  `kitchen station`→`prep station` · `Kitchen station`→`Prep station` · `kitchen display`→`prep display` · `Kitchen display`→`Prep display` · ที่เหลือแก้มือ
- [ ] **Step 4:** อ่าน `git diff lib/i18n` ทุกบรรทัด — ประโยคต้องเป็นภาษาที่คนพูดจริง · `smoke:i18n` PASS · `npx tsc --noEmit`

### Task 2: schema เปลี่ยนชื่อ (ฐานไม่เปลี่ยน)

**Files:** `prisma/schema.prisma`

- [ ] **Step 1:** แก้ตามตาราง spec §3 — `model TableSession` → `model ServiceSession` + `@@map("table_sessions")` (มีอยู่แล้ว คงไว้) ·
  `model RestaurantTable` → `model SalePoint` (`@@map("restaurant_tables")` คงไว้) · enum สองตัวเปลี่ยนชื่อ + เติม `@@map("<ชื่อเดิม>")` ·
  field `tableId`/`tableSessionId` → ชื่อใหม่ + `@map("<ชื่อเดิม>")` · relation field (`table` → `salePoint` · `tableSession` → `serviceSession` ·
  `sessions` → `serviceSessions` · `Branch.tables` → `salePoints` · `Branch.tableSessions` → `serviceSessions` · relation ชื่ออื่นใน `Staff`/`Order`/`Payment` ตามโมเดลใหม่)
  · `@@index([tableId, status])` → `@@index([salePointId, status])` (ชื่อฐานเดิม) · คอมเมนต์ `///` ที่เรียก "โต๊ะ" ในความหมายรอบขาย → "จุดขาย"
- [ ] **Step 2:** `npx prisma validate` · `npx prisma generate`
- [ ] **Step 3: drift ต้องว่าง** — `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` → `-- This is an empty migration.`
  (ถ้ามี `RENAME CONSTRAINT`/`INDEX` = เติม `map: "<ชื่อเดิม>"` ให้ index/relation นั้น แล้วรันซ้ำ)
- [ ] **Step 4:** `npx tsc --noEmit 2>&1 | grep -oE "^[^ ]+\.tsx?\(" | sort | uniq -c > <workspace>/tsc-task2.txt` = เช็กลิสต์ของ Task 3

### Task 3: โค้ดใช้ชื่อใหม่ (tsc เป็นคนนำทาง)

**Files:** ทุกไฟล์ใน `tsc-task2.txt` + `git mv lib/server/table-session.ts lib/server/service-session.ts`

- [ ] **Step 1: ชั้นธุรกิจ** — `git mv` ไฟล์ · แทน import path `@/lib/server/table-session` → `@/lib/server/service-session` ทุกไฟล์ ·
  เปลี่ยนชื่อฟังก์ชัน 7 ตัว (spec §3) ที่ประกาศและทุกที่เรียก · `prisma.tableSession` → `prisma.serviceSession` · `prisma.restaurantTable` → `prisma.salePoint` ·
  `tx.` แบบเดียวกัน · field/relation ใน where/include/select/data (`tableId` ที่เป็นคอลัมน์ของ ServiceSession/Order → `salePointId` ·
  `tableSessionId` → `serviceSessionId` · `table:` → `salePoint:` · `tableSession:` → `serviceSession:`) ·
  type `TableSessionStatus`/`TableStatus` → ชื่อใหม่ · **ไม่แตะ `tableId` ที่เป็นพารามิเตอร์/ตัวแปร/realtime event** (แก้เฉพาะที่ tsc ชี้)
- [ ] **Step 2:** `npx tsc --noEmit` — `lib/` ต้องไม่มี error
- [ ] **Step 3: app · components · scripts · seed** — แบบเดียวกันจน `npx tsc --noEmit` ผ่านทั้งโปรเจกต์ ·
  `package.json` ไม่ต้องแก้ (ชื่อสคริปต์คงเดิม) · `seed.ts`: `prisma.restaurantTable.upsert` → `prisma.salePoint.upsert`
- [ ] **Step 4: ตรวจว่าไม่เปลี่ยนเกิน** — `git diff --stat lib/realtime-events.ts lib/table-session-cookie.ts` ต้องว่าง (หรือไฟล์ cookie ชื่อจริงตาม `lib/*-cookie.ts`) ·
  `grep -rnwE "TableSession|RestaurantTable|tableSessionId|TableSessionStatus|TableStatus" app lib scripts components prisma/seed.ts --include=*.ts --include=*.tsx`
  เหลือเฉพาะคอมเมนต์ที่อธิบายชื่อฐาน (แก้คอมเมนต์ที่เหลือให้ใช้ชื่อใหม่)
- [ ] **Step 5:** `npx eslint app lib components scripts` · smoke ทั้ง 20 ชุด — **จำนวนเคสแต่ละชุดเท่าเดิม** (i18n +2)

### Task 4: ตรวจจอ · cookie เดิม · เอกสาร

- [ ] **Step 1:** `npm run build` · drift ว่างอีกรอบ
- [ ] **Step 2:** วัดจอสองภาษา (`/kds` · `/pos` · หน้าโต๊ะ · หน้าคิดเงินของบิลที่มีของ · `/admin/settings` · ลูกค้า `/t/a1x7qk`) + ภาพหน้าจอเปิดดู: จอครัว · ป้ายสถานีในหน้าตั้งค่า · POS
- [ ] **Step 3: cookie ใบเดิม** — ก่อน build ใหม่ (บน `main`): `npm run -s dev:session a1x7qk` เก็บ token → หลัง build สาขานี้: curl `/t/a1x7qk` ด้วย cookie นั้น → เห็นเมนู (ไม่ใช่ฟอร์มเปิดโต๊ะ) → `dev:reset-table a1x7qk`
- [ ] **Step 4: เอกสาร** — CLAUDE.md ทุกไฟล์: แทนชื่อเก่า (`TableSession` → `ServiceSession` ฯลฯ ในกฎ · `openOrJoinTableSession()` → ชื่อใหม่ ฯลฯ) ·
  `prisma/CLAUDE.md` เพิ่มตาราง "ชื่อในโค้ด ↔ ชื่อในฐาน" · `docs/do-an-2/phan-2-chuong-2-mo-ta-bai-toan.md` ชื่อใหม่ + ย่อหน้าทางเลือกที่ไม่เลือก ·
  รายงาน `archive/report/2026-09-24-service-session.md` · `CLAUDE.md` §6-7 (ขั้นที่ 3 ✅ · ถัดไปขั้นที่ 4)
