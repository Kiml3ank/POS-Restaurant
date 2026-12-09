# รายงาน: ตรวจสุขภาพ · รีวิวชั้นธุรกิจ · ทำความสะอาด · ชื่อจานบนจอพนักงานตามภาษา (2026-11-25)

ผู้ใช้สั่ง "clean code, review and test all functions step by step" — ทำทีละขั้น รายงานผู้ใช้หลังจบแต่ละขั้น
สาขางาน `feat/demo-payment-qr` · **ยังไม่ commit**

## วิธีรัน smoke บนฐานสาธิตโดยไม่ทำของผู้ใช้หาย

ฐาน dev ตั้งค่าบริการ 0% + ราคารวม VAT ไว้สาธิต และมีบิลเปิดของผู้ใช้บน A1 (3) · A2 · A3 ซึ่ง smoke ลบทิ้ง
→ `pg_dump -Fc` ก่อน · ตั้ง `serviceChargeBp=500, pricesIncludeVat=false` · รัน · `pg_restore --clean` คืนทุกอย่างหลังรันทุกครั้ง
(บิลเปิด · อัตราสาธิต · ตัวเลือกที่ถูกหยุดขาย กลับมาครบ) — ทางนี้ไม่ต้องถามผู้ใช้ก่อนรันเหมือนกติกาใน `scripts/CLAUDE.md`

## ขั้นที่ 1 — ตรวจสุขภาพ

tsc · eslint · build ผ่าน · smoke 27/29 → แก้แล้ว 29/29

| ชุด | สาเหตุ | แก้ |
|---|---|---|
| `smoke:i18n` | **บั๊กจริง:** `receipt.billNumber` (vi) = "Số hóa đơn" ผิดกติกาคำศัพท์ (ใบที่พิมพ์ = phiếu) — มากับงาน 2026-11-10 | → "Số phiếu" (ตรงกับ `billstatus.receiptNo`) |
| `smoke:order` | เทสต์เปราะ: "cay vừa/cay nhiều" ถูก **หยุดขายระดับเชน** ในฐาน dev แต่เทสต์ใส่ `seed-mod-spice-hot` ตายตัว (โค้ดปฏิเสธถูกแล้ว) | `sellableModifierIn()` ใน `scripts/_shared/charged-price.ts` เลือกตัวเลือกที่ขายได้จาก resolver |

## ขั้นที่ 2 — รีวิว `lib/server`

**สแกนกฎทั้งโปรเจกต์:** `server-only` ครบ · ไม่มี Prisma ใน client · ไม่มี `publishRealtimeEvent`/`revalidatePath` ในทรานแซกชัน ·
ไฟล์ `"use server"` ไม่ export ค่าคงที่ · ไม่มี `Intl.NumberFormat`/`parseFloat` · ไทยใน `lib/server` เหลือแค่ log ของ dev

**อ่านละเอียด:** `payment.ts` · `bill.ts` · `money.ts` · `demo-bank.ts` · `bill-qr.ts` · `device-binding.ts` · `staff-login.ts` · `serve-queue.ts`
(ไฟล์ใหญ่ที่เหลือ — `menu-admin` · `settings` · `pos` · `cart` · `kds` · `table-move` — ผ่านแค่การสแกนกฎ ยังไม่ได้อ่านทีละบรรทัด)

**บั๊กที่เจอและแก้:**

1. **กดรับเงินซ้ำที่เคาน์เตอร์ได้ใบของบิลอื่น + DemoPay ผูกกับใบเงินสด** (สำคัญ) — ทางลัด "กดซ้ำภายใน 60 วินาที"
   ของ `takePayment()` ค้นใบล่าสุดของ **ทั้งจุดขาย** ไม่ใช่ของบิลที่ระบุ → บิลที่ไม่เคยจ่ายได้ "สำเร็จ" พร้อมใบของลูกค้าอีกคน
   และถ้าแคชเชียร์รับเงินสดพร้อมกับที่ลูกค้ากดจ่ายบนมือถือ คำขอ QR ถูกผูกกับใบเงินสด (ผิดกติกาหัว `payDemoRequest()`)
   · แก้: ระบุ `sessionId` = ค้นเฉพาะบิลนั้น · `payDemoRequest()` ปฏิเสธเมื่อใบที่ได้คืนไม่ใช่ QR (`error.demo_pay_bill_closed`)
   · เทสต์: `smoke:takeaway` เพิ่ม 2 เคส (เห็นแดงก่อนแก้: "ได้ใบ …54e5n5 ของบิลอื่น")
2. **จอเสิร์ฟ `take: 60` ไม่มี `orderBy`** — เกิน 60 ใบ Postgres คืนชุดไหนก็ได้ ใบที่รอนานสุดหลุดจอ → `orderBy: { placedAt: "asc" }`

## ขั้นที่ 3 — ทำความสะอาด (ไม่เปลี่ยนพฤติกรรม)

