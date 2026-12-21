# แผน: ขัดเกลาผังโต๊ะ POS ก่อนสอบป้องกัน — 2026-12-21

ผู้ใช้วางรายการไอเดีย UI ของจอผังโต๊ะ (`/pos`) · ผู้ใช้อนุมัติ "รอบเล็กหนึ่งรอบ" ตามที่ Claude เสนอ ·
เป้าหมาย: จออ่านง่ายและดูเสร็จสมบูรณ์ตอนสาธิตวิทยานิพนธ์ **โดยไม่แตะตรรกะธุรกิจ**

## ขอบเขต (ผู้ใช้อนุมัติ)

1. **เวลานั่ง** — มุมบนซ้ายของหน้าโต๊ะที่มีลูกค้า: "42 min" (จาก `session.openedAt` · เดินเองฝั่ง client ด้วย `<Elapsed>`)
2. **ป้าย "N ready" / "Wants the bill"** — ย้ายจากใต้โต๊ะไป **มุมบนขวาของหน้าโต๊ะ** ใหญ่ขึ้น คอนทราสต์สูง · กะพริบหนึ่งครั้งตอนโผล่
   (เคารพ `prefers-reduced-motion`)
3. **โต๊ะว่างไม่จมพื้น** — เส้นประเข้มขึ้น (`--color-neutral-400`) · ทุกโต๊ะบอกจำนวนที่นั่ง (ไม่ใช่แค่โต๊ะว่าง)
4. **แถบสถานะเป็นชิปกดกรองได้** — `● 2 ready · 1 wants the bill · 3 empty` · กดแล้วกรองผังด้วย `?filter=` (กดซ้ำ = ล้าง)
5. **ซื้อกลับเป็นปุ่มเล็กข้างหัวเรื่อง** แทนแถบเต็มความกว้าง (ยังเข้มทึบเมื่อมีของพร้อม · ยังบอกจำนวนบิลเปิด)
6. **แถบข้าง "Sẵn sàng phục vụ / Ready to serve" มีตัวเลข** จำนวนชิ้นที่พร้อมทั้งร้าน
7. **ตัวเลขเงินเรียงหลัก** (`tabular-nums`) · **คอนทราสต์**: "Empty" บนหน้าโต๊ะเดิม `opacity-60` ≈ 2.7:1 (ตก 4.5:1) → `--color-neutral-700` (≈ 6.6:1)

## ไม่ทำ (และเหตุผล)

- สีหลายสีตามสถานะ (ฟ้า/อำพัน/ม่วง) — ขัดกับ design "monochrome" (สถานะ = ความเข้ม · แดง = error เท่านั้น) ผู้ใช้เลือกคงไว้
- "จองแล้ว" + โซน (ในร้าน/ระเบียง) — ไม่มีระบบจอง/พิกัดโต๊ะ · ป๊อปโอเวอร์/พรีวิว · dark mode — ก้อนใหญ่ หลังสอบ
- "Reconnecting…" — มีแล้ว (โหมด "Tự tải lại" ของ `<LiveRefresh>`)
- หมายเหตุ: `ServiceSession.pax` มีอยู่จริง → "เติมเก้าอี้ตามจำนวนคน" ทำได้ภายหลังโดยไม่ต้องเพิ่มคอลัมน์ (นอกขอบเขตรอบนี้)

## ทางเลือกที่พิจารณา

- **กรองด้วย `?filter=` ฝั่ง server (เลือก)** — ลิงก์ธรรมดา ไม่มี state ฝั่ง client · refresh จาก SSE ยังคงตัวกรองไว้ใน URL
- กรองฝั่ง client (`useState`) — ต้องแปลงหน้าเป็น client component หรือแยกเกาะ · ตัวกรองหายเมื่อโหลดใหม่
- ตัวเลขแถบข้าง: นับใหม่ใน layout (query `SUM(quantity)` ของรายการ `READY`) — layout วาดใหม่ทุก refresh อยู่แล้ว (แบบเดียวกับลูกลอยเช็คบิล)

## กติกาที่ต้องคง

- ป้ายบนหน้าโต๊ะสีเข้ม (`alert`) ต้องอ่านออก → ป้ายพื้นขาว ตัวถ่าน · `<Elapsed>` ต้องปิดการเน้น "ช้า" (สีถ่านบนพื้นถ่าน = หาย)
- ข้อความใหม่เป็นคีย์ vi/en (`vi.ts` ต้นฉบับ) · ไม่ใช้คำ "chi nhánh" (smoke:i18n หัวข้อ 6)
- วัดจอสองภาษา: 1440x900 · iPad 1180x820 · มือถือ 390 — ดูภาพจริงทุกขนาด

