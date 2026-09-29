# โปรโมชันอัตโนมัติตามเวลา/เมนู (spec)

> **สถานะ:** spec รอผู้ใช้ตรวจ · ยังไม่มีโค้ด
> **วันที่:** 2026-09-29
> **ที่มา:** ผู้ใช้ "Next is for adjust a promotion setting" (2026-09-28) · spec หลังร้าน §17 (`docs/admin/POS_Admin_Back_Office_Specification.md`)
> · ที่ค้างไว้: `2026-09-28-handoff-promotions.md` · design อนุมัติในแชตทีละส่วน 2026-09-29 (ทาง A + ส่วนที่ 1-4)
> · สาขา git ที่จะใช้: `feat/promotions` (แตกจากสาขาปัจจุบันหลังผู้ใช้ตัดสินเรื่อง commit งาน `feat/ui-cleanup-2`)

## 1. เป้าหมาย

เจ้าของเชนตั้งโปรที่ระบบใส่ราคาให้เองเมื่อ **เวลาและเมนูตรง** เช่น "Happy hour 14:00–17:00 เครื่องดื่ม −20%" —
ลูกค้า (มือถือ) และพนักงาน (POS) เห็นราคาลดโดยไม่ต้องกดอะไร

**ความสำเร็จ:** ตั้ง "Happy hour −20% หมวดเครื่องดื่ม 14:00–17:00" → 15:00 ลูกค้าสแกนเห็นราคาลด + ป้ายชื่อโปร → สั่ง →
บิล · ใบเสร็จ · รายงาน ถูกทั้งหมด → 17:00 หน้าที่เปิดค้างโหลดใหม่เองและราคากลับปกติ · `smoke:promotions` ครบหัวข้อ 9 ·
smoke เดิม 26 ชุดผ่าน · วัดจอสองภาษา + ภาพหน้าจอเปิดดูจริง

**ไม่อยู่ในขั้นนี้** (ชนิดอื่นของ spec §17 · ก้อนถัดไป): โปรทั้งบิลที่แคชเชียร์เลือก · ปุ่มส่วนลดกรอกเอง · คูปอง/โค้ด ·
ซื้อ 1 แถม 1 · ขั้นต่ำต่อบิล · เพดานส่วนลด · จำกัดจำนวนครั้ง · ต่อลูกค้า · โปรของร้าน (ผู้จัดการสร้างเอง) · ช่วงเวลาข้ามเที่ยงคืน

## 2. การตัดสินใจหลัก (อนุมัติแล้ว)

| เรื่อง | ตัดสิน | เหตุผล |
|---|---|---|
| เก็บส่วนลดที่ไหน | **ทาง A: บนบรรทัดออร์เดอร์ ตอนใส่ตะกร้า** | `lineTotal` เป็นยอดหลังลด → บิล/รับเงิน/ปิดกะ/รายงานที่รวม `lineTotal` ถูกเอง · แก้/ลบโปรทีหลังไม่ขยับบิลเก่า · ส่วนลดยังเห็นในข้อมูล (ต่างจากทาง C) · ลูกค้าไม่เห็นราคาหนึ่งแล้วจ่ายอีกราคา (ต่างจากทาง B) |
| ใครสร้าง | **เจ้าของเชนเท่านั้น** (โปรระดับเชน เลือกจำกัดบางร้านได้) | ราคา = สิ่งที่ลูกค้าจ่าย · แนวเดียวกับเมนูเชน (`canEditChainMenu`) |
| ซ้อนโปร | **ไม่ซ้อน** — หลายโปรตรง = เอาที่ลดต่อชิ้นมากสุด · เท่ากัน = สร้างก่อน (`createdAt`, แล้ว `id`) | ง่ายต่อการอธิบายกับลูกค้าและในเล่ม |
| ลดอะไร | **ราคาฐานของเมนูเท่านั้น** ไม่ลดตัวเลือกที่บวกเงิน · ราคาหลังลด ≥ 0 | "−20% เครื่องดื่ม" ไม่ควรลดท็อปปิ้ง · กันราคาติดลบจากโปรจำนวนเงิน |
| ล็อกราคาเมื่อไหร่ | **ตอนใส่ตะกร้า** (เหมือน `unitPriceSnapshot` วันนี้) — ใส่ 16:59 ส่ง 17:02 ยังได้ราคาโปร | ไม่มีบิลเปลี่ยนเงียบ ๆ |
| มื้อพนักงาน | **ซ้อนบนได้** — `staffMealDiscountAmount()` คิดจาก subtotal ซึ่งเป็นยอดหลังโปรแล้ว | ไม่ต้องแตะสูตรเดิม · ส่วนลดสองชนิดอยู่คนละชั้น (บรรทัด vs บิล) |
| โปรจำนวนเงิน กับสกุลเงิน | ใช้ได้เฉพาะร้านที่ `branch.currency === tenant.menuCurrency` · โปร % ใช้ได้ทุกร้าน | กติกาเดียวกับราคาเชนใน `menu-resolve.ts` · ห้ามแปลงอัตราแลกเปลี่ยน |

