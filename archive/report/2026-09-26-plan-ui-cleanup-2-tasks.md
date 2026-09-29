# ลดความรกของ UI ชิ้นที่ 2 (จอ POS) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทำความสะอาดสี่จอของ POS (ผังโต๊ะ · หน้าโต๊ะ · หน้าคิดเงิน · หน้ากะ) + แก้บั๊กปุ่ม QR ดำ · ₫ ตกบรรทัด · ชื่อคนเปิดกะผิด

**Architecture:** แก้เฉพาะ `app/(pos)/**` · `app/globals.css` · `lib/i18n/{vi,en}.ts` · include หนึ่งบรรทัดใน `lib/server/shift.ts`
ไม่แตะ schema/ตรรกะเงิน/สิทธิ์ · จอที่ใช้ร่วม (`sale-point-screen.tsx` · `bill-screen.tsx`) แก้ที่เดียว

**Tech Stack:** Next.js 16.2 (App Router · Server Components) · Prisma 7 · design system "Modernist" (`.pos-skin`) · smoke ด้วย `tsx --conditions=react-server`

**Spec:** `archive/report/2026-09-26-plan-ui-cleanup-2-design.md`

## Global Constraints

- สาขา git `feat/ui-cleanup-2` · **ไม่ commit ระหว่าง task** (กฎ `CLAUDE.md` §4 — commit เมื่อผู้ใช้สั่ง)
- คอมเมนต์ในโค้ดภาษาไทย · ข้อความบนจอเป็นคีย์ vi/en · ลบคีย์ต้องลบทั้ง `vi.ts` และ `en.ts`
- ห้ามแก้ `.btn` / `.ink-row` / `.ink-grid` เดิมใน `globals.css` (เพิ่มกฎใหม่ที่ specificity สูงกว่าเท่านั้น)
- ซ่อน/แสดงตามขนาดจอที่ `<div>` ครอบ ไม่ใช่ที่ element ที่มีคลาส `.pos-skin .xxx`
- ของเสริมอยู่ในโซน `overflow-auto` ห้ามเพิ่มในโซน `flex-none`
- ประกาศโหมดสาธิต QR (`bill.qrDemo*`) และคำเตือน "ยังมีของที่ยังไม่เสิร์ฟ" ห้ามลบ

## Review Focus

- **บิลซื้อกลับ** (`/pos/counter/<id>`) ใช้ `sale-point-screen.tsx` ตัวเดียวกัน — มุมมอง bills ต้องยังมี `CustomerNameForm` และปุ่ม "Tính tiền" ที่หัวจอต้องชี้ `${base}/bill` ของเคาน์เตอร์ (ตรวจใน Task 5 ด้วยภาพ)
- **หัวจอ 390px** ที่มีทั้งไฟ LIVE + ปุ่ม "Tính tiền · ยอด" — ล้นแนวนอนได้ → `audit:screens` ที่ 390x844 ต้องไม่มี overflow (Task 5)
- **พนักงานที่เปิดกะถูกลบ** (`openedByStaffId = null`) — หน้ากะต้องแสดงแค่เวลา ไม่พัง (Task 1 จัดการด้วย `?.` + คีย์ `openedAtNoStaff`)
- **บิลที่ติดธงมื้อพนักงานแล้ว** — แผงต้องเห็นทันทีโดยไม่ต้องกางอะไร (Task 2: กิ่ง `currentStaffCustomer` ไม่อยู่ใน `<details>`)
- **ตำแหน่งที่ตั้งมื้อพนักงานไม่ได้** (`canEdit = false`) และบิลไม่ติดธง — ต้องไม่มี `<details>` ว่าง ๆ โผล่ (Task 2: `return null` เดิมอยู่ก่อน)

---

### Task 1: หน้ากะ — ชื่อคนเปิดกะ + ตัดข้อความ + ป้ายเงิน

