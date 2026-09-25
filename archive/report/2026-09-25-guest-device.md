# เก็บข้อมูลเครื่องลูกค้าตอนสั่ง (opt-in) — ขั้นที่ 4 ของ feedback อาจารย์ (รายงาน)

> **สถานะ:** เสร็จ · สาขา `feat/guest-device` · **ยังไม่ commit** (รอผู้ใช้สั่ง)
> **spec:** `2026-09-24-plan-guest-device-design.md` · **plan:** `2026-09-24-plan-guest-device-tasks.md`
> · ถัดไป: **ขั้นที่ 5 รายงานเทียบข้ามสาขา · เมนูกำลังฮิต · แนะนำเมนูรายเครื่อง** — ยังไม่มี spec
>
> ⚠ เนื้อหาเรื่องกฎหมายคุ้มครองข้อมูลเป็นเหตุผลของการออกแบบ **ไม่ใช่คำแนะนำทางกฎหมาย**

## 1. ผลที่ได้

- หน้าเมนูลูกค้าถาม **"Ghi nhớ thiết bị này?"** (Đồng ý / Không) ครั้งแรกต่อเชน · banner อยู่ในโซนที่เลื่อนได้ ไม่บังปุ่มตะกร้า ·
  ไม่กดอะไร = ไม่ยินยอม **สั่งได้ตามปกติ**
- กด Đồng ý → แถว `CustomerDevice` (ต่อเชน · เก็บ SHA-256 ของกุญแจ · หมวดเครื่อง/OS หยาบ · ภาษา) + ทุกออร์เดอร์ที่ส่งจาก QR
  ผูก `Order.customerDeviceId` ในทรานแซกชันเดียวกับ DRAFT→PLACED
- **ไม่ยินยอม/ปฏิเสธ = ไม่มีอะไรลงฐานเลย** · ไม่เก็บ UA ดิบ · ไม่เก็บ IP · ไม่เก็บกุญแจจริง
- "Quên thiết bị này" (ลิงก์ท้ายหน้าเมนูและหน้า món đã gọi เมื่อยินยอมแล้ว) → ลบแถว · ออร์เดอร์เดิมอยู่ครบ (`SetNull`) ยอดเงินไม่ขยับ
  · จำเป็นการปฏิเสธ (ไม่ถามซ้ำ)
- ความยินยอม **รายเชน** — เครื่องที่ยินยอมกับเชน A ไปเชน B ถูกถามใหม่ และเชน B มองไม่เห็นแถวของเชน A
- หน้าสรุปวันนี้: บรรทัด "Thiết bị khách quay lại hôm nay: N · mới: M" (ซ่อนเมื่อ 0 ทั้งคู่) · นับจาก `Order` ไม่มีคอลัมน์ตัวนับ
- ออร์เดอร์ POS (`placedByStaffId`) ห้ามผูกเครื่อง — ส่งทั้งสองค่า = throw

## 2. ไฟล์

| ไฟล์ | อะไร |
|---|---|
| `prisma/schema.prisma` · `migrations/20260924200000_guest_device/` | enum `DeviceKind` `OsFamily` · model `CustomerDevice` · `Order.customerDeviceId` (nullable · SetNull · index) — **เพิ่มอย่างเดียว ไม่ย้ายข้อมูล** |
| `lib/guest-cookie.ts` | ชื่อ cookie `pos_guest` / `pos_guest_no` · 400 วัน · parse/serialize รายการเชนที่ปฏิเสธ (ค่าเสีย = ว่าง · สูงสุด 20) |
| `lib/server/guest-device-store.ts` | ตรรกะไม่แตะ cookie: hash · กุญแจ · `classifyUserAgent` · upsert/find/delete · `countGuestDevicesToday` |
| `lib/server/guest-device.ts` | ตัวแตะ cookie: `getGuestConsent` · `accept/decline/forget` · `currentGuestDeviceId` |
| `lib/server/cart.ts` | `placeOrder(id, { customerDeviceId })` |
| `app/(customer)/t/[tableCode]/…` | actions สามตัว (ตรวจ `resolveCustomerContext()` ก่อน · tenantId มาจากโต๊ะที่สแกน ไม่รับจากฟอร์ม) · banner · ลิงก์ลืม |
| `lib/server/dashboard.ts` · `app/(admin)/admin/page.tsx` | บรรทัดเครื่องกลับมา/ใหม่ |
| `lib/i18n/vi.ts` · `en.ts` · `scripts/smoke-i18n.ts` | คีย์ `guest.*` + `admin.dash.guestDevices` · เคส "ไม่มี thiết bị" ยกเว้น `guest.*` (โทรศัพท์ลูกค้า ≠ เครื่องของร้าน) |
| `scripts/smoke-guest-device.ts` | ชุดใหม่ 28 เคส (spec §8 ครบ 9 ข้อ) |
| `docs/do-an-2/phan-2-chuong-2-…` | 2.5.2 ทางแยก "ghi nhớ thiết bị" · ERD เพิ่ม `CUSTOMER_DEVICE` · 2.9.9 ความสัมพันธ์ + ความยินยอม + ข้อจำกัด |

