# รายงานเทียบข้ามสาขา (spec · ขั้นที่ 5b ของ feedback อาจารย์)

> **สถานะ:** ทำแล้ว 2026-09-25 — รายงาน `2026-09-25-chain-compare.md`
> **วันที่:** 2026-09-25
> **ที่มา:** อาจารย์รอบสอง 2026-09-22 (`2026-09-22-advisor-feedback-fnb-scope.md` §2: "เทียบยอด/จำนวนบิล/เมนูขายดีระหว่างสาขา")
> · design อนุมัติในแชต 2026-09-25 · สาขา git `feat/chain-compare`
>
> ⚠ **กลับการตัดสินใจเดิม:** คอมเมนต์ใน `app/(admin)/admin/chain/page.tsx` เขียนว่า "ไม่มีรายงานช่วงวันที่ข้ามสาขา" (spec เชน §6)
> — ตัดสินก่อน feedback รอบสอง · ขั้นนี้แก้คอมเมนต์นั้นด้วย

## 1. เป้าหมาย

เจ้าของเชนเลือกช่วงวันแล้วเห็นในหน้าเดียว: ยอดขาย · จำนวนบิล · บิลเฉลี่ย · ชิ้นที่ขาย · สัดส่วนยอด ของ **ทุกร้าน** เทียบกัน
+ เมนูขายดีของแต่ละร้าน + เมนูไหนขายดีที่ร้านไหน

**ความสำเร็จ:** `smoke:chain-compare` ครบเคสหัวข้อ 7 · smoke เดิม 22 ชุดผ่าน · ตัวเลขทุกแถว **เท่ากับหน้ารายงานของร้านนั้น**
ในช่วงเดียวกัน · วัดจอสองภาษาผ่าน + ภาพหน้าจอเปิดดูจริง

## 2. สิทธิ์และเส้นทาง

- `/admin/chain/compare` · เข้าได้เฉพาะ `canManageChain()` (เจ้าของเชน) · ตำแหน่งอื่น redirect `/admin` (ท่าเดียวกับหน้าเชน) ·
  ไม่ล็อกอิน → `/admin/login`
- ปุ่ม **"So sánh nhà hàng" / "Compare restaurants"** บนหัวหน้าเชน (`.btn btn-secondary` ข้างปุ่มเพิ่มร้าน)
- `lib/server/chain-compare.ts` ตรวจสิทธิ์ซ้ำเอง (ซ่อนปุ่ม ≠ กันสิทธิ์) · ไม่ผ่าน = `{ ok: false, errorKey: "error.cannot_manage_chain" }`

## 3. ช่วงวัน

- ใช้ `resolveReportRange()` ตัวเดิม (preset `today` `yesterday` `last7` `month` + from/to · เพดาน `MAX_REPORT_DAYS` = 92) ·
  `todayYmd` คิดตาม timezone ของ **สาขาที่ session ทำงานอยู่**
- สตริงวัน `fromDay..toDay` ถูกตีความตาม **timezone ของแต่ละร้านเอง** (ส่งเข้า `getSalesReport(branch.id, range, branch.timezone)`)
  — กติกาเดียวกับหน้าเชนที่ "วันนี้" ของแต่ละร้านคิดตามเวลาร้าน · หน้าจอเขียนบอกบรรทัดเดียวใต้หัว
- **`RangePicker` รับ `basePath`** (ค่าตั้งต้น `/admin/reports`) + `exportHref` เป็น optional (ไม่ส่ง = ไม่มีปุ่มส่งออก) — ห้ามก๊อปเป็นตัวที่สอง

## 4. ข้อมูล — `lib/server/chain-compare.ts`

```ts
getChainComparison(actor: CurrentStaff, range: ReportRange): Promise<
  | { ok: false; errorKey: MessageKey }
  | { ok: true; data: {
      groups: Array<{                       // หนึ่งกลุ่มต่อสกุลเงิน เรียงตามรหัสสกุล
        currency: Currency;
        revenue: number; billCount: number; // ยอดรวมของกลุ่ม
        rows: Array<{ branchId; code; name; timezone; revenue; billCount; averageBill; itemsSold;
                      shareBp: number;       // สัดส่วนยอดในกลุ่ม หน่วย basis points (จำนวนเต็ม) · กลุ่มยอด 0 = 0
                      topItems: Array<{ menuItemId; name; quantity }> }>;  // สูงสุด 3
      }>;
      items: Array<{ menuItemId; name; total: number; byBranch: Record<branchId, number> }>; // สูงสุด 10
    } }>
```