**Files:**
- Modify: `lib/server/shift.ts:123-125` (`getShiftReport`)
- Modify: `app/(pos)/pos/shift/page.tsx`
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts`
- Test: `scripts/smoke-shift.ts` (ต่อจากเคส "จำนวนบิลถูกต้อง" ~บรรทัด 261)

**Interfaces:**
- Produces: `ShiftReport["shift"]["openedByStaff"]: { name: string } | null`

- [ ] **Step 1: เขียนเคสที่ต้องแดง** — ใน `scripts/smoke-shift.ts` ถัดจาก `check("จำนวนบิลถูกต้อง", …)`:

```ts
  // หน้ากะเคยขึ้นชื่อ "คนที่กำลังดูจอ" แทนคนเปิดกะ (handoff 2026-09-22 บั๊กข้อ 2)
  // กะนี้เปิดโดย cashier — ชื่อที่ report คืนต้องเป็นของ cashier เสมอไม่ว่าใครเรียก
  check(
    "X report บอกชื่อคนเปิดกะ",
    report!.shift.openedByStaff?.name === cashier.name,
    `${report!.shift.openedByStaff?.name}`,
  );
```

- [ ] **Step 2: รันให้เห็นแดง** — `npm run smoke:shift` → คาด `FAIL  X report บอกชื่อคนเปิดกะ — undefined`
  (tsx ไม่ตรวจ type จึงรันได้ · `tsc` จะแดงด้วยจนกว่าจะทำ Step 3)

- [ ] **Step 3: include ชื่อ** — `lib/server/shift.ts` ใน `getShiftReport`:

```ts
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, branchId, status: "OPEN" },
    // ชื่อคนเปิดกะสำหรับหน้า X report — ห้ามใช้ชื่อคนที่ดูจออยู่แทน (คนละคนกันได้)
    include: { openedByStaff: { select: { name: true } } },
  });
```

- [ ] **Step 4: รันให้เขียว** — `npm run smoke:shift` → PASS ทุกเคส

- [ ] **Step 5: หน้ากะ** — `app/(pos)/pos/shift/page.tsx`:
  - ลบ `<p className="kicker">{t("pos.shift.noOpenHint")}</p>`
  - ลบ `<p className="kicker">{t("pos.shift.outsideCashWhy")}</p>`
  - ลบ `<p className="kicker">{t("pos.shift.xHint")}</p>`
  - แทนบรรทัดเวลาเปิดกะ:

```tsx
              <p className="text-[14px] text-[var(--color-neutral-700)]">
                {report.shift.openedByStaff
                  ? t("pos.shift.openedAt", {
                      time: time(report.shift.openedAt),
                      staff: report.shift.openedByStaff.name,
                    })
                  : t("pos.shift.openedAtNoStaff", { time: time(report.shift.openedAt) })}
              </p>
```

- [ ] **Step 6: คีย์** — `grep -rn "noOpenHint\|outsideCashWhy\|pos.shift.xHint" app components lib scripts` ต้องเหลือแค่ใน `lib/i18n` แล้วลบทั้งสามคีย์จาก `vi.ts` และ `en.ts` · เพิ่ม/แก้:

| คีย์ | vi | en |
|---|---|---|
| `pos.shift.openedAtNoStaff` (ใหม่ ถัดจาก `pos.shift.openedAt`) | `Mở lúc {time}` | `Opened {time}` |
| `shift.field.openingFloat` | `Tiền trong ngăn kéo lúc mở ca` | `Cash in drawer at opening` |
| `pos.shift.openingFloatLabel` | `Tiền trong ngăn kéo lúc mở ca` | `Cash in drawer at opening` |
| `shift.field.expectedCash` | `Tiền mặt phải có trong ngăn kéo` | `Cash that should be in the drawer` |

- [ ] **Step 7: ตรวจ** — `npx tsc --noEmit` ผ่าน · `npm run smoke:shift` · `npm run smoke:i18n` เขียว

---

### Task 2: หน้าคิดเงิน — ปุ่ม QR มีป้าย + พับแผงมื้อพนักงาน

**Files:**
- Modify: `app/globals.css` (ต่อท้ายกลุ่ม `.btn-secondary` ~บรรทัด 220)
- Modify: `app/(pos)/pos/_components/staff-meal-panel.tsx` (กิ่ง "ยังไม่ติดธง" ~บรรทัด 97-150)
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts`

- [ ] **Step 1: ยืนยันบั๊กด้วยตัวเลข** (ก่อนแก้ — ใช้ build/start 3002 และโต๊ะ A2 ที่มีบิลจาก Task 5 Step 1 ก็ได้) ใน DevTools/CDP:
  `getComputedStyle(document.querySelectorAll('.ink-row > .btn-secondary')[0]).backgroundColor` → คาด `rgba(0, 0, 0, 0)`