---

# แผนลงมือ (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans · ทำทีละ Task · checkbox `- [ ]`

**Goal:** ผังโต๊ะ POS อ่านง่ายขึ้นตามขอบเขต 7 ข้อด้านบน โดยไม่แตะตรรกะธุรกิจ
**Architecture:** ตรรกะใหม่สองชิ้นเท่านั้น — ตัวกรองผัง (ฟังก์ชันล้วนใน `lib/`) + ตัวนับของพร้อม (query ใน `lib/server/serve-queue.ts`) ·
ที่เหลือเป็น JSX/CSS ของหน้า `/pos` · ตัวกรองอยู่ใน URL `?filter=` (ลิงก์ธรรมดา · SSE refresh แล้วคงอยู่)
**Tech Stack:** Next.js 16.2 (server components) · Prisma 7 · Tailwind v4 + `.pos-skin` ใน `globals.css` · smoke ด้วย `tsx`
**Spec:** ส่วนบนของไฟล์นี้

## Global Constraints

- สถานะ = ความเข้มสีถ่านเท่านั้น · แดงสำหรับ error เท่านั้น · ไม่เพิ่มสีใหม่
- ข้อความบนจอเป็นคีย์ใน `lib/i18n/vi.ts` (ต้นฉบับ) + `en.ts` · คอมเมนต์ในโค้ดภาษาไทย
- กฎใน `.pos-skin` ทับ utility ของ Tailwind → ค่าเฉพาะเขียนใน `globals.css` · ซ่อน/แสดงตามจอที่ `<div>` ครอบ
- client component ห้ามใช้ `Intl` · `lib/server/*` ขึ้นต้น `import "server-only"`
- เอกสาร/คอมเมนต์ห้ามเขียนคลาส Tailwind ที่มี `*`

## Review Focus

1. **`?filter=` ค่าแปลก ๆ** (`?filter=xyz`, `?filter=` ซ้ำสองตัว) → ผังแสดงครบเหมือนไม่มีตัวกรอง ไม่ 500 — ทดสอบใน Task 1
2. **ตัวกรองไม่มีโต๊ะตรง** (กด "ready" ตอนครัวเพิ่งเสิร์ฟหมด แล้ว SSE refresh) → ข้อความว่าง + ลิงก์ล้างตัวกรอง ไม่ใช่จอโล่ง — Task 3 ดูภาพ
3. **โต๊ะ alert (พื้นถ่าน) + เวลานั่งเกิน 12 นาที** → ตัวเลขยังขาวอ่านออก (`<Elapsed>` ห้ามเปลี่ยนเป็นสีถ่าน) — Task 3 ดูภาพ
4. **ของพร้อมของบิลที่จ่ายแล้วแต่ยังไม่ยก** → แถบข้างยังนับ (กติกาเดียวกับคิวเสิร์ฟ) — ทดสอบใน Task 2
5. **โต๊ะยาว 8 ที่ + ป้ายมุม + เวลานั่ง บนจอ 390** → ป้ายไม่ล้นขอบช่องกริด — Task 3 ดูภาพ

---

### Task 1: ตัวกรองผังโต๊ะ (ฟังก์ชันล้วน)

**Files:** Create `lib/table-map-filter.ts` · Test: `scripts/smoke-tables.ts` (ต่อท้ายก่อนบรรทัดสรุป)

**Interfaces — Produces:**
- `export type TableMapFilter = "ready" | "bill" | "empty"`
- `export function parseTableMapFilter(raw: string | string[] | undefined): TableMapFilter | null` — ค่าไม่รู้จัก/array = `null`
- `export function matchesTableMapFilter(table: { session: unknown | null; readyItems: number; billRequestedAt: Date | null }, filter: TableMapFilter | null): boolean`
  — `ready` = `readyItems > 0` · `bill` = `billRequestedAt !== null` · `empty` = `session === null` · `null` = true

