# app — กฎของหน้าจอ

โหลดเมื่อทำงานในโฟลเดอร์นี้ · กฎทั้งระบบอยู่ที่ `CLAUDE.md` ราก · วิธีวัดจอจริงอยู่ที่ `scripts/CLAUDE.md`

## design system "Modernist" (จอพนักงาน/ครัว/หลังร้าน)

- token + คลาส (`.btn` `.input` `.ink-grid` `.ink-row` `.panel` `.kicker` `.display` `.alert` `.modal` `.stepper` `.tag`)
  ผูกกับ **`.pos-skin` ไม่ใช่ `:root`** · แปะที่ layout ของ route group จุดเดียว · ครัวใช้ `class="pos-skin kds-skin"` (โหมดกลับสี)
  · หน้าลูกค้าไม่ใช้ design system นี้
- ที่มา: Claude Design project `Cafe POS system UI` (MCP `DesignSync`) · **ชื่อตัวแปรตรงกับไฟล์ design ต้นทางเป๊ะ** เพื่อก๊อป snippet มาวางได้
- radius 0 ทุกจุด (`.pos-skin *{border-radius:0}` — อยากได้มุมมนที่ไหนต้องลบกฎนี้ก่อน) · เส้นหมึก 2px เป็นตัวแบ่ง · accent `#ec3013` สีเดียว · สถานะสื่อด้วยความเข้ม ไม่ใช่หลายสี
- **⚠ specificity: `.pos-skin .xxx` (0-2-0) ชนะ utility คลาสเดียว (0-1-0)** — `<nav className="ink-row lg:hidden">` ไม่ถูกซ่อน
  แบบเงียบ ๆ (เกิดแล้วสามครั้ง รวม `<LocaleSwitcher>`) → **ซ่อน/แสดงตามขนาดจอที่ `<div>` ครอบเสมอ**
- `.ink-grid-sparse` เป็น opt-in สำหรับกริดแถวสุดท้ายไม่เต็ม **ห้ามแก้ `.ink-grid` เดิม** (`.btn-tile` มี `all: unset` ที่ล้าง box-shadow)
- **ห้ามลบ `position: relative` ที่ `.pos-skin`** — ไม่มีแล้ว `sr-only` (absolute) ทะลุ `overflow: hidden` ดันทั้งหน้าให้เลื่อนได้

## layout

- เชลล์ของจอพนักงานเป็น `h-dvh overflow-hidden` → **หน้าใหม่ต้องใส่ `min-h-0` + `overflow-auto` เอง** ไม่งั้นเนื้อหาถูกตัด
- **ของที่เพิ่มในโซน `flex-none` จะกินพื้นที่ของโซน `overflow-auto` ข้าง ๆ** (บั๊ก "รวมทั้งสิ้นหายจากจอ") → แผงเสริมไว้ในโซนที่เลื่อนได้
- ของในแถบที่สูงตายตัวต้อง `whitespace-nowrap`
- หน้าโต๊ะ `/pos/table/[tableId]` = เมนู + ตะกร้าจอเดียว **ห้ามแยกเมนูเป็นหน้าใหม่** · `cart-panel.tsx` เป็น element เดียวที่เปลี่ยนคลาส
  **ห้าม render สองชุดสลับกัน** (มี `<form>` หลายใบ `useActionState` จะเดินซ้อน) · จุดตัด: ตะกร้า `xl` · แถบข้าง `lg` · หน้าล็อกอินสองคอลัมน์ `xl`
- แพเนลขวาของหน้าโต๊ะ/หน้าคิดเงิน `xl:w-1/3 xl:min-w-[412px] xl:max-w-[560px]` (ต้องกว้างเท่ากัน)
- **จอที่หลายเส้นทางใช้ร่วมกัน ห้ามก๊อปเป็นชุดที่สอง:** `sale-point-screen.tsx` · `bill-screen.tsx` · `components/receipt-document.tsx` ·
  `components/shift-summary.tsx` · `components/item-options-form.tsx` (`skin` แยกแค่การจัดวาง กฎการเลือกเป็นโค้ดชุดเดียว)
- แถบข้าง POS มีเฉพาะโมดูลที่มีหน้าแล้ว (ไม่มีเลขโมดูล ไม่มีแถวรอ) · แถบล่างหลังร้านมีเจ็ดช่อง ใช้ป้าย `short` + `overflow-x-auto` — เพิ่มโมดูลต้องคิดใหม่
- แถบชื่อสาขาเหนือแป้น PIN ต้องเป็นแถวเดียว (สองบรรทัดดันหน้าล็อกอินให้เลื่อนที่ 1440x900)

## พฤติกรรม

- **`<LiveRefresh>` ของจอพนักงานต้องส่ง `?screen=pos|kds|admin`** ไม่งั้นได้ 401 แล้วจอไม่ refresh เองแบบเงียบ
  · ไล่จุดใช้งานด้วย `grep "<LiveRefresh"` ทั้ง `app/` (คอมโพเนนต์ที่ใช้ร่วมไม่ได้อยู่ใน `page.tsx`) · SSE ตอบ 401 ไม่ใช่ redirect
- Server Action ทุกตัวตรวจสิทธิ์เองก่อนเสมอ (ยิง POST ตรงได้) · กันกดซ้ำสองชั้น: ปุ่ม disable ด้วย `useFormStatus` + เงื่อนไขที่ server
- ช่อง PIN: `<input>` จริงวางทับแบบโปร่งใส **ห้าม `hidden`/`display:none`** (แป้นมือถือไม่ขึ้น) · cookie ชื่อคนล่าสุดเก็บแค่ชื่อ+ตำแหน่ง
- หลังรวมโต๊ะ หน้าเมนูลูกค้าต้องบอกว่าของเข้าบิลไหน ห้ามสลับชื่อโต๊ะเงียบ ๆ
- หน้าสรุปหลังจ่ายของซื้อกลับกลับไปแถบคิว (บิลปิดแล้ว = 404) · ปุ่มกลับของใบเสร็จใช้ `salePointBasePath()`
  (URL ตระกูลผิดก็เปิดได้ 200 จึงเป็นบั๊กที่เงียบสนิท)
