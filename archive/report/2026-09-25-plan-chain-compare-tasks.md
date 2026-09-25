# รายงานเทียบข้ามสาขา — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native · ผู้ใช้เลือกแล้ว). Steps use checkbox (`- [ ]`).

**Goal:** เจ้าของเชนเปิด `/admin/chain/compare` เลือกช่วงวัน แล้วเห็นยอด/บิล/บิลเฉลี่ย/ชิ้น/สัดส่วน ของทุกร้าน (แยกกลุ่มสกุลเงิน) +
เมนูขายดีต่อร้าน + ตารางเมนู × ร้าน

**Architecture:** `lib/server/chain-compare.ts` เรียก `getSalesReport()` ตัวเดิมต่อร้าน แล้วจัดกลุ่มตามสกุล · หน้าใหม่ใต้ `app/(admin)/admin/chain/compare/`
· `RangePicker` รับ `basePath` + `exportHref` optional

**Tech Stack:** Next.js 16.2 · Prisma 7 · smoke `tsx --conditions=react-server`

**Spec:** `archive/report/2026-09-25-plan-chain-compare-design.md`

## Global Constraints

- สิทธิ์ `canManageChain()` ที่ `lib/rbac.ts` เท่านั้น · ไม่ผ่าน = `{ ok: false, errorKey: "error.cannot_manage_chain" }` · หน้า redirect `/admin`
- ตัวเลขต่อร้านมาจาก `getSalesReport(branch.id, range, branch.timezone)` เท่านั้น — ไม่มี query ยอดใหม่
- ร้าน = `tenantId = actor.tenantId` + `isActive` · เรียง `code` · ร้านยอด 0 ยังอยู่
- **ห้ามบวกเงินข้ามสกุล** · `shareBp = groupRevenue > 0 ? Math.floor(revenue * 10000 / groupRevenue) : 0` (จำนวนเต็ม)
- `COMPARE_TOP_ITEMS = 3` · `COMPARE_ITEM_ROWS = 10` · items เรียง total มากไปน้อย แล้ว `menuItemId` · ชื่อจากร้านที่ขายตัวนั้นมากที่สุด
- เงิน `formatMoney(amount, group.currency)` · ไม่ `Intl.NumberFormat` · `lib/server/*` ไม่แปลภาษา · คอมเมนต์ภาษาไทย
- คีย์ i18n ตามตาราง spec §5 · ไม่ commit ระหว่าง task · สาขา `feat/chain-compare`

## Review Focus

1. **ร้านที่ไม่มีบิลเลยในช่วง** ต้องยังอยู่ในตารางด้วย 0 และหน้าไม่ขึ้น NaN/หารศูนย์ → Task 1 เคส 5-6 + Task 3 จอว่าง
2. **ตารางกว้างบนมือถือ** — หน้าไม่เลื่อนแนวนอน · ตารางเมนู × ร้านเลื่อนในกล่อง → Task 3 วัด 390
3. **ผู้จัดการยิง URL ตรง** → redirect `/admin` ไม่ใช่ 500/ข้อมูลรั่ว → Task 1 เคส 1 + Task 3 curl
4. **ช่วงวันผิดรูป/ยาวเกิน 92 วัน** → ข้อความ error เดิมของหน้ารายงาน ไม่ใช่ 500 → Task 3 curl `?from=2026-01-01&to=2026-09-01`
5. **timezone ต่างกันระหว่างร้าน** → วันตามเวลาร้าน → Task 1 เคส 8

---

### Task 1: ชั้นข้อมูล + smoke (test first)

**Files:** Create `lib/server/chain-compare.ts` · Create `scripts/smoke-chain-compare.ts` · Modify `package.json` (`smoke:chain-compare` ต่อจาก `smoke:menu-suggestions`)

**Produces:** `getChainComparison(actor: CurrentStaff, range: ReportRange)` → `ChainComparison` ตาม spec §4 · `COMPARE_TOP_ITEMS` · `COMPARE_ITEM_ROWS`

