# โปรโมชันอัตโนมัติ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เจ้าของเชนตั้งโปร % / จำนวนเงิน ต่อเมนูหรือหมวด ตามวัน/เวลาของร้าน แล้วลูกค้าและ POS เห็นราคาลดเอง · ส่วนลด snapshot ลงบรรทัดออร์เดอร์ตอนใส่ตะกร้า

**Architecture:** ตรรกะบริสุทธิ์ (`lib/branch-clock.ts` · `lib/promotion.ts`) → โหลดโปรของร้าน (`lib/server/promotions.ts`) →
คิดราคาที่ด่านเดียว `lib/server/menu-resolve.ts` → ทุกจอ/ตะกร้าอ่านผลของ resolver · `OrderItem` เก็บ `promotionId` · `promotionNameSnapshot` · `unitDiscount`
และ `lineTotal` เป็นยอดหลังลด ทำให้บิล/รับเงิน/กะ/รายงานถูกเอง

**Tech Stack:** Next.js 16.2 (App Router · Server Actions) · Prisma 7 + PostgreSQL 17 · TypeScript · smoke ด้วย `tsx --conditions=react-server`

**Spec:** `archive/report/2026-09-29-plan-promotions-design.md` (อ่านคู่กันเสมอ)

## Global Constraints

- เงินเป็นจำนวนเต็มหน่วยย่อย **ห้าม float** · % เป็น basis point · ปัดด้วย `applyRate()` ของ `lib/bill.ts` (ส่งออก ไม่เขียนสูตรซ้ำ)
- ห้ามหาร 100 นอก `lib/money.ts` สำหรับเงิน · แสดงเงินด้วย `formatMoney()` / `formatMoneyDelta()` เท่านั้น
- ราคา/โปรตัดสินที่ `lib/server/menu-resolve.ts` ที่เดียว — ห้ามจอไหนคิดส่วนลดเอง
- ทุกไฟล์ใน `lib/server/` ขึ้นต้น `import "server-only"` · `lib/server/*` คืน `errorKey` + `params` ไม่คืนประโยค
- ไฟล์ `"use server"` export ได้เฉพาะ async function
- สิทธิ์ที่ `lib/rbac.ts` ที่เดียว · ซ่อนปุ่ม ≠ กันสิทธิ์ · `tenantId` มาจาก staff ไม่รับจากฟอร์ม
- เขียนหลายตาราง = `$transaction` เดียว · `publishRealtimeEvent()` หลัง commit · ไม่มี WebSocket · ไม่มี event ใหม่
- คีย์ใหม่ต้องมีทั้ง `lib/i18n/vi.ts` และ `en.ts` · คอมเมนต์ในโค้ดภาษาไทย
- migration: เขียน/อ่าน SQL ก่อน apply · `prisma generate`/`migrate` ขณะ dev เปิดอยู่ = รีสตาร์ท dev
- **ไม่ commit ระหว่าง task** เว้นแต่ผู้ใช้สั่ง (CLAUDE.md §4) — ขั้น "Commit" ในแต่ละ task = `git add` เตรียมไว้ แล้วรายงาน
- เอกสาร/คอมเมนต์ห้ามเขียนคลาส Tailwind ที่มี `*`

## Review Focus

1. **เวลาที่ขอบ 17:00 และขอบวัน** — 16:59:59 ต้องได้โปร 17:00:00 ต้องไม่ได้ · endDay รวมทั้งวัน · ร้านเขตโตเกียวคิดตามเวลาร้าน → ทดสอบใน Task 2 (A) และ Task 3 (B)
2. **บรรทัดตะกร้าเก่ากับบรรทัดใหม่ของเมนูเดียวกัน** — ใส่ช่วงโปรแล้วใส่อีกหลังโปรจบ ต้องเป็นสองบรรทัด ราคาไม่ปนกัน · แก้จำนวนบรรทัดเก่าต้องคงส่วนลด → Task 4 (C)
3. **โปรจำนวนเงินมากกว่าราคา / ร้านคนละสกุล** — ราคาไม่ติดลบ · ร้าน THB ไม่ได้โปรจำนวนเงิน VND → Task 3 (B)
4. **ยิง Server Action ตรงด้วย id ของเชนอื่น / ตำแหน่งที่ไม่ใช่เจ้าของ** — ต้องได้ errorKey ไม่ใช่เขียนลงฐาน → Task 5 (D)
5. **หน้าที่เปิดค้างข้ามเวลาโปร** — `nextPromotionChangeAt` ต้องชี้เวลาที่ชุดโปรที่ใช้งานเปลี่ยนจริง ไม่ใช่ขอบที่ไม่มีอะไรเปลี่ยน → Task 3 (B)

---

## โครงไฟล์

| ไฟล์ | ใหม่/แก้ | หน้าที่ |
|---|---|---|
| `prisma/schema.prisma` + `prisma/migrations/2026093000000_promotions/` | แก้/ใหม่ | ตาราง Promotion + ตารางเชื่อม 3 ตัว · 3 คอลัมน์ใน OrderItem |
| `lib/money.ts` | แก้ | `lineTotalOf()` รับ `unitDiscount` (บังคับ) |
| `lib/bill.ts` | แก้ | `export function applyRate` |
| `lib/percent.ts` | ใหม่ | `percentToBp()` (ย้ายจาก actions.ts) · `bpToPercentText()` |
| `lib/branch-clock.ts` | ใหม่ | `branchClock()` · `minuteFromTime()` · `timeFromMinute()` · ค่าคงที่วันในสัปดาห์ |
| `lib/promotion.ts` | ใหม่ | `isPromotionLive` · `promotionUnitDiscount` · `pickPromotion` · `promotionStatus` |
| `lib/server/promotions.ts` | ใหม่ | `loadBranchPromotions()` · `nextPromotionChangeAt()` |
| `lib/server/menu-resolve.ts` | แก้ | โหลดโปร · คืน `promotion` + `promoPrice` · พารามิเตอร์ `now` |
| `lib/server/menu.ts` | แก้ | `basePrice` = ราคาที่คิดจริง · `listPrice` · `promotionName` |
| `lib/server/cart.ts` | แก้ | snapshot สามคอลัมน์ · เงื่อนไขรวมบรรทัด · แก้จำนวน |
| `lib/server/billing.ts` · `lib/server/payment.ts` | แก้ | บรรทัดมี `unitDiscount` `promotionName` `promotionDiscount` · `promotionTotal` |
| `lib/server/reports.ts` · `app/(admin)/admin/reports/export/route.ts` | แก้ | สรุปโปร + CSV |
| `lib/rbac.ts` | แก้ | `canManagePromotions()` |
| `lib/server/menu-admin.ts` | แก้ | `export` ให้ `announceMenuChanged` |
| `lib/server/promotion-admin.ts` | ใหม่ | อ่าน/สร้าง/แก้/เปิดปิด/ลบ + AuditLog |
| `app/(admin)/admin/promotions/**` | ใหม่ | หน้ารายการ · ฟอร์ม · actions |
| `app/(admin)/admin/_components/admin-nav.tsx` · `app/(admin)/admin/actions.ts` | แก้ | ลิงก์แถบข้าง · ใช้ `percentToBp` จาก `lib/percent.ts` |
| `components/price-tag.tsx` · `components/promo-line-note.tsx` · `components/refresh-at.tsx` | ใหม่ | แสดงราคาโปร · บรรทัดส่วนลด · โหลดใหม่ตามเวลา |
| หน้าลูกค้า/POS/ใบเสร็จ (Task 8) | แก้ | ใช้คอมโพเนนต์ข้างบน |
| `lib/i18n/vi.ts` · `en.ts` | แก้ | คีย์ใหม่ (รายชื่อใน Task 5, 7, 8) |
| `scripts/smoke-promotions.ts` · `package.json` | ใหม่/แก้ | smoke ชุดที่ 27 |

---

### Task 1: ข้อมูล + สูตรบรรทัด + helper ที่ต้องแชร์

**Files:**
- Modify: `prisma/schema.prisma` (model `OrderItem` บรรทัด ~747 · เพิ่มโมเดลใหม่ท้ายไฟล์ · relation ใน `Tenant` `Branch` `MenuItem` `MenuCategory`)
- Create: `prisma/migrations/20260930000000_promotions/migration.sql`
- Modify: `lib/money.ts:278` · `lib/bill.ts:84` · `lib/server/cart.ts:235,249,312` · `components/item-options-form.tsx:107`
- Create: `lib/percent.ts` · Modify: `app/(admin)/admin/actions.ts:683-692` (ลบ `percentToBp` ในไฟล์ → import)
- Create: `scripts/smoke-promotions.ts` · Modify: `package.json`

**Interfaces:**
- Produces: `lineTotalOf(unitPrice: number, modifierTotal: number, quantity: number, unitDiscount: number): number` ·
  `applyRate(amount: number, bp: number): number` (export จาก `lib/bill.ts`) · `percentToBp(raw: FormDataEntryValue | null): number` ·
  `bpToPercentText(bp: number): string` · Prisma: `Promotion` `PromotionItem` `PromotionCategory` `PromotionBranch` · enum `PromotionKind` ·
  `OrderItem.promotionId` `promotionNameSnapshot` `unitDiscount`

- [ ] **Step 1: เขียน smoke ที่ยังพัง** — สร้าง `scripts/smoke-promotions.ts`

```ts
import "dotenv/config";

import { applyRate } from "@/lib/bill";
import { lineTotalOf } from "@/lib/money";
import { bpToPercentText, percentToBp } from "@/lib/percent";
import { prisma } from "@/lib/server/db";
import { stopRealtime } from "@/lib/server/realtime";

/**
 * Smoke test ของโปรโมชันอัตโนมัติ (spec 2026-09-29-plan-promotions-design.md §9)
 * เชนทดสอบของตัวเอง `smk-promo` (ไม่แตะเชน sen-vang) · ล้างทิ้งทั้งก่อนและหลัง
 */

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    process.exitCode = 1;
  }
}

async function main() {
  console.log("\n── 0. สูตรพื้นฐาน ────────────────────────────────────────────────\n");
  check("lineTotalOf หักส่วนลดต่อชิ้นก่อนคูณจำนวน", lineTotalOf(29_000, 10_000, 2, 5_800) === 66_400);
  check("lineTotalOf ส่วนลด 0 = สูตรเดิม", lineTotalOf(29_000, 10_000, 2, 0) === 78_000);
  check("applyRate ปัดครึ่งขึ้น (29.000 × 20%)", applyRate(29_000, 2_000) === 5_800);
  check("applyRate ปัดครึ่งขึ้น (25 × 10%)", applyRate(25, 1_000) === 3);
  check("percentToBp('20') = 2000", percentToBp("20") === 2_000);
  check("percentToBp('12.5') = 1250", percentToBp("12.5") === 1_250);
  check("percentToBp('abc') = NaN", Number.isNaN(percentToBp("abc")));
  check("bpToPercentText(2000) = '20'", bpToPercentText(2_000) === "20");
  check("bpToPercentText(1250) = '12.5'", bpToPercentText(1_250) === "12.5");
  check("bpToPercentText(5) = '0.05'", bpToPercentText(5) === "0.05");
  check(
    "OrderItem มีคอลัมน์ unitDiscount (default 0)",
    (await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM information_schema.columns
      WHERE table_name = 'order_items' AND column_name = 'unitDiscount'`)[0].n === BigInt(1),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}`);
    await stopRealtime();
    await prisma.$disconnect();
  });
```

`package.json` เพิ่มบรรทัดต่อจาก `smoke:menu-i18n`:
```json
"smoke:promotions": "tsx --conditions=react-server scripts/smoke-promotions.ts"
```

- [ ] **Step 2: รันให้เห็นว่าพัง**

Run: `npm run smoke:promotions`
Expected: พังตอน import (`lib/percent` ไม่มี · `applyRate` ไม่ได้ export)

- [ ] **Step 3: schema** — เพิ่มท้าย `prisma/schema.prisma`

```prisma
/// โปรโมชันอัตโนมัติตามเวลา/เมนู (spec 2026-09-29) — ของเชนเสมอ · ส่วนลดถูก snapshot ลง OrderItem ตอนใส่ตะกร้า
enum PromotionKind {
  PERCENT
  AMOUNT
}

model Promotion {
  id           String        @id @default(cuid())
  tenantId     String
  name         String
  translations Json?
  kind         PromotionKind
  /// PERCENT = basis point (100..10000) · AMOUNT = หน่วยย่อยของ Tenant.menuCurrency
  value        Int
  /// "YYYY-MM-DD" ตามวันของร้าน · endDay รวมวันนั้นด้วย · null = ไม่มีวันจบ
  startDay     String
  endDay       String?
  /// bitmask จันทร์=1 … อาทิตย์=64
  weekdays     Int           @default(127)
  /// นาทีของวัน · null ทั้งคู่ = ทั้งวัน · endMinute ไม่รวม และต้อง > startMinute
  startMinute  Int?
  endMinute    Int?
  isActive     Boolean       @default(true)
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt

  tenant     Tenant              @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  items      PromotionItem[]
  categories PromotionCategory[]
  branches   PromotionBranch[]
  orderItems OrderItem[]

  @@index([tenantId, isActive])
  @@map("promotions")
}

model PromotionItem {
  promotionId String
  menuItemId  String

  promotion Promotion @relation(fields: [promotionId], references: [id], onDelete: Cascade)
  menuItem  MenuItem  @relation(fields: [menuItemId], references: [id], onDelete: Cascade)

  @@id([promotionId, menuItemId])
  @@index([menuItemId])
  @@map("promotion_items")
}

model PromotionCategory {
  promotionId String
  categoryId  String

  promotion Promotion    @relation(fields: [promotionId], references: [id], onDelete: Cascade)
  category  MenuCategory @relation(fields: [categoryId], references: [id], onDelete: Cascade)

  @@id([promotionId, categoryId])
  @@index([categoryId])
  @@map("promotion_categories")
}

/// ว่าง = ทุกร้านในเชน (รวมร้านที่เพิ่มทีหลัง)
model PromotionBranch {
  promotionId String
  branchId    String

  promotion Promotion @relation(fields: [promotionId], references: [id], onDelete: Cascade)
  branch    Branch    @relation(fields: [branchId], references: [id], onDelete: Cascade)

  @@id([promotionId, branchId])
  @@index([branchId])
  @@map("promotion_branches")
}
```