- [ ] **Step 1: เขียนเคสใน smoke-tables**
  ```ts
  check("filter: ค่าที่รู้จัก", parseTableMapFilter("ready") === "ready" && parseTableMapFilter("empty") === "empty");
  check("filter: ค่าแปลก = null", parseTableMapFilter("xyz") === null && parseTableMapFilter(["ready","bill"]) === null && parseTableMapFilter(undefined) === null);
  const t = (o: Partial<{session: unknown; readyItems: number; billRequestedAt: Date | null}>) => ({ session: null, readyItems: 0, billRequestedAt: null, ...o });
  check("filter ready", matchesTableMapFilter(t({ session: {}, readyItems: 2 }), "ready") && !matchesTableMapFilter(t({ session: {} }), "ready"));
  check("filter bill", matchesTableMapFilter(t({ session: {}, billRequestedAt: new Date() }), "bill"));
  check("filter empty", matchesTableMapFilter(t({}), "empty") && !matchesTableMapFilter(t({ session: {} }), "empty"));
  check("ไม่กรอง = ทุกโต๊ะ", matchesTableMapFilter(t({ session: {} }), null));
  ```
- [ ] **Step 2:** `npm run smoke:tables` → ล้ม (import ไม่เจอ)
- [ ] **Step 3:** เขียน `lib/table-map-filter.ts` (ไม่มี `server-only` — หน้า server ใช้ แต่เป็นตรรกะล้วน)
- [ ] **Step 4:** `npm run smoke:tables` → `0 failed`

### Task 2: ตัวนับของพร้อมทั้งร้าน + ตัวเลขบนแถบข้าง

**Files:** Modify `lib/server/serve-queue.ts` · `app/(pos)/layout.tsx` · `app/(pos)/pos/_components/pos-sidebar.tsx` · `app/globals.css` · Test: `scripts/smoke-serve.ts`

**Interfaces — Produces:**
- `export async function countReadyItems(branchId: string): Promise<number>` — `SUM(quantity)` ของ `OrderItem` ที่ `status = READY`
  และ order `status notIn [DRAFT, CANCELLED]` และ `branchId` ตรง (กติกาเดียวกับ `getServeQueue` — ไม่สนว่าบิลจ่ายแล้ว)
- `PosSidebar` รับ prop ใหม่ `readyCount: number` → ป้ายตัวเลขบนโมดูล `serve` เมื่อ `> 0` (คลาส `.nav-count` ใน `globals.css`:
  pill ถ่านทึบตัวขาว · บนแถวที่ `current` (พื้นถ่าน) กลับเป็นพื้นขาวตัวถ่าน) · แสดงทั้งแถบกว้าง/แถบแคบ/แถบล่างมือถือ · `aria-label` ใช้คีย์ใหม่ `pos.module.readyCount` ("{count} món sẵn sàng" / "{count} ready")

- [ ] **Step 1: เคสใน smoke-serve** — อ่าน `before = await countReadyItems(branch.id)` ก่อนครัวกดพร้อม · หลังครัวกดพร้อม 2 ชิ้น:
  `check("นับของพร้อมเพิ่ม 2", (await countReadyItems(branch.id)) === before + 2)` · หลังกดเสิร์ฟแล้ว: `=== before` ·
  สาขาอื่น: `countReadyItems(other.id)` ไม่เปลี่ยนตลอดการทดสอบ (เทียบค่าเริ่ม/จบ — ฐาน dev อาจมีของพร้อมค้างอยู่ จึงเทียบส่วนต่าง ไม่ใช่ค่าตายตัว)
- [ ] **Step 2:** `npm run smoke:serve` → ล้ม
- [ ] **Step 3:** เขียน `countReadyItems` (`prisma.orderItem.aggregate({ _sum: { quantity } })` · null → 0)
- [ ] **Step 4:** `npm run smoke:serve` → `FAIL 0`
- [ ] **Step 5:** layout เรียก `countReadyItems(staff.branchId)` (รวมใน `Promise.all` เดียวกับของเดิม) ส่งให้ `PosSidebar` · เพิ่มคีย์ vi/en
- [ ] **Step 6:** `npx tsc --noEmit` → 0

### Task 3: หน้าผังโต๊ะ — ชิปกรอง · ซื้อกลับเล็ก · ป้ายมุม · เวลานั่ง · ที่นั่ง · คอนทราสต์

**Files:** Modify `app/(pos)/pos/page.tsx` · `app/(pos)/pos/_components/table-shape.tsx` · `components/elapsed.tsx` · `app/globals.css` · `lib/i18n/vi.ts` · `lib/i18n/en.ts`

**Interfaces — Consumes:** Task 1 (`parseTableMapFilter`, `matchesTableMapFilter`)
- `PosTableMapPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> })` (Next 16: `searchParams` เป็น Promise — อ่าน `node_modules/next/dist/docs` ยืนยันก่อน)
- `TableShape` รับ prop ใหม่ `corners?: { start?: ReactNode; end?: ReactNode }` → วาดเป็น `.table-corner-start` / `.table-corner-end` (absolute ในหน้าโต๊ะ · `.table-top` เพิ่ม `position: relative`)
- `Elapsed` รับ prop ใหม่ `lateAfterMinutes?: number | null` (ค่าตั้งต้น = `LATE_AFTER_MINUTES` เดิม · `null` = ไม่เน้น) — ผู้ใช้เดิมไม่ต้องแก้

