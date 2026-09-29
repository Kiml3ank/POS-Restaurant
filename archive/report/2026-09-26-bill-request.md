# ลูกค้าเรียกเช็คบิลผ่าน QR — ปุ่ม "Gọi thanh toán" (2026-09-26)

> **สถานะ:** เสร็จ ตรวจครบ · สาขา `feat/ui-cleanup-2` · ยังไม่ commit
> ที่มา: ผู้ใช้ลองสั่งจากมือถือจริงผ่าน Cloudflare Tunnel แล้วถาม "why customer still cant check bil via QR"
> (เสนอเป็นก้อนแยกไว้ตั้งแต่ต้นวันเพราะต้องเพิ่มฟิลด์ใน schema)

## 1. ที่ทำ

| ไฟล์ | ทำ |
|---|---|
| `prisma/schema.prisma` + `…_bill_request` | `ServiceSession.billRequestedAt DateTime?` — SQL บรรทัดเดียว `ALTER TABLE "table_sessions" ADD COLUMN` (อ่านก่อน apply) |
| `lib/server/bill-request.ts` | `requestBill(sessionId)` — รอบ `OPEN` + มีของส่งครัว (ไม่นับ DRAFT/CANCELLED) · conditional update กันสองเครื่องกดพร้อมกัน · กดซ้ำ ok ไม่ขยับเวลา · `table_session.changed` หลังเขียน |
| `lib/server/pos.ts` | `getPosTables()` คืน `billRequestedAt` |
| `app/(customer)/t/[tableCode]/actions.ts` | `requestBillAction` — รอบจาก `resolveCustomerContext()` ไม่รับ id จากฟอร์ม |
| `app/(customer)/t/[tableCode]/orders/page.tsx` | แถบล่าง "Gọi thêm món" + **"Gọi thanh toán"** (เฉพาะมีของส่งครัว) · กดแล้วปุ่มหาย ขึ้น "Đã báo nhân viên — nhân viên sẽ mang hóa đơn tới bàn" |
| `app/(pos)/pos/page.tsx` | การ์ดโต๊ะป้ายทึบ **"Gọi thanh toán"** (มาก่อน "món xong") + พื้นเด่น · หัวผัง "· N bàn gọi thanh toán" |
| i18n | `customer.bill.request/requested` · `pos.card.billRequested` · `pos.map.billRequests.one/other` |

**ธงหายเองเมื่อรับเงิน** — ผังโต๊ะดูเฉพาะรอบ `OPEN` และ `takePayment()` ปิดรอบ · ไม่มีโค้ดล้างธงแยก

## 2. การตรวจ

- smoke ใหม่ `smoke:bill-request` **RED → 13/13**: ยังไม่มีของ/มีแต่ตะกร้า = `error.bill_no_items` · ส่งครัวแล้วเรียกได้ · กดซ้ำ ok + เวลาเดิม ·
  ผังโต๊ะเห็นธง · รับเงินแล้วธงหาย · รอบปิด/ไม่มีอยู่ = `error.customer_session_expired`
- **E2E Chrome จริงผ่าน tunnel** (โต๊ะ B2): ปุ่มขึ้นบนมือถือ → กด → ข้อความขึ้น + ปุ่มหาย → ผัง POS ป้าย "Gọi thanh toán" + หัวผังนับ — 5/5 · ภาพหน้าจอดูแล้ว
- `tsc` · `eslint` 0 error (1 warning เดิมใน `thesis weekly report/_tools/shoot.mjs`) · `build` · **smoke 25 ชุด 1,199/1,199**
- ล้างรอบ/ออร์เดอร์ทดสอบของ B2 แล้ว · โต๊ะ A1/A2 ที่ผู้ใช้ลองเองไม่แตะ

## 3. เพิ่ม: ลูกลอยบนทุกหน้า POS (ผู้ใช้ขอหลังลองจริง — "only show in table why cant we use buble popup floating")

- `getBillRequests(branchId)` — รอบ OPEN ที่มีธง เรียงรอนานสุดก่อน · คืน `waitedMinutes` (นาฬิกาเดียวที่ server)
- `bill-request-bubble.tsx` ใน `app/(pos)/layout.tsx` — วงกลมถ่าน + ตัวเลขจำนวนโต๊ะ (วงกระพริบตอนพับ · **ไม่ใช้แดง** เพราะแดงสงวนให้ error) ·
  กดแล้วกางรายการ "Bàn A1 · 8 phút" · กดโต๊ะ = ไปหน้าคิดเงิน (`salePointBasePath()` + `/bill`) · อัปเดตเองเพราะ refresh วาด layout ใหม่
- `Elapsed` ย้าย `app/(kds)/kds/_components/` → `components/elapsed.tsx` (ใช้สองจอ) — eslint `react-hooks/purity` ห้าม `Date.now()` ใน render
- ภาพแรกเจอ: ลูกลอยทับ "Vị trí / Chủ nhà hàng" → `lg:bottom-28` · แถบหมวดมี scrollbar แนวนอนบนเดสก์ท็อป (ภาพก่อน ๆ ใช้ `--hide-scrollbars` จึงไม่เห็น)
  → `[scrollbar-width:none]` ที่แถบหมวด · แถบล่างหลังร้าน · แถบสถานีจอครัว
- ตรวจ: smoke `bill-request` **19/19** (+6: ก่อน/หลังเรียก · เรียงลำดับ · สาขาอื่นไม่เห็น · หายหลังจ่าย) · E2E ผ่าน tunnel เดสก์ท็อป + มือถือ **12/12**
  (ลูกลอยอยู่ในจอทุกหน้า · กาง · กดแล้วถึงหน้าคิดเงิน) · audit 7 หน้า × 5 ขนาด **70/70** สองภาษา · **smoke 25 ชุด 1,205/1,205**

## 4. ยังไม่ทำ

- ลูกค้าเลือกวิธีจ่าย (เงินสด/QR) ตอนเรียก — ตอนนี้แค่เรียกพนักงาน · พนักงานกด "รับทราบ" แยก (ตอนนี้ธงอยู่จนจ่าย)
- หน้าลูกค้ายังเป็นหน้าตาเดิม (ขั้น B ของสไตล์ Organic)