ใน `model OrderItem` ต่อจาก `lineTotal`:
```prisma
  /// โปรที่ใช้กับบรรทัดนี้ (snapshot ตอนใส่ตะกร้า) · ลบโปรแล้วเป็น null แต่ชื่อ/ส่วนลดยังอยู่
  promotionId           String?
  promotionNameSnapshot String?
  /// ส่วนลดต่อชิ้นของราคาฐาน · lineTotal = (unitPriceSnapshot − unitDiscount + modifierTotal) × quantity
  unitDiscount          Int     @default(0)
```
relation + index ใน `OrderItem`:
```prisma
  promotion Promotion? @relation(fields: [promotionId], references: [id], onDelete: SetNull)
  @@index([promotionId])
```
และ back-relation: `Tenant { promotions Promotion[] }` · `Branch { promotionBranches PromotionBranch[] }` ·
`MenuItem { promotionItems PromotionItem[] }` · `MenuCategory { promotionCategories PromotionCategory[] }`

- [ ] **Step 4: migration**

Run: `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > prisma/migrations/20260930000000_promotions/migration.sql`
(ถ้า flag ของ Prisma 7 ต่างจากนี้ อ่าน `prisma/CLAUDE.md` แล้วใช้ท่าเดียวกับ migration `20260926063943_menu_translations`)
**อ่าน SQL:** ต้องมีแค่ `CREATE TYPE` · `CREATE TABLE` 4 ตาราง · `ALTER TABLE "order_items" ADD COLUMN` 3 คอลัมน์ (`unitDiscount` มี `DEFAULT 0`) ·
`CREATE INDEX` · `ADD CONSTRAINT ... FOREIGN KEY` — ไม่มี DROP/ALTER COLUMN อื่น
Run: `npx prisma migrate deploy` แล้ว `npx prisma generate`
Run: `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` → Expected: ว่าง (หรือ `-- This is an empty migration.`)

- [ ] **Step 5: helper**

`lib/bill.ts:84` เปลี่ยน `function applyRate` → `export function applyRate` (คอมเมนต์เพิ่มหนึ่งบรรทัด: "ส่งออกให้ `lib/promotion.ts` ใช้สูตรปัดเดียวกัน")

`lib/money.ts` แทน `lineTotalOf`:
```ts
/**
 * ราคาหนึ่งบรรทัดในบิล = (ราคาต่อหน่วย − ส่วนลดโปรต่อชิ้น + ส่วนต่าง modifier รวม) × จำนวน
 *
 * `unitDiscount` **บังคับส่ง** (ไม่มีค่าตั้งต้น) — ผู้เรียกที่ลืมจะถูก tsc จับ ไม่ใช่คิดราคาเต็มเงียบ ๆ
 * ส่วนลดหักจากราคาฐานเท่านั้น ไม่ลดตัวเลือกที่บวกเงิน (spec โปรโมชัน §2)
 */
export function lineTotalOf(unitPrice: number, modifierTotal: number, quantity: number, unitDiscount: number): number {
  return (unitPrice - unitDiscount + modifierTotal) * quantity;
}
```

`lib/server/cart.ts` สามจุด (Task 4 จะเปลี่ยนค่าจริง — ตอนนี้ให้คอมไพล์ผ่านโดยพฤติกรรมเดิม):
- บรรทัด 235: `lineTotalOf(existing.unitPriceSnapshot, existing.modifierTotal, newQuantity, existing.unitDiscount)`
- บรรทัด 249: `lineTotalOf(unitPrice, modifierTotal, quantity, 0)`
- บรรทัด 312: `lineTotalOf(line.unitPriceSnapshot, line.modifierTotal, next, line.unitDiscount)`

`components/item-options-form.tsx:107`: `lineTotalOf(basePrice, modifierTotal, quantity, 0)` + คอมเมนต์ "basePrice ที่ได้จาก menu.ts เป็นราคาหลังโปรแล้ว"

`lib/percent.ts` (ใหม่ · ไม่มี server-only):
```ts
/**
 * แปลงข้อความเปอร์เซ็นต์ ↔ basis point โดยไม่ผ่าน float (ย้ายมาจาก app/(admin)/admin/actions.ts
 * เพราะหน้าโปรโมชันต้องใช้ด้วย — ห้ามมีสำเนาที่สอง)
 *
 * แยกสตริงที่จุดทศนิยมแล้วประกอบเป็นจำนวนเต็มเอง **ห้ามคูณ 100 แบบ float** — `7.5 * 100` ให้ 750.0000000000001 ในบางค่า
 * คืน NaN เมื่อรูปแบบผิด ให้ชั้น lib/server เป็นคนปฏิเสธที่เดียว
 */
export function percentToBp(raw: FormDataEntryValue | null): number {
  const text = String(raw ?? "").trim();

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return Number.NaN;
  }

  const [whole, fraction = ""] = text.split(".");
  return Number.parseInt(whole, 10) * 100 + Number.parseInt(fraction.padEnd(2, "0") || "0", 10);
}

/** 2000 → "20" · 1250 → "12.5" · 5 → "0.05" — ค่าเริ่มต้นของช่องกรอก (ประกอบสตริงเอง ไม่หาร) */
export function bpToPercentText(bp: number): string {
  const digits = String(Math.max(0, Math.trunc(bp))).padStart(3, "0");
  const whole = digits.slice(0, -2);
  const fraction = digits.slice(-2).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
```
`app/(admin)/admin/actions.ts`: ลบฟังก์ชัน `percentToBp` (บรรทัด ~675-692 รวมคอมเมนต์) แล้ว `import { percentToBp } from "@/lib/percent";`

- [ ] **Step 6: รันให้ผ่าน**

Run: `npx tsc --noEmit` → Expected: ไม่มี error
Run: `npm run smoke:promotions` → Expected: `รวม 11 เคส — PASS 11 · FAIL 0`
Run: `npm run smoke:order && npm run smoke:bill && npm run smoke:settings` → Expected: ผ่านทั้งหมด (พฤติกรรมเดิมไม่เปลี่ยน)

- [ ] **Step 7: เตรียม commit** — `git add prisma lib/money.ts lib/bill.ts lib/percent.ts lib/server/cart.ts components/item-options-form.tsx "app/(admin)/admin/actions.ts" scripts/smoke-promotions.ts package.json`

---

### Task 2: นาฬิกาของร้าน + กติกาโปรแบบบริสุทธิ์

**Files:**
- Create: `lib/branch-clock.ts` · `lib/promotion.ts`
- Modify: `scripts/smoke-promotions.ts` (หัวข้อ A)

**Interfaces:**
- Consumes: `applyRate` (Task 1) · `branchDayKey` จาก `lib/branch-day.ts`
- Produces:
  - `type BranchClock = { dayKey: string; weekdayBit: number; minute: number }` (dayKey = "YYYY-MM-DD")
  - `branchClock(timezone: string, at?: Date): BranchClock`
  - `ALL_WEEKDAYS = 127` · `WEEKDAY_ORDER: readonly WeekdayCode[]` (`["mon","tue","wed","thu","fri","sat","sun"]`) · `weekdayBit(code: WeekdayCode): number`
  - `minuteFromTime(text: string): number | null` (ว่าง = null · ผิดรูป = NaN) · `timeFromMinute(minute: number): string` ("HH:MM")
  - `type PromotionRule = { id: string; kind: "PERCENT" | "AMOUNT"; value: number; startDay: string; endDay: string | null; weekdays: number; startMinute: number | null; endMinute: number | null; isActive: boolean; createdAt: Date }`
  - `isPromotionLive(rule: PromotionRule, clock: BranchClock): boolean`
  - `promotionUnitDiscount(rule: Pick<PromotionRule, "kind" | "value">, basePrice: number): number`
  - `pickPromotion<T extends PromotionRule>(candidates: T[], basePrice: number): { promotion: T; unitDiscount: number } | null`
  - `type PromotionStatus = "live" | "upcoming" | "ended" | "off"` · `promotionStatus(rule: PromotionRule, clock: BranchClock): PromotionStatus`

- [ ] **Step 1: เขียนเคสที่ยังพัง** — ใน `smoke-promotions.ts` เพิ่ม import และหัวข้อ A ต่อท้าย `main()`

```ts
import { branchClock, minuteFromTime, timeFromMinute, weekdayBit } from "@/lib/branch-clock";
import { branchDayKey } from "@/lib/branch-day";
import { isPromotionLive, pickPromotion, promotionStatus, promotionUnitDiscount, type PromotionRule } from "@/lib/promotion";

/** เวลา ISO ตาม offset ที่ระบุ — มีเคสพิสูจน์ในหัวข้อ A ก่อนใช้ (กฎ scripts/CLAUDE.md) */
function at(day: string, hhmm: string, offset: string): Date {
  return new Date(`${day}T${hhmm}:00${offset}`);
}

function rule(over: Partial<PromotionRule> = {}): PromotionRule {
  return {
    id: "r1",
    kind: "PERCENT",
    value: 2_000,
    startDay: "2026-01-01",
    endDay: null,
    weekdays: 127,
    startMinute: 14 * 60,
    endMinute: 17 * 60,
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...over,
  };
}
```
ใน `main()`:
```ts
  console.log("\n── A. นาฬิกาของร้านและช่วงเวลา ──────────────────────────────────\n");
  const HCM = "Asia/Ho_Chi_Minh";
  const TYO = "Asia/Tokyo";
  // 2026-01-15 เป็นวันพฤหัสบดี
  const c1659 = branchClock(HCM, at("2026-01-15", "16:59", "+07:00"));
  check("เวลาที่สร้าง: 16:59 +07 = 09:59Z", at("2026-01-15", "16:59", "+07:00").toISOString() === "2026-01-15T09:59:00.000Z");
  check("branchClock.dayKey ตรงกับ branchDayKey", c1659.dayKey.replaceAll("-", "") === branchDayKey(HCM, at("2026-01-15", "16:59", "+07:00")));
  check("branchClock.minute 16:59 = 1019", c1659.minute === 1019);
  check("branchClock วันพฤหัส = bit ของ thu", c1659.weekdayBit === weekdayBit("thu"));
  const tokyoLate = branchClock(TYO, at("2026-01-15", "23:30", "+07:00"));
  check("instant เดียวกันที่โตเกียวเป็นวันถัดไป 01:30", tokyoLate.dayKey === "2026-01-16" && tokyoLate.minute === 90);
  check("16:59 อยู่ในช่วง 14–17", isPromotionLive(rule(), c1659));
  check("17:00 ไม่อยู่ (endMinute ไม่รวม)", !isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "17:00", "+07:00"))));
  check("13:59 ไม่อยู่", !isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "13:59", "+07:00"))));
  check("14:00 อยู่", isPromotionLive(rule(), branchClock(HCM, at("2026-01-15", "14:00", "+07:00"))));
  check("ไม่มีเวลา = ทั้งวัน", isPromotionLive(rule({ startMinute: null, endMinute: null }), branchClock(HCM, at("2026-01-15", "03:00", "+07:00"))));
  check("วันที่ไม่ได้เลือก (เฉพาะจันทร์) ไม่อยู่", !isPromotionLive(rule({ weekdays: weekdayBit("mon") }), c1659));
  check("ก่อน startDay ไม่อยู่", !isPromotionLive(rule({ startDay: "2026-01-16" }), c1659));
  check("endDay รวมวันสุดท้าย", isPromotionLive(rule({ endDay: "2026-01-15" }), c1659));
  check("หลัง endDay ไม่อยู่", !isPromotionLive(rule({ endDay: "2026-01-14" }), c1659));
  check("isActive=false ไม่อยู่", !isPromotionLive(rule({ isActive: false }), c1659));
  check("สถานะ live", promotionStatus(rule(), c1659) === "live");
  check("สถานะ upcoming (นอกเวลาแต่ยังไม่หมดอายุ)", promotionStatus(rule(), branchClock(HCM, at("2026-01-15", "18:00", "+07:00"))) === "upcoming");
  check("สถานะ ended", promotionStatus(rule({ endDay: "2026-01-14" }), c1659) === "ended");
  check("สถานะ off มาก่อนทุกอย่าง", promotionStatus(rule({ isActive: false, endDay: "2026-01-14" }), c1659) === "off");
  check("minuteFromTime('14:30') = 870", minuteFromTime("14:30") === 870);
  check("minuteFromTime('') = null", minuteFromTime("") === null);
  check("minuteFromTime('25:00') = NaN", Number.isNaN(minuteFromTime("25:00")));
  check("timeFromMinute(870) = '14:30'", timeFromMinute(870) === "14:30");
  check("ส่วนลด % ปัดครึ่งขึ้น", promotionUnitDiscount({ kind: "PERCENT", value: 2_000 }, 29_000) === 5_800);
  check("ส่วนลดจำนวนเงินไม่เกินราคา", promotionUnitDiscount({ kind: "AMOUNT", value: 9_000 }, 5_000) === 5_000);
  const best = pickPromotion([rule({ id: "a", value: 1_000 }), rule({ id: "b", kind: "AMOUNT", value: 7_000 }), rule({ id: "c", value: 2_000 })], 29_000);
  check("หลายโปร = ลดมากสุด (AMOUNT 7.000 > 20% = 5.800)", best?.promotion.id === "b" && best.unitDiscount === 7_000);
  const tie = pickPromotion(
    [rule({ id: "late", value: 2_000, createdAt: new Date("2026-02-01Z") }), rule({ id: "early", value: 2_000, createdAt: new Date("2026-01-01Z") })],
    29_000,
  );
  check("ลดเท่ากัน = สร้างก่อน", tie?.promotion.id === "early");
  check("ราคา 0 = ไม่มีโปร", pickPromotion([rule()], 0) === null);
```

- [ ] **Step 2: รันให้เห็นว่าพัง** — `npm run smoke:promotions` → พังที่ import `lib/branch-clock`

- [ ] **Step 3: `lib/branch-clock.ts`**

