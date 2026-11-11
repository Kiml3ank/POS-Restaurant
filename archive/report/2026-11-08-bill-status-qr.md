# QR สถานะบิลบนทุกใบที่พิมพ์ + รูปเมนู + เสียงบนมือถือ — 2026-11-08

## คำขอผู้ใช้

1. "ทุกครั้งที่พิมพ์บิลต้องมี QR และ QR ต้องเช็คว่าบิลจ่ายแล้วหรือยัง" (ผู้ใช้พิมพ์ใบเสร็จเงินสดแล้วไม่เห็น QR)
2. รูปเมนูคุณภาพสตูดิโอ · 3. เสียงจอพนักงานเสิร์ฟไม่ดังบนมือถือ · 4. เปิด Cloudflare ให้ลูกค้าสั่ง

## QR สถานะบิล (`lib/server/bill-qr.ts`)

- QR เดียวต่อบิล → `/b/<code>` · code = `signPayload({typ:"bill", sid, bid, by, iat})` แทน `.` ด้วย `~` (ไม่มี migration · ปลอมไม่ได้)
- หน้า `app/(demo-bank)/b/[code]` อ่านจากฐานตอนสแกน: **จ่ายแล้ว** = ยอด · ช่องทาง · เวลา · เลขใบเสร็จ (จาก `Payment`) ·
  **ยังไม่จ่าย** = ยอดปัจจุบัน + ปุ่มจ่าย → `createDemoPayRequest()` เดิมในนามคนที่พิมพ์ใบ → `/pay/<token>` · ยกเลิก/ไม่มีของ = ปิดแล้ว
  · เดินตามรอบที่ถูกรวมโต๊ะ (5 ชั้น) · ไม่แสดงรายการอาหาร/ชื่อพนักงาน
- ใบก่อนจ่าย: พิมพ์ได้ทุกเมื่อจากปุ่ม "In phiếu tạm tính" บนแพเนลขวา (เดิมต้องกดสร้าง QR DemoPay ก่อน และ QR หมดอายุ 15 นาที/ตรึงยอด)
- ใบเสร็จ: `ReceiptDocument` รับ `statusQrSvg` (36mm) ทั้ง `/pos/receipt` และ `/admin/receipts`
- smoke:demo-bank เพิ่ม 15 เคส (50/50)

## อื่น ๆ

- รูปเมนู 31 จานจาก Unsplash (ไม่ใช้ Unsplash+) นำเข้าด้วย `scripts/import-menu-photos.ts` (ผ่าน `saveMenuImage()` + AuditLog) ·
  ที่ยังไม่ตรงนัก: Kem dừa · Soda chanh · Nước suối
- `components/order-chime.tsx`: ปลดล็อกเสียงด้วย pointerup/touchend/click (pointerdown จากนิ้วไม่นับเป็น user activation) + สั่นก่อนเช็คเสียง
- Cloudflare Quick Tunnel + dev ด้วย `APP_ORIGIN=<tunnel>` `POS_DEMO_HINTS=0` · แผ่น QR โต๊ะชี้ tunnel

## ⚠ เหตุที่เกิด

smoke:demo-bank ลบทุกบิลของโต๊ะ A2 (ออกแบบไว้แบบนั้น) — บิลทดสอบของผู้ใช้ HQ-00000459 บน A2 หายไป กู้ไม่ได้ · เลขใบเสร็จไม่กระทบ
· เพิ่มคำเตือนใน `scripts/CLAUDE.md`

## ตรวจ

tsc ✓ · eslint ✓ · build ✓ · smoke:i18n 31/31 · smoke:demo-bank 50/50 · เปิดหน้าสถานะผ่าน tunnel: ใบ HQ-00000390 ขึ้น "Đã thanh toán"
