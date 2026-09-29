# เปิดให้มือถือเข้าผ่าน Cloudflare Tunnel + โหมดสำรอง "Tự tải lại" (2026-09-26)

> **สถานะ:** เสร็จ ตรวจแล้ว · สาขา `feat/ui-cleanup-2` · ยังไม่ commit

## 1. ที่มา

ผู้ใช้สั่ง "deploy แล้วเช็คก่อน commit" → ยังไม่มีโฮสต์ (บทที่ 16) จึงรัน `next start` บนเครื่องให้มือถือเข้าผ่าน IP LAN
→ ผู้ใช้ "still cant scan" → เครื่องอยู่บน Wi-Fi ร้านกาแฟ (`BLACK Coffee` · Public) ที่ **กั้นเครื่องในวงเดียวกัน** (firewall เปิด node.exe อยู่แล้ว)
→ ผู้ใช้เสนอ Cloudflare Tunnel → ใช้ Quick Tunnel (`cloudflared` ดาวน์โหลดไบนารีทางการไว้ใน scratchpad ไม่ได้ติดตั้งลงเครื่อง)

## 2. ตั้งค่าตอนเปิดผ่าน tunnel

- `next start` ด้วย `APP_ORIGIN=<URL tunnel>` → แผ่น QR ชี้ URL tunnel (ตรวจแล้ว) · `POS_DEMO_HINTS=0` → หน้าล็อกอินไม่โชว์ PIN (ตรวจ HTML ไม่มี `1234`)
- หน้าเปิด 200 ผ่าน tunnel: ลูกค้า · ล็อกอินสามจอ

## 3. ปัญหาที่เจอ: realtime ไม่มาทาง tunnel

- ผ่าน tunnel ได้ header `text/event-stream` ครบ แต่ body **0 ไบต์** ใน 35 วิ · local ได้ `pos-ready` ทันที
- ไล่สาเหตุ: ไม่ใช่ gzip ของ Next (local + `Accept-Encoding: gzip` ยังได้ข้อมูล) · ไม่ใช่ `; charset=utf-8` · ไม่ใช่ QUIC (ลอง `--protocol http2` ด้วยเซิร์ฟเวอร์ทดสอบแยก — 0 ไบต์ทั้งคู่)
  · cloudflared เห็น request และสายเปิดค้าง → เอกสาร Cloudflare: **"Quick Tunnels do not support Server-Sent Events (SSE)."**
- **บั๊กของเราที่เจอพร้อมกัน:** `LiveRefresh` ขึ้น "Trực tiếp" ตั้งแต่ event `open` (= ได้ header) → จอบอกว่าสดทั้งที่ออร์เดอร์ใหม่ไม่ขึ้น

## 4. แก้ (`components/live-refresh.tsx` · ผู้ใช้เลือกทาง B)

- "สด" นับจาก `pos-ready` เท่านั้น · ไม่ได้ใน 8 วิ → สถานะ `polling` ป้าย **"Tự tải lại" / "Auto-refresh"** (`live.polling`) → `router.refresh()` ทุก 10 วิ
  เฉพาะแท็บที่มองเห็น · สายปิดถาวร (401) ไม่ poll · `pos-ready` มาทีหลัง → หยุด poll กลับเป็นสด
- ยังเป็น SSE ทางเดียว ไม่มี WebSocket · refresh = สัญญาณโหลดใหม่แบบเดิม

## 5. ตรวจ (Chrome จริงผ่าน CDP: เปิดจอครัว → ส่งออร์เดอร์เข้า B2 จากอีก process → ดูว่าจอเห็นเองไหม)

| กรณี | ก่อนแก้ | หลังแก้ |
|---|---|---|
| ผ่าน tunnel | **FAIL** 25 วิไม่เห็น · ป้ายโกหกว่า "Trực tiếp" | **PASS 6.1 วิ** · ป้าย "Tự tải lại" |
| local (SSE ทำงาน) | — | **PASS 0.5 วิ** · ป้าย "Trực tiếp" (ทาง SSE ไม่ถอย) |

- ⚠ ทดสอบแบบสั่งจากอีก process ต้อง `REALTIME_DRIVER=postgres` ทั้ง server และสคริปต์ (driver ปกติส่ง event ในเครื่องเดียว process เดียว
  — รอบแรกลืม ได้ FAIL ที่ไม่ใช่บั๊ก)
- `tsc` · `eslint` · `build` ผ่าน · `smoke:i18n` 31/31 · ล้างรอบ/ออร์เดอร์ทดสอบของ B2 แล้วทุกรอบ

## 6. ข้อจำกัดที่ยังอยู่ (ต้องบอกผู้ใช้)

- URL Quick Tunnel เปลี่ยนทุกครั้งที่เปิดใหม่ → QR ต้องพิมพ์ใหม่ · ใช้ได้เฉพาะตอนเครื่องนี้เปิดและต่อเน็ต · ไม่มี SLA
- ถาวร + SSE จริง = named tunnel (บัญชี Cloudflare + โดเมน) หรือโฮสต์จริงตามบทที่ 16