- [ ] smoke (เคส 1-8 ของ spec §7): เชนชั่วคราว `smk-cmp-other` (ร้าน `SMK-CMP-X`) · ในเชน `sen-vang` ร้าน `SMK-CMP-VN` (VND · `Asia/Ho_Chi_Minh`) ·
  `SMK-CMP-TH` (THB · `Asia/Tokyo`) · `SMK-CMP-OFF` (`isActive: false`) · helper `paidBill(branch, paidAt, lines[[menuItemId, qty]], grandTotal)`
  สร้าง จุดขาย → รอบ CLOSED → ออร์เดอร์ PAID + รายการ SERVED → Payment (CASH) · actor เจ้าของ = `seed-staff-owner` + `include: { branch: true }` ·
  ผู้จัดการ = `seed-q7-manager` · ช่วง = วันที่ D ของข้อมูล (ไม่ใช่ "วันนี้" — ตรึงวันเองเพื่อไม่ชนข้อมูลจริง: D = `2026-01-15`)
  · ล้าง: Payment/Order/รอบ/จุดขาย ของร้านทดสอบ → ร้าน → เชนทดสอบ ทั้งก่อนและหลัง
- [ ] RED: `npm run smoke:chain-compare` → `Cannot find module '@/lib/server/chain-compare'`
- [ ] เขียน `chain-compare.ts`:

```ts
export async function getChainComparison(actor: CurrentStaff, range: ReportRange) {
  if (!canManageChain(actor.role)) return { ok: false as const, errorKey: "error.cannot_manage_chain" as const };
  const branches = await prisma.branch.findMany({
    where: { tenantId: actor.tenantId, isActive: true }, orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, currency: true, timezone: true },
  });
  const reports = await Promise.all(branches.map(async (branch) => ({ branch, report: await getSalesReport(branch.id, range, branch.timezone) })));
  // กลุ่มตามสกุล (เรียงรหัสสกุล) · ยอดรวมต่อกลุ่ม · shareBp จำนวนเต็ม · topItems = byItem.slice(0, 3)
  // items: รวม byItem.quantity ข้ามร้านตาม menuItemId · ชื่อ = ของร้านที่ quantity สูงสุด · ตัด 10
}
```

- [ ] GREEN: smoke FAIL 0 · `tsc` ผ่าน

### Task 2: หน้าจอ + i18n + RangePicker

**Files:** Modify `app/(admin)/admin/reports/_components/range-picker.tsx` (prop `basePath = "/admin/reports"` · `exportHref?`) ·
Create `app/(admin)/admin/chain/compare/page.tsx` · Modify `app/(admin)/admin/chain/page.tsx` (ปุ่ม + แก้คอมเมนต์ "ไม่มีรายงานช่วงวันที่ข้ามสาขา") ·
Modify `lib/i18n/vi.ts` · `en.ts`

- [ ] RangePicker: ทุก `href`/`action` ใช้ `basePath` · ปุ่มส่งออกแสดงเมื่อมี `exportHref` · หน้ารายงานเดิมไม่เปลี่ยนพฤติกรรม
- [ ] หน้า compare ตาม spec §5 (หัว · picker · ตารางกลุ่มสกุล (`lg` ขึ้นเป็นตาราง / ต่ำกว่าเป็นการ์ด) · top 3 ต่อร้าน · เมนู × ร้าน ใน `overflow-x-auto`) ·
  % จาก bp: `${Math.floor(bp / 100)}.${Math.floor((bp % 100) / 10)}%` · แถบกว้าง `${bp / 100}%` · ช่วงผิด = `alert` ด้วย `resolved.errorKey` เดิม
- [ ] i18n ตาราง spec §5 (ใช้คีย์เดิมที่ความหมายตรงก่อน) · `smoke:i18n` FAIL 0 · `tsc` · `eslint`

### Task 3: ตรวจ · วัดจอ · เอกสาร

- [ ] `build` · smoke **23 ชุด** FAIL 0
- [ ] เตรียมข้อมูลจอ: สคริปต์ชั่วคราวเขียนบิลจ่ายแล้ว 7 วันล่าสุดใน HQ และ Q7 (ต่างเมนู ต่างยอด) · ลบทิ้งหลังวัด
- [ ] `start -p 3002` · `audit:screens` vi + en: `/admin/chain/compare?preset=last7` + `/admin/chain` (เจ้าของ 001) · ภาพหน้าจอ 1440 + 390
- [ ] curl: ผู้จัดการ Q7 (`101`) → `/admin/chain/compare` redirect `/admin` · ช่วงเกิน 92 วัน → 200 + ข้อความ error
- [ ] เอกสาร: `lib/server/CLAUDE.md` (รายงาน) · เล่มบทที่ 2 §2.5.8 (รายงาน: เทียบข้ามร้าน) · รายงาน `2026-09-25-chain-compare.md` · `CLAUDE.md` §6-7