- `isDineIn(kind)` ใน `lib/sale-point.ts` แทน `kind === "DINE_IN"` ที่เขียนเอง 8 ที่ใน 6 ไฟล์ (กฎ "ช่องทางขายอยู่ที่ `lib/sale-point.ts` ที่เดียว")
- ลบ export ที่ไม่มีใครใช้: `OPEN_ORDER_STATUSES` · `ALL_STAFF_SESSION_COOKIES` · `StaffScreenKindValue`
- คอมเมนต์ซ้ำใน `payment.ts` (`PaymentAbort`) · คอมเมนต์หลุดจาก `BillRates` ใน `bill.ts`
- ไม่มี `console.log`/TODO/`debugger` ค้าง · type ที่ export แต่ไม่มีใคร import (~70 ตัว) คงไว้ — เป็นรูปผลลัพธ์ของโมดูล
- แก้ไฟล์ที่ `proxy.ts` import → curl ตรวจกับ build จริง: `/pos` `/kds` `/admin` → 307 ไปหน้าล็อกอิน · `/t/a1x7qk` 200

## ขั้นที่ 4 — ชื่อจานบนจอพนักงานตามภาษา (บั๊ก 2026-11-10 · ทาง ก)

ผู้ใช้เลือก **ทาง ก** (แปลตอนแสดง ไม่แตะฐาน) และ **จอครัวคงชื่อหลัก**

- `staffLineNames(tenantId, lines, locale)` ใน `lib/server/menu-i18n-lines.ts` — query เดียวต่อหน้า คืนตัวหาชื่อ
  `item(id, snapshot)` / `modifier(id, snapshot)` ไม่มีคำแปล = snapshot · กรองด้วย `tenantId` เสมอ
- บรรทัดของ `getSessionBill()` (`billing.ts`) · `getPayment()` · `getServeQueue()` **เพิ่ม** `menuItemId` + `modifierRefs`
  (id คู่กับชื่อหลัก) — ฟิลด์เดิม `name`/`modifiers` ไม่แตะ เพราะใบที่พิมพ์ใช้อยู่
- ใช้ที่: ตะกร้า + ออร์เดอร์ที่ส่งแล้ว (`sale-point-screen.tsx`) · หน้าคิดเงิน + หน้าสรุปหลังจ่าย (`bill-screen.tsx`) · จอเสิร์ฟ
- **ไม่ใช้กับ:** ใบก่อนจ่าย/ใบเสร็จที่พิมพ์ (เอกสาร = snapshot) · จอครัว (ผู้ใช้เลือก) · รายงาน
- ข้อเสียที่ยอมรับ: แก้คำแปลหลังสั่ง จอแสดงคำแปลใหม่ (ชื่อหลักใน snapshot/ใบที่พิมพ์ไม่ขยับ)

**ตรวจ:** `smoke:menu-i18n` +6 เคส (EN = คำแปลจากฐาน · VI = snapshot · ไม่มีคำแปล = snapshot · ไม่อ่านข้ามเชน) ·
วางบิลทดสอบบน B2 แล้วดึง HTML จริงสองภาษา: จอ EN ไม่มีชื่อเวียดนามเหลือบนจอ (ชื่อเวียดนามอยู่เฉพาะใบก่อนจ่ายที่ซ่อนไว้พิมพ์ — ถูกต้อง) ·
หน้าสรุปหลังจ่าย EN/VI ถูก · ใบเสร็จ EN ยังเป็นชื่อหลัก + "Bill no." · VI "Số phiếu" ·
`audit:screens` 4 หน้า × 6 ขนาด (รวม iPad 1180x820) × 2 ภาษา = 48/48 · **ดูภาพหน้าจอจริงที่ 1180x820 แล้ว**

## ผลตรวจสุดท้าย

tsc · eslint (0 warning) · build · `smoke:all` 29/29 (อัตรา seed) · ฐานสาธิตคืนค่าเดิมแล้ว

## ข้อสังเกตที่ไม่ได้แก้

- `parseMoneyInput()` สกุลที่มีทศนิยม ตัดหลักเกิน ("100.505" → 100.50) แทนที่จะคืน null — ตั้งใจตามคอมเมนต์ แต่ขัดหลัก "อ่านไม่ออกคืน null" ของไฟล์เดียวกัน
- `payDemoRequest()` เขียนสถานะ PAID ของคำขอนอกทรานแซกชันของ `takePayment()` — ล้มตรงกลาง = เงินเข้าแล้วแต่คำขอยังค้าง PENDING (กดซ้ำได้ "บิลปิดแล้ว")
- แถบหมวดของหน้าโต๊ะเลื่อนแนวนอนโดยซ่อน scrollbar — ที่ 1180 หมวดท้าย ๆ (Desserts) อยู่นอกขอบโดยไม่มีอะไรบอก (เรื่องหาเจอ ไม่ใช่ของพัง)
- `/favicon.ico` 404 (แอปใช้ `app/icon.png` — มีมาก่อน ไม่ใช่ของก้อนนี้)
- `BVKL/` = วิทยานิพนธ์ของเพื่อนร่วมงาน ใช้เป็นแม่แบบรูปเล่ม → ใส่ `.gitignore` แล้ว ห้าม commit