ค่าที่กำหนด:
- **หัวจอ:** แถวเดียว `kicker` + `h1` ซ้าย · ขวา = ปุ่มซื้อกลับเล็ก (`.btn`; `btn-primary` เมื่อ `takeawayReady > 0` ไม่งั้น `btn-secondary` · ข้อความ "Mang về · 2 hóa đơn" ผ่านคีย์ใหม่) + `<LiveRefresh>` · ลบแถบซื้อกลับเต็มความกว้าง
- **h1** `text-[24px] lg:text-[32px]` (เดิม 28/40) · ตัว `kicker` บรรทัดสถานะเดิมถูกแทนด้วยแถวชิป
- **แถวชิป** (`.ink-row` ใต้หัว · ซ่อนชิปที่จำนวน 0 ยกเว้นตัวที่เลือกอยู่): `● {n} sẵn sàng` (ready) · `{n} gọi thanh toán` (bill) · `{n} bàn trống` (empty) ·
  ลิงก์ `?filter=x` · ตัวที่เลือก = `aria-current="true"` พื้นถ่าน · กดตัวที่เลือกซ้ำ = ลิงก์ `/pos` · ไม่มีอะไรรอเลย = ข้อความเดิม `pos.map.nothingWaiting`
- **ผังว่างหลังกรอง:** `<p>` คีย์ใหม่ `pos.map.filterEmpty` + ลิงก์ล้างตัวกรอง
- **หน้าโต๊ะ:** มุมบนซ้าย = `<Elapsed since={openedAt} lateAfterMinutes={null}>` 11px (เฉพาะโต๊ะเปิด) ·
  มุมบนขวา = ป้าย (`.table-badge`: พื้น `--color-bg` ตัวถ่าน เส้น 1px ถ่าน 13px หนา 800 · บนโต๊ะ `alert` อ่านออกเพราะพื้นขาว) — "Gọi thanh toán" มาก่อน "N sẵn sàng"
  · ลบ `.tag` สองตัวใต้โต๊ะ · `.table-badge` มี `animation: table-badge-pop 600ms ease-out 1` (scale 0.6→1.08→1) ใน `@media (prefers-reduced-motion: no-preference)`
- **ใต้โต๊ะ:** บรรทัดแรก = จำนวนที่นั่งทุกโต๊ะ (`pos.card.seats`) · ตามด้วยบรรทัดสถานะเดิม (preparing / cartPending / allServed)
- **คอนทราสต์:** "Empty" บนหน้าโต๊ะใช้ `text-[var(--color-neutral-700)]` แทน `opacity-60` · เงิน `tabular-nums`
- **โต๊ะว่าง:** `.table-shape[data-tone="free"] .table-top { border: 1.5px dashed var(--color-neutral-400) }`

- [ ] **Step 1:** อ่าน `node_modules/next/dist/docs` เรื่อง `searchParams` ของ page
- [ ] **Step 2:** แก้ `Elapsed` + `TableShape` + CSS
- [ ] **Step 3:** แก้ `page.tsx` + คีย์ vi/en (`pos.map.filterReady` / `filterBill` / `filterEmpty` (ชิป) · `pos.map.filterNone` (ผังว่าง) · `pos.map.filterClear` · `pos.map.takeawayButton`) — ลบคีย์ที่ไม่ใช้แล้ว (`pos.map.waiting.*`, `pos.map.billRequests.*`, `pos.map.takeawayNew`, `pos.map.takeawayReady.*` ถ้าไม่มีที่อื่นใช้ — `grep` ก่อน)
- [ ] **Step 4:** `npx tsc --noEmit` · `npx eslint` · `npm run smoke:i18n` → ผ่าน
- [ ] **Step 5:** ดูภาพจริง (build + start · วิธีวัดใน `scripts/CLAUDE.md`) 1440x900 · 1180x820 · 390x844 × vi/en ·
  สภาวะ: มีโต๊ะพร้อม + เรียกบิล + ว่าง · `?filter=ready` · `?filter=xyz` · ตัวกรองที่ไม่มีโต๊ะตรง → ตรวจ Review Focus 2, 3, 5

### Task 4: ตรวจทั้งระบบ + รายงาน