## 3. ข้อมูล (migration เพิ่มอย่างเดียว)

```prisma
enum PromotionKind { PERCENT AMOUNT }

model Promotion {                       // @@map("promotions")
  id           String        @id @default(cuid())
  tenantId     String                  // โปรเป็นของเชนเสมอ (ขั้นนี้ไม่มีโปรของร้าน)
  name         String
  translations Json?                   // { en: { name } } — รูปแบบเดียวกับเมนู · อ่านด้วย localizedMenuText()
  kind         PromotionKind
  value        Int                     // PERCENT = basis point (100..10000) · AMOUNT = หน่วยย่อยของ tenant.menuCurrency (> 0)
  startDay     String                  // "YYYY-MM-DD" ตามวันของร้าน (เหมือน branchDayKey)
  endDay       String?                 // รวมวันนี้ด้วย · null = ไม่มีวันจบ
  weekdays     Int           @default(127) // bitmask จันทร์=1 … อาทิตย์=64 · ต้อง > 0
  startMinute  Int?                    // นาทีของวัน 0..1439 · null ทั้งคู่ = ทั้งวัน
  endMinute    Int?                    // ไม่รวมนาทีนี้ · ต้อง > startMinute (ไม่ข้ามเที่ยงคืน)
  isActive     Boolean       @default(true)
  createdAt / updatedAt
  tenant Tenant · items PromotionItem[] · categories PromotionCategory[] · branches PromotionBranch[] · orderItems OrderItem[]
  @@index([tenantId, isActive])
}

model PromotionItem     { promotionId · menuItemId   @@id([promotionId, menuItemId])  onDelete Cascade ทั้งสองฝั่ง }
model PromotionCategory { promotionId · categoryId   @@id([promotionId, categoryId])  onDelete Cascade ทั้งสองฝั่ง }
model PromotionBranch   { promotionId · branchId     @@id([promotionId, branchId])    onDelete Cascade ทั้งสองฝั่ง }
// PromotionBranch ว่าง = ทุกร้านในเชน (รวมร้านที่เพิ่มทีหลัง)
```

`OrderItem` เพิ่มสามคอลัมน์:

| คอลัมน์ | ชนิด | ความหมาย |
|---|---|---|
| `promotionId` | `String?` · FK `SetNull` · index | โปรที่ใช้กับบรรทัดนี้ (ลบโปรแล้วเป็น null) |
| `promotionNameSnapshot` | `String?` | ชื่อโปรตอนใส่ตะกร้า (ภาษาหลัก) — ใบเสร็จ/รายงานอ่านจากที่นี่เสมอ |
| `unitDiscount` | `Int @default(0)` | ส่วนลดต่อชิ้นของราคาฐาน (หน่วยย่อยของสกุลร้าน) |

- `unitPriceSnapshot` = **ราคาก่อนลด** ตามเดิม · `lineTotal = (unitPriceSnapshot − unitDiscount + modifierTotal) × quantity`
- `lineTotalOf()` ใน `lib/money.ts` รับ `unitDiscount` เพิ่ม — **ผู้เรียกทุกตัว** (`addToCart` สองจุด · `setCartLineQuantity`) ส่งค่าของบรรทัด
- แถวเดิมทั้งหมดได้ `unitDiscount = 0` → `lineTotal` เดิมถูกต้องอยู่แล้ว ไม่ต้องย้ายข้อมูล
- migration เขียน/อ่าน SQL ก่อน apply (กฎ `prisma/CLAUDE.md`) · `migrate diff` หลัง apply ต้องว่าง

