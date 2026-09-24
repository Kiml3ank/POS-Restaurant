# ลดความรกของ UI — ชิ้นที่ 1: ลบข้อความ dev/วิทยานิพนธ์ + คำศัพท์เดียวทั้งระบบ (spec)

> **สถานะ:** spec รอผู้ใช้ตรวจ ยังไม่มีโค้ด
> **วันที่:** 2026-09-24
> **ที่มา:** `2026-09-22-handoff.md` §3 (ผู้ใช้เลือกทางเลือก A — ทำความสะอาดทีละจอ) · design ผู้ใช้อนุมัติในแชต 2026-09-24
> · สาขา git ที่จะใช้: `feat/ui-cleanup-1`

## 1. เป้าหมายและขอบเขต

เป้า: ไม่มีข้อความที่เขียนถึง **นักพัฒนา/วิทยานิพนธ์/ฟีเจอร์ที่ยังไม่ทำ** เหลือบนจอที่พนักงานหรือลูกค้าเห็น ·
หนึ่งความหมายใช้คำเดียวทั้งระบบ (vi และ en)

**อยู่ในชิ้นนี้:** ลบ/ซ่อนตามหัวข้อ 2 · ปรับคำตามหัวข้อ 3 · แก้กฎใน `app/CLAUDE.md` (หัวข้อ 4)

**ไม่อยู่ในชิ้นนี้:**
- ไม่แตะตรรกะธุรกิจ · ไม่แตะ schema · ไม่แตะ `lib/server/*` (แก้เฉพาะ `app/` · `lib/i18n/` · `.env.example` · `app/CLAUDE.md`)
- ข้อความอธิบายตัวเล็ก (kicker) รายช่อง/รายจอ · "Có tùy chọn" · "Chờ bếp · Bếp nóng" · แถบแท็บหน้าโต๊ะ ·
  แผงส่วนลดพนักงาน → ชิ้นที่ 2-4 (ทำพร้อมจอของมัน)
- **"bếp → khu chế biến"** → ขั้นที่ 3 ของ feedback อาจารย์ (ทำพร้อมคลายรอบขายออกจากโต๊ะ ไม่ต้องแก้สองรอบ)
- `admin.settings.note` ("không hồi tố") → ชิ้นที่ 3 (หน้าตั้งค่า)

## 2. สิ่งที่ลบ/ซ่อน

| # | บนจอ | ที่มา | ทำอย่างไร |
|---|---|---|---|
| 1 | เลข 01-06 บนแถบข้าง POS | `app/(pos)/pos/_components/pos-sidebar.tsx` ฟิลด์ `num` | ลบฟิลด์ `num` และตัวที่ render · `key` เปลี่ยนเป็น `label` |
| 2 | โมดูลที่กดไม่ได้ในแถบข้าง POS (Kho · Tính tiền) | `MODULES` ที่มี `todo`/`hint` | ลบรายการทั้งสองออกจาก `MODULES` + ฟิลด์ `todo`/`hint` ของ type (กรองทิ้งอยู่แล้ว เหลือแต่โค้ดตาย) · ลบคีย์ `pos.module.todo` `pos.module.inventory` `pos.module.checkout` `pos.module.checkoutHint` ถ้าไม่มีที่อื่นใช้ |
| 3 | "Kho (chương 14) · Báo cáo (chương 15)" | `admin.nav.notBuiltList` ใน `admin-nav.tsx` | ลบ (ล้าสมัยด้วย) |
| 4 | "Chưa có trên trang này: lợi nhuận gộp…" | `admin.dash.notYet` ใน `admin/page.tsx` | ลบ |
| 5 | "Chưa có giá vốn, lợi nhuận và tồn kho…" | `admin.reports.notYet` ใน `admin/reports/page.tsx` | ลบ (คอลัมน์กำไรไม่มีอยู่แล้ว ไม่ต้องทำอะไรเพิ่ม) |
| 6 | ท้ายผังโต๊ะ "…chưa có chức năng tách hóa đơn" | `pos.map.footer` ใน `pos/page.tsx` | ลบ |
| 7 | "Hệ thống chưa có chức năng hoàn tiền…" | `shift.noRefunds` | คีย์ไม่มีโค้ดใช้แล้ว → ลบคีย์ |
| 8 | "Mã 001" บนหัวจอ POS | `pos.header.code` ใน `app/(pos)/layout.tsx` | ลบ (ชื่อ + ตำแหน่งพอ) |
| 9 | "QR A2M4VD" ต่อท้ายหัวหน้าโต๊ะ | `pos.subtitle.qr` ใน `pos/table/[tableId]/page.tsx` | ลบ (รหัสยังดูได้ที่ `/admin/settings`) |
| 10 | "Toàn quyền chỉnh sửa" บนหัวหลังร้าน | `admin.access.full` ใน `app/(admin)/layout.tsx` | ลบคีย์ · แสดง `admin.access.soldOut` **เฉพาะ** ตำแหน่งที่ `canEditMenu()` เป็น false |
| 11 | PIN/รหัสทดลองบนหน้าล็อกอิน 3 จอ | `login.devHint` `login.devDevice` + แถวรหัสฮาร์ดโค้ด ใน `pos/login` `kds/login` `admin/login` | แสดงเฉพาะเมื่อ env `POS_DEMO_HINTS=1` (หัวข้อ 2.1) |
| 12 | "Chương N" + บรรทัด tech stack บนหน้า `/` | `dev.chapters` + ข้อความฮาร์ดโค้ด ใน `app/page.tsx` | ลบบรรทัดทั้งสอง · ลบฟิลด์ `chapters` ของ `SCREENS` |