- ร้าน = `Branch` ที่ `tenantId = actor.tenantId` และ `isActive` · เรียงตาม `code` ภายในกลุ่ม
- ตัวเลขต่อร้าน **มาจาก `getSalesReport()` ตัวเดิม** (ยอดจาก `Payment` · ชิ้นจากบิลที่จ่ายแล้วในช่วง) — ห้ามเขียน query ยอดใหม่ ·
  query ต่อร้าน N รอบ ยอมรับได้สำหรับเชนหลักสิบร้าน (เหตุผลเดียวกับ `getChainOverview`)
- ร้านที่ไม่มียอดในช่วง **ยังอยู่ในตาราง** ด้วยค่า 0 (ต้องเห็นว่า "ไม่มี" ไม่ใช่ "หาไม่เจอ")
- `shareBp = floor(revenue × 10000 / groupRevenue)` — จำนวนเต็ม ไม่ใช้ float (กฎเงิน) · แสดงเป็น % ที่หน้าจอด้วยการจัดรูปจำนวนเต็ม
- **ห้ามบวกเงินข้ามสกุล** — ยอดรวมมีแค่ระดับกลุ่ม
- `items`: รวม `byItem.quantity` ของทุกร้านตาม `menuItemId` · เรียง `total` มากไปน้อย แล้ว `menuItemId` · ตัด 10 · ชื่อ = ชื่อจาก
  ร้านที่ขายตัวนั้นมากที่สุด (ชื่อ snapshot) · ชิ้นเทียบข้ามสกุลได้เพราะไม่ใช่เงิน
- ไม่แปลภาษา · ไม่คืนประโยค

## 5. หน้าจอ `/admin/chain/compare`

design system Modernist เดิม (`.panel` `.kicker` `.display` `.btn`) · เชลล์ `min-h-0 flex-1 overflow-auto` · เรียงลงมา:

1. หัว: ชื่อหน้า + ช่วงวัน · `RangePicker basePath="/admin/chain/compare"` (ไม่มีปุ่มส่งออก) · บรรทัด `kicker`: จ่ายแล้วเท่านั้น +
   วันตามเวลาของแต่ละร้าน
2. **ตารางเทียบ** ต่อกลุ่มสกุลเงิน: หัวกลุ่ม (สกุล · ยอดรวม · บิลรวม) · แถวละร้าน: ชื่อร้าน · ยอด · บิล · บิลเฉลี่ย · ชิ้น ·
   สัดส่วน (แถบ `div` กว้างเป็น % + ตัวเลข) · จอแคบ (< `lg`) เป็นการ์ดซ้อนแทนตาราง (ไม่มีเลื่อนแนวนอนทั้งหน้า)
3. **เมนูขายดีต่อร้าน**: การ์ดละร้าน 3 บรรทัด (ชื่อ · ชิ้น) · ไม่มีขาย = บรรทัด "Chưa bán món nào" / "Nothing sold"
4. **เมนู × ร้าน**: ตารางสูงสุด 10 แถว คอลัมน์ละร้าน (จำนวนชิ้น · 0 แสดงเป็น "—") · ห่อด้วยกล่อง `overflow-x-auto` ของตัวเอง
   (เชนหลายร้าน = กว้าง) · ไม่มีข้อมูลเลย = ซ่อนส่วนนี้
- ทั้งช่วงไม่มีบิลเลยทุกร้าน: ส่วน 2 ยังแสดง (ทุกแถว 0) · ส่วน 3-4 แทนด้วยบรรทัดเดียว `admin.reports.empty`
- เงินใช้ `formatMoney(amount, group.currency)` · ไม่ `Intl.NumberFormat`
- ไม่ live refresh (เหตุผลเดียวกับหน้าเชน)

### คีย์ i18n ใหม่ (vi ต้นฉบับ · en)

| คีย์ | vi | en |
|---|---|---|
| `admin.chain.compareLink` | So sánh nhà hàng | Compare restaurants |
| `admin.compare.title` | So sánh nhà hàng | Compare restaurants |
| `admin.compare.localDays` | Ngày tính theo giờ của từng nhà hàng · chỉ tính hóa đơn đã thanh toán | Days follow each restaurant's local time · paid bills only |
| `admin.compare.groupTotal` | Tổng ({currency}) | Total ({currency}) |
| `admin.compare.col.restaurant` · `.revenue` · `.bills` · `.avgBill` · `.items` · `.share` | Nhà hàng · Doanh thu · Hóa đơn · TB/hóa đơn · Món đã bán · Tỷ trọng | Restaurant · Sales · Bills · Avg/bill · Items sold · Share |
| `admin.compare.topItems` | Món bán chạy từng nhà hàng | Top items per restaurant |
| `admin.compare.nothingSold` | Chưa bán món nào | Nothing sold |
| `admin.compare.itemMatrix` | Món bán chạy theo nhà hàng | Top items by restaurant |
| `admin.compare.col.item` · `.total` | Món · Tổng | Item · Total |