## 4. ตรรกะราคา — ที่เดียว

### 4.1 นาฬิกาของร้าน — `lib/branch-clock.ts` (ใหม่ · บริสุทธิ์ · ไม่มี server-only)

`branchClock(timezone, at): { dayKey: "YYYY-MM-DD"; weekdayBit: number; minute: number }` — ใช้ `Intl.DateTimeFormat(...).formatToParts`
ฝั่ง server เท่านั้น (ไม่ใช่การจัดรูปแบบเงิน · ไม่เกิด hydration mismatch) · `dayKey` ต้องตรงกับ `branchDayKey()` เสมอ (smoke ตรวจ)

### 4.2 `lib/promotion.ts` (ใหม่ · บริสุทธิ์)

- `isPromotionLive(promo, clock): boolean` — isActive · startDay ≤ dayKey ≤ endDay · weekdays & weekdayBit · startMinute ≤ minute < endMinute
- `promotionUnitDiscount(promo, basePrice): number` — PERCENT: `applyRate(basePrice, value)` (ย้าย/ส่งออก `applyRate` จาก `lib/bill.ts`
  ห้ามเขียนสูตรปัดซ้ำ) · AMOUNT: `value` · ทั้งคู่ตัดที่ `basePrice` (ไม่ติดลบ)
- `pickPromotion(candidates, basePrice)` — ลดมากสุด · เสมอ = `createdAt` แล้ว `id` · ส่วนลด 0 = ไม่มีโปร
- `nextPromotionChange(promos, timezone, now): Date | null` — เวลาที่เร็วที่สุด (ภายใน 24 ชม.) ที่โปรใดโปรหนึ่งเริ่ม/จบ (ขอบนาทีหรือขอบวัน)

### 4.3 `lib/server/menu-resolve.ts`

- `loadContext()` โหลดโปรของเชนที่ `isActive` และใช้กับร้านนี้ (PromotionBranch ว่าง หรือมีร้านนี้) พร้อม item/category ids
  แล้วกรองด้วย `isPromotionLive()` ที่ `now` (พารามิเตอร์ใหม่ ค่าตั้งต้น `new Date()` — smoke ส่งเวลาเอง) ·
  โปร AMOUNT ถูกตัดทิ้งเมื่อ `!sameCurrency`
- `resolveItem()` คืนเพิ่ม: `promotion: { id, name, translations, unitDiscount } | null` และ `promoPrice: number | null`
  (= `price − unitDiscount` เมื่อมีโปร) · คิดเฉพาะเมื่อ `price !== null` · ตรงเป้า = เมนูอยู่ใน items **หรือ** หมวดอยู่ใน categories
- เวลาเปลี่ยนถัดไป (หัวข้อ 6.4) เป็นฟังก์ชันแยก `nextPromotionChangeAt(branch, now)` ใน `lib/server/promotions.ts` — ไม่ยัดลงผลของ
  `resolveBranchMenu()` เพราะ `getCustomerMenu()` คืน array ของหมวด (เปลี่ยนรูปแล้วกระทบทุกจอ) · หน้าที่ต้องใช้เรียกคู่กับเมนูด้วย `Promise.all`
- **ไม่มีที่ไหนคิดส่วนลดเองอีก** — หน้าลูกค้า · POS · ตะกร้า · หลังร้าน อ่านจากผลของ resolver

### 4.4 ตะกร้า — `lib/server/cart.ts`

- `addToCart()` เขียน `promotionId` · `promotionNameSnapshot` · `unitDiscount` จาก `menuItem.promotion` ตอนสร้างบรรทัด
- **การรวมบรรทัด**: เงื่อนไขเดิม (เมนู · ตัวเลือก · หมายเหตุ) **+ `promotionId` และ `unitDiscount` ตรงกัน** — ไม่ตรง = บรรทัดใหม่
- `setCartLineQuantity()` ใช้ `unitDiscount` ของบรรทัดเดิม (ไม่คิดโปรใหม่)
- `placeOrder()` ไม่แตะราคา (ล็อกไปแล้วตอนใส่ตะกร้า)

## 5. สิทธิ์ · AuditLog

- `lib/rbac.ts`: `canManagePromotions(role)` = OWNER (แยกฟังก์ชันจาก `canEditChainMenu` — บังเอิญตรงกัน ไม่ใช่ตรงกันโดยนิยาม) ·
  ดูรายการ = `canAccessScreen(role, "admin")`