คีย์ที่ลบต้องลบทั้ง `vi.ts` และ `en.ts` (`en.ts` เป็น `Record<MessageKey, string>` — ลืมลบฝั่งใดฝั่งหนึ่ง build พัง ช่วยจับให้)

### 2.1 คำใบ้ล็อกอินทดลอง

- อ่าน `process.env.POS_DEMO_HINTS === "1"` ใน server component ของหน้าล็อกอิน (ไม่ใช่ `NEXT_PUBLIC_*` — ไม่ต้องไปถึง browser)
- ดึงแถวคำใบ้ที่ซ้ำกันสามหน้าออกมาเป็น component เดียว `components/demo-login-hint.tsx` (ตามที่ของเดิมอย่าง `staff-login-panel.tsx` อยู่) ที่คืน `null` เมื่อปิด
  (หน้า admin/kds อาจแสดงคนละชุดรหัส — รับรายการผ่าน prop ตามของเดิมแต่ละหน้า)
- ใส่ `POS_DEMO_HINTS=1` ใน `.env` ของเครื่อง dev และใน `.env.example` พร้อมคอมเมนต์ · ค่าเริ่มต้น (ไม่ตั้ง) = ปิด
- เหตุผลที่ไม่ใช้ `NODE_ENV`: วันสอบจะเปิดด้วย build จริง แต่ยังต้องการคำใบ้ให้กรรมการ · deploy จริงแค่ไม่ตั้งตัวแปร

### 2.2 ที่ต้องเก็บไว้ (ไม่ใช่ความรก)

`bill.qrDemoTag` · `bill.qrDemoHint` · `bill.qrDemoNotice` · `receipt.demoNotice` — กันคนเข้าใจว่าเงินสาธิตเป็นเงินจริง ·
คำเตือน "ยังมีของที่ยังไม่เสิร์ฟ" บนหน้าคิดเงิน

## 3. คำศัพท์ — หนึ่งความหมายหนึ่งคำ

| ความหมาย | vi | en | ข้อยกเว้น |
|---|---|---|---|
| สาขา (`Branch`) | **nhà hàng** | **restaurant** | ถ้อยคำทางภาษี/กฎหมายคง "chi nhánh"/"branch": `error.tax_id_invalid.*` · `admin.settings.branchName` · `error.business_names_required` (ชื่อบนใบเสร็จตามทะเบียนธุรกิจ) |
| บิลที่กำลังคิดเงิน (รอบขาย) | **hóa đơn** | **bill** | — |
| ใบที่พิมพ์ให้ลูกค้า (`Receipt`) | **phiếu (thanh toán)** | **receipt** | `receipt.kind.TAX_ABB` คงชื่อทางการ |
| ใบสรุปกะ | phiếu tổng kết ca (คงเดิม) | shift summary | — |
| เครื่อง (`Device` / session ที่ล็อกอิน) | **máy** | **device** | — |

**⚠ แก้จาก design ในแชต:** ในแชตเขียนว่า "ใบเสร็จ = hóa đơn · phiếu ใช้กับตั๋วครัวเท่านั้น" — ผิด
ตอนเก็บรายการคีย์พบว่า `vi.ts` ตั้งใจเรียกใบที่พิมพ์ว่า "Phiếu thanh toán" (ราว 25 คีย์) เพราะในเวียดนาม "hóa đơn"
ชวนให้เข้าใจเป็นใบกำกับภาษีตามกฎหมาย ซึ่งระบบไม่ได้ออก (e-Tax ตัดออก) · ที่ผิดจริงคือ **คีย์ส่วนน้อยที่เรียกใบเสร็จว่า hóa đơn**
จึงกลับทิศ: แก้ส่วนน้อยให้เป็น phiếu

### 3.1 คีย์ที่ต้องแก้ (vi — en ถูกอยู่แล้วยกเว้นเรื่องสาขา)