- [ ] `npx tsc --noEmit` · `npx eslint` · `npm run build` · `pg_dump` → ตั้งอัตรา seed → `npm run smoke:all` (29/29) → `pg_restore --clean`
- [ ] เขียนผลท้ายไฟล์นี้ · อัปเดต `CLAUDE.md` §6 · `app/CLAUDE.md` (ผังโต๊ะ: ป้ายมุม · `?filter=` · ตัวเลขแถบข้าง)
- [ ] รายงานผู้ใช้ · **ไม่ commit จนกว่าผู้ใช้สั่ง**

---

## ผล (2026-12-21)

ทำครบ 4 Task · **ไม่ commit** (รอผู้ใช้สั่ง) · ตรวจ: `tsc` 0 · `eslint .` 0 · `build` ผ่าน ·
`smoke:all` **29/29** (`pg_dump` → อัตรา seed → รัน → `pg_restore` คืนค่าสาธิต 0% / ราคารวม VAT) ·
ภาพจริง build + start: 1440x900 vi · 1180x820 en · 390x844 vi/en · `?filter=ready` · `?filter=xyz` · `?filter=bill` (ไม่มีโต๊ะตรง)

ไฟล์: `lib/table-map-filter.ts` (ใหม่) · `lib/server/serve-queue.ts` (`countReadyItems`) · `lib/server/pos.ts` (`session.seatedMinutes`) ·
`app/(pos)/pos/page.tsx` · `_components/table-shape.tsx` (`corners`) · `_components/pos-sidebar.tsx` (`readyCount`) · `app/(pos)/layout.tsx` ·
`components/elapsed.tsx` (`lateAfterMinutes` · `format`) · `app/globals.css` (`.nav-count` · `.table-badge` · `.table-corner-*` · โต๊ะว่างเส้นประ) ·
คีย์ใหม่ `pos.map.emptyTables.*` `filterNone` `filterClear` `filterAria` · `pos.module.readyCount` · `elapsed.hoursMinutes` `elapsed.days.*` ·
smoke ใหม่ 6 เคสใน `smoke:tables` · 4 เคสใน `smoke:serve`

### ของที่เจอจากภาพ (เทสต์เขียวทั้งหมดแต่จอผิด — ครั้งที่สี่)
1. **เวลานั่ง "59038 phút"** — รอบสาธิตเปิดค้าง ~41 วัน → `<Elapsed format="long">` เกินชั่วโมง = "3 giờ 12 phút" · เกินวัน = "41 ngày"
2. **เวลานั่งชนป้ายเร่ง** บนโต๊ะสี่เหลี่ยม (ป้าย ~140px บนโต๊ะ 116px) → เวลาย้ายไปชิดล่างกลางหน้าโต๊ะ
3. **ชิปถูกบีบเหลือเส้นบาง ๆ ที่ 390** — กล่อง `overflow-x-auto` ใน flex-col ได้ min-height 0 → ใส่ `flex-none`
4. (รีวิวท้าย) ข้อความ "ไม่มีอะไรรอ" อยู่ใน `.ink-row` = ได้กรอบ pill บังคับ ลบด้วย utility ไม่ได้ → ย้ายออกนอกแถว

### Rulings
- ไม่ commit (CLAUDE.md §4) — ผู้ใช้ commit เองเมื่อสั่ง
- smoke:serve นับ +2 ทันทีที่ส่ง (น้ำเปล่าไม่ผ่านครัว = READY) · +3 หลังครัวกด · กลับค่าเดิมหลังเสิร์ฟ (แผนเขียน "+2 หลังครัวกด" ซึ่งผิดกติกา)
- `Date.now()` ใน render ผิดกฎ `react-hooks/purity` → คิดนาทีที่ `getPosTables()` (แบบเดียวกับ `getServeQueue`)
- ปุ่มซื้อกลับเมื่อไม่มีบิลเปิดเหลือแค่ "Mang đi ›" (ไม่ใช้ `pos.map.takeawayNew` บนผังแล้ว · คีย์ยังใช้ที่ `/pos/counter`)

### ยังไม่ได้ดูในภาพ
ป้ายมุม "N món xong" + เวลานั่งพร้อมกันหลังย้ายเวลาไปล่าง — ของพร้อมในฐานถูกเสิร์ฟระหว่างถ่าย (เรขาคณิตไม่ทับกันแล้ว: ป้ายบนขวา · เวลาล่างกลาง)
· ป้ายเรียกเช็คบิลบนโต๊ะจริง (ฐานสาธิตไม่มีโต๊ะเรียก)