- `lib/server/promotion-admin.ts` (ใหม่): `createPromotion` · `updatePromotion` · `setPromotionActive` · `deletePromotion` — ตรวจสิทธิ์เองทุกตัว ·
  `tenantId` มาจาก `staff` ไม่รับจากฟอร์ม · menuItemIds/categoryIds/branchIds ต้องเป็นของเชนนี้ (เมนู/หมวดเชนหรือของร้านในเชน · ร้าน active)
  ไม่ตรง = `error.entity_not_found.*` · คืน `errorKey` + `params` (ห้ามคืนประโยค)
- ตรวจค่า: ชื่อไม่ว่าง ≤ 80 · PERCENT 100..10000 bp · AMOUNT > 0 · ต้องมีเป้าอย่างน้อยหนึ่ง · weekdays > 0 · endDay ≥ startDay ·
  เวลา: ว่างทั้งคู่ หรือมีทั้งคู่และ end > start
- `deletePromotion`: ไม่มี `OrderItem` อ้างถึง = ลบจริง · มี = ตั้ง `isActive = false` แล้วคืน `{ deactivated: true }` (หน้าจอบอกผู้ใช้)
- AuditLog (ทรานแซกชันเดียวกับการเขียน): `promotion.create` · `promotion.update` (ก่อน/หลัง) · `promotion.toggle` · `promotion.delete` ·
  ไม่ log รายออร์เดอร์ (snapshot บนบรรทัดคือหลักฐาน)
- หลังเขียนสำเร็จ: เรียก `announceMenuChanged(staff, "chain")` ตัวเดิมใน `lib/server/menu-admin.ts` (ส่งออกถ้ายังไม่ส่งออก) หลัง commit →
  `menu.changed` ถึงทุกร้านในเชน รวมหน้าลูกค้า (`CUSTOMER_BROADCAST_EVENTS`) ให้หน้าที่เปิดอยู่โหลดใหม่

## 6. หน้าจอ

### 6.1 หลังร้าน

- แถบข้าง: **"Khuyến mãi" / "Promotions"** → `/admin/promotions` (ระหว่าง "Nhóm tùy chọn" กับ "Phiếu thanh toán") · คำอธิบายย่อย เช่น "Giờ vàng · Giảm giá"
- `/admin/promotions` — แถวละโปร: ชื่อ · สรุป ("−20% · Đồ uống · T2–T6 14:00–17:00 · mọi nhà hàng") · ป้ายสถานะคิดตามเวลาร้านที่ session ทำงานอยู่:
  **Đang áp dụng** · **Sắp tới** · **Hết hạn** · **Tắt** · เจ้าของ: ปุ่ม "Thêm khuyến mãi" + Sửa · Bật/Tắt ต่อแถว · ตำแหน่งอื่นอ่านอย่างเดียว
  · ว่าง = ข้อความสั้น + ปุ่มเพิ่ม (เจ้าของ)
- `/admin/promotions/new` · `/admin/promotions/[id]` — ฟอร์มเดียว: ชื่อ (vi) + ชื่อ (en) · ชนิด % / จำนวนเงิน + ค่า
  (% ผ่าน `percentToBp()` ตัวเดิม · เงินผ่าน `parseMoneyInput()` ด้วยสกุล `tenant.menuCurrency`) · เป้า: หมวด (checkbox) + เมนูรายตัวจัดกลุ่มตามหมวด ·
  ร้าน: "Tất cả nhà hàng" หรือเลือก · วันเริ่ม/วันจบ · ชิปวันในสัปดาห์ · เวลาเริ่ม/จบ (ว่าง = ทั้งวัน) · ปุ่ม Lưu / Xóa
- `"use server"` export เฉพาะ async function · state ตั้งต้นของฟอร์มอยู่ `lib/form-state.ts`

### 6.2 ลูกค้า (มือถือ)

- รายการเมนู · หน้าจาน · การ์ด "Món đang hot"/"Món bạn hay gọi": ราคาโปรตัวหนา + ~~ราคาเดิม~~ + ป้ายชื่อโปร (ภาษาตาม `pos_locale`)
- ตะกร้า · "Món đã gọi": ราคาต่อบรรทัดเป็นราคาที่ล็อกแล้ว + บรรทัดเล็ก "Happy hour −7.000 ₫" (อ่านจาก snapshot)