ใบเสร็จที่เรียกผิดว่า hóa đơn → phiếu:
`error.cannot_print_receipt` · `error.cannot_browse_receipts` · `error.receipt_not_found` · `msg.business_saved` ·
`audit.action.receipt_print` · `admin.settings.timezone` ("số hóa đơn" → "số phiếu")

สาขา "chi nhánh" → "nhà hàng" (ทุกคีย์ใน `vi.ts` ที่มีคำนี้ ยกเว้นในตารางข้อยกเว้น) — ราว 30 คีย์ เช่น
`error.*_not_found*` "trong chi nhánh của bạn" · `pos.map.noTables` · `pos.menu.none` · `admin.shifts.empty` ·
`error.currency_locked.*` · `admin.settings.currencyLocked` · `admin.settings.deniedDetail` · `admin.receipts.deniedDetail`
ฝั่ง en: "branch" → "restaurant" ในคีย์ชุดเดียวกัน

เครื่อง "thiết bị" → "máy" (17 คีย์): `msg.saved_revoked.*` · `msg.pin_reset_revoked.*` · `msg.revoked.*` ·
`msg.no_active_sessions` · `audit.action.staff_session_revoke` · `admin.nav.staffHint` · `admin.dash.devices.*` ·
`admin.staff.devices.*` · `admin.staff.pinHint` · `admin.staff.devicesTitle` · `admin.staff.activeHint` · `admin.staff.revokeAll`

**หมายเหตุ AuditLog:** `audit.action.*` เป็นป้ายที่แปลตอนแสดง ไม่ได้เก็บในฐาน — แก้คำได้โดยไม่แตะข้อมูลเดิม

### 3.2 วิธีตรวจว่าครบ

หลังแก้: `grep -n "chi nhánh" lib/i18n/vi.ts` เหลือเฉพาะคีย์ในตารางข้อยกเว้น · `grep -n "thiết bị"` = 0 ·
`grep -nE "hóa đơn" lib/i18n/vi.ts` ไม่มีคีย์ที่ขึ้นต้นด้วย `receipt.`/`error.*receipt*`/`audit.action.receipt*` ·
`grep -rn "chương\|chapter" lib/i18n` = 0

## 4. กฎที่เปลี่ยนใน `app/CLAUDE.md`

เพิ่ม/แทนที่ข้อที่ว่าด้วยฟีเจอร์ที่ยังไม่ทำ:
- **ฟีเจอร์ที่ยังไม่ทำ = ซ่อน และไม่เขียนบอกบนจอ** (ไม่มีเลขบท ไม่มี "chưa có…") · รายการของที่ยังไม่ทำอยู่ที่
  `docs/admin/spec-vs-current.md` และเอกสารวิทยานิพนธ์ · ยังห้ามแสดงคอลัมน์ที่เป็น 0 ตลอดกาล (ซ่อนทั้งคอลัมน์)
- ยกเว้นประกาศโหมดสาธิตของการรับเงิน (หัวข้อ 2.2)
- ข้อมูลภายใน (รหัสพนักงาน · `tableCode`) ไม่ขึ้นบนจอทำงาน — อยู่ในหน้าจัดการของหลังร้านเท่านั้น
- ตารางคำศัพท์หัวข้อ 3 (ย่อ)

## 5. การตรวจ

- `npx tsc --noEmit` · `npx eslint` · `npm run build` · smoke ทั้ง 19 ชุด (ไม่มีชุดไหนอ้างคีย์ที่ลบ — ตรวจแล้วด้วย grep)
- grep ในหัวข้อ 3.2
- วัดจอสองภาษากับ build จริง (`scripts/CLAUDE.md`) + **เปิดภาพหน้าจอดูจริง**: ผังโต๊ะ · หน้าโต๊ะ · แถบข้าง POS ·
  หัวหลังร้าน (เจ้าของ + ตำแหน่งที่แก้เมนูไม่ได้) · สรุปวันนี้ · รายงาน · ล็อกอินสามจอ ทั้งเปิดและปิด `POS_DEMO_HINTS`
- `curl` หน้าล็อกอิน POS กับ build ที่ไม่ตั้ง `POS_DEMO_HINTS` → HTML ต้องไม่มี `1234`

## 6. ความเสี่ยง

- แถบข้าง POS ใช้ `module.num` เป็น `key` สองที่ — เปลี่ยนเป็น `label` (ไม่ซ้ำกัน)
- ลบแถวคำใบ้ออกจากหน้าล็อกอินแล้ว layout ฝั่งซ้ายอาจเหลือช่องว่างล่าง (`justify-between`) — ต้องดูภาพ 1440x900 และ 390x844
- คำว่า "nhà hàng" บนหน้าเชนของเจ้าของ (รายชื่อสาขา) ต้องอ่านเป็น "ร้านในเชน" ได้ — เดิมใช้ "nhà hàng" อยู่แล้ว ไม่เปลี่ยนความหมาย