- [ ] **Step 2: CSS** — เพิ่มใน `app/globals.css` ถัดจากกฎ `.btn-secondary:not(:disabled):active`:

```css
/*
 * ปุ่มรองที่อยู่ใน .ink-row (เช่น ปุ่มเลือกวิธีรับเงิน Tiền mặt / QR)
 * .pos-skin .btn ประกาศทีหลังและ specificity เท่ากับ .pos-skin .ink-row > * (0-2-0)
 * → พื้นโปร่งใสชนะ พื้นดำของ .ink-row โผล่ ตัวหนังสือดำบนดำ = ปุ่มไม่มีป้าย (บั๊กข้อ 3 ของ handoff 2026-09-22)
 * แก้ด้วยกฎ 0-3-0 ตรงนี้ ไม่แก้ .btn / .ink-row เดิมที่ทั้งระบบใช้
 */
.pos-skin .ink-row > .btn-secondary { background: var(--color-bg); }
.pos-skin .ink-row > .btn-secondary:not(:disabled):hover { background: var(--color-neutral-200); }
```

- [ ] **Step 3: พับแผง** — `staff-meal-panel.tsx` กิ่งสุดท้าย (หลัง `if (!canEdit) return null;`) ครอบฟอร์มด้วย `<details>`
  (กิ่ง `currentStaffCustomer` ด้านบนไม่แตะ — บิลที่ลดแล้วต้องเห็นทันที):

```tsx
  return (
    // ของที่ใช้นาน ๆ ครั้ง (บิลส่วนใหญ่เป็นลูกค้าจริง) → พับไว้ · บิลที่ติดธงแล้วใช้กิ่งด้านบน ไม่พับ
    <details>
      <summary className="kicker cursor-pointer">{t("meal.summary")}</summary>
      <form action={setAction} className="flex flex-col gap-1.5 pt-2">
        {/* …เนื้อในของฟอร์มเดิมทั้งหมด ไม่เปลี่ยน (คอมเมนต์ · kicker meal.question · hidden inputs · select · ปุ่ม · error)… */}
      </form>
    </details>
  );
```

- [ ] **Step 4: คีย์** — เพิ่ม `meal.summary` ถัดจาก `meal.flagged`: vi `Suất ăn nhân viên` · en `Staff meal`

- [ ] **Step 5: ตรวจ** — `npx tsc --noEmit` · `npm run smoke:staff-meal` เขียว · ภาพหน้าจอใน Task 5

---

### Task 3: หน้าโต๊ะ — แถบแท็บ · ปุ่ม Tính tiền ที่หัวจอ · ตารางเมนู · ตะกร้า · มุมมองที่ส่งแล้ว

**Files:**
- Modify: `app/(pos)/pos/_components/sale-point-screen.tsx`
- Modify: `app/(pos)/pos/_components/table-actions.tsx:379` (summary ของ `CancelItemForm`)
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts`

- [ ] **Step 1: หัวจอ** — แทนก้อน `{session ? (<span className="flex items-baseline gap-2 lg:gap-3">…</span>) : null}` ด้วย:

```tsx
            {session ? (
              sentOrders.length > 0 ? (
                /*
                  ปุ่มคิดเงินย้ายจากแถบแท็บมาหัวจอ — เดิมอยู่แถวเดียวกับหมวดเมนูและหน้าตาเหมือนหมวดที่ถูกเลือก
                  ยอดอยู่ในปุ่มเลย (ไม่แยกตัวเลข) เพื่อให้พอที่ 390px · เงื่อนไขเดิม: มีของส่งครัวแล้วเท่านั้น
                */
                <Link
                  href={`${base}/bill`}
                  className="btn btn-primary h-10 gap-2 px-3 text-[15px] whitespace-nowrap lg:px-4"
                >
                  {t("pos.tab.checkout")}
                  <span className="display text-[16px] lg:text-[20px]">
                    · {formatMoney(runningTotal, currency)}
                  </span>
                </Link>
              ) : (
                <span className="flex items-baseline gap-2 lg:gap-3">
                  <span className="kicker hidden sm:inline">{t("pos.card.runningTotal")}</span>
                  <span className="display text-[18px] lg:text-[24px]">
                    {formatMoney(runningTotal, currency)}
                  </span>
                </span>
              )
            ) : null}