```ts
/**
 * "ตอนนี้" ตามเวลาของร้าน — วัน · วันในสัปดาห์ · นาทีของวัน (spec โปรโมชัน §4.1)
 *
 * ไม่มี `import "server-only"`: ฟอร์มหลังร้านใช้ `minuteFromTime`/`timeFromMinute` ด้วย
 * แต่ `branchClock()` เรียกฝั่ง server เท่านั้น (ใช้ Intl เพื่ออ่านเขตเวลา ไม่ใช่จัดรูปตัวเลขบนจอ — ไม่เกิด hydration mismatch)
 * `dayKey` ต้องตรงกับ `branchDayKey()` เสมอ (smoke:promotions หัวข้อ A ตรวจ)
 */

export type WeekdayCode = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export const WEEKDAY_ORDER: readonly WeekdayCode[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const ALL_WEEKDAYS = 127;

export function weekdayBit(code: WeekdayCode): number {
  return 1 << WEEKDAY_ORDER.indexOf(code);
}

export type BranchClock = { dayKey: string; weekdayBit: number; minute: number };

const SHORT_TO_CODE: Record<string, WeekdayCode> = {
  Mon: "mon", Tue: "tue", Wed: "wed", Thu: "thu", Fri: "fri", Sat: "sat", Sun: "sun",
};

export function branchClock(timezone: string, at: Date = new Date()): BranchClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";

  return {
    dayKey: `${part("year")}-${part("month")}-${part("day")}`,
    weekdayBit: weekdayBit(SHORT_TO_CODE[part("weekday")]),
    minute: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

/** "14:30" → 870 · "" → null · รูปแบบผิด → NaN (ให้ lib/server เป็นคนปฏิเสธ) */
export function minuteFromTime(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const match = /^(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) return Number.NaN;
  const [hour, minute] = [Number(match[1]), Number(match[2])];
  return hour < 24 && minute < 60 ? hour * 60 + minute : Number.NaN;
}

/** 870 → "14:30" */
export function timeFromMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}
```

- [ ] **Step 4: `lib/promotion.ts`**

```ts
import { applyRate } from "@/lib/bill";
import type { BranchClock } from "@/lib/branch-clock";

/**
 * กติกาโปรโมชันแบบบริสุทธิ์ (spec 2026-09-29 §2 · §4.2) — ไม่แตะฐาน ไม่รู้จักหน้าจอ
 * ทั้ง resolver · หลังร้าน · smoke ใช้ชุดเดียวกัน
 */
export type PromotionRule = {
  id: string;
  kind: "PERCENT" | "AMOUNT";
  value: number;
  startDay: string;
  endDay: string | null;
  weekdays: number;
  startMinute: number | null;
  endMinute: number | null;
  isActive: boolean;
  createdAt: Date;
};

/** อยู่ในช่วงวัน (ไม่สนเวลา) — ใช้ร่วมระหว่าง "ตอนนี้ใช้ได้ไหม" กับป้ายสถานะ */
function withinDays(rule: PromotionRule, clock: BranchClock): boolean {
  return rule.startDay <= clock.dayKey && (rule.endDay === null || clock.dayKey <= rule.endDay);
}

export function isPromotionLive(rule: PromotionRule, clock: BranchClock): boolean {
  if (!rule.isActive || !withinDays(rule, clock) || (rule.weekdays & clock.weekdayBit) === 0) {
    return false;
  }

  if (rule.startMinute === null || rule.endMinute === null) {
    return true;
  }

  // endMinute ไม่รวม: "14:00–17:00" หมดตอน 17:00:00 พอดี
  return rule.startMinute <= clock.minute && clock.minute < rule.endMinute;
}

/** ส่วนลดต่อชิ้นของราคาฐาน · ไม่เกินราคา (ราคาหลังลดไม่ติดลบ) */
export function promotionUnitDiscount(rule: Pick<PromotionRule, "kind" | "value">, basePrice: number): number {
  const raw = rule.kind === "PERCENT" ? applyRate(basePrice, rule.value) : rule.value;
  return Math.max(0, Math.min(basePrice, raw));
}

/** ไม่ซ้อนโปร: ลดมากสุด · เสมอ = สร้างก่อน แล้ว id · ส่วนลด 0 = ไม่มีโปร */
export function pickPromotion<T extends PromotionRule>(
  candidates: T[],
  basePrice: number,
): { promotion: T; unitDiscount: number } | null {
  let best: { promotion: T; unitDiscount: number } | null = null;

  for (const promotion of candidates) {
    const unitDiscount = promotionUnitDiscount(promotion, basePrice);
    if (unitDiscount <= 0) continue;

    const better =
      !best ||
      unitDiscount > best.unitDiscount ||
      (unitDiscount === best.unitDiscount &&
        (promotion.createdAt.getTime() < best.promotion.createdAt.getTime() ||
          (promotion.createdAt.getTime() === best.promotion.createdAt.getTime() && promotion.id < best.promotion.id)));

    if (better) best = { promotion, unitDiscount };
  }

  return best;
}

export type PromotionStatus = "live" | "upcoming" | "ended" | "off";

export function promotionStatus(rule: PromotionRule, clock: BranchClock): PromotionStatus {
  if (!rule.isActive) return "off";
  if (rule.endDay !== null && rule.endDay < clock.dayKey) return "ended";
  return isPromotionLive(rule, clock) ? "live" : "upcoming";
}
```

- [ ] **Step 5: รันให้ผ่าน** — `npx tsc --noEmit` · `npm run smoke:promotions` → Expected: `FAIL 0` (หัวข้อ 0 + A)

- [ ] **Step 6: เตรียม commit** — `git add lib/branch-clock.ts lib/promotion.ts scripts/smoke-promotions.ts`

---

### Task 3: โหลดโปรของร้าน + ด่านราคา (resolver) + เวลาเปลี่ยนถัดไป

**Files:**
- Create: `lib/server/promotions.ts`
- Modify: `lib/server/menu-resolve.ts` (`Context` · `loadContext` · `resolveItem` · `resolveBranchMenu` · `resolveBranchMenuItem`)
- Modify: `lib/server/menu.ts` (`getCustomerMenu` · `getCustomerMenuItem`)
- Modify: `scripts/smoke-promotions.ts` (ข้อมูลทดสอบ + หัวข้อ B)

**Interfaces:**
- Consumes: Task 2 ทั้งหมด · `startOfBranchDayUtc(ymd, timezone, addDays)` จาก `lib/server/branch-time.ts`
- Produces:
  - `type LoadedPromotion = PromotionRule & { name: string; translations: unknown; itemIds: Set<string>; categoryIds: Set<string> }`
  - `loadBranchPromotions(branch: { id: string; tenantId: string }, db?: Db): Promise<LoadedPromotion[]>` — isActive + ใช้กับร้านนี้ (ยังไม่กรองเวลา)
  - `livePromotionsAt(all: LoadedPromotion[], timezone: string, now: Date): LoadedPromotion[]`
  - `nextPromotionChangeAt(branch: { id: string; tenantId: string; timezone: string }, now?: Date): Promise<Date | null>`
  - resolver: `resolveBranchMenu(branch, db = prisma, now = new Date())` · `resolveBranchMenuItem(branch, menuItemId, db = prisma, now = new Date())` ·
    `ResolvedItem.promotion: { id: string; name: string; translations: unknown; unitDiscount: number } | null` · `ResolvedItem.promoPrice: number | null`
  - `menu.ts`: รายการมี `basePrice` (= ราคาที่คิดจริง หลังโปร) · `listPrice: number | null` (ราคาก่อนลด เมื่อมีโปร) · `promotionName: string | null` (ตามภาษา)

- [ ] **Step 1: ข้อมูลทดสอบ + เคส B ที่ยังพัง** — ใน `smoke-promotions.ts`

```ts
import { resolveBranchMenuItem } from "@/lib/server/menu-resolve";
import { nextPromotionChangeAt } from "@/lib/server/promotions";

const SLUG = "smk-promo";
const OTHER_SLUG = "smk-promo-other";

async function cleanup() {
  const tenants = await prisma.tenant.findMany({ where: { slug: { in: [SLUG, OTHER_SLUG] } }, select: { id: true } });
  const tenantIds = tenants.map((t) => t.id);
  const branchIds = (await prisma.branch.findMany({ where: { tenantId: { in: tenantIds } }, select: { id: true } })).map((b) => b.id);
  // ลำดับตาม FK: ออร์เดอร์ → ใบเสร็จ → การรับเงิน → รอบ → จุดขาย (scripts/CLAUDE.md)
  await prisma.order.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.receipt.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.payment.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.serviceSession.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.auditLog.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.promotion.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.staffSession.deleteMany({ where: { staff: { tenantId: { in: tenantIds } } } });
  await prisma.staff.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.menuItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.modifierGroup.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.menuCategory.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } }); // Cascade: branch · station · salePoint · counter
}

async function seedFixture() {
  const tenant = await prisma.tenant.create({ data: { slug: SLUG, name: "Smoke promo", menuCurrency: "VND" } });
  const other = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Other", menuCurrency: "VND" } });
  const mk = (code: string, currency: "VND" | "THB", timezone: string, tenantId = tenant.id) =>
    prisma.branch.create({ data: { tenantId, code, name: code, currency, timezone, stations: { create: { code: "HOT", name: "Hot" } } } });
  const vn = await mk("SMK-PROMO-VN", "VND", "Asia/Ho_Chi_Minh");
  const jp = await mk("SMK-PROMO-JP", "VND", "Asia/Tokyo");
  const th = await mk("SMK-PROMO-TH", "THB", "Asia/Ho_Chi_Minh");
  const foreignBranch = await mk("SMK-PROMO-X", "VND", "Asia/Ho_Chi_Minh", other.id);
  const drinks = await prisma.menuCategory.create({ data: { tenantId: tenant.id, name: "Drinks" } });
  const food = await prisma.menuCategory.create({ data: { tenantId: tenant.id, name: "Food" } });
  const topping = await prisma.modifierGroup.create({
    data: { tenantId: tenant.id, name: "Topping", maxSelect: 1, modifiers: { create: { tenantId: tenant.id, name: "Pearl", priceDelta: 10_000 } } },
    include: { modifiers: true },
  });
  const tea = await prisma.menuItem.create({
    data: { tenantId: tenant.id, categoryId: drinks.id, name: "Tea", basePrice: 29_000, stationCode: "HOT",
      modifierGroups: { create: { modifierGroupId: topping.id } } },
  });
  const rice = await prisma.menuItem.create({ data: { tenantId: tenant.id, categoryId: food.id, name: "Rice", basePrice: 65_000, stationCode: "HOT" } });
  const bun = await prisma.menuItem.create({ data: { tenantId: tenant.id, categoryId: food.id, name: "Bun", basePrice: 5_000, stationCode: "HOT" } });
  const foreignCat = await prisma.menuCategory.create({ data: { tenantId: other.id, name: "X" } });
  const foreignItem = await prisma.menuItem.create({ data: { tenantId: other.id, categoryId: foreignCat.id, name: "X", basePrice: 1_000 } });
  const point = await prisma.salePoint.create({ data: { branchId: vn.id, name: "T1", tableCode: `smk-promo-${Date.now()}` } });
  return { tenant, vn, jp, th, foreignBranch, drinks, food, tea, rice, bun, pearl: topping.modifiers[0], foreignItem, point };
}

type Fixture = Awaited<ReturnType<typeof seedFixture>>;

/** โปรทดสอบ — ค่าเริ่มต้น: −20% หมวด Drinks ทุกวัน 14:00–17:00 ทุกร้าน */
async function promo(fx: Fixture, over: Partial<{ name: string; kind: "PERCENT" | "AMOUNT"; value: number; startMinute: number | null;
  endMinute: number | null; itemIds: string[]; categoryIds: string[]; branchIds: string[]; isActive: boolean; createdAt: Date }> = {}) {
  return prisma.promotion.create({
    data: {
      tenantId: fx.tenant.id,
      name: over.name ?? "Happy hour",
      kind: over.kind ?? "PERCENT",
      value: over.value ?? 2_000,
      startDay: "2026-01-01",
      startMinute: over.startMinute === undefined ? 14 * 60 : over.startMinute,
      endMinute: over.endMinute === undefined ? 17 * 60 : over.endMinute,
      isActive: over.isActive ?? true,
      ...(over.createdAt ? { createdAt: over.createdAt } : {}),
      items: { create: (over.itemIds ?? []).map((menuItemId) => ({ menuItemId })) },
      categories: { create: (over.categoryIds ?? [fx.drinks.id]).map((categoryId) => ({ categoryId })) },
      branches: { create: (over.branchIds ?? []).map((branchId) => ({ branchId })) },
    },
  });
}
```

(ก่อนรันครั้งแรก เทียบชื่อโมเดล/relation ใน `cleanup()` กับ `prisma/schema.prisma` — `receipt` · `staffSession.staff` · `menuItemBranchSetting` —
และลำดับลบใน `scripts/smoke-chain-compare.ts` · ชื่อไหนไม่ตรงให้แก้ตาม schema ไม่ใช่แก้ schema)

แก้ `main()` ให้ครอบด้วย `await cleanup(); const fx = await seedFixture(); try { …ทุกหัวข้อที่ใช้ฐาน… } finally { await cleanup(); }`
(หัวข้อ 0 และ A ไม่ใช้ fx วางก่อนก็ได้) แล้วเพิ่มหัวข้อ B:

```ts
  console.log("\n── B. resolver ───────────────────────────────────────────────────\n");
  const T15 = at("2026-01-15", "15:00", "+07:00");
  const T18 = at("2026-01-15", "18:00", "+07:00");
  const hh = await promo(fx);
  const teaAt15 = await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T15);
  check("เป้าหมวด: Tea ได้โปร 15:00", teaAt15?.promotion?.id === hh.id && teaAt15.promoPrice === 23_200);
  check("ราคาเดิมยังอยู่ใน price", teaAt15?.price === 29_000);
  check("18:00 ไม่มีโปร", (await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T18))?.promotion === null);
  check("หมวดอื่นไม่ได้โปร", (await resolveBranchMenuItem(fx.vn, fx.rice.id, prisma, T15))?.promotion === null);
  check("ตัวเลือกไม่ถูกลด (ราคา Pearl คงเดิม)", teaAt15?.groups[0].modifiers[0].price === 10_000);
  // โตเกียว: 15:00 ที่ HCM = 17:00 ที่โตเกียว → หมดแล้ว · 13:00 HCM = 15:00 โตเกียว → อยู่
  check("ร้านโตเกียวคิดตามเวลาร้าน (17:00 โตเกียว = หมด)", (await resolveBranchMenuItem(fx.jp, fx.tea.id, prisma, T15))?.promotion === null);
  check("ร้านโตเกียว 15:00 เวลาร้าน = ได้", (await resolveBranchMenuItem(fx.jp, fx.tea.id, prisma, at("2026-01-15", "13:00", "+07:00")))?.promotion !== null);
  check("PERCENT ใช้ได้ในร้านคนละสกุล (THB)", (await resolveBranchMenuItem(fx.th, fx.tea.id, prisma, T15))?.promotion?.id === hh.id
    || (await resolveBranchMenuItem(fx.th, fx.tea.id, prisma, T15))?.price === null);
  await prisma.promotion.update({ where: { id: hh.id }, data: { isActive: false } });

  const onlyVn = await promo(fx, { name: "VN only", branchIds: [fx.vn.id] });
  check("จำกัดร้าน: VN ได้", (await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T15))?.promotion?.id === onlyVn.id);
  check("จำกัดร้าน: JP ไม่ได้", (await resolveBranchMenuItem(fx.jp, fx.tea.id, prisma, at("2026-01-15", "13:00", "+07:00")))?.promotion === null);
  await prisma.promotion.update({ where: { id: onlyVn.id }, data: { isActive: false } });

  const amount = await promo(fx, { name: "−9.000", kind: "AMOUNT", value: 9_000, categoryIds: [], itemIds: [fx.bun.id, fx.rice.id] });
  const bunAt15 = await resolveBranchMenuItem(fx.vn, fx.bun.id, prisma, T15);
  check("AMOUNT มากกว่าราคา = ราคา 0 ไม่ติดลบ", bunAt15?.promoPrice === 0 && bunAt15.promotion?.unitDiscount === 5_000);
  check("เป้าเมนูรายตัว: Rice ได้ 9.000", (await resolveBranchMenuItem(fx.vn, fx.rice.id, prisma, T15))?.promoPrice === 56_000);
  await prisma.menuItemBranchSetting.create({ data: { menuItemId: fx.rice.id, branchId: fx.th.id, price: 300 } });
  check("AMOUNT ถูกตัดทิ้งในร้านคนละสกุล (THB)", (await resolveBranchMenuItem(fx.th, fx.rice.id, prisma, T15))?.promotion === null);

  const bigger = await promo(fx, { name: "−20% rice", itemIds: [fx.rice.id], categoryIds: [] });
  check("สองโปรตรง = ลดมากสุด (20% = 13.000 > 9.000)", (await resolveBranchMenuItem(fx.vn, fx.rice.id, prisma, T15))?.promotion?.id === bigger.id);
  await prisma.promotion.updateMany({ where: { id: { in: [amount.id, bigger.id] } }, data: { isActive: false } });

  await prisma.menuItemBranchSetting.create({ data: { menuItemId: fx.tea.id, branchId: fx.vn.id, soldOut: true } });
  await promo(fx, { name: "sold out test" });
  const soldOutTea = await resolveBranchMenuItem(fx.vn, fx.tea.id, prisma, T15);
  check("เมนูขายไม่ได้ ยังคืนโปรได้แต่ sellable=false (หน้าลูกค้ากรองทิ้ง)", soldOutTea?.sellable === false);
  await prisma.menuItemBranchSetting.deleteMany({ where: { menuItemId: fx.tea.id, branchId: fx.vn.id } });

  const next = await nextPromotionChangeAt({ id: fx.vn.id, tenantId: fx.tenant.id, timezone: fx.vn.timezone }, at("2026-01-15", "15:00", "+07:00"));
  check("เวลาเปลี่ยนถัดไปตอน 15:00 = 17:00 เวลาร้าน", next?.toISOString() === at("2026-01-15", "17:00", "+07:00").toISOString());
  const nextEvening = await nextPromotionChangeAt({ id: fx.vn.id, tenantId: fx.tenant.id, timezone: fx.vn.timezone }, at("2026-01-15", "18:00", "+07:00"));
  check("หลังโปรจบ = 14:00 วันถัดไป", nextEvening?.toISOString() === at("2026-01-16", "14:00", "+07:00").toISOString());
  await prisma.promotion.updateMany({ where: { tenantId: fx.tenant.id }, data: { isActive: false } });
  check("ไม่มีโปรเปิด = null", (await nextPromotionChangeAt({ id: fx.vn.id, tenantId: fx.tenant.id, timezone: fx.vn.timezone }, T15)) === null);
```

(เคส THB ของ PERCENT: เมนูเชนในร้าน THB ไม่มีราคา = `no_price` จึงไม่มีโปร — เคสนี้ยอมรับทั้งสองทางตามที่เขียน · เคส AMOUNT ถัดมาตั้งราคาร้านให้ Rice ก่อนแล้วจึงตรวจ)

- [ ] **Step 2: รันให้เห็นว่าพัง** — พังที่ import `lib/server/promotions`

- [ ] **Step 3: `lib/server/promotions.ts`**

```ts
import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { branchClock } from "@/lib/branch-clock";
import { isPromotionLive, type PromotionRule } from "@/lib/promotion";
import { startOfBranchDayUtc } from "@/lib/server/branch-time";
import { prisma } from "@/lib/server/db";

/**
 * โหลดโปรของร้าน (spec โปรโมชัน §4.3) — **ไม่คิดราคา** (ที่เดียวที่คิดคือ menu-resolve.ts)
 */
type Db = Prisma.TransactionClient | typeof prisma;

export type LoadedPromotion = PromotionRule & {
  name: string;
  translations: unknown;
  itemIds: Set<string>;
  categoryIds: Set<string>;
};

/** โปรที่เปิดอยู่และใช้กับร้านนี้ (ไม่มีแถว PromotionBranch = ทุกร้าน) — ยังไม่กรองเวลา */
export async function loadBranchPromotions(branch: { id: string; tenantId: string }, db: Db = prisma): Promise<LoadedPromotion[]> {
  const rows = await db.promotion.findMany({
    where: {
      tenantId: branch.tenantId,
      isActive: true,
      OR: [{ branches: { none: {} } }, { branches: { some: { branchId: branch.id } } }],
    },
    include: { items: { select: { menuItemId: true } }, categories: { select: { categoryId: true } } },
  });

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    value: row.value,
    startDay: row.startDay,
    endDay: row.endDay,
    weekdays: row.weekdays,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    isActive: row.isActive,
    createdAt: row.createdAt,
    name: row.name,
    translations: row.translations,
    itemIds: new Set(row.items.map((item) => item.menuItemId)),
    categoryIds: new Set(row.categories.map((category) => category.categoryId)),
  }));
}

export function livePromotionsAt(all: LoadedPromotion[], timezone: string, now: Date): LoadedPromotion[] {
  const clock = branchClock(timezone, now);
  return all.filter((promotion) => isPromotionLive(promotion, clock));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * เวลาที่ "ชุดโปรที่ใช้งาน" ของร้านจะเปลี่ยนครั้งถัดไป ภายใน 24 ชม. (spec §6.4) — null = ไม่เปลี่ยน
 *
 * ผู้สมัคร = เที่ยงคืน + นาทีเริ่ม/จบของทุกโปร ของวันนี้และพรุ่งนี้ (ตามเวลาร้าน) · คืนตัวแรกที่ชุด id ต่างจากตอนนี้
 * (ขอบที่ไม่มีอะไรเปลี่ยน เช่นเที่ยงคืนของโปรทั้งวันที่ยังไม่หมด จะไม่ถูกคืน)
 */
export async function nextPromotionChangeAt(
  branch: { id: string; tenantId: string; timezone: string },
  now: Date = new Date(),
): Promise<Date | null> {
  const all = await loadBranchPromotions(branch);

  if (all.length === 0) {
    return null;
  }

  const key = (at: Date) =>
    livePromotionsAt(all, branch.timezone, at)
      .map((promotion) => promotion.id)
      .sort()
      .join(",");
  const current = key(now);
  const today = branchClock(branch.timezone, now).dayKey;
  const minutes = new Set<number>([0]);

  for (const promotion of all) {
    if (promotion.startMinute !== null) minutes.add(promotion.startMinute);
    if (promotion.endMinute !== null) minutes.add(promotion.endMinute);
  }

  const candidates: Date[] = [];

  for (const addDays of [0, 1]) {
    const midnight = startOfBranchDayUtc(today, branch.timezone, addDays);
    if (!midnight) continue;
    for (const minute of minutes) {
      const at = new Date(midnight.getTime() + minute * 60_000);
      if (at > now && at.getTime() - now.getTime() <= DAY_MS) candidates.push(at);
    }
  }

  candidates.sort((a, b) => a.getTime() - b.getTime());
  return candidates.find((at) => key(at) !== current) ?? null;
}
```

- [ ] **Step 4: resolver** — `lib/server/menu-resolve.ts`

```ts
import { pickPromotion } from "@/lib/promotion";
import { livePromotionsAt, loadBranchPromotions, type LoadedPromotion } from "@/lib/server/promotions";

type Context = { sameCurrency: boolean; stations: Map<string, string>; promotions: LoadedPromotion[] };

async function loadContext(branch: MenuBranch, db: Db, now: Date): Promise<Context> {
  const [tenant, stations, branchRow, promotions] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: branch.tenantId }, select: { menuCurrency: true } }),
    db.station.findMany({ where: { branchId: branch.id, isActive: true }, select: { id: true, code: true } }),
    db.branch.findUniqueOrThrow({ where: { id: branch.id }, select: { timezone: true } }),
    loadBranchPromotions(branch, db),
  ]);
  const sameCurrency = tenant.menuCurrency === branch.currency;

  return {
    sameCurrency,
    stations: new Map(stations.map((station) => [station.code, station.id])),
    // โปรจำนวนเงินอยู่ในสกุลของเชน — ร้านคนละสกุลใช้ไม่ได้ (กติกาเดียวกับราคาเชน · ไม่แปลงอัตราแลกเปลี่ยน)
    promotions: livePromotionsAt(promotions, branchRow.timezone, now).filter(
      (promotion) => promotion.kind === "PERCENT" || sameCurrency,
    ),
  };
}
```
ใน `resolveItem()` หลังคำนวณ `price` และก่อน `return`:
```ts
  // โปร: เป้าเป็นเมนูรายตัวหรือทั้งหมวด · ลดเฉพาะราคาฐาน · ไม่มีราคา = ไม่มีโปร
  const picked =
    price === null
      ? null
      : pickPromotion(
          ctx.promotions.filter((promotion) => promotion.itemIds.has(row.id) || promotion.categoryIds.has(row.categoryId)),
          price,
        );
```
เพิ่มในออบเจกต์ที่คืน (ต่อจาก `priceSource`):
```ts
    promotion: picked
      ? { id: picked.promotion.id, name: picked.promotion.name, translations: picked.promotion.translations, unitDiscount: picked.unitDiscount }
      : null,
    promoPrice: picked && price !== null ? price - picked.unitDiscount : null,
```
`resolveBranchMenu(branch, db = prisma, now: Date = new Date())` และ `resolveBranchMenuItem(branch, menuItemId, db = prisma, now: Date = new Date())`
ส่ง `now` ต่อให้ `loadContext(branch, db, now)` · แก้คอมเมนต์หัวไฟล์ให้บอกว่า "ราคาโปร" ตัดสินที่นี่ด้วย

- [ ] **Step 5: `lib/server/menu.ts`**

ใน `getCustomerMenu` (map ของ items) และ `getCustomerMenuItem`:
```ts
          // ราคาที่คิดจริง (หลังโปร) — จอเดิมที่อ่าน basePrice ได้ราคาถูกเองโดยไม่ต้องรู้เรื่องโปร
          basePrice: item.promoPrice ?? item.price!,
          listPrice: item.promotion ? item.price! : null,
          promotionName: item.promotion ? localizedMenuText(item.promotion.name, item.promotion.translations, locale) : null,
```
แก้คอมเมนต์หัวไฟล์ข้อ "รูปผลลัพธ์คงเดิม" ให้บอกว่า `basePrice` คือราคาหลังโปร และ `listPrice` คือราคาก่อนลด

- [ ] **Step 6: รันให้ผ่าน** — `npx tsc --noEmit` · `npm run smoke:promotions` (FAIL 0) · `npm run smoke:chain-menu && npm run smoke:menu && npm run smoke:menu-suggestions` (ผ่าน)

- [ ] **Step 7: เตรียม commit** — `git add lib/server/promotions.ts lib/server/menu-resolve.ts lib/server/menu.ts scripts/smoke-promotions.ts`

---

### Task 4: ตะกร้า snapshot + บิล/ใบเสร็จรู้จักส่วนลด

**Files:**
- Modify: `lib/server/cart.ts` (`addToCart` · `setCartLineQuantity`)
- Modify: `lib/server/billing.ts` (สร้าง `lines` บรรทัด ~158 · ออบเจกต์ผลลัพธ์) · `lib/server/payment.ts` (`getPayment` lines ~588)
- Modify: `scripts/smoke-promotions.ts` (หัวข้อ C)

**Interfaces:**
- Consumes: `ResolvedItem.promotion` · `lineTotalOf(…, unitDiscount)`
- Produces: บรรทัดบิล/ใบเสร็จ `{ …เดิม, unitPrice (หลังลดต่อชิ้น รวมตัวเลือก), unitDiscount: number, promotionName: string | null, promotionDiscount: number }` ·
  `getTableBill()/getSessionBill()` คืน `promotionTotal: number` · `getPayment()` คืน `promotionTotal: number`

- [ ] **Step 1: เคส C ที่ยังพัง** (เพิ่ม import `addToCart, setCartLineQuantity, placeOrder, getCart` จาก `@/lib/server/cart` · `getSessionBill` จาก `@/lib/server/billing` ·
  `calculateBill` จาก `@/lib/bill` · `openOrJoinServiceSession` จาก `@/lib/server/service-session`)

`addToCart` คิดราคาที่ "ตอนนี้" — เคส C จึงสร้างโปรแบบ **ทั้งวัน** (`startMinute: null, endMinute: null`) แล้วเปิด/ปิดด้วย `isActive` แทนการเลื่อนนาฬิกา

