# เก็บข้อมูลเครื่องลูกค้า (opt-in) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native · ผู้ใช้เลือกแล้ว). Steps use checkbox (`- [ ]`).

**Goal:** เครื่องลูกค้าที่กด "Đồng ý" ถูกจำรายเชน และทุกออร์เดอร์ที่ส่งจาก QR ผูกกับเครื่องนั้น · ไม่ยินยอม = ไม่บันทึกอะไรเลย

**Architecture:** ตาราง `CustomerDevice` (ต่อเชน · เก็บ hash ของกุญแจ) + `Order.customerDeviceId` · ตรรกะที่ทดสอบได้อยู่ใน
`lib/server/guest-device-store.ts` (ไม่แตะ cookie) · ตัวบาง ๆ ที่แตะ cookie อยู่ใน `lib/server/guest-device.ts` ·
ผูกออร์เดอร์ใน `placeOrder()` ทรานแซกชันเดียวกับการส่ง

**Spec:** `archive/report/2026-09-24-plan-guest-device-design.md`

## Global Constraints

- **ไม่เก็บ user-agent ดิบ · ไม่เก็บ IP** ในตารางนี้ · เก็บ `keyHash` (SHA-256 hex) ไม่เก็บกุญแจ
- ความยินยอม **รายเชน** · มีแถว = ยินยอม · ไม่มีแถว/ไม่มี cookie = ไม่บันทึกอะไร
- ออร์เดอร์ POS (`placedByStaffId`) ห้ามผูกเครื่อง — ส่งทั้งสองค่าพร้อมกัน = throw
- migration: เพิ่มตาราง/คอลัมน์ nullable เท่านั้น (ไม่มีการย้ายข้อมูล) · `--create-only` อ่าน SQL ก่อน apply (ใช้ `migrate diff` + เขียนโฟลเดอร์เอง + `migrate deploy` ตาม ruling ของขั้นที่ 2)
- ชื่อ cookie ใน `lib/guest-cookie.ts` (ไม่มี `server-only`) · httpOnly · Lax · Secure ใน production · 400 วัน
- ข้อความลูกค้าใช้ "thiết bị" ได้ (ยกเว้นในเคส `smoke:i18n` สำหรับคีย์ `guest.*`)
- ไม่ commit ระหว่าง task · สาขา `feat/guest-device`

## Review Focus

1. **banner ดันปุ่มตะกร้า** — วางใน `<main>` ที่เลื่อนได้ ไม่ fixed · วัดจอ 390x844 → Task 4
2. **ลบเครื่องแล้วยอดเงินขยับ** — ต้องไม่ขยับ (SetNull แค่ FK) → Task 2 เคส 7
3. **cookie ปฏิเสธเสีย/ยาวเกิน** — parse ผิดรูปต้องได้รายการว่าง ไม่ throw → Task 2 เคส 9
4. **กดส่งซ้ำ (count = 0)** ต้องไม่เขียน `lastSeenAt`/ผูกซ้ำ — ผูกอยู่ใน updateMany เดียวกับ DRAFT→PLACED → Task 3
5. **ลูกค้าเชน B ที่มี cookie จากเชน A** เห็น banner และไม่ถูกผูก → Task 2 เคส 6 + Task 4 curl

---

### Task 1: schema + migration
- [ ] เพิ่ม enum `DeviceKind` `OsFamily` · model `CustomerDevice` (spec §2) · `Order.customerDeviceId String?` + relation `SetNull` + `@@index` · `Tenant.customerDevices`
- [ ] `migrate diff` → เขียน `prisma/migrations/<ts>_guest_device/migration.sql` จากผล (อ่านก่อน: ต้องมีแค่ CREATE TYPE/TABLE/INDEX/ADD COLUMN nullable/FK) → `migrate deploy` → `generate` → drift ว่าง

### Task 2: ชั้นตรรกะ (test first)
- [ ] `scripts/smoke-guest-device.ts` + `package.json` `smoke:guest-device` — เคส 1-9 ของ spec §8 → FAIL
- [ ] `lib/guest-cookie.ts`: `GUEST_KEY_COOKIE = "pos_guest"` · `GUEST_DECLINED_COOKIE = "pos_guest_no"` · `GUEST_COOKIE_MAX_AGE = 400 วัน` ·
  `parseDeclined(raw): string[]` · `serializeDeclined(list): string` · `withDeclined(list, tenantId)` · `withoutDeclined(list, tenantId)` (สูงสุด 20 ตัด ตัวเก่า)
- [ ] `lib/server/guest-device-store.ts`: `hashGuestKey` · `newGuestKey` · `classifyUserAgent` · `upsertGuestDevice(tenantId, keyHash, info)` ·
  `findGuestDevice` · `deleteGuestDevice` · `countGuestDevicesToday(branchId, tenantId, today)` → PASS

### Task 3: ผูกออร์เดอร์
- [ ] `placeOrder(id, { placedByStaffId?, customerDeviceId? })` — ทั้งคู่ = throw · `customerDeviceId` เขียนใน `updateMany` DRAFT→PLACED ·
  ถ้า count > 0 อัปเดต `lastSeenAt` ในทรานแซกชันเดียวกัน · smoke เคส 4-5 PASS · smoke ชุดเดิมที่เรียก `placeOrder` ผ่าน

### Task 4: cookie + หน้าจอ
- [ ] `lib/server/guest-device.ts` (ตัวแตะ cookie): `getGuestConsent` · `acceptGuestTracking` · `declineGuestTracking` · `forgetGuestDevice` · `currentGuestDeviceId`
- [ ] customer actions: `acceptGuestAction` · `declineGuestAction` · `forgetGuestAction` (ตรวจ `resolveCustomerContext` ก่อน · `refresh()`) ·
  `placeOrderAction` ส่ง `customerDeviceId: await currentGuestDeviceId(branch.tenantId)`
- [ ] หน้าเมนู: banner เมื่อ `unknown` (ใต้หัว เหนือหมวด) · ลิงก์ "Quên thiết bị này" ท้ายหน้าเมนู + หน้า orders เมื่อ `consented`
- [ ] หน้าสรุปวันนี้: บรรทัด "Thiết bị quay lại hôm nay: N · mới: M" (ซ่อนเมื่อ 0 ทั้งคู่)
- [ ] i18n (spec §6-7) · `smoke:i18n` ยกเว้น `guest.*` ในเคส thiết bị

### Task 5: ตรวจ · เอกสาร
- [ ] tsc · eslint · build · smoke 21 ชุด · วัดจอสองภาษา (ลูกค้า unknown/consented · สรุปวันนี้) + ภาพหน้าจอ ·
  curl: ไม่กด → ส่งออร์เดอร์ → ไม่มีแถว `customer_devices` · กด Đồng ý → ส่ง → ออร์เดอร์ผูก
- [ ] `lib/server/CLAUDE.md` · `prisma/CLAUDE.md` · เล่มบทที่ 2 (ERD เพิ่ม CUSTOMER_DEVICE + ย่อหน้าความยินยอม/ข้อจำกัด) · รายงาน · `CLAUDE.md` §6-7
