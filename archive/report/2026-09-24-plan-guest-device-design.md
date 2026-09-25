# เก็บข้อมูลเครื่องลูกค้าตอนสั่ง — แบบขอความยินยอมก่อน (spec · ขั้นที่ 4 ของ feedback อาจารย์)

> **สถานะ:** ทำแล้ว 2026-09-25 — รายงาน `2026-09-25-guest-device.md`
> **วันที่:** 2026-09-24
> **ที่มา:** อาจารย์รอบแรก (2026-09-14: "lưu thông tin máy của user để lần sau gợi ý món") · ข้อตกลงกับผู้ใช้ใน
> `2026-09-14-handoff-chain.md` §8 · design อนุมัติในแชต 2026-09-24 (**opt-in**) · สาขา git `feat/guest-device`
>
> ⚠ **ไม่ใช่คำแนะนำทางกฎหมาย** — อ้างกฎหมายคุ้มครองข้อมูลส่วนบุคคลของเวียดนาม (มีผล 1 ม.ค. 2026) + Decree 13/2023
> เป็นเหตุผลของการออกแบบเท่านั้น · ใช้จริงต้องให้ผู้เชี่ยวชาญตรวจ

## 1. เป้าหมาย

- เครื่องของลูกค้าที่ **ยินยอม** ถูกจำได้ข้ามรอบและข้ามร้านในเชนเดียวกัน · ทุกออร์เดอร์ที่ส่งจาก QR ผูกกับเครื่องนั้น
  → ขั้นที่ 5 (เมนูกำลังฮิต · แนะนำรายเครื่อง) มีข้อมูลให้ใช้
- **ไม่ยินยอม = ไม่มีอะไรถูกบันทึก และสั่งอาหารได้เหมือนเดิมทุกอย่าง**
- ลูกค้าขอ "ลืมเครื่องนี้" ได้เอง

**ความสำเร็จ:** smoke `smoke:guest-device` ครบทุกเคสในหัวข้อ 8 · smoke เดิมทั้ง 20 ชุดผ่าน · หน้าเมนูลูกค้าไม่ล้นจอ
(banner ไม่บังปุ่มตะกร้า) ทั้งสองภาษา · หน้าสรุปวันนี้ขึ้นจำนวนเครื่องกลับมา/ใหม่

## 2. ข้อมูล

```prisma
enum DeviceKind { MOBILE TABLET DESKTOP OTHER }
enum OsFamily   { IOS ANDROID WINDOWS MAC OTHER }

/// เครื่องของลูกค้าที่ยินยอมให้จำ — หนึ่งแถวต่อ (เชน, เครื่อง) · มีแถว = ยินยอมกับเชนนี้แล้ว
model CustomerDevice {
  id          String     @id @default(cuid())
  tenantId    String
  keyHash     String     // SHA-256 (hex) ของกุญแจใน cookie — ไม่เก็บกุญแจจริง
  deviceKind  DeviceKind
  osFamily    OsFamily
  locale      String     // "vi" | "en" ตอนเห็นล่าสุด
  consentedAt DateTime
  firstSeenAt DateTime   @default(now())
  lastSeenAt  DateTime   @default(now())

  tenant Tenant  @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  orders Order[]

  @@unique([tenantId, keyHash])
  @@map("customer_devices")
}

model Order { … customerDeviceId String? · customerDevice CustomerDevice? @relation(onDelete: SetNull) · @@index([customerDeviceId]) }
```

- **ไม่เก็บ user-agent ดิบ · ไม่เก็บ IP ในตารางนี้** — แปลงเป็นหมวดหยาบบน server แล้วทิ้ง (นโยบายเดียวกับ `client-ip.ts`)
- จำนวนครั้งที่มา/ร้านที่เคยไป **ไม่เก็บเป็นคอลัมน์** — นับจาก `Order` (แหล่งความจริงเดียว)
- ลบแถว = ออร์เดอร์เดิมยังอยู่ครบ แค่ `customerDeviceId = null` (`SetNull`) — บิล/รายงานยอดเงินไม่กระทบ

## 3. Cookie และความยินยอม

| cookie | ค่า | ตั้งเมื่อ | คุณสมบัติ |
|---|---|---|---|
| `pos_guest` | กุญแจสุ่ม 32 ไบต์ (base64url) | กด "Đồng ý" ครั้งแรก (ของเชนใดก็ได้) | httpOnly · SameSite=Lax · Secure ใน production · 400 วัน |
| `pos_guest_no` | รายการ `tenantId` ที่ปฏิเสธ คั่นด้วย `,` (สูงสุด 20 ตัว ตัดตัวเก่าทิ้ง) | กด "Không" หรือ "Quên thiết bị này" | httpOnly · Lax · 400 วัน |

- ชื่อ cookie อยู่ที่ `lib/guest-cookie.ts` (ไม่มี `server-only` — กฎเดียวกับ cookie อื่น)
- **ความยินยอมเป็นรายเชน** (ทุกเชนใช้โดเมนเดียวกัน cookie จึงข้ามเชน): มีแถว `CustomerDevice(tenantId, hash(pos_guest))` = ยินยอมกับเชนนี้ ·
  เครื่องที่ยินยอมกับเชน A แล้วไปร้านเชน B **ต้องถูกถามใหม่** · กุญแจเดียวกันใช้ได้หลายเชน แต่แถวแยกกัน เชน B มองไม่เห็นแถวของเชน A