## 3. การตรวจ (2026-09-25)

| ด่าน | ผล |
|---|---|
| `tsc --noEmit` | ผ่าน |
| `eslint` | 0 error (warning 1 ตัวใน `thesis weekly report/_tools/shoot.mjs` ซึ่งไม่อยู่ใน git) |
| `npm run build` | ผ่าน |
| smoke **21 ชุด** | **1,100 เคส ผ่านทั้งหมด** (เดิม 1,072 + `guest-device` 28) |
| `audit:screens` vi + en (build จริง :3002) | **30/30** — ลูกค้า unknown (banner) · consented (เมนู + món đã gọi + ลิงก์ลืม) · `/admin` ทุกขนาดจอ |
| e2e ผ่าน server action จริง (curl) | ไม่กด → ส่ง → `customer_devices` 0 แถว · ออร์เดอร์ `customerDeviceId` null ✔ · Đồng ý → 1 แถว + cookie 2 ตัว → ส่ง → ออร์เดอร์ผูก ✔ · Quên → แถวหาย · ไม่มีออร์เดอร์ชี้แถวนั้น · banner ไม่กลับมา ✔ |
| ภาพหน้าจอเปิดดูจริง | banner 390px ไม่บังปุ่มตะกร้า · ลิงก์ลืมท้ายหน้า món đã gọi · บรรทัดสรุปวันนี้ขึ้น "0 · new: 1" |

**ท่ายิง server action ด้วย curl** (ใช้ซ้ำได้): id จาก `.next/server/server-reference-manifest.json` (`exportedName`) ·
header `Next-Action: <id>` · field ของ FormData ต้องขึ้นต้น **`_1_`** (`-F '_1_tableCode=a1x7qk'`) + `-F '0=[{"status":"idle"},"$K1"]'`
สำหรับ action แบบ `(prevState, formData)` หรือ `-F '0=["$K1"]'` สำหรับ `(formData)` · ใช้ `1_` (ไม่มีขีดนำ) = action ได้ FormData ว่างแบบเงียบ ๆ

## 4. การตัดสินใจระหว่างทาง

- ไม่ commit ทีละ task (CLAUDE.md §4 — commit เมื่อผู้ใช้สั่ง)
- smoke เคส 8: ย้ายการวัด baseline ไปก่อนสร้างออร์เดอร์ทดสอบ (ผิดที่ตัวเทสต์ ไม่ใช่โค้ด)
- `acceptGuestTracking(tenantId)` อ่าน UA/ภาษาเองข้างใน (spec เขียนให้รับเป็นพารามิเตอร์) — UA ดิบจึงไม่ออกนอกฟังก์ชันเดียว
- **ไม่ทำ** ข้อความ `guest.forgotten` ("Đã xóa dữ liệu…") ของ spec §6 — หลังกดลืม ลิงก์หายและ banner ไม่กลับมาเป็นผลที่เห็นได้เอง ·
  ถ้าอาจารย์อยากเห็นข้อความยืนยันค่อยเพิ่ม (คีย์ + flash หนึ่งจุด)
- final review เป็น **self-review** (ไม่ได้เปิด agent ตัวที่สอง) — ไม่พบข้อ Critical/Important

## 5. ข้อสังเกตที่ยังไม่แก้ (minor)

- ลูกค้ากด "Quên" ในแท็บหนึ่งขณะอีกแท็บกำลังส่งออร์เดอร์พอดี → `customerDevice.update` ไม่เจอแถว ทรานแซกชันล้ม ลูกค้าเห็น error
  แล้วกดส่งใหม่ได้ (ครั้งที่สองไม่ผูก) · หน้าต่างเวลาเป็นมิลลิวินาที ไม่มีเงินเสีย
- ข้อความ "⚠ Chưa hoàn thiện … chưa sinh được ảnh mã QR" ในเล่มบทที่ 2 §2.5.2 **ล้าสมัยแล้ว** (พิมพ์ QR A4 ทำแล้ว commit `1a3ba10`) — ยังไม่ได้แก้ในก้อนนี้

## 6. ข้อจำกัด (เขียนในเล่มแล้ว §2.9.9)

- "เครื่อง" = เบราว์เซอร์ ไม่ใช่คน: โหมดไม่ระบุตัวตน/ล้าง cookie = เครื่องใหม่ · มือถือเครื่องเดียวสั่งให้ทั้งโต๊ะ = ทั้งโต๊ะผูกเครื่องเดียว
- ไม่มี retention อัตโนมัติ · เจ้าของร้านยังไม่มีหน้าดูรายเครื่อง (ขั้นที่ 5 ค่อยใช้ข้อมูล)