```ts
  console.log("\n── C. ตะกร้าและบิล ───────────────────────────────────────────────\n");
  await prisma.promotion.updateMany({ where: { tenantId: fx.tenant.id }, data: { isActive: false } });
  const allDay = await promo(fx, { name: "All day −20%", startMinute: null, endMinute: null });
  const session = await openOrJoinServiceSession({ tableId: fx.point.id, branchId: fx.vn.id, pax: 2 });
  const base = { serviceSessionId: session.id, branchId: fx.vn.id, tableId: fx.point.id, timezone: fx.vn.timezone, note: null };
  await addToCart({ ...base, menuItemId: fx.tea.id, quantity: 2, modifierIds: [fx.pearl.id] });
  let cart = await getCart(session.id);
  let line = cart!.items[0];
  check("snapshot โปรลงบรรทัด", line.promotionId === allDay.id && line.promotionNameSnapshot === "All day −20%" && line.unitDiscount === 5_800);
  check("unitPriceSnapshot = ราคาก่อนลด", line.unitPriceSnapshot === 29_000);
  check("lineTotal = (29.000 − 5.800 + 10.000) × 2", line.lineTotal === 66_400);

  await prisma.promotion.update({ where: { id: allDay.id }, data: { isActive: false } });
  await setCartLineQuantity(session.id, line.id, 3);
  cart = await getCart(session.id);
  line = cart!.items[0];
  check("แก้จำนวนหลังโปรจบ ส่วนลดคงเดิม", line.unitDiscount === 5_800 && line.lineTotal === 99_600);
  await addToCart({ ...base, menuItemId: fx.tea.id, quantity: 1, modifierIds: [fx.pearl.id] });
  cart = await getCart(session.id);
  check("ใส่เมนูเดิมหลังโปรจบ = บรรทัดใหม่ (ไม่รวม)", cart!.items.length === 2);
  const fresh = cart!.items.find((item) => item.unitDiscount === 0);
  check("บรรทัดใหม่ราคาเต็ม", fresh?.lineTotal === 39_000 && fresh.promotionId === null);

  await placeOrder(session.id, {});
  const billed = await getSessionBill(fx.vn.id, session.id);
  check("บรรทัดบิลมี promotionName + promotionDiscount", billed!.lines.some((l) => l.promotionName === "All day −20%" && l.promotionDiscount === 17_400));
  check("unitPrice บนบิล × จำนวน = lineTotal", billed!.lines.every((l) => l.unitPrice * l.quantity === l.lineTotal));
  check("promotionTotal = 17.400", billed!.promotionTotal === 17_400);
  const expected = calculateBill({
    subtotal: 99_600 + 39_000,
    serviceChargeBp: fx.vn.serviceChargeBp,
    vatRateBp: fx.vn.vatRateBp,
    pricesIncludeVat: fx.vn.pricesIncludeVat,
  });
  check("grandTotal = calculateBill(subtotal หลังลด)", billed!.bill.grandTotal === expected.grandTotal);
```
(ถ้า `setCartLineQuantity`/`placeOrder`/`calculateBill` มี signature ต่างจากนี้ ให้เปิดไฟล์ดูแล้วเรียกตามจริง — **ห้ามแก้ signature เดิมให้ตรงกับเทสต์**)

เคสมื้อพนักงานซ้อนบน + ใบเสร็จ: ตั้ง `serviceSession.staffCustomerId` เป็นพนักงานทดสอบของเชน (สร้างใน fixture: `prisma.staff.create({ data: { tenantId, branchId: vn.id, code: "P01", name: "Owner", role: "OWNER", pinHash: "scrypt$00$00" } })`)
แล้วตรวจ `billed.bill.discountAmount === staffMealDiscountAmount(138_600, fx.vn.staffMealDiscountBp)` · รับเงินด้วย `takePayment` (ท่าเดียวกับ `scripts/dev-sell-bill.ts`)
แล้ว `getPayment(fx.vn.id, paymentId)` → `promotionTotal === 17_400` และมีบรรทัดที่ `promotionName === "All day −20%"`

- [ ] **Step 2: รันให้เห็นว่าพัง** — ได้ `FAIL snapshot โปรลงบรรทัด`

- [ ] **Step 3: `addToCart`**

หลังได้ `unitPrice`:
```ts
  // โปรถูกล็อกตอนใส่ตะกร้า (spec §2) — ผลของ resolver ณ ตอนนี้ ไม่คิดใหม่ตอนส่งครัว/รับเงิน
  const promotionId = menuItem.promotion?.id ?? null;
  const unitDiscount = menuItem.promotion?.unitDiscount ?? 0;
```
เงื่อนไข `existing` เพิ่ม:
```ts
          item.promotionId === promotionId &&
          item.unitDiscount === unitDiscount &&
```
(คอมเมนต์: "บรรทัดที่ใส่ช่วงโปรกับหลังโปรจบต้องแยกกัน ไม่งั้นราคาปนกัน")
ใน `create.data` เพิ่ม `promotionId, promotionNameSnapshot: menuItem.promotion?.name ?? null, unitDiscount,` และ
`lineTotal: lineTotalOf(unitPrice, modifierTotal, quantity, unitDiscount)`

- [ ] **Step 4: บิล/ใบเสร็จ** — `lib/server/billing.ts` ในการสร้าง `lines`:
```ts
      // ราคาต่อชิ้นที่คิดจริง (หลังโปร) — ให้ unitPrice × quantity = lineTotal บนจอเสมอ
      unitPrice: item.unitPriceSnapshot - item.unitDiscount + item.modifierTotal,
      lineTotal: item.lineTotal,
      unitDiscount: item.unitDiscount,
      promotionName: item.promotionNameSnapshot,
      promotionDiscount: item.unitDiscount * item.quantity,
```
และหลัง `subtotal`:
```ts
  // เพื่อแสดงผลเท่านั้น — subtotal หักส่วนลดโปรไปแล้วในแต่ละ lineTotal ห้ามส่งเข้า calculateBill() ซ้ำ
  const promotionTotal = lines.reduce((sum, line) => sum + line.promotionDiscount, 0);
```
ใส่ `promotionTotal` ในออบเจกต์ที่คืน · `lib/server/payment.ts` `getPayment()` ทำแบบเดียวกันกับ `lines` และคืน `{ payment, lines, promotionTotal }`

- [ ] **Step 5: รันให้ผ่าน** — `npx tsc --noEmit` · `npm run smoke:promotions` · `npm run smoke:order && npm run smoke:bill && npm run smoke:payment && npm run smoke:receipt && npm run smoke:staff-meal && npm run smoke:takeaway` → ผ่านทั้งหมด

- [ ] **Step 6: เตรียม commit** — `git add lib/server/cart.ts lib/server/billing.ts lib/server/payment.ts scripts/smoke-promotions.ts`

---

### Task 5: สิทธิ์ + ชั้นธุรกิจหลังร้าน + AuditLog

**Files:**
- Modify: `lib/rbac.ts` (ต่อจาก `canEditChainMenu`) · `lib/server/menu-admin.ts:1410` (`export async function announceMenuChanged`)
- Create: `lib/server/promotion-admin.ts`
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts` (คีย์ error)
- Modify: `scripts/smoke-promotions.ts` (หัวข้อ D)

**Interfaces:**
- Consumes: `announceMenuChanged(staff, "chain")` · `promotionStatus` · `branchClock`
- Produces:
  - `canManagePromotions(role: StaffRole): boolean`
  - `type PromotionInput = { name: string; nameEn: string; kind: PromotionKind; value: number; startDay: string; endDay: string | null; weekdays: number; startMinute: number | null; endMinute: number | null; menuItemIds: string[]; categoryIds: string[]; branchIds: string[] }`
  - `type PromotionAdminResult<T = object> = ({ ok: true } & T) | { ok: false; errorKey: MessageKey; params?: MessageParams }`
  - `listPromotions(staff: CurrentStaff)` → `Array<{ id; name; kind; value; startDay; endDay; weekdays; startMinute; endMinute; isActive; status: PromotionStatus; targetNames: string[]; branchNames: string[] }>`
  - `getPromotionForEdit(staff, id: string)` → `{ …Promotion, nameEn: string, menuItemIds: string[], categoryIds: string[], branchIds: string[] } | null`
  - `getPromotionFormOptions(staff)` → `{ currency: Currency; categories: Array<{ id; name; items: Array<{ id; name }> }>; branches: Array<{ id; name }> }`
  - `createPromotion(staff, input): Promise<PromotionAdminResult<{ id: string }>>` · `updatePromotion(staff, id, input): Promise<PromotionAdminResult<{ id: string }>>`
  - `setPromotionActive(staff, id, isActive: boolean): Promise<PromotionAdminResult>` · `deletePromotion(staff, id): Promise<PromotionAdminResult<{ deactivated: boolean }>>`

- [ ] **Step 1: เคส D ที่ยังพัง** — fixture เพิ่มพนักงาน `MANAGER` (`code: "P02"`) · สร้าง `CurrentStaff` ด้วย
`prisma.staff.findUniqueOrThrow({ where: { id }, include: { branch: true } })` (ท่าเดียวกับ `scripts/dev-sell-bill.ts`)

```ts
  console.log("\n── D. หลังร้าน ───────────────────────────────────────────────────\n");
  const input = (over: Partial<PromotionInput> = {}): PromotionInput => ({
    name: "Giờ vàng", nameEn: "Happy hour", kind: "PERCENT", value: 2_000, startDay: "2026-01-01", endDay: null,
    weekdays: 127, startMinute: 840, endMinute: 1020, menuItemIds: [], categoryIds: [fx.drinks.id], branchIds: [], ...over,
  });
  const denied = await createPromotion(manager, input());
  check("ผู้จัดการสร้างไม่ได้", !denied.ok && denied.errorKey === "error.cannot_manage_promotions");
  const created = await createPromotion(owner, input());
  check("เจ้าของสร้างได้", created.ok);
  const id = created.ok ? created.id : "";
  check("AuditLog promotion.create", (await prisma.auditLog.count({ where: { action: "promotion.create", entityId: id } })) === 1);
  const bad = async (over: Partial<PromotionInput>, key: string, label: string) => {
    const result = await createPromotion(owner, input(over));
    check(label, !result.ok && result.errorKey === key, result.ok ? "ok" : result.errorKey);
  };
  await bad({ name: "  " }, "error.promo_name_required", "ชื่อว่าง");
  await bad({ value: 0 }, "error.promo_value_invalid", "0%");
  await bad({ value: 10_001 }, "error.promo_value_invalid", "เกิน 100%");
  await bad({ kind: "AMOUNT", value: 0 }, "error.promo_value_invalid", "จำนวนเงิน 0");
  await bad({ categoryIds: [], menuItemIds: [] }, "error.promo_target_required", "ไม่มีเป้า");
  await bad({ weekdays: 0 }, "error.promo_weekdays_required", "ไม่มีวันในสัปดาห์");
  await bad({ endDay: "2025-12-31" }, "error.promo_dates_invalid", "endDay ก่อน startDay");
  await bad({ startDay: "2026-13-01" }, "error.promo_dates_invalid", "วันที่ผิดรูป");
  await bad({ startMinute: 1020, endMinute: 840 }, "error.promo_time_invalid", "end ≤ start");
  await bad({ startMinute: 840, endMinute: null }, "error.promo_time_invalid", "มีเวลาเดียว");
  await bad({ menuItemIds: [fx.foreignItem.id] }, "error.promo_target_not_found", "เมนูของเชนอื่น");
  await bad({ branchIds: [fx.foreignBranch.id] }, "error.promo_target_not_found", "ร้านของเชนอื่น");
  const updated = await updatePromotion(owner, id, input({ value: 3_000 }));
  check("แก้ได้ + AuditLog มี before/after", updated.ok &&
    (await prisma.auditLog.findFirst({ where: { action: "promotion.update", entityId: id } }))?.metadata !== null);
  check("ผู้จัดการแก้ไม่ได้", !(await updatePromotion(manager, id, input())).ok);
  check("ปิดได้ + AuditLog promotion.toggle", (await setPromotionActive(owner, id, false)).ok &&
    (await prisma.auditLog.count({ where: { action: "promotion.toggle", entityId: id } })) === 1);
  const list = await listPromotions(owner);
  check("รายการมีสถานะ off", list.find((row) => row.id === id)?.status === "off");
  const unused = await deletePromotion(owner, id);
  check("ลบโปรที่ยังไม่ถูกใช้ = หายจริง", unused.ok && !unused.deactivated && (await prisma.promotion.count({ where: { id } })) === 0);
  const usedResult = await deletePromotion(owner, allDay.id); // ถูกใช้ในหัวข้อ C
  check("ลบโปรที่ถูกใช้แล้ว = ปิดแทน", usedResult.ok && usedResult.deactivated && (await prisma.promotion.count({ where: { id: allDay.id } })) === 1);
  check("AuditLog promotion.delete", (await prisma.auditLog.count({ where: { action: "promotion.delete", entityId: allDay.id } })) === 1);
  check("บรรทัดเดิมยังมี snapshot", (await prisma.orderItem.count({ where: { promotionId: allDay.id, promotionNameSnapshot: "All day −20%" } })) > 0);
```

- [ ] **Step 2: รันให้เห็นว่าพัง** — พังที่ import `lib/server/promotion-admin`

- [ ] **Step 3: rbac** — `lib/rbac.ts`

```ts
/**
 * สร้าง/แก้/เปิดปิด/ลบ โปรโมชัน (spec โปรโมชัน 2026-09-29 §5)
 *
 * โปรเปลี่ยนสิ่งที่ลูกค้าทุกร้านจ่าย — แคบเท่ากับเมนูเชน · แยกฟังก์ชันไว้เพราะบังเอิญตรงกันตอนนี้ ไม่ใช่ตรงกันโดยนิยาม
 * (วันที่ผู้จัดการตั้งโปรของร้านตัวเองได้ จะแก้ที่นี่ที่เดียว)
 */
export function canManagePromotions(role: StaffRole): boolean {
  return role === "OWNER";
}
```

- [ ] **Step 4: `lib/server/promotion-admin.ts`**

```ts
import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import type { PromotionKind } from "@/lib/generated/prisma/enums";
import { branchClock } from "@/lib/branch-clock";
import type { MessageParams } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";
import { buildMenuTranslations, readMenuTranslation } from "@/lib/menu-i18n";
import { promotionStatus } from "@/lib/promotion";
import { canManagePromotions } from "@/lib/rbac";
import { prisma } from "@/lib/server/db";
import { announceMenuChanged } from "@/lib/server/menu-admin";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * หลังร้าน: โปรโมชัน (spec 2026-09-29 §5) — ตรวจสิทธิ์เองทุกฟังก์ชัน (Server Action ถูกยิงตรงได้)
 * `tenantId` มาจาก staff เสมอ · id ที่ส่งมาต้องเป็นของเชนนี้ · คืน errorKey ไม่คืนประโยค
 */

export type PromotionInput = {
  name: string;
  nameEn: string;
  kind: PromotionKind;
  value: number;
  startDay: string;
  endDay: string | null;
  weekdays: number;
  startMinute: number | null;
  endMinute: number | null;
  menuItemIds: string[];
  categoryIds: string[];
  branchIds: string[];
};

export type PromotionAdminResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; errorKey: MessageKey; params?: MessageParams };

const DENIED = { ok: false, errorKey: "error.cannot_manage_promotions" } as const;
const NAME_MAX = 80;

function validDay(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === text;
}

function validMinute(value: number | null): boolean {
  return value === null || (Number.isInteger(value) && value >= 0 && value < 24 * 60);
}