- ใบเสร็จมีสองเส้นทางบาง ๆ (`/pos/receipt/…` · `/admin/receipts/…`) บนคอมโพเนนต์เดียว — **ตั้งใจไม่มีเส้นทางกลางที่รับ cookie จอไหนก็ได้**
  (จะกลายเป็น auth แบบที่สี่) · Server Action จึงมีคู่แฝดด้วยเหตุผลเดียวกัน

## ข้อความบนจอ (งาน UI ชิ้นที่ 1 · 2026-09-24)

- **ฟีเจอร์ที่ยังไม่ทำ = ซ่อน ไม่เขียนบอกบนจอ** — ไม่มีเลขบทของ e-book ไม่มี "chưa có…" · รายการของที่ยังไม่ทำอยู่ที่
  `docs/admin/spec-vs-current.md` และเอกสารวิทยานิพนธ์ · ยังห้ามคอลัมน์ที่เป็น 0 ตลอดกาล (ซ่อนทั้งคอลัมน์)
- ยกเว้นประกาศโหมดสาธิตของการรับเงิน (`bill.qrDemo*` · `receipt.demoNotice`) — กันคนเข้าใจว่าเงินสาธิตเป็นเงินจริง
- ข้อมูลภายใน (รหัสพนักงาน · `tableCode`) ไม่ขึ้นจอทำงาน — อยู่ในหน้าจัดการของหลังร้านเท่านั้น
- ป้ายสิทธิ์บนหัวหลังร้านขึ้นเฉพาะคนที่ทำได้ไม่ครบ
- **คำศัพท์:** สาขา = nhà hàng / restaurant (ถ้อยคำภาษี/ทะเบียนธุรกิจคง chi nhánh / branch) · บิลที่กำลังคิดเงิน = hóa đơn / bill ·
  ใบที่พิมพ์ = phiếu (thanh toán) / receipt (**อย่าเรียกใบเสร็จว่า hóa đơn** — ในเวียดนามชวนเข้าใจเป็นใบกำกับภาษี) ·
  เครื่อง = máy / device — ตรึงด้วย `smoke:i18n` หัวข้อ 6
- รหัส/PIN ทดลองบนหน้าล็อกอินใช้ `components/demo-login-hint.tsx` เท่านั้น แสดงเมื่อ `POS_DEMO_HINTS=1` (ใน `.env` ของเครื่อง dev)

## ภาษา / วันที่ / ฟอนต์

- `intlLocale()` ใช้ได้เฉพาะวันที่ที่ render บน server รูปแบบที่มีชื่อเดือน (dd/mm/yyyy ใช้ `"en-GB"`) · client component ห้ามใช้ `Intl`
  (hydration mismatch) · จอแคบกว่า `sm` สลับภาษาที่หน้าล็อกจอ
- ฟอนต์: Archivo ผ่าน `next/font` ขอ subset `["latin", "vietnamese"]` — **subset vietnamese แบก ₫ (U+20AB)** ถอดแล้วสัญลักษณ์เงินตกไปฟอนต์ระบบ
  · ฟอนต์ที่ไม่มีกลีฟของภาษานั้นห้ามใช้ `var(--font-xxx)` ของ next/font (fallback `local(Arial)` จะรับตัวอักษรไปแทน)
  และ `adjustFontFallback: false` ใช้ไม่ได้กับ Turbopack · **แตะฟอนต์ทุกครั้งต้องตรวจ `@font-face` ที่ emit จริง**

## พิมพ์

- `@media print` ใน `globals.css` ต้องปลด `height: auto` + `overflow: visible` ให้ `html, body, .pos-skin` (ไม่งั้นพิมพ์ได้แค่ความสูงจอ)
- **แปะ `data-print-hide` ที่ chrome ใน layout ของ route group ด้วย** ไม่ใช่แค่ในหน้า · `@page { size: 80mm auto }`
- นับการพิมพ์ใบเสร็จจากปุ่ม ไม่ใช่ `onafterprint` · ใบซ้ำขึ้น "สำเนา" · ใบสรุปกะไม่มีปุ่มพิมพ์ของตัวเอง (Ctrl+P) —
  **ห้ามก๊อป `receipt-print-button.tsx`** (ตัวนับจะชี้ผิดเอกสาร)
- `@page` ตั้งต้นเป็นม้วน 80mm ของใบเสร็จ — เอกสาร A4 (แผ่น QR โต๊ะ `/admin/settings/qr`) ใช้ **named page** `@page qr-sheet` +
  `page: qr-sheet` ห้ามแก้ `@page` ตัวตั้งต้น · ข้อความที่คนต้องพิมพ์ตาม (URL · รหัส) **ห้ามใช้ `.kicker`** (แปลงเป็นตัวพิมพ์ใหญ่ รหัสโต๊ะเป็นตัวเล็ก)
- QR ของโต๊ะชี้ `APP_ORIGIN` (ว่าง = โดเมนของ request) · สาธิตบนเครื่องตัวเองต้องตั้งเป็น IP ในวง LAN

## ก่อน deploy

- `next.config.ts` → `images.remotePatterns` ยังเปิดกว้าง ต้องแคบเหลือ host ของร้าน
- `app/page.tsx` คือหน้า dev index (เช็คการต่อ DB)