### 6.3 POS · ใบเสร็จ

- กระเบื้องเมนู: ~~ราคาเดิม~~ ราคาโปร · ตะกร้า + มุมมอง "Món đã gửi": ส่วนลดรายบรรทัด
- หน้าคิดเงิน: รายบรรทัดมีส่วนลด + บรรทัดสรุป **"Khuyến mãi: −N ₫"** เหนือเซอร์วิสชาร์จ (ผลรวม `unitDiscount × quantity` ของบรรทัดที่ไม่ยกเลิก —
  เป็นข้อมูลแสดงผล ไม่เข้า `calculateBill()` เพราะ subtotal หักไปแล้ว)
- ใบเสร็จ 80mm: ใต้บรรทัดที่ลด "KM Happy hour −7.000 ₫" + บรรทัด **"Tổng khuyến mãi"** · จาก snapshot ของบรรทัดเสมอ (พิมพ์ซ้ำได้ผลเดิม)
- ข้อมูลใบเสร็จ/บิลที่ส่งให้หน้าจอ (`billing.ts` · `payment.ts` lines) เพิ่ม `unitDiscount` · `promotionName` · `promotionTotal`
- จอครัว: ไม่เปลี่ยน
- เงินทุกตัวผ่าน `formatMoney()` · ห้ามหาร 100 นอก `lib/money.ts`

### 6.4 หน้าที่เปิดค้างข้ามเวลาโปร

- หน้าเมนูลูกค้าและหน้าโต๊ะ/ซื้อกลับของ POS ส่ง `nextPromotionChangeAt` ให้คอมโพเนนต์เล็ก `<RefreshAt at={…}>` (client) ที่เรียก
  `router.refresh()` ครั้งเดียวเมื่อถึงเวลา (+ 2 วินาที) เฉพาะแท็บที่มองเห็น (มองไม่เห็นตอนนั้น = refresh เมื่อกลับมามองเห็น) · null = ไม่ตั้ง
- ไม่ใช่ WebSocket · ไม่มี event ใหม่ · ถ้าลูกค้ากดใส่ตะกร้าจากหน้าที่ค้าง ตะกร้าใช้ราคาที่ resolver คิด ณ ตอนนั้นและแสดงราคานั้น

## 7. รายงาน

- `getSalesReport()` เพิ่ม `promotions: Array<{ promotionId | null; name; itemCount; discountTotal }>` — จาก `OrderItem` ของบิลที่จ่ายในช่วง
  (เงื่อนไขเดียวกับเมนูขายดีในรายงานเดิม) จัดกลุ่มตาม `promotionId` + `promotionNameSnapshot` · เรียงส่วนลดมากสุดก่อน
- `/admin/reports` หัวข้อ **"Khuyến mãi"** (ซ่อนเมื่อว่าง) · CSV เพิ่มตารางเดียวกัน
- ยอดขายไม่เปลี่ยนวิธีคิด (มาจาก `Payment` · `lineTotal` หลังลดแล้ว) · หน้าเทียบร้านไม่แตะ

## 8. i18n

คีย์ใหม่ใน `lib/i18n/vi.ts` (ต้นฉบับ) + `en.ts`: `admin.nav.promotions*` · `admin.promo.*` (ฟอร์ม · สถานะ · สรุป · วันในสัปดาห์) ·
`promo.label` · `bill.promotionTotal` · `receipt.promotionTotal` · `report.promotions*` · `error.promo_*` · ใช้ `smoke:i18n` ตรวจรายชื่อคีย์ตรงกัน

## 9. การตรวจ — `smoke:promotions` (ใหม่ · สาขา/เชนทดสอบชั่วคราว ล้างทิ้งก่อน/หลัง)

**A. นาฬิกาและช่วงเวลา** — `branchClock().dayKey` = `branchDayKey()` (เคสพิสูจน์เวลาที่สร้างเองก่อน) · 16:59 ได้ / 17:00 ไม่ได้ / 13:59 ไม่ได้ ·
ร้านเขตเวลาอื่น (โตเกียว) คิดตามเวลาร้าน · วันในสัปดาห์ · startDay/endDay (รวมวันสุดท้าย) · ไม่มี endDay · isActive=false · `nextPromotionChange` ถูก