/** ตรวจค่าที่ไม่ต้องแตะฐาน — คืน errorKey แรกที่ผิด หรือ null */
function invalidReason(input: PromotionInput): MessageKey | null {
  const name = input.name.trim();
  if (name.length < 1 || name.length > NAME_MAX) return "error.promo_name_required";
  const valueOk =
    Number.isInteger(input.value) &&
    (input.kind === "PERCENT" ? input.value >= 1 && input.value <= 10_000 : input.value > 0);
  if (!valueOk) return "error.promo_value_invalid";
  if (input.menuItemIds.length + input.categoryIds.length === 0) return "error.promo_target_required";
  if (!Number.isInteger(input.weekdays) || input.weekdays <= 0 || input.weekdays > 127) return "error.promo_weekdays_required";
  if (!validDay(input.startDay) || (input.endDay !== null && (!validDay(input.endDay) || input.endDay < input.startDay))) {
    return "error.promo_dates_invalid";
  }
  const bothEmpty = input.startMinute === null && input.endMinute === null;
  const bothSet = input.startMinute !== null && input.endMinute !== null;
  if (!validMinute(input.startMinute) || !validMinute(input.endMinute) || !(bothEmpty || (bothSet && input.endMinute! > input.startMinute!))) {
    return "error.promo_time_invalid";
  }
  return null;
}

/** id ทุกตัวต้องเป็นของเชนนี้ (เมนู/หมวดของเชนหรือของร้านในเชน · ร้านที่เปิดอยู่) */
async function targetsBelongToChain(tenantId: string, input: PromotionInput): Promise<boolean> {
  const unique = (ids: string[]) => [...new Set(ids)];
  const [items, categories, branches] = await Promise.all([
    prisma.menuItem.count({ where: { id: { in: unique(input.menuItemIds) }, tenantId } }),
    prisma.menuCategory.count({ where: { id: { in: unique(input.categoryIds) }, tenantId } }),
    prisma.branch.count({ where: { id: { in: unique(input.branchIds) }, tenantId, isActive: true } }),
  ]);
  return (
    items === unique(input.menuItemIds).length &&
    categories === unique(input.categoryIds).length &&
    branches === unique(input.branchIds).length
  );
}

function rowData(input: PromotionInput) {
  const translations = buildMenuTranslations({ en: { name: input.nameEn } });
  return {
    name: input.name.trim(),
    translations: translations === null ? Prisma.DbNull : (translations as Prisma.InputJsonValue),
    kind: input.kind,
    value: input.value,
    startDay: input.startDay,
    endDay: input.endDay,
    weekdays: input.weekdays,
    startMinute: input.startMinute,
    endMinute: input.endMinute,
  };
}

function linkData(input: PromotionInput) {
  return {
    items: { create: [...new Set(input.menuItemIds)].map((menuItemId) => ({ menuItemId })) },
    categories: { create: [...new Set(input.categoryIds)].map((categoryId) => ({ categoryId })) },
    branches: { create: [...new Set(input.branchIds)].map((branchId) => ({ branchId })) },
  };
}

/** ค่าที่ log — ไม่ใช่ทั้งแถว (Json ต้องเป็นค่าธรรมดา) */
function auditSnapshot(input: PromotionInput) {
  return {
    name: input.name.trim(), kind: input.kind, value: input.value, startDay: input.startDay, endDay: input.endDay,
    weekdays: input.weekdays, startMinute: input.startMinute, endMinute: input.endMinute,
    menuItemIds: input.menuItemIds, categoryIds: input.categoryIds, branchIds: input.branchIds,
  };
}

async function writeAudit(tx: Prisma.TransactionClient, staff: CurrentStaff, action: string, entityId: string, metadata: Prisma.InputJsonObject) {
  await tx.auditLog.create({
    data: { branchId: staff.branchId, staffId: staff.id, action, entityType: "promotion", entityId, metadata },
  });
}

async function check(staff: CurrentStaff, input: PromotionInput): Promise<PromotionAdminResult | null> {
  if (!canManagePromotions(staff.role)) return DENIED;
  const reason = invalidReason(input);
  if (reason) return { ok: false, errorKey: reason };
  if (!(await targetsBelongToChain(staff.branch.tenantId, input))) return { ok: false, errorKey: "error.promo_target_not_found" };
  return null;
}

export async function createPromotion(staff: CurrentStaff, input: PromotionInput): Promise<PromotionAdminResult<{ id: string }>> {
  const failure = await check(staff, input);
  if (failure) return failure as PromotionAdminResult<{ id: string }>;

  const id = await prisma.$transaction(async (tx) => {
    const created = await tx.promotion.create({
      data: { tenantId: staff.branch.tenantId, ...rowData(input), ...linkData(input) },
    });
    await writeAudit(tx, staff, "promotion.create", created.id, auditSnapshot(input));
    return created.id;
  });

  await announceMenuChanged(staff, "chain");
  return { ok: true, id };
}

export async function updatePromotion(staff: CurrentStaff, id: string, input: PromotionInput): Promise<PromotionAdminResult<{ id: string }>> {
  const failure = await check(staff, input);
  if (failure) return failure as PromotionAdminResult<{ id: string }>;

  const existing = await getPromotionForEdit(staff, id);
  if (!existing) return { ok: false, errorKey: "error.promo_not_found" };

  await prisma.$transaction(async (tx) => {
    // ตารางเชื่อมเขียนใหม่ทั้งชุด — ง่ายกว่าและถูกต้องกว่าการไล่ diff
    await tx.promotionItem.deleteMany({ where: { promotionId: id } });
    await tx.promotionCategory.deleteMany({ where: { promotionId: id } });
    await tx.promotionBranch.deleteMany({ where: { promotionId: id } });
    await tx.promotion.update({ where: { id }, data: { ...rowData(input), ...linkData(input) } });
    await writeAudit(tx, staff, "promotion.update", id, {
      before: auditSnapshot({ ...existing, name: existing.name, nameEn: existing.nameEn }),
      after: auditSnapshot(input),
    });
  });

  await announceMenuChanged(staff, "chain");
  return { ok: true, id };
}

export async function setPromotionActive(staff: CurrentStaff, id: string, isActive: boolean): Promise<PromotionAdminResult> {
  if (!canManagePromotions(staff.role)) return DENIED;
  const found = await prisma.promotion.findFirst({ where: { id, tenantId: staff.branch.tenantId } });
  if (!found) return { ok: false, errorKey: "error.promo_not_found" };

  await prisma.$transaction(async (tx) => {
    await tx.promotion.update({ where: { id }, data: { isActive } });
    await writeAudit(tx, staff, "promotion.toggle", id, { name: found.name, before: found.isActive, after: isActive });
  });

  await announceMenuChanged(staff, "chain");
  return { ok: true };
}

/** เคยถูกใช้ในบิล = ปิดแทนการลบ (ประวัติอ่านง่าย) · ไม่เคย = ลบจริง */
export async function deletePromotion(staff: CurrentStaff, id: string): Promise<PromotionAdminResult<{ deactivated: boolean }>> {
  if (!canManagePromotions(staff.role)) return DENIED;
  const found = await prisma.promotion.findFirst({ where: { id, tenantId: staff.branch.tenantId } });
  if (!found) return { ok: false, errorKey: "error.promo_not_found" };
  const used = (await prisma.orderItem.count({ where: { promotionId: id } })) > 0;

  await prisma.$transaction(async (tx) => {
    if (used) {
      await tx.promotion.update({ where: { id }, data: { isActive: false } });
    } else {
      await tx.promotion.delete({ where: { id } });
    }
    await writeAudit(tx, staff, "promotion.delete", id, { name: found.name, deactivated: used });
  });

  await announceMenuChanged(staff, "chain");
  return { ok: true, deactivated: used };
}

export async function getPromotionForEdit(staff: CurrentStaff, id: string) {
  const row = await prisma.promotion.findFirst({
    where: { id, tenantId: staff.branch.tenantId },
    include: { items: true, categories: true, branches: true },
  });
  if (!row) return null;
  return {
    ...row,
    nameEn: readMenuTranslation(row.translations, "en", "name") ?? "",
    menuItemIds: row.items.map((item) => item.menuItemId),
    categoryIds: row.categories.map((category) => category.categoryId),
    branchIds: row.branches.map((branch) => branch.branchId),
  };
}

export async function listPromotions(staff: CurrentStaff) {
  const clock = branchClock(staff.branch.timezone);
  const rows = await prisma.promotion.findMany({
    where: { tenantId: staff.branch.tenantId },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: {
      items: { include: { menuItem: { select: { name: true } } } },
      categories: { include: { category: { select: { name: true } } } },
      branches: { include: { branch: { select: { name: true } } } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    value: row.value,
    startDay: row.startDay,
    endDay: row.endDay,
    weekdays: row.weekdays,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    isActive: row.isActive,
    status: promotionStatus(row, clock),
    targetNames: [...row.categories.map((c) => c.category.name), ...row.items.map((i) => i.menuItem.name)],
    branchNames: row.branches.map((b) => b.branch.name),
  }));
}

export async function getPromotionFormOptions(staff: CurrentStaff) {
  const tenantId = staff.branch.tenantId;
  const [tenant, categories, branches] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { menuCurrency: true } }),
    // เป้าเลือกได้เฉพาะเมนู/หมวดของเชน (ขั้นนี้โปรเป็นของเชน — ของร้านเลือกผ่านหมวดของเชนไม่ได้อยู่แล้ว)
    prisma.menuCategory.findMany({
      where: { tenantId, branchId: null },
      orderBy: { sortOrder: "asc" },
      include: { items: { where: { branchId: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } } },
    }),
    prisma.branch.findMany({ where: { tenantId, isActive: true }, orderBy: { code: "asc" }, select: { id: true, name: true } }),
  ]);
  return {
    currency: tenant.menuCurrency,
    categories: categories.map((c) => ({ id: c.id, name: c.name, items: c.items })),
    branches,
  };
}
```
(`check()` คืน `PromotionAdminResult` ชนิดกว้าง — cast ตอนคืนจาก create/update ปลอดภัยเพราะเป็นกิ่ง `ok: false` เสมอ ·
`getPromotionForEdit` ประกาศทีหลังได้เพราะเป็น function declaration)

`lib/server/menu-admin.ts:1410`: `async function announceMenuChanged` → `export async function announceMenuChanged`

i18n (vi · en):
```
"error.cannot_manage_promotions": "Chỉ chủ chuỗi được quản lý khuyến mãi" · "Only the chain owner can manage promotions"
"error.promo_not_found": "Không tìm thấy khuyến mãi" · "Promotion not found"
"error.promo_name_required": "Nhập tên khuyến mãi (tối đa 80 ký tự)" · "Enter a promotion name (up to 80 characters)"
"error.promo_value_invalid": "Mức giảm không hợp lệ (1–100% hoặc số tiền lớn hơn 0)" · "Invalid discount (1–100% or an amount above 0)"
"error.promo_target_required": "Chọn ít nhất một danh mục hoặc một món" · "Choose at least one category or dish"
"error.promo_weekdays_required": "Chọn ít nhất một ngày trong tuần" · "Choose at least one day of the week"
"error.promo_dates_invalid": "Ngày không hợp lệ (ngày kết thúc phải từ ngày bắt đầu trở đi)" · "Invalid dates (end date must not be before the start date)"
"error.promo_time_invalid": "Nhập đủ giờ bắt đầu và kết thúc, giờ kết thúc sau giờ bắt đầu — hoặc để trống cả hai" · "Enter both start and end time with end after start — or leave both empty"
"error.promo_target_not_found": "Món, danh mục hoặc nhà hàng không thuộc chuỗi này" · "A dish, category or restaurant does not belong to this chain"
```

- [ ] **Step 5: รันให้ผ่าน** — `npx tsc --noEmit` · `npm run smoke:promotions` · `npm run smoke:i18n` · `npm run smoke:chain-menu`

- [ ] **Step 6: เตรียม commit** — `git add lib/rbac.ts lib/server/promotion-admin.ts lib/server/menu-admin.ts lib/i18n scripts/smoke-promotions.ts`

---

### Task 6: รายงาน + CSV

**Files:**
- Modify: `lib/server/reports.ts` (`SalesReport` · ฟังก์ชันรวมรายการ ~บรรทัด 215-262)
- Modify: `app/(admin)/admin/reports/export/route.ts` · `app/(admin)/admin/reports/page.tsx`
- Modify: `lib/i18n/vi.ts` · `en.ts` · `scripts/smoke-promotions.ts` (หัวข้อ E)

**Interfaces:**
- Produces: `SalesReport.promotions: Array<{ promotionId: string | null; name: string; itemCount: number; discountTotal: number }>` (เรียงส่วนลดมากสุดก่อน)

- [ ] **Step 1: เคส E ที่ยังพัง**

```ts
  console.log("\n── E. รายงาน ─────────────────────────────────────────────────────\n");
  const todayVn = branchClock(fx.vn.timezone).dayKey;
  const report = await getSalesReport(fx.vn.id, { fromDay: todayVn, toDay: todayVn }, fx.vn.timezone);
  const row = report.promotions.find((p) => p.name === "All day −20%");
  check("รายงานรวมส่วนลดโปร = 17.400 (บิลที่จ่ายในหัวข้อ C)", row?.discountTotal === 17_400 && row.itemCount === 3);
  // บิลที่ยังไม่จ่าย: เปิดรอบใหม่ ใส่ Tea ช่วงโปร ส่งครัวแต่ไม่รับเงิน → ต้องไม่ถูกนับ
```
(ถ้า `ReportRange` มีฟิลด์อื่นนอก `fromDay`/`toDay` ให้สร้างด้วย `resolveReportRange({ preset: "today", todayYmd })` แบบใน `route.ts`)
ต่อด้วยรอบที่ยังไม่จ่าย (เปิดโปรทั้งวันตัวใหม่ · `addToCart` · `placeOrder` · ไม่ `takePayment`) แล้วตรวจว่า `discountTotal` ยังเท่าเดิม

- [ ] **Step 2: รันให้เห็นว่าพัง** (`report.promotions` เป็น undefined)

- [ ] **Step 3: `lib/server/reports.ts`** — `select` ของ orderItem เพิ่ม `promotionId: true, promotionNameSnapshot: true, unitDiscount: true` ·
ในลูปเดิม:
```ts
    if (item.unitDiscount > 0) {
      // จัดกลุ่มด้วย id + ชื่อที่ snapshot — โปรที่ถูกลบ (id เป็น null) ยังแยกตามชื่อได้
      const key = `${item.promotionId ?? ""}|${item.promotionNameSnapshot ?? ""}`;
      const promo = promoBuckets.get(key) ?? {
        promotionId: item.promotionId,
        name: item.promotionNameSnapshot ?? "",
        itemCount: 0,
        discountTotal: 0,
      };
      promo.itemCount += item.quantity;
      promo.discountTotal += item.unitDiscount * item.quantity;
      promoBuckets.set(key, promo);
    }
