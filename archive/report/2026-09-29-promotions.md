# โปรโมชันอัตโนมัติตามเวลา/เมนู (รายงาน)

> **สถานะ:** โค้ดเสร็จ ตรวจครบ · สาขา `feat/promotions` · commit รายงาน task แล้ว (ผู้ใช้สั่ง "commit and continue") · **ยังไม่ merge**
> **spec:** `2026-09-29-plan-promotions-design.md` · **plan:** `2026-09-29-plan-promotions-tasks.md` (9 task · ลงมือแบบ Native)
> · ที่มา: ผู้ใช้ "Next is for adjust a promotion setting" (2026-09-28) → เลือกทาง A (ส่วนลดเก็บบนบรรทัดตอนใส่ตะกร้า) 2026-09-29

## 1. ผลที่ได้

- หลังร้าน **"Khuyến mãi"** `/admin/promotions` — รายการ + ป้ายสถานะ (Đang áp dụng · Sắp tới · Hết hạn · Tắt) · ฟอร์มสร้าง/แก้
  (ชื่อ vi/en · % หรือจำนวนเงินต่อชิ้น · หมวด/เมนู · ร้าน · วันเริ่ม/จบ · วันในสัปดาห์ · ช่วงเวลา) · เจ้าของเชนเท่านั้นที่แก้ได้ · ตำแหน่งอื่นอ่านอย่างเดียว
- ลูกค้า (เมนู · หน้าจาน · แถบแนะนำ) และ POS (กระเบื้อง · หน้าเลือกตัวเลือก): ~~ราคาเดิม~~ + ราคาโปร + ป้ายชื่อโปร
- ตะกร้า · "Món đã gọi" · มุมมองที่ส่งแล้วของ POS · หน้าคิดเงิน · ใบเสร็จ 80mm: บรรทัดส่วนลดต่อรายการ + ยอดรวมโปร
- รายงาน: หัวข้อ "Khuyến mãi" (ชิ้นที่ได้ลด · ยอดที่ลด) + CSV `type=promotions`
- **หน้าที่เปิดค้างโหลดใหม่เองตอนโปรเริ่ม/จบ** (`RefreshAt` + `nextPromotionChangeAt()`) — ไม่มี WebSocket ไม่มี event ใหม่

## 2. โครงสร้าง

| ชิ้น | ที่ |
|---|---|
| ข้อมูล | `Promotion` + `PromotionItem`/`Category`/`Branch` · `OrderItem.promotionId`/`promotionNameSnapshot`/`unitDiscount` (migration `20260929032224_promotions` เพิ่มอย่างเดียว) |
| กติกาบริสุทธิ์ | `lib/branch-clock.ts` (นาฬิการ้าน) · `lib/promotion.ts` (live · ส่วนลด · เลือกโปร · สถานะ) · `lib/percent.ts` (ย้าย `percentToBp`) |
| โหลดโปร | `lib/server/promotions.ts` (`loadBranchPromotions` · `nextPromotionChangeAt`) |
| ด่านราคา | `lib/server/menu-resolve.ts` → `promotion` + `promoPrice` · `lib/server/menu.ts` → `basePrice` หลังโปร · `listPrice` · `promotionName` |
| ตะกร้า/บิล | `lib/server/cart.ts` (snapshot + รวมบรรทัดเฉพาะโปรตรง) · `billing.ts`/`payment.ts` (`promotionDiscount` · `promotionTotal`) · `lineTotalOf(…, unitDiscount)` บังคับส่ง |
| หลังร้าน | `lib/server/promotion-admin.ts` · `app/(admin)/admin/promotions/**` · `canManagePromotions()` |
| จอ | `components/price-tag.tsx` · `promo-line-note.tsx` · `refresh-at.tsx` |

## 3. การตรวจ (ตัวเลขจริง 2026-09-29)

| ด่าน | ผล |
|---|---|
| `tsc --noEmit` · `eslint .` · `build` | ผ่าน · 0 error (1 warning ในเครื่องมือรายงานรายสัปดาห์นอก git) · ผ่าน |
| `smoke:promotions` (ใหม่ · เชนทดสอบ `smk-promo`) | **120/120** — 0 สูตร · A นาฬิกา/ช่วงเวลา · B resolver · C ตะกร้า/บิล/ใบเสร็จ · D หลังร้าน · E รายงาน · ทุกหัวข้อเห็นแดงก่อน |
| smoke ทั้งหมด **27 ชุด** | **1,354/1,354** หลังแก้ตามรีวิว (เดิม 1,231 + `smoke:promotions` 123) · และผ่านขณะมีโปรเปิดอยู่จริงในเชน sen-vang (หลังแก้ข้อ 4.1) |
| `audit:screens` 10 หน้า × 5 ขนาด | **vi 50/50 · en 50/50** (รายการ · ฟอร์ม · เมนูลูกค้า · ตะกร้า · món đã gọi · หน้าโต๊ะ POS · คิดเงิน · ใบเสร็จ · รายงาน) |
| ฟอร์มจริงใน Chrome | สร้าง "Giờ vàng đồ uống −20% · Đồ uống" ผ่านฟอร์ม → รายการขึ้น "Đang áp dụng" + สรุปถูก |
| HTTP | เจ้าของ `/admin/promotions` 200 · `/new` 200 · ผู้จัดการ Q7 รายการ 200 (ไม่มีปุ่มเพิ่ม) · `/new` 307 → รายการ |
| ข้ามเวลาจริง | โปรจบ 11:01 เปิดเมนูลูกค้าค้างไว้: 10:59:31 ป้าย 8 · 11:01:11 ป้าย 0 **โดยไม่กดอะไร** |
| ภาพหน้าจอเปิดดูจริง | เมนูลูกค้า · ตะกร้า (en) · หน้าโต๊ะ POS · คิดเงิน · ใบเสร็จ · รายงาน · รายการ · ฟอร์ม 1440/390 · แถบล่าง 390 (8 ช่องเลื่อนได้) |