```

- [ ] **Step 2: แถบแท็บ** — ในแถบ 58px ใต้หัวจอ:
  - ลบ `<Link href={base}>…{t("pos.tab.menu")}</Link>` ทั้งก้อน
  - ลบปุ่ม accent `{sentOrders.length > 0 ? (<Link href={`${base}/bill`} …>{t("pos.tab.checkout")}</Link>) : null}` ทั้งก้อน
  - แทนก้อน `{onBills ? (<div…billsHint…</div>) : (<>…</>)}` ด้วยหมวดที่แสดงทั้งสองมุมมอง:

```tsx
              {/* หมวดแสดงทั้งสองมุมมอง — กดหมวด = กลับมุมมองเมนูที่หมวดนั้น · ไฮไลต์เฉพาะตอนดูเมนู */}
              {menu.map((category) => (
                <Link
                  key={category.id}
                  href={`${base}?cat=${category.id}`}
                  className={`display flex flex-none items-center border-r-2 border-[var(--color-text)] px-5 text-[15px] whitespace-nowrap transition-colors ${
                    !onBills && category.id === activeCategory?.id
                      ? "bg-[var(--color-accent)] text-white"
                      : "hover:bg-[var(--color-accent-100)]"
                  }`}
                >
                  {category.name}
                </Link>
              ))}
              {!onBills ? (
                <div className="flex flex-1 items-center justify-end px-6">
                  <span className="kicker whitespace-nowrap">
                    {tc("common.items", activeCategory?.items.length ?? 0)}
                  </span>
                </div>
              ) : null}
```

  - ลิงก์ "Món đã gửi" คงเดิม (พื้นดำเมื่อ `onBills` · `tag` นับจำนวน) — เป็นตัวแรกของแถวแล้ว
  - อัปเดตคอมเมนต์หัวไฟล์ข้อ `?view=`: `menu` (ค่าเริ่มต้น ไม่มีแท็บของตัวเอง — กดหมวดใดก็ได้)

- [ ] **Step 3: ตารางเมนู** — ในกระเบื้องเมนู แทน

```tsx
                        <span className="flex w-full items-end justify-between gap-2">
                          <span className="kicker">{item.hasOptions ? t("common.hasOptions") : ""}</span>
```
  ด้วย `<span className="flex w-full items-end justify-end gap-2">` (ลบ kicker · ราคาอยู่ขวาเหมือนเดิม)

- [ ] **Step 4: ตะกร้า**
  - ราคาต่อบรรทัด: `className="display w-16 shrink-0 text-right text-[16px] leading-[38px]"` →
    `className="display min-w-16 shrink-0 text-right text-[16px] leading-[38px] whitespace-nowrap"`
  - ลบก้อน `<div className="flex justify-between text-[var(--color-neutral-700)]"><span>{t("bill.subtotal")}</span>…</div>`
    (ตัวเลขเดียวกับ "Tổng giỏ hàng") · คง `<p className="kicker">{t("common.taxHint")}</p>`

- [ ] **Step 5: มุมมองที่ส่งแล้ว (`OrderCard`)** — แทนก้อน `{line.station ? (<span className="kicker">{line.station.name}</span>) : (…selfServe…)}` ด้วย

```tsx
                {/* ป้ายสถานีรายบรรทัดตัดทิ้ง (ซ้ำทุกบรรทัด) · คงแต่ "Tự lấy" ซึ่งบอกว่าไม่ต้องรอครัว */}
                {line.station ? null : <span className="kicker">{t("pos.order.selfServe")}</span>}