```
คืน `promotions: [...promoBuckets.values()].sort((a, b) => b.discountTotal - a.discountTotal)` (ทั้งกิ่ง sessionIds ว่าง = `[]`) ·
เพิ่มฟิลด์ใน `SalesReport` และส่งต่อในออบเจกต์ผลลัพธ์ของ `getSalesReport`

- [ ] **Step 4: หน้า + CSV** — `route.ts` เพิ่มกิ่ง:
```ts
  } else if (type === "promotions") {
    rows.push([t("admin.reports.promotions"), t("admin.reports.promoItems"), amountHeader(t("admin.reports.promoDiscount"), currency)]);
    for (const row of report.promotions) {
      rows.push([row.name, row.itemCount, row.discountTotal]);
    }
```
หน้า `reports/page.tsx`: หัวข้อ "Khuyến mãi" ต่อจากหัวข้อเมนูขายดี (ซ่อนเมื่อ `report.promotions.length === 0`) — ตารางสามคอลัมน์ ชื่อ · จำนวนชิ้น · ส่วนลด (`formatMoney`) ·
ปุ่มส่งออกใช้ท่าเดียวกับปุ่มของหัวข้อเมนูขายดี (ค้น `type=byItem` ในไฟล์แล้วทำแบบเดียวกันด้วย `type=promotions`)

i18n: `"admin.reports.promotions": "Khuyến mãi" · "Promotions"` · `"admin.reports.promoItems": "Số phần được giảm" · "Discounted items"` ·
`"admin.reports.promoDiscount": "Tổng giảm" · "Total discount"`

- [ ] **Step 5: รันให้ผ่าน** — `npx tsc --noEmit` · `npm run smoke:promotions` · `npm run smoke:reports && npm run smoke:chain-compare && npm run smoke:i18n`

- [ ] **Step 6: เตรียม commit** — `git add lib/server/reports.ts "app/(admin)/admin/reports" lib/i18n scripts/smoke-promotions.ts`

---

### Task 7: หน้าหลังร้าน `/admin/promotions`

**Files:**
- Modify: `app/(admin)/admin/_components/admin-nav.tsx:30-37`
- Create: `app/(admin)/admin/promotions/page.tsx` · `app/(admin)/admin/promotions/[id]/page.tsx` ·
  `app/(admin)/admin/promotions/actions.ts` · `app/(admin)/admin/promotions/_components/promotion-form.tsx` ·
  `app/(admin)/admin/promotions/_components/promotion-row-actions.tsx`
- Create: `lib/promotion-summary.ts` (ประกอบข้อความสรุปจากคีย์ — ใช้ในหน้ารายการ)
- Modify: `lib/i18n/vi.ts` · `en.ts`

**Interfaces:**
- Consumes: Task 5 ทั้งหมด · `percentToBp` · `bpToPercentText` · `minuteFromTime` · `timeFromMinute` · `WEEKDAY_ORDER` · `weekdayBit` · `parseMoneyInput` · `formatAmount`
- Produces: `savePromotionAction(prev: FormState, formData: FormData): Promise<FormState>` · `togglePromotionAction(prev, formData)` · `deletePromotionAction(prev, formData)`

- [ ] **Step 1: แถบข้าง** — เพิ่มใน `LINKS` ระหว่าง `/admin/modifiers` กับ `/admin/receipts`:
```ts
  { href: "/admin/promotions", label: "admin.nav.promotions", short: "admin.nav.promotionsShort", hint: "admin.nav.promotionsHint" },
```

- [ ] **Step 2: actions** — `app/(admin)/admin/promotions/actions.ts`

```ts
"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";

import { minuteFromTime, WEEKDAY_ORDER, weekdayBit } from "@/lib/branch-clock";
import { formError, type FormState } from "@/lib/form-state";
import { parseMoneyInput } from "@/lib/money";
import { percentToBp } from "@/lib/percent";
import { prisma } from "@/lib/server/db";
import { createPromotion, deletePromotion, setPromotionActive, updatePromotion, type PromotionInput } from "@/lib/server/promotion-admin";
import { getCurrentStaff } from "@/lib/server/staff-session";

/**
 * Server Action ของหน้าโปรโมชัน — ไฟล์นี้ export ได้เฉพาะ async function (กฎ CLAUDE.md §2)
 * แปลงฟอร์มเป็น PromotionInput แล้วส่งให้ lib/server/promotion-admin.ts ตรวจทุกอย่างซ้ำ (สิทธิ์ · ค่า · เชน)
 */
const NOT_SIGNED_IN: FormState = { status: "error", messageKey: "error.not_signed_in" };

async function inputFromForm(formData: FormData, tenantId: string): Promise<PromotionInput> {
  const kind = formData.get("kind") === "AMOUNT" ? "AMOUNT" : "PERCENT";
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { menuCurrency: true } });
  const valueText = String(formData.get("value") ?? "");
  const value = kind === "PERCENT" ? percentToBp(valueText) : (parseMoneyInput(valueText, tenant.menuCurrency) ?? Number.NaN);
  const weekdays = WEEKDAY_ORDER.filter((code) => formData.get(`day_${code}`) === "on").reduce((sum, code) => sum + weekdayBit(code), 0);
  const allBranches = formData.get("allBranches") === "on";

  return {
    name: String(formData.get("name") ?? ""),
    nameEn: String(formData.get("nameEn") ?? ""),
    kind,
    value,
    startDay: String(formData.get("startDay") ?? ""),
    endDay: String(formData.get("endDay") ?? "").trim() || null,
    weekdays,
    startMinute: minuteFromTime(String(formData.get("startTime") ?? "")),
    endMinute: minuteFromTime(String(formData.get("endTime") ?? "")),
    menuItemIds: formData.getAll("menuItemIds").map(String),
    categoryIds: formData.getAll("categoryIds").map(String),
    branchIds: allBranches ? [] : formData.getAll("branchIds").map(String),
  };
}

export async function savePromotionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await getCurrentStaff("admin");
  if (!staff) return NOT_SIGNED_IN;
  const id = String(formData.get("id") ?? "");
  const input = await inputFromForm(formData, staff.branch.tenantId);
  const result = id ? await updatePromotion(staff, id, input) : await createPromotion(staff, input);
  if (!result.ok) return formError(result);
  redirect("/admin/promotions");
}

export async function togglePromotionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await getCurrentStaff("admin");
  if (!staff) return NOT_SIGNED_IN;
  const result = await setPromotionActive(staff, String(formData.get("id") ?? ""), formData.get("isActive") === "true");
  if (!result.ok) return formError(result);
  refresh();
  return { status: "success", messageKey: "msg.saved" };
}

export async function deletePromotionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const staff = await getCurrentStaff("admin");
  if (!staff) return NOT_SIGNED_IN;
  const result = await deletePromotion(staff, String(formData.get("id") ?? ""));
  if (!result.ok) return formError(result);
  if (result.deactivated) return { status: "success", messageKey: "admin.promo.deactivatedInstead" };
  redirect("/admin/promotions");
}
```
(ก่อนเขียน: ตรวจชื่อคีย์ `error.not_signed_in` / `msg.saved` และ import ของ `refresh` ใน `app/(admin)/admin/actions.ts` — ใช้ชื่อเดียวกับที่ไฟล์นั้นใช้จริง)

- [ ] **Step 3: หน้ารายการ** `promotions/page.tsx` — โครงเดียวกับ `modifiers/page.tsx`: `getT()` · `getCurrentStaff("admin")` (ไม่มี/เข้าไม่ได้ → `redirect("/admin/login")`) ·
`listPromotions(staff)` · `canManagePromotions(staff.role)` · หัว: `admin.nav.promotions` + ปุ่ม `admin.promo.add` (`/admin/promotions/new`) เฉพาะเจ้าของ ·
แถว: ชื่อ · `promotionSummary(row, t, currency)` · ป้าย `admin.promo.status.{live|upcoming|ended|off}` · เจ้าของ: ลิงก์ Sửa + `<PromotionRowActions id isActive />` ·
ว่าง: `admin.promo.empty`

`lib/promotion-summary.ts`:
```ts
import type { Translate } from "@/lib/i18n/translate";
import { timeFromMinute, WEEKDAY_ORDER, weekdayBit, ALL_WEEKDAYS } from "@/lib/branch-clock";
import { formatMoney, type Currency } from "@/lib/money";
import { bpToPercentText } from "@/lib/percent";

/** "−20% · Đồ uống · T2, T3 · 14:00–17:00 · mọi nhà hàng" — ประกอบจากคีย์ (ห้ามเขียนภาษาในไฟล์นี้) */
export function promotionSummary(
  row: { kind: "PERCENT" | "AMOUNT"; value: number; weekdays: number; startMinute: number | null; endMinute: number | null; targetNames: string[]; branchNames: string[] },
  t: Translate,
  currency: Currency,
): string {
  const value = row.kind === "PERCENT" ? `−${bpToPercentText(row.value)}%` : `−${formatMoney(row.value, currency)}`;
  const days =
    row.weekdays === ALL_WEEKDAYS
      ? t("admin.promo.everyDay")
      : WEEKDAY_ORDER.filter((code) => row.weekdays & weekdayBit(code)).map((code) => t(`admin.promo.day.${code}`)).join(", ");
  const time = row.startMinute !== null && row.endMinute !== null ? `${timeFromMinute(row.startMinute)}–${timeFromMinute(row.endMinute)}` : t("admin.promo.allDay");
  const where = row.branchNames.length === 0 ? t("admin.promo.allBranches") : row.branchNames.join(", ");
  return [value, row.targetNames.join(", "), days, time, where].join(" · ");
}
```
(ตรวจชื่อชนิดของฟังก์ชันแปลใน `lib/i18n/translate.ts` และที่มาของชนิด `Currency` ก่อนเขียน — ใช้ชื่อจริง)

- [ ] **Step 4: ฟอร์ม** `promotions/[id]/page.tsx` — `id === "new"` = สร้าง · อื่น = `getPromotionForEdit` (null → `notFound()`) ·
ไม่ใช่เจ้าของ → `redirect("/admin/promotions")` · ส่ง `getPromotionFormOptions(staff)` + ค่าตั้งต้นให้ `<PromotionForm>`

`_components/promotion-form.tsx` (`"use client"` · `useActionState(savePromotionAction, IDLE_FORM_STATE)`):
- ช่อง: `name` · `nameEn` · radio `kind` (PERCENT/AMOUNT) + `value` (ค่าตั้งต้น: `bpToPercentText` หรือ `formatAmount(value, currency)`) ·
  หมวด: checkbox `categoryIds` ต่อหมวด · ใต้หมวด: checkbox `menuItemIds` ต่อเมนู ·
  ร้าน: checkbox `allBranches` (ค่าตั้งต้น = `branchIds.length === 0`) + checkbox `branchIds` ต่อร้าน (ซ่อนด้วย state เมื่อเลือกทุกร้าน) ·
  `startDay` (`type="date"` ค่าตั้งต้นวันนี้ของร้าน — ส่งมาจาก server ด้วย `branchClock(...).dayKey`) · `endDay` (`type="date"` ว่างได้) ·
  ชิป `day_<code>` 7 ตัว (checkbox · ค่าตั้งต้นติ๊กตาม bitmask) · `startTime` `endTime` (`type="time"` ค่าตั้งต้น `timeFromMinute` หรือว่าง) · hidden `id`
- แสดง error ด้วยท่าเดียวกับฟอร์มเมนู (`menu-forms.tsx`: อ่าน `state.messageKey` แล้ว `t(...)`)
- ปุ่ม `Lưu` · ถ้าแก้ของเดิม: ฟอร์มแยกปุ่ม `Xóa` → `deletePromotionAction` (ยืนยันด้วย `confirm(t("admin.promo.deleteConfirm"))`)
- คลาส: `.field` `.btn btn-primary` `.btn btn-secondary` `.ink-row` ตามที่หน้าตั้งค่าใช้ (ดู `settings/_components/settings-forms.tsx`)

`_components/promotion-row-actions.tsx` (`"use client"`): ฟอร์มเดียว hidden `id` + `isActive` (ค่าตรงข้าม) → `togglePromotionAction` · ปุ่ม `admin.promo.turnOn` / `admin.promo.turnOff`

- [ ] **Step 5: i18n** (vi · en)
```
"admin.nav.promotions": "Khuyến mãi" · "Promotions"
"admin.nav.promotionsShort": "Khuyến mãi" · "Promos"
"admin.nav.promotionsHint": "Giờ vàng · Giảm giá" · "Happy hour · Discounts"
"admin.promo.add": "Thêm khuyến mãi" · "Add promotion"
"admin.promo.empty": "Chưa có khuyến mãi" · "No promotions yet"
"admin.promo.status.live": "Đang áp dụng" · "Running"
"admin.promo.status.upcoming": "Sắp tới" · "Upcoming"
"admin.promo.status.ended": "Hết hạn" · "Ended"
"admin.promo.status.off": "Tắt" · "Off"
"admin.promo.turnOn": "Bật" · "Turn on"
"admin.promo.turnOff": "Tắt" · "Turn off"
"admin.promo.edit": "Sửa khuyến mãi" · "Edit promotion"
"admin.promo.new": "Khuyến mãi mới" · "New promotion"
"admin.promo.name": "Tên khuyến mãi" · "Promotion name"
"admin.promo.nameEn": "Tên tiếng Anh" · "English name"
"admin.promo.kind": "Mức giảm" · "Discount"
"admin.promo.kindPercent": "Theo %" · "Percent"
"admin.promo.kindAmount": "Số tiền mỗi món" · "Amount per item"
"admin.promo.targets": "Áp dụng cho" · "Applies to"
"admin.promo.wholeCategory": "Cả danh mục" · "Whole category"
"admin.promo.branches": "Nhà hàng" · "Restaurants"
"admin.promo.allBranches": "mọi nhà hàng" · "all restaurants"
"admin.promo.allBranchesLabel": "Tất cả nhà hàng" · "All restaurants"
"admin.promo.startDay": "Từ ngày" · "From"
"admin.promo.endDay": "Đến ngày (để trống = không giới hạn)" · "Until (empty = no end)"
"admin.promo.days": "Ngày trong tuần" · "Days of the week"
"admin.promo.everyDay": "mỗi ngày" · "every day"
"admin.promo.day.mon": "T2" · "Mon"   (tue T3/Tue · wed T4/Wed · thu T5/Thu · fri T6/Fri · sat T7/Sat · sun CN/Sun)
"admin.promo.time": "Khung giờ (để trống = cả ngày)" · "Time window (empty = all day)"
"admin.promo.allDay": "cả ngày" · "all day"
"admin.promo.deleteConfirm": "Xóa khuyến mãi này?" · "Delete this promotion?"
"admin.promo.deactivatedInstead": "Khuyến mãi đã được dùng trong hóa đơn nên được tắt thay vì xóa" · "This promotion is used on bills, so it was turned off instead of deleted"
```

- [ ] **Step 6: ตรวจ** — `npx tsc --noEmit` · `npx eslint app lib components scripts` · `npm run smoke:i18n` ·
`npm run build` → `npm run start -- -p 3002` · cookie เจ้าของ (`npm run -s dev:staff-cookie 001 admin`) · curl `/admin/promotions` = 200 ·
cookie `101 admin Q7` (ผู้จัดการ) ไม่เห็นปุ่มเพิ่ม · `/admin/promotions/new` ด้วยผู้จัดการ = 307 → `/admin/promotions`

- [ ] **Step 7: เตรียม commit** — `git add "app/(admin)/admin/promotions" "app/(admin)/admin/_components/admin-nav.tsx" lib/promotion-summary.ts lib/i18n`

---

### Task 8: ราคาโปรบนจอลูกค้า · POS · บิล · ใบเสร็จ + โหลดใหม่ตามเวลา

**Files:**
- Create: `components/price-tag.tsx` · `components/promo-line-note.tsx` · `components/refresh-at.tsx`
- Modify (ลูกค้า): `app/(customer)/t/[tableCode]/page.tsx:204` · `.../item/[itemId]/page.tsx:89` · `.../_components/menu-suggestions.tsx:45` ·
  `.../cart/page.tsx:126` · `.../orders/page.tsx` (บรรทัดของออร์เดอร์)
- Modify (POS): `app/(pos)/pos/_components/sale-point-screen.tsx:308,353,456` · `app/(pos)/pos/table/[tableId]/menu/[itemId]/page.tsx:79` ·
  `app/(pos)/pos/counter/[sessionId]/menu/[itemId]/page.tsx:74` · `app/(pos)/pos/_components/bill-screen.tsx:156-164,398` ·
  หน้าที่ render `sale-point-screen` (`app/(pos)/pos/table/[tableId]/page.tsx` · หน้าซื้อกลับ `counter/[sessionId]`)
- Modify (ใบเสร็จ): `components/receipt-document.tsx:128-131` + ผู้ส่ง props (`app/(pos)/pos/receipt/[receiptId]/page.tsx` · `app/(admin)/admin/receipts/[receiptId]/page.tsx`)
- Modify: `lib/i18n/vi.ts` · `en.ts`

**Interfaces:**
- Consumes: `basePrice` / `listPrice` / `promotionName` (Task 3) · บรรทัดบิล `unitDiscount` `promotionName` `promotionDiscount` · `promotionTotal` (Task 4) · `nextPromotionChangeAt` (Task 3)
- Produces: `<PriceTag price listPrice promotionName currency className? />` · `<PromoLineNote name amount currency />` · `<RefreshAt at={string | null} />`

- [ ] **Step 1: คอมโพเนนต์**

`components/price-tag.tsx` (ไม่มี `"use client"` — ใช้ได้ทั้ง server และ client component):
```tsx
import { formatMoney, type Currency } from "@/lib/money";