- สถานะของเชนหนึ่งสำหรับเครื่องหนึ่ง: `consented` (มีแถว) · `declined` (tenantId อยู่ใน `pos_guest_no`) · `unknown` (อื่น ๆ → โชว์ banner)
- ยินยอมหลังจากเคยปฏิเสธ = ลบ tenantId ออกจาก `pos_guest_no`

## 4. ด่านเดียว — `lib/server/guest-device.ts`

```ts
type GuestConsent = "consented" | "declined" | "unknown";

getGuestConsent(tenantId): Promise<GuestConsent>            // อ่าน cookie ทั้งสอง (ตัวที่แตะ cookies() — บาง ๆ)
acceptGuestTracking(tenantId, ua: string, locale): Promise<void>  // สร้าง/ใช้กุญแจ · upsert แถว · ลบออกจากรายการปฏิเสธ
declineGuestTracking(tenantId): Promise<void>
forgetGuestDevice(tenantId): Promise<void>                   // ลบแถวของเชนนี้ (ออร์เดอร์ SetNull) + ใส่รายการปฏิเสธ
currentGuestDeviceId(tenantId): Promise<string | null>       // สำหรับผูกออร์เดอร์ · null = ไม่ยินยอม
```
+ ส่วนที่ไม่แตะ cookie (ทดสอบจาก smoke ได้ — กฎ `lib/server/CLAUDE.md`) ในไฟล์ `guest-device-store.ts`:
`hashGuestKey(key)` · `classifyUserAgent(ua): { deviceKind, osFamily }` · `upsertGuestDevice(tenantId, keyHash, info)` ·
`deleteGuestDevice(tenantId, keyHash)` · `findGuestDevice(tenantId, keyHash)`

- `classifyUserAgent` แบบกฎง่าย ไม่ลง library: iPad/Android ที่ไม่มี "Mobile" → TABLET · iPhone/Android+Mobile → MOBILE ·
  Windows/Macintosh (ไม่ใช่ iPad ที่ปลอมเป็น Mac — ถือเป็น DESKTOP ได้ ยอมรับความหยาบ) → DESKTOP · อื่น ๆ → OTHER · OS แบบเดียวกัน
- ความยินยอม/ปฏิเสธ/ลืม **ไม่เขียน AuditLog** (AuditLog เป็นของการกระทำของพนักงาน) · `consentedAt` คือหลักฐานการยินยอม

## 5. ผูกออร์เดอร์

- `placeOrderAction` ของลูกค้า: หลัง `placeOrder()` สำเร็จ → ถ้า `currentGuestDeviceId(tenantId)` ไม่ null →
  `Order.customerDeviceId` ของออร์เดอร์ที่เพิ่งส่ง + `lastSeenAt`/`locale` ของเครื่อง — ใน `placeOrder()` ผ่านพารามิเตอร์ใหม่
  `options.customerDeviceId` (เขียนใน **ทรานแซกชันเดียวกับ** การเปลี่ยนสถานะ DRAFT → PLACED ไม่ใช่เขียนตามทีหลัง)
- ออร์เดอร์จาก POS (`placedByStaffId`) **ไม่ผูกเด็ดขาด** — `placeOrder` ปฏิเสธการส่งทั้งสองค่าพร้อมกัน (throw ในโค้ด = บั๊กของผู้เรียก)
- รวม/ย้ายโต๊ะ: ออร์เดอร์ย้ายพร้อม `customerDeviceId` ของมันตามปกติ (ไม่แตะ)

## 6. หน้าจอลูกค้า

- **banner ความยินยอม** บนหน้าเมนู `/t/<code>` เมื่อ `unknown`: ข้อความสั้น 1-2 บรรทัด + ปุ่ม **Đồng ý** / **Không** (server action) ·
  อยู่ใต้หัวหน้า เหนือหมวดแรก — **ห้ามลอยทับปุ่มตะกร้าด้านล่าง** · ไม่บังการสั่ง (ไม่กดก็สั่งได้ = ไม่ยินยอม)
- ข้อความ (vi ต้นฉบับ · en ตาม):
  - `guest.consent.title` "Ghi nhớ thiết bị này?" / "Remember this device?"
  - `guest.consent.body` "Nhà hàng ghi nhớ các món bạn đã gọi trên thiết bị này để gợi ý lần sau. Không lưu tên, số điện thoại hay vị trí. Bạn vẫn gọi món bình thường nếu không đồng ý." /
    "We remember what you ordered on this device to suggest dishes next time. No name, phone number or location is stored. You can still order if you say no."
  - `guest.consent.accept` "Đồng ý" / "Yes" · `guest.consent.decline` "Không" / "No"
  - `guest.forget` "Quên thiết bị này" / "Forget this device" · `guest.forgotten` "Đã xóa dữ liệu của thiết bị này" / "This device's data was deleted"