(คีย์ที่มีอยู่แล้วและความหมายตรงกัน เช่นป้ายคอลัมน์ของหน้ารายงาน ให้ใช้ของเดิมแทน — ตรวจตอนลงมือ)

## 6. ไม่อยู่ในขั้นนี้

- CSV ของหน้านี้ (หน้ารายงานรายร้านมีแล้ว) · กราฟอื่นนอกจากแถบสัดส่วน · เทียบรายวัน/รายชั่วโมงข้ามร้าน · ผู้จัดการร้านดูเทียบ
- แปลงสกุลเงินเพื่อรวมยอด (ต้องมีอัตราแลกเปลี่ยน — ไม่ทำ)

## 7. การตรวจ — `smoke:chain-compare` (ใหม่)

สร้างร้านทดสอบชั่วคราวในเชน `sen-vang`: `SMK-CMP-VN` (VND · `Asia/Ho_Chi_Minh`) · `SMK-CMP-TH` (THB · **`Asia/Tokyo`** +09 — ต่างจาก +07 ของ VN/TH จริง เพื่อให้เคส 8 พิสูจน์ได้ · ข้อมูลทดสอบ ไม่ใช่ร้านจริง) ·
`SMK-CMP-OFF` (`isActive = false`) + เชนอื่นชั่วคราว `smk-cmp-other` มีร้านหนึ่ง · แทรก `Payment` + ออร์เดอร์ที่จ่ายแล้วตรงด้วย Prisma ·
ล้างทิ้งก่อน/หลัง · ร้านจริง (HQ/Q7) มีข้อมูลอื่น → เทียบกับ `getSalesReport` ไม่ใช่ค่าสัมบูรณ์:

1. สิทธิ์: ผู้จัดการ (ไม่ใช่ OWNER) → `ok: false` · `error.cannot_manage_chain`
2. ทุกแถว = `getSalesReport(branch.id, range, branch.timezone)` ของร้านนั้น (revenue · billCount · averageBill · itemsSold)
3. ร้านที่ปิดใช้งาน และร้านของเชนอื่น ไม่อยู่ในผล
4. สกุลเงินไม่ปน: ร้าน THB อยู่กลุ่ม THB · ยอดรวมกลุ่ม VND = ผลรวมแถว VND เท่านั้น
5. `shareBp` เป็นจำนวนเต็ม · ผลรวมในกลุ่ม ≤ 10000 และ ≥ 10000 − จำนวนแถว · กลุ่มยอด 0 → ทุกแถว 0 (ไม่หารศูนย์)
6. ร้านที่ไม่มียอดในช่วงยังอยู่ ด้วยค่า 0
7. `topItems` ≤ 3 เรียงชิ้นมากไปน้อย · `items` ≤ 10 · `total` = ผลรวม `byBranch` · เมนูที่ขายสองร้านรวมกันถูก
8. timezone ต่อร้าน: บิลของ `SMK-CMP-TH` จ่ายเวลา `D 00:30` ตามเวลาโตเกียว (= `D−1 22:30` เวลาเวียดนาม) ·
   ช่วง `D..D` → นับในร้าน TH · ช่วง `D−1..D−1` → ไม่นับ (เคสพิสูจน์ก่อนว่า instant ที่สร้างเป็น D ในโตเกียวและ D−1 ในโฮจิมินห์)

**ชุดเดิม:** 22 ชุดผ่าน · `smoke:i18n` ผ่าน · วัดจอ vi + en (`/admin/chain/compare?preset=last7` ด้วยข้อมูลที่เตรียม +
`/admin/chain` ยังผ่าน) + ภาพหน้าจอ 1440 และ 390 · curl: ผู้จัดการ (`101` Q7) เปิดหน้า → redirect `/admin`

## 8. ความเสี่ยง

- ตารางกว้างล้นจอแคบ → การ์ดซ้อนต่ำกว่า `lg` · ตารางเมนู × ร้านเลื่อนในกล่องของตัวเอง · วัดที่ 390
- ตัวเลขไม่ตรงหน้ารายงานรายร้าน → กันด้วยการเรียก `getSalesReport` ตัวเดียวกัน + smoke เคส 2
- เคส timezone เขียนผิดแล้วกล่าวหาโค้ด (เคยเกิด) → เคสพิสูจน์เวลาก่อน (กฎ `scripts/CLAUDE.md`)