ข้อมูลทดสอบบนฐาน dev (โปร 2 ตัว · บิล A2) ลบแล้ว — โปร 0 · บรรทัดที่มีส่วนลด 0 · รอบเปิด 0

## 4. บั๊ก/สิ่งที่เจอระหว่างทาง (แก้แล้ว)

1. **smoke เดิม 3 ชุดแดง 9 เคสเมื่อเจ้าของเปิดโปร** (order · bill · pos) — คาดหวังจาก `menuItem.basePrice` ดิบ → `scripts/_shared/charged-price.ts`
   (ราคาหลังโปรจาก resolver) · จดกฎใน `scripts/CLAUDE.md`
2. **"₫" ตกบรรทัดในตะกร้า POS** (ภาพ 1440) → ตัวเงินใน `PromoLineNote` เป็น `whitespace-nowrap`
3. **ช่องเวลา/ค่าลดในฟอร์มกว้างเต็มแถว** — `w-[140px]` ทับ `.input` ใน `.pos-skin` ไม่ได้ (กับดักใน `app/CLAUDE.md`) → ความกว้างที่ `<div>` ครอบ
4. `lineTotalOf()` เปลี่ยน signature — `smoke-bill.ts` เรียกแบบเก่า · tsc จับได้ตามที่ spec §11 คาดไว้
5. สำเนาที่สองของ bp→ข้อความใน `settings-forms.tsx` → ใช้ `bpToPercentText()` ตัวเดียว (7.5% แสดง "7.5" แทน "7.50")

## 5. รีวิวทั้งสาขา (ผู้รีวิวใหม่ · opus) — "Ready to merge: With fixes" · Critical 0 · Important 2 · Minor 9

**แก้แล้ว (เทสต์แดงก่อนทุกข้อ):**
1. **ปิด "ทุกร้าน" แต่ไม่ติ๊กร้านไหน = กลายเป็นโปรทั้งเชนเงียบ ๆ** (และแก้โปรที่ผูกร้านที่ปิดไปแล้ว = ร้านหลุด → ทั้งเชน) →
   `PromotionInput.allBranches` แบบชัดเจน · `error.promo_branches_required` · ร้านที่ปิดแล้วของเชนเดียวกันยังรับ + ฟอร์มส่งกลับ ·
   smoke +3 เคส (แดง 3 → เขียว) · ฟอร์มจริงใน Chrome ขึ้นข้อความ ไม่มีแถวลงฐาน
2. **`RefreshAt` ไม่ตั้งเวลาใหม่เมื่อนาฬิกาเครื่องเร็วกว่า server** → server ส่ง `delayMs` (`lib/refresh-delay.ts`) ตั้งใหม่ทุก render ·
   ทดสอบ Chrome ที่ `Date` เร็ว 60 วิ: ก่อนแก้ป้ายค้าง 8 → 8 หลังโปรจบ · หลังแก้ 8 → 0

**Minor ที่เลื่อนไว้:** เวลาเปลี่ยนถัดไปเกิน 24 ชม. คืน null · วันที่มี DST (VN/TH/LA ไม่มี) · % ขั้นต่ำ 1 bp ในโค้ด vs 100 bp ใน spec/ข้อความ ·
โหลดโปรที่หมดอายุนานแล้วทุก render · หน้าโต๊ะ POS รอ `nextPromotionChangeAt` แบบลำดับ · นับ "เคยใช้ไหม" นอกทรานแซกชันตอนลบ ·
ฟอร์มอาจล้างค่าหลัง error (React 19 · ยังไม่ยืนยัน · ทั้งโปรเจกต์) · ป้าย "Sắp tới" ในวันสุดท้ายหลังหมดช่วงเวลา

## 6. ที่ตั้งใจไม่ทำ / ค้าง

- **ชื่อโปรบนบรรทัดตะกร้า/ใบเสร็จเป็นภาษาหลักเสมอ** (`promotionNameSnapshot` แบบเดียวกับ `nameSnapshot` ของครัว) — ลูกค้าที่เลือก EN
  เห็นชื่อโปรภาษาเวียดนามบนบรรทัด (ป้ายบนเมนูแปลแล้ว) · แก้ได้ด้วยการเลือกคำแปลจาก `promotionId` ตอนแสดงเมื่อโปรยังอยู่
- CSV `type=promotions` ไม่มีปุ่มบนหน้า (ชนิดอื่นก็เรียกด้วย URL เหมือนกัน)
- ชนิดโปรอื่นของ spec หลังร้าน §17 (ทั้งบิล · กรอกเอง · คูปอง · ซื้อ 1 แถม 1 · ขั้นต่ำ · เพดาน · ต่อลูกค้า · โปรของร้าน · ข้ามเที่ยงคืน)

## 7. เอกสาร

`CLAUDE.md` §6-7 · `lib/server/CLAUDE.md` (หัวข้อโปรโมชัน) · `prisma/CLAUDE.md` · `scripts/CLAUDE.md` · `app/CLAUDE.md` ·
เล่มบทที่ 2 (§2.5.9 ฟังก์ชันโปร · ERD เพิ่ม PROMOTION + ตารางเชื่อม + คอลัมน์ใหม่ของ ORDER_ITEM · §2.9.10 ความสัมพันธ์และเหตุผลที่เลือกทาง A)