```
  และ `pos.bills.empty` เรียก `t("pos.bills.empty")` ไม่ส่ง `menuTab`

- [ ] **Step 6: ปุ่มยกเลิกรายการ** — `table-actions.tsx` `CancelItemForm`:
  `className="kicker kicker-accent cursor-pointer"` → `className="kicker cursor-pointer text-[var(--color-neutral-600)]"`

- [ ] **Step 7: คีย์** — `grep -rn "pos.tab.menu\|billsHint" app components lib scripts` เหลือแค่ `lib/i18n` → ลบ `pos.tab.menu`
  `pos.tab.billsHintCounter` `pos.tab.billsHintTable` จากทั้งสองไฟล์ · แก้:

| คีย์ | vi | en |
|---|---|---|
| `pos.bills.empty` | `Chưa gửi món nào — chọn món rồi gửi từ giỏ hàng.` | `Nothing sent yet — pick dishes and send them from the cart.` |
| `common.taxHint` | `Chưa gồm phí phục vụ và VAT` | `Excludes service charge and VAT` |
| `pos.close.summary` | `Đóng bàn không thanh toán` | `Close table without payment` |

- [ ] **Step 8: ตรวจ** — `npx tsc --noEmit` · `npx eslint "app/(pos)"` · `npm run smoke:pos` · `npm run smoke:takeaway` · `npm run smoke:i18n`

---

### Task 4: ผังโต๊ะ — ตัดสถิติมุมขวาบน

**Files:**
- Modify: `app/(pos)/pos/page.tsx:47-48,62-80`
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts`

- [ ] **Step 1:** ลบ `const openTables = …` และ `const totalOnFloor = …` · ลบสอง `<div className="flex flex-col gap-1">` (Đang mở · Tổng trên các bàn)
  เหลือ `<LiveRefresh …/>` ในกล่องขวา (เปลี่ยนคลาสกล่องเป็น `flex items-end`)
- [ ] **Step 2:** grep แล้วลบคีย์ `pos.map.open` `pos.map.openCount` `pos.map.totalOnTables` จากทั้งสองไฟล์
  (ระวัง: `pos.map.open` เป็น prefix ของ `pos.map.openCount` — grep แบบ `"pos.map.open"` มีเครื่องหมายคำพูด)
- [ ] **Step 3:** `npx tsc --noEmit` · `npx eslint "app/(pos)/pos/page.tsx"` (ต้องไม่มี unused import)

---

### Task 5: ตรวจรวม · ภาพหน้าจอ · รายงาน

- [ ] **Step 1: เตรียมข้อมูล** — โต๊ะ A2 มีบิลส่งแล้ว + ตะกร้า (สคริปต์ `prep.ts` ใน scratchpad ของ session: `openOrJoinServiceSession` →
  `addToCart` ×3 → `placeOrder` → `addToCart` ×1) · บิลซื้อกลับหนึ่งใบที่ส่งแล้ว · กะเปิดโดย 002 (`openShift`)
- [ ] **Step 2:** `npx tsc --noEmit` · `npx eslint` · `npm run build` · smoke ทั้ง 23 ชุด (บันทึกจำนวน PASS/FAIL จริง)
- [ ] **Step 3:** `npm run start -- -p 3002` · `audit:screens` สองภาษา 1440x900 + 390x844:
  `/pos` · `/pos/table/seed-table-a2` · `/pos/table/seed-table-a2?view=bills` · `/pos/table/seed-table-a2/bill` · `/pos/shift` · `/pos/counter/<id>`
  → ถ้าหัวจอ 390px ล้น: ครอบ `<LiveRefresh>` ในหัวจอด้วย `<div className="hidden sm:block">` แล้ววัดใหม่
- [ ] **Step 4: ภาพหน้าจอก่อน/หลัง** (ภาพก่อนอยู่ใน scratchpad `shots/`) — เปิดดูจริงทุกภาพ ต้องเห็น: ปุ่ม QR มีป้าย · ₫ ไม่ตกบรรทัด ·
  "Tính tiền · ยอด" ที่หัวจอ · แถวแท็บไม่มี "Thực đơn" · ไม่มี "CÓ TÙY CHỌN" · แผงมื้อพนักงานพับ · หน้ากะดูด้วย 001 ขึ้นชื่อ 002 ·
  ป้ายเงินใหม่ · บิลซื้อกลับยังมีช่องชื่อลูกค้า
- [ ] **Step 5:** ล้างข้อมูลที่เตรียม (`npm run dev:reset-table a2m4vd` · ปิด/ลบกะทดลอง · บิลซื้อกลับ)
- [ ] **Step 6:** รายงาน `archive/report/2026-09-26-ui-cleanup-2.md` · อัปเดต `CLAUDE.md` §6-7 · `app/CLAUDE.md` หัวข้อข้อความบนจอ
  (ปุ่มการกระทำไม่อยู่แถวเดียวกับหมวด · ปุ่มใน `.ink-row` ต้องมีพื้นของตัวเอง) · รายงานผู้ใช้ + ถามเรื่อง commit/merge
