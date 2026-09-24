# รอบขายเป็นของจุดขาย + ป้าย "khu chế biến" — ขั้นที่ 3 ของ feedback อาจารย์ (รายงาน)

> **สถานะ:** เสร็จ · สาขา `feat/service-session` · **ยังไม่ commit** (ทุกอย่าง `git add` ไว้ รอผู้ใช้สั่ง)
> **spec:** `2026-09-24-plan-service-session-design.md` · **plan:** `2026-09-24-plan-service-session-tasks.md`
> · ถัดไป: **ขั้นที่ 4 เก็บข้อมูลเครื่องลูกค้าตอนสั่ง** (ผูกกับ `ServiceSession`) — ยังไม่มี spec

## 1. ผลที่ได้

- ในโค้ด/ERD/เล่ม รอบขายคือ **`ServiceSession`** ที่เป็นของ **`SalePoint`** (โต๊ะ · เคาน์เตอร์ · ช่องไรเดอร์) — ตรงกับโครง
  `Tenant → Branch → Service Session → Order → OrderItem` ที่อาจารย์ขอ · มีแต่จุด `DINE_IN` ที่เป็นโต๊ะ
- **ฐานข้อมูลไม่เปลี่ยนเลย** (`@@map`/`@map`) — ไม่มีโฟลเดอร์ migration ใหม่ · `migrate diff` ว่าง · ไม่มีความเสี่ยงต่อข้อมูล
- จอ: **"bếp" → "chế biến"** (khu chế biến · Màn hình chế biến · Chờ chế biến · Đang chế biến) · en **"kitchen" → "prep"** ·
  หัวเรื่องจอล็อกอินครัว "MÀN HÌNH / CHẾ BIẾN" · ชื่อสถานีที่ร้านตั้งเอง ("Bếp nóng") คงเดิม (เป็นข้อมูล)
- เล่ม: บทที่ 2 (ERD + ย่อหน้าจุดขาย/ทางเลือกที่ไม่เลือก) · บทที่ 3 (ชื่อใหม่ + ชื่อคอลัมน์จริงในวงเล็บ) · บทที่ 4 (ชื่อไฟล์)

## 2. ชื่อที่เปลี่ยน / ที่คงไว้

| โค้ด (ใหม่) | ฐาน (คงเดิม) |
|---|---|
| `ServiceSession` · `SalePoint` | `table_sessions` · `restaurant_tables` |
| `ServiceSessionStatus` · `SalePointStatus` | enum `TableSessionStatus` · `TableStatus` |
| `salePointId` · `serviceSessionId` | คอลัมน์ `tableId` · `tableSessionId` |
| `lib/server/service-session.ts` + 7 ฟังก์ชัน (`openOrJoinServiceSession` ฯลฯ) | — |

**คงไว้โดยตั้งใจ:** `tableCode` + URL `/t/<code>` (QR ที่พิมพ์แล้ว) · cookie `pos_table_session` · รูปแบบ realtime event (`tableId` · `?table=`) ·
route `/pos/table/[tableId]` · คีย์ใน `AuditLog.metadata` (`tableId` · `fromTable` · `toTable` — แถวเก่าต้องอ่านด้วยชื่อเดียวกัน) · `table-move.ts`

## 3. วิธีเปลี่ยนชื่อ ~600 จุดโดยไม่พัง

1. schema เปลี่ยนชื่อ + `@map` → `migrate diff` ว่าง → generate → tsc ได้ **591 error / 49 ไฟล์** = เช็กลิสต์
2. **รอบ 1 (ทั้งโค้ด):** เฉพาะชื่อที่ไม่มีความหมายอื่น — accessor `prisma.tableSession` · ชื่อ type/enum (ขอบคำ) · 7 ฟังก์ชัน · import path ·
   `tableSessionId` · **ยกเว้น** `lib/realtime-events.ts` และ `lib/*-cookie.ts` → เหลือ 234
3. **รอบ 2 (เฉพาะตำแหน่งที่ tsc ชี้):** `tableId`/`table`/`sessions` แก้เฉพาะคอลัมน์/บรรทัดที่ tsc รายงาน (TS2353/2339/2551) วนจนนิ่ง →
   เหลือ 26 จุดแก้มือ (shorthand `{ tableId }` · `GetPayload` type · include ใน `table-move.ts`) → **0**
4. พิสูจน์ว่า smoke **เปลี่ยนแค่ชื่อ**: diff 338 บรรทัดของ `scripts/` หลังแปลงชื่อกลับ = ตรงกันทุกบรรทัด (ไม่มีค่าคาดหวัง/เงื่อนไขเปลี่ยน)

## 4. การตรวจ

| ด่าน | ผล |
|---|---|
| `migrate diff` (ก่อน/หลัง) | ว่างทั้งสองครั้ง |
| `npx tsc --noEmit` · `eslint` · `build` | ผ่าน · 0 error · ผ่าน |
| smoke 20 ชุด | **PASS 1,067 · FAIL 0** — ทุกชุดจำนวนเคสเท่าเดิม (i18n +2: ไม่มี "bếp" · ไม่มี "kitchen") |
| cookie ลูกค้าใบเดิม | token ที่ออกด้วยโค้ด **ก่อน** เปลี่ยนชื่อ → build ใหม่ → `/t/a1x7qk` เห็นเมนู (ไม่ใช่ฟอร์มเปิดโต๊ะ) |
| วัดจอสองภาษา | **100/100** — จอครัว · POS (ผังโต๊ะ · หน้าโต๊ะ · คิดเงิน · ซื้อกลับ) · หลังร้าน (ตั้งค่า · สรุป) · ลูกค้า · ล็อกอินครัว |
| ภาพหน้าจอ | ล็อกอินครัว "MÀN HÌNH / CHẾ BIẾN" (วรรณยุกต์ซ้อนครบ ไม่ล้น) · จอครัว "Tất cả khu chế biến" |
| รีวิวทั้งสาขา | **รีวิวเอง** (session นี้ไม่ใช้ subagent) |

## 5. การตัดสินใจ

- **ไม่ทำ `salePointId` เป็นค่าว่าง** (ผู้ใช้อนุมัติ) — ไม่มีการขายที่ไม่มีจุดขาย · เขียนลงเล่มเป็นทางเลือกที่ไม่เลือก
- **คีย์ใน AuditLog metadata ไม่เปลี่ยน** — แถวเก่าในฐานใช้ `tableId`/`fromTable` อยู่แล้ว ถ้าแถวใหม่ใช้ชื่ออื่น หน้าสืบสวนจะอ่านสองแบบ
- en ใช้ "prep" (prep station · prep display) — สั้นพอสำหรับปุ่ม และไม่ผูกกับ "ครัว"

## 6. ข้อสังเกต

- ฐาน dev มีตาราง `restaurant_tables`/`table_sessions` ตามเดิม — raw SQL (ถ้ามีในอนาคต) ต้องใช้ชื่อฐาน (จดใน `prisma/CLAUDE.md`)
- ชื่อไฟล์ route/ตัวแปรท้องถิ่นยังมีคำว่า `table` หลายที่ (`sale-point-screen.tsx` รับ `table`) — ไม่ไล่เปลี่ยนตาม spec