- **"Quên thiết bị này"** เป็นลิงก์เล็กท้ายหน้าเมนูและหน้า "món đã gọi" — แสดงเมื่อ `consented` เท่านั้น
- ⚠ คำว่า "thiết bị" ในข้อความลูกค้า: กฎคำศัพท์ของงาน UI ชิ้นที่ 1 (เครื่อง = máy) เขียนไว้สำหรับ **เครื่องของร้าน** ·
  สำหรับโทรศัพท์ของลูกค้า "thiết bị" เป็นคำที่ลูกค้าเข้าใจ → `smoke:i18n` เคส "ไม่มี thiết bị" ยกเว้นคีย์ `guest.*` (บันทึกเหตุผลในเคส)

## 7. หน้าสรุปวันนี้ (หลังร้าน)

- บรรทัดเดียวในแผง "Tình hình hiện tại": **"Thiết bị quay lại hôm nay: N · mới: M"** / "Returning devices today: N · new: M"
- N = เครื่องที่มีออร์เดอร์ในร้านนี้วันนี้ และมีออร์เดอร์แรก (ในเชน) ก่อนวันนี้ · M = ออร์เดอร์แรกเกิดวันนี้ · วันนับตาม `Branch.timezone`
  (ใช้ช่วงวันเดียวกับ `paidTodayWhere()`) · นับจาก `Order.placedAt` · ไม่มีเครื่องเลย = ไม่แสดงบรรทัดนี้ (ไม่ใช่ "0 · 0" ตลอดกาล)

## 8. การตรวจ — `smoke:guest-device` (ใหม่)

ทดสอบชั้น store/ตรรกะโดยตรง (ไม่มี cookies() ใน smoke) + `placeOrder(…, { customerDeviceId })`:
1. `classifyUserAgent`: iPhone → MOBILE/IOS · iPad → TABLET/IOS · Android Mobile → MOBILE/ANDROID · Android tablet → TABLET/ANDROID ·
   Windows Chrome → DESKTOP/WINDOWS · Mac Safari → DESKTOP/MAC · ว่าง/แปลก → OTHER/OTHER
2. `hashGuestKey` คงที่ · ไม่เท่ากับกุญแจ · สองกุญแจได้ hash ต่างกัน
3. `upsertGuestDevice` ซ้ำ = แถวเดียว (อัปเดต `lastSeenAt`) · **ไม่มีคอลัมน์ไหนเก็บ user-agent ดิบ** (ตรวจค่าทุกคอลัมน์ของแถวไม่มีสตริง UA)
4. ออร์เดอร์ที่ส่งโดยไม่มี device = `customerDeviceId null` · ส่งพร้อม device = ผูก · `lastSeenAt` ขยับ
5. POS (`placedByStaffId`) + `customerDeviceId` พร้อมกัน → throw
6. เชน A และเชน B กุญแจเดียวกัน = สองแถว · หาแถวด้วย (tenantB, hash) ไม่เจอแถวของเชน A
7. `deleteGuestDevice` → แถวหาย · ออร์เดอร์เดิมยังอยู่ `customerDeviceId = null` · ยอดบิล/การรับเงินไม่เปลี่ยน
8. ตัวนับของหน้าสรุปวันนี้: เครื่องที่มีออร์เดอร์เมื่อวาน+วันนี้ = กลับมา · มีแค่วันนี้ = ใหม่ (วัดส่วนต่างจาก baseline)
9. รายการปฏิเสธ: parse/serialize (เพิ่ม · ไม่ซ้ำ · เกิน 20 ตัดตัวเก่า · ค่าเสีย/ว่าง = รายการว่าง)

**ชุดเดิม:** 20 ชุดผ่าน · วัดจอสองภาษา (หน้าเมนูลูกค้า: สถานะ unknown / consented · สรุปวันนี้) + ภาพหน้าจอเปิดดูจริง ·
curl: ไม่กดอะไร → ส่งออร์เดอร์ → ฐานไม่มีแถว `customer_devices` เพิ่ม

## 9. ไม่อยู่ในขั้นนี้

- เบอร์โทร/ชื่อลูกค้า · ลบข้อมูลเก่าอัตโนมัติ (retention) · หน้าให้เจ้าของดูรายเครื่อง · แนะนำเมนู/เมนูกำลังฮิต (ขั้นที่ 5)
- ถอนความยินยอมจากฝั่งร้าน (ลูกค้าทำเองได้ด้วย "Quên thiết bị này")

## 10. ความเสี่ยง

- **banner ดันหน้าเมนูลูกค้าจนปุ่มตะกร้าหลุดจอ** (บทเรียน "ของใน flex-none กินพื้นที่โซนเลื่อน" ของ `app/CLAUDE.md`) → วางใน
  โซนที่เลื่อนได้ · วัดจอ 390x844
- โหมดไม่ระบุตัวตน/ล้าง cookie = เครื่องใหม่ · มือถือเครื่องเดียวสั่งให้ทั้งโต๊ะ — ข้อจำกัดที่ต้องเขียนในเล่ม (ไม่ใช่บั๊ก)