/** ราคาบนเมนู: มีโปร = ~~ราคาเดิม~~ ราคาโปร + ป้ายชื่อโปร (spec §6.2) · ไม่มี = ราคาเดียว */
export function PriceTag({
  price,
  listPrice,
  promotionName,
  currency,
  className = "",
}: {
  price: number;
  listPrice: number | null;
  promotionName: string | null;
  currency: Currency;
  className?: string;
}) {
  if (listPrice === null) {
    return <span className={className}>{formatMoney(price, currency)}</span>;
  }

  return (
    <span className={`inline-flex flex-col items-end leading-tight ${className}`}>
      <span className="text-[12px] text-neutral-500 line-through">{formatMoney(listPrice, currency)}</span>
      <span className="font-bold">{formatMoney(price, currency)}</span>
      {promotionName ? <span className="kicker mt-0.5">{promotionName}</span> : null}
    </span>
  );
}
```
`components/promo-line-note.tsx`:
```tsx
import { formatMoneyDelta, type Currency } from "@/lib/money";

/** "Happy hour −7.000 ₫" ใต้บรรทัดตะกร้า/บิล/ใบเสร็จ — อ่านจาก snapshot ของบรรทัดเสมอ */
export function PromoLineNote({ name, amount, currency }: { name: string | null; amount: number; currency: Currency }) {
  if (amount <= 0) return null;
  return (
    <span className="block text-[12px] text-neutral-600">
      {name ?? ""} {formatMoneyDelta(-amount, currency)}
    </span>
  );
}
```
`components/refresh-at.tsx`:
```tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * โหลดหน้าใหม่ครั้งเดียวเมื่อถึงเวลาที่โปรของร้านเริ่ม/จบ (spec §6.4) — ไม่มี event ตอน 17:00 จึงต้องตั้งเวลาเอง
 * แท็บที่มองไม่เห็นตอนถึงเวลา = รอจนกลับมามองเห็นแล้วค่อยโหลด · ไม่ใช่ WebSocket ไม่ใช่ polling
 */
export function RefreshAt({ at }: { at: string | null }) {
  const router = useRouter();

  useEffect(() => {
    if (!at) return;
    let due = false;
    const fire = () => {
      if (document.visibilityState === "visible") {
        due = false;
        router.refresh();
      } else {
        due = true;
      }
    };
    const onVisible = () => {
      if (due && document.visibilityState === "visible") fire();
    };
    const timer = window.setTimeout(fire, Math.max(0, new Date(at).getTime() - Date.now() + 2_000));
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [at, router]);

  return null;
}
```
(ตรวจที่มาของชนิด `Currency` ใน `lib/money.ts` ก่อน — ถ้าเป็น `@/lib/generated/prisma/enums` ให้ import จากที่นั้น)

- [ ] **Step 2: จอลูกค้า**
- `page.tsx:204` และ `item/[itemId]/page.tsx:89` และ `menu-suggestions.tsx:45`: แทน `formatMoney(item.basePrice, currency)` ด้วย
  `<PriceTag price={item.basePrice} listPrice={item.listPrice} promotionName={item.promotionName} currency={currency} />`
  (ถ้า `SuggestionStrip` รับ props แคบกว่า `CustomerMenu` item ให้เพิ่ม `listPrice` `promotionName` ในชนิดที่มันรับ)
- `cart/page.tsx:126`: ราคาต่อชิ้น `line.unitPriceSnapshot - line.unitDiscount + line.modifierTotal` แล้วใต้บรรทัด
  `<PromoLineNote name={line.promotionNameSnapshot} amount={line.unitDiscount * line.quantity} currency={currency} />`
- `orders/page.tsx`: ใต้ชื่อเมนูของแต่ละบรรทัด `<PromoLineNote … />` แบบเดียวกัน
- เมนูหน้าแรกลูกค้า (`page.tsx`): โหลด `nextPromotionChangeAt(branch)` คู่กับเมนู (`Promise.all`) แล้ว render `<RefreshAt at={next?.toISOString() ?? null} />`
  (branch ต้องมี `timezone` — ใช้ object branch ที่หน้ามีอยู่ ถ้าไม่มีให้ select เพิ่มจาก `resolveCustomerContext`)

- [ ] **Step 3: จอ POS**
- `sale-point-screen.tsx:308` (กระเบื้องเมนู): `<PriceTag … className="display text-[…]" />` คงขนาดตัวเลขเดิม
- `sale-point-screen.tsx:353` (ตะกร้า) และ `:456` (Món đã gửi): ใต้ชื่อ `<PromoLineNote name={line.promotionNameSnapshot} amount={line.unitDiscount * line.quantity} currency={currency} />`
  (ถ้าชนิดของ `line` ในคอมโพเนนต์นี้ถูกประกาศเองแบบแคบ ให้เพิ่มสองฟิลด์ในชนิดนั้น และตรวจว่าผู้ส่งข้อมูลส่งมาครบ)
- หน้าเลือกตัวเลือก POS (`table/.../menu/[itemId]` · `counter/.../menu/[itemId]`): `<PriceTag … />` แทน `formatMoney(item.basePrice…)`
- หน้าที่ render `SalePointScreen` (โต๊ะและซื้อกลับ): `<RefreshAt at={…} />` เหมือนหน้าลูกค้า
- `bill-screen.tsx`: บรรทัดที่ `line.promotionDiscount > 0` → `<PromoLineNote name={line.promotionName} amount={line.promotionDiscount} currency={currency} />` ใต้ชื่อ (ทั้งตารางจอใหญ่ ~156 และรายการจอเล็ก ~398) ·
  บรรทัดสรุป `bill.promotionTotal` "Khuyến mãi: −N ₫" (`formatMoneyDelta(-promotionTotal, currency)`) เหนือเซอร์วิสชาร์จ เฉพาะเมื่อ > 0 (ส่ง `promotionTotal` จาก `getTableBill` ผ่าน props เดิมของหน้า)

- [ ] **Step 4: ใบเสร็จ** — `receipt-document.tsx`: ใต้บรรทัด `line.quantity × unitPrice` ใส่ `<PromoLineNote name={line.promotionName ? `KM ${line.promotionName}` : null} … />` ·
บรรทัด `receipt.promotionTotal` ก่อนยอดรวม เมื่อ `promotionTotal > 0` · ผู้เรียกส่ง `promotionTotal` จาก `getPayment()`

- [ ] **Step 5: i18n** — `"bill.promotionTotal": "Khuyến mãi" · "Promotions"` · `"receipt.promotionTotal": "Tổng khuyến mãi" · "Total promotions"`

- [ ] **Step 6: ตรวจ** — `npx tsc --noEmit` · `npx eslint app lib components scripts` · `npm run smoke:i18n` · `npm run build` ·
สร้างโปรทั้งวัน (ผ่านหน้า `/admin/promotions/new` ด้วยเจ้าของ) −20% หมวดเครื่องดื่ม → curl หน้าลูกค้า `/t/a1x7qk` (cookie จาก `npm run dev:session a1x7qk`) ต้องมี `line-through` และชื่อโปร ·
ใส่ตะกร้า → หน้าตะกร้ามีบรรทัดส่วนลด · ปิดโปร · ล้างด้วย `npm run dev:reset-table a1x7qk` และลบโปรทดสอบ

- [ ] **Step 7: เตรียม commit** — `git add components "app/(customer)" "app/(pos)" "app/(admin)/admin/receipts" lib/i18n`

---

### Task 9: ตรวจทั้งระบบ + เอกสาร

**Files:**
- Create: `archive/report/2026-09-30-promotions.md` (วันที่จริงตอนปิดก้อน)
- Modify: `CLAUDE.md` §6-7 · `lib/server/CLAUDE.md` · `prisma/CLAUDE.md` · `docs/do-an-2/phan-2-chuong-2-*.md` (ERD + ย่อหน้าโปร)

- [ ] **Step 1: ด่านทั้งหมด** — `npx tsc --noEmit` · `npx eslint .` · `npm run build` · **smoke ทุกชุด 27 ชุด** (วนตามรายชื่อ `smoke:*` ใน `package.json`) → FAIL 0
- [ ] **Step 2: วัดจอสองภาษา** (`scripts/CLAUDE.md`) กับ build จริง :3002 — เตรียมโปรทั้งวันก่อน · `AUDIT_PAGES`:
  `/admin/promotions` · `/admin/promotions/new` · `/admin/promotions/<id>` · `/t/a1x7qk` · `/t/a1x7qk/cart` (มีของ) · `/pos/table/<id>` · `/pos/table/<id>/bill` ·
  `/pos/receipt/<id>` · `/admin/reports?preset=today` — `pos_locale` vi และ en · ผ่านทุกขนาดจอ
- [ ] **Step 3: เปิดภาพหน้าจอดูจริง** (`thesis weekly report/_tools/shoot.mjs` · 1440 + 390) — ราคาขีดฆ่าไม่ล้น · ป้ายชื่อโปรไม่ตัดราคา · บรรทัดส่วนลดในบิล/ใบเสร็จ · หน้าฟอร์มบนมือถือ
- [ ] **Step 4: ทดสอบข้ามเวลาจริง** — ตั้งโปรที่จบใน 2 นาทีจากตอนนี้ เปิดหน้าลูกค้าค้างไว้ (Chrome ผ่าน CDP) → ภายใน ~2 นาที + 2 วินาที ราคากลับปกติเองโดยไม่ต้องกด
- [ ] **Step 5: ล้างข้อมูลทดสอบ** — โปร · รอบ · บิลที่สร้างเพื่อวัดจอ (`dev:reset-table` + ลบโปร) · ตรวจว่าไม่เหลือแถวค้าง
- [ ] **Step 6: เอกสาร** — รายงานก้อน (ภาษาไทย · ตัวเลขจริงจากการรัน) · `CLAUDE.md` §6 (เพิ่ม "โปรโมชันอัตโนมัติ" + จำนวน smoke/เคสใหม่) และ §7 (ลบบรรทัด "⚠ ถัดไป: โปรโมชัน…" → ✅) ·
  `lib/server/CLAUDE.md`: "ราคาโปรตัดสินใน menu-resolve.ts · ห้ามคิดส่วนลดที่อื่น · `lineTotalOf` ต้องส่ง unitDiscount" · `prisma/CLAUDE.md`: ตารางใหม่ ·
  เล่มบทที่ 2: ERD เพิ่ม `PROMOTION` `PROMOTION_ITEM` `PROMOTION_CATEGORY` `PROMOTION_BRANCH` + คอลัมน์ใหม่ `ORDER_ITEM` + กติกา (ไม่ซ้อน · ลดราคาฐาน · ล็อกตอนใส่ตะกร้า)
- [ ] **Step 7: รายงานผู้ใช้** — สรุปผล + ถามเรื่อง commit/merge (ไม่ commit เอง)