**B. resolver** — เป้าเมนูรายตัว · เป้าหมวด · ร้านที่ไม่ได้เลือกไม่ได้โปร · PromotionBranch ว่าง = ทุกร้าน · AMOUNT ตัดทิ้งเมื่อสกุลไม่ตรง / PERCENT ใช้ได้ ·
หลายโปร = ลดมากสุด · เสมอกัน = สร้างก่อน · ปัดเศษ (VND 29.000 × 20%) · ไม่ติดลบ · เมนูขายไม่ได้ไม่มี promoPrice

**C. ตะกร้าและบิล** — ใส่ตะกร้าช่วงโปร → snapshot สามคอลัมน์ + lineTotal ถูก · ปิดโปรแล้วส่ง → ส่วนลดยังอยู่ · แก้จำนวน → ส่วนลดคงเดิม ·
ใส่เมนูเดิมหลังโปรจบ → บรรทัดใหม่ (ไม่รวม) · ตัวเลือกบวกเงินไม่ถูกลด · `calculateBill()` + มื้อพนักงานซ้อนบน = ยอดคาดหวังจากสูตร (ไม่เขียนตัวเลขเอง) ·
รับเงินแล้ว `Payment` = ยอดบิล · ใบเสร็จมีบรรทัดส่วนลดและผลรวม

**D. หลังร้าน** — ผู้จัดการ/แคชเชียร์สร้าง/แก้/ลบไม่ได้ (`errorKey`) · เมนู/หมวด/ร้านของเชนอื่น = not_found · ค่าผิด (0% · 101% · เวลา end ≤ start · ไม่มีเป้า) ·
AuditLog ครบสี่ชนิด · ลบโปรที่ยังไม่ถูกใช้ = หายจริง · ลบโปรที่ถูกใช้แล้ว = ปิด + บรรทัดเดิมยังมี snapshot

**E. รายงาน** — หัวข้อโปรรวมส่วนลด = ผลรวม `unitDiscount × quantity` ของบิลที่จ่ายในช่วง · บิลที่ยังไม่จ่ายไม่ถูกนับ

**รวม:** `tsc` · `eslint` · `build` · smoke เดิม 26 ชุด + ชุดใหม่ผ่านทั้งหมด · `audit:screens` vi + en กับ build จริง
(`/admin/promotions` · ฟอร์ม · เมนูลูกค้าที่มีโปร · หน้าโต๊ะ POS · หน้าคิดเงิน · ใบเสร็จ · รายงาน) · เปิดภาพหน้าจอดูจริงทุกจอที่แตะ

## 10. เอกสาร

รายงานก้อน `archive/report/2026-09-xx-promotions.md` · `CLAUDE.md` §6-7 · `lib/server/CLAUDE.md` (ด่านราคาโปรอยู่ใน resolver) ·
`prisma/CLAUDE.md` (ตารางใหม่) · เล่มบทที่ 2 (ERD เพิ่ม `PROMOTION` + ตารางเชื่อม · คอลัมน์ใหม่ของ `ORDER_ITEM` · กติกาไม่ซ้อน/ล็อกตอนใส่ตะกร้า)

## 11. ความเสี่ยง

- **`lineTotalOf()` เปลี่ยน signature** — ผู้เรียกที่ลืมส่ง `unitDiscount` จะคิดราคาเต็ม · ให้เป็นพารามิเตอร์บังคับ (ไม่มีค่าตั้งต้น) ให้ tsc จับ
- **ที่อื่นที่สร้าง `OrderItem`** (smoke · `dev:sell-bill` · ย้าย/รวมโต๊ะ) — ย้าย/รวมโต๊ะย้ายทั้งออร์เดอร์ ไม่สร้างบรรทัดใหม่ (ตรวจตอนลงมือ) ·
  สคริปต์ที่สร้างเองได้ค่า 0 ตาม default
- **ความเร็ว resolver** — โหลดโปรเพิ่มหนึ่ง query ต่อการ resolve · จำนวนโปรต่อเชนน้อย · ไม่ต้อง cache ในขั้นนี้
- **นาฬิกา server** — ทุกการตัดสินใช้เวลา server + timezone ของร้าน ไม่ใช้เวลาเครื่องลูกค้า
