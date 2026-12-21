# app — กฎของหน้าจอ

โหลดเมื่อทำงานในโฟลเดอร์นี้ · กฎทั้งระบบอยู่ที่ `CLAUDE.md` ราก · วิธีวัดจอจริงอยู่ที่ `scripts/CLAUDE.md`

## design system "Organic / monochrome" (2026-09-26 · แทน "Modernist")

- token + คลาส (`.btn` `.input` `.ink-grid` `.ink-row` `.panel` `.kicker` `.display` `.alert` `.modal` `.stepper` `.tag`)
  ผูกกับ **`.pos-skin` ไม่ใช่ `:root`** · แปะที่ layout ของ route group จุดเดียว · ครัวใช้ `class="pos-skin kds-skin"` (โหมดกลับสี)
  · หน้าลูกค้ายังไม่ใช้ design system นี้ (ขั้น B ของ `archive/report/2026-09-26-plan-organic-style.md`)
- ค่า: พื้นจอ `--color-page` #F1F0EE · **`--color-bg` = พื้นของ "สิ่งของ"** (การ์ด แพเนล ช่องกรอก) #FAFAF9 · ตัวอักษร #2B2B2B / รอง #5C5B58 ·
  เส้น `--color-line` #D9D8D5 · **`--color-accent` = ถ่าน #383838** (ชื่อเดิมคงไว้ให้ JSX ใช้ต่อ) · มุม `--radius-*` · เงา `--shadow-*`
- **สีแดงมีไว้ให้ error เท่านั้น** (`--color-danger*` · `.alert`) · สถานะ/ที่เลือก/ปุ่มหลัก = ถ่านทึบ
- ฟอนต์: **Noto Sans Lao ทั้งระบบ** (หัวเรื่อง + เนื้อความ · ผู้ใช้สั่ง 2026-11-10 แทน Fraunces/Nunito) + **Noto Sans** ต่อท้ายแบกตัวเวียดนาม ·
  `.display` = ตัวหนา 800 · h1/h2 หรือ `text-[20px]` ขึ้นไปใช้ `--font-heading` (ตอนนี้ตัวเดียวกัน)
- ปุ่ม/ชิป/ช่องกรอกบรรทัดเดียว = pill · การ์ด 20px · `.btn` สูง ≥ 44px · `.btn-primary.btn-block` 56px
- `.ink-grid` = กริดการ์ด (ช่องละการ์ด มีมุม+เงา) · `.ink-row` = แถวชิป (แต่ละตัว pill มีกรอบ) — ชื่อเก่าจาก Modernist ไม่ใช่เส้นหมึกแล้ว
- **⚠ กฎใน `.pos-skin` อยู่นอก `@layer` → utility ของ Tailwind ทับไม่ได้เลยไม่ว่า specificity** (`px-3` บน `.btn` ไม่มีผล ·
  `lg:hidden` บน `.ink-row` ไม่ซ่อน) → **ซ่อน/แสดงตามขนาดจอที่ `<div>` ครอบเสมอ** · ค่าที่ต้องต่างต้องเขียนใน `globals.css`
  (`.btn` padding กว้างเกินเคยทำให้แถวปุ่มหลังร้านล้นจอ 390px)
- **ห้ามลบ `position: relative` ที่ `.pos-skin`** — ไม่มีแล้ว `sr-only` (absolute) ทะลุ `overflow: hidden` ดันทั้งหน้าให้เลื่อนได้
- ของที่ทำหน้าตาเองใน JSX (แถบข้าง · แถบล่างมือถือ · แท็บหมวด · แป้น PIN) ใช้ `rounded-full` หรือ rounded ที่ชี้ตัวแปร `--radius-sm/md/lg` +
  `border-[var(--color-line)]` เส้น 1px — **ห้ามกลับไปใช้เส้น 2px สีตัวอักษร**

## layout

- เชลล์ของจอพนักงานเป็น `h-dvh overflow-hidden` → **หน้าใหม่ต้องใส่ `min-h-0` + `overflow-auto` เอง** ไม่งั้นเนื้อหาถูกตัด
- **ของที่เพิ่มในโซน `flex-none` จะกินพื้นที่ของโซน `overflow-auto` ข้าง ๆ** (บั๊ก "รวมทั้งสิ้นหายจากจอ") → แผงเสริมไว้ในโซนที่เลื่อนได้
- ของในแถบที่สูงตายตัวต้อง `whitespace-nowrap`
- หน้าโต๊ะ `/pos/table/[tableId]` = เมนู + ตะกร้าจอเดียว **ห้ามแยกเมนูเป็นหน้าใหม่** · `cart-panel.tsx` เป็น element เดียวที่เปลี่ยนคลาส
  **ห้าม render สองชุดสลับกัน** (มี `<form>` หลายใบ `useActionState` จะเดินซ้อน) · จุดตัด: ตะกร้าปักขวา `lg` (2026-11-10 · เดิม `xl`) · แถบข้าง `lg` · หน้าล็อกอินสองคอลัมน์ `xl`
- **iPad แนวนอน 1180 (lg–xl · 2026-11-10):** แถบข้างเป็นแถบแคบ 92px ไอคอน SVG + ป้ายสั้น (`pos.module.*Short`) · โลโก้หัวจอกว้างเท่าแถบ ·
  ตะกร้า/แผงคิดเงิน 340px · เมนู 2 คอลัมน์ · xl ขึ้นไปหน้าตาเดิม (แถบ 268 · ตะกร้า 1/3) · ไอคอนวาดเองใน `pos-sidebar.tsx` ห้ามใช้อีโมจิ
- แพเนลขวาของหน้าโต๊ะ/หน้าคิดเงิน `lg:w-[340px] xl:w-1/3 xl:min-w-[412px] xl:max-w-[560px]` (ต้องกว้างเท่ากัน)
- **ลูกลอยโต๊ะเรียกเช็คบิล** (`bill-request-bubble.tsx`) อยู่ที่ `app/(pos)/layout.tsx` = ทุกหน้า POS · จอกว้างซ้ายล่าง `bottom-28`
  (เหนือกล่อง "ตำแหน่ง" ของแถบข้าง) · จอแคบชิดขวากลางจอ · ของลอยใหม่ต้องไม่ทับ: แถบตะกร้า/ปุ่มส่งครัว (ขวา) · หัวจอ · แถบล่าง
  · นาทีที่รอใช้ `components/elapsed.tsx` (ตัวเดียวกับจอครัว) · แถวชิปที่เลื่อนแนวนอนใส่ `[scrollbar-width:none]`
- **จอที่หลายเส้นทางใช้ร่วมกัน ห้ามก๊อปเป็นชุดที่สอง:** `sale-point-screen.tsx` · `bill-screen.tsx` · `components/receipt-document.tsx` ·
  `components/shift-summary.tsx` · `components/item-options-form.tsx` (`skin` แยกแค่การจัดวาง กฎการเลือกเป็นโค้ดชุดเดียว)
- **ผังโต๊ะ `/pos` (2026-10-03):** แต่ละโต๊ะวาดด้วย `_components/table-shape.tsx` (หน้าโต๊ะ + เก้าอี้จาก `seats` · ถึง 2 = กลม · 3-4 = จัตุรัส ·
  5 ขึ้นไป = โต๊ะยาว) · หน้าตาอยู่ที่ `.table-shape` ใน `globals.css` · ความเข้ม `data-tone` free/busy/alert ·
  **ไม่ใช้ `.ink-grid`** (ไม่มีการ์ดครอบ) · ข้อความรองบนหน้าโต๊ะใช้ opacity ไม่ใช่สีเทาตายตัว (โต๊ะ alert พื้นถ่าน) ·
  ยังเรียงตาม `sortOrder` — ผังตามตำแหน่งจริงต้องเพิ่มพิกัดที่ `SalePoint` ก่อน
  · **(2026-12-21)** ชิปสถานะกรองผังด้วย `?filter=ready|bill|empty` (`lib/table-map-filter.ts` · ค่าแปลก = ไม่กรอง) · ซื้อกลับเป็นปุ่มเล็กข้างหัวเรื่อง ·
  ป้ายเร่ง `.table-badge` มุมบนขวา (พื้นขาว — อ่านออกบนโต๊ะ alert) · เวลานั่ง `<Elapsed format="long" lateAfterMinutes={null}>` ชิดล่างกลาง
  (ห้ามย้ายกลับมุมบน — ชนป้าย) · โมดูล "พร้อมเสิร์ฟ" มีตัวเลข `countReadyItems()` จาก layout (`.nav-count`)
  · กล่อง `overflow-x-auto` ใน `main` ที่เป็น flex-col **ต้อง `flex-none`** ไม่งั้นถูกบีบเหลือเส้นบาง (เจอที่ 390)
- แถบข้าง POS มีเฉพาะโมดูลที่มีหน้าแล้ว (ไม่มีเลขโมดูล ไม่มีแถวรอ) · แถบล่างหลังร้านมีเจ็ดช่อง ใช้ป้าย `short` + `overflow-x-auto` — เพิ่มโมดูลต้องคิดใหม่
- แถบชื่อสาขาเหนือแป้น PIN ต้องเป็นแถวเดียว (สองบรรทัดดันหน้าล็อกอินให้เลื่อนที่ 1440x900)
- **จอเตี้ย ≤ 900px (2026-11-10):** หน้าล็อกอินบีบแป้น/ช่อง PIN/ระยะ ผ่าน `@media (max-height: 900px)` ใน `globals.css`
  (คลาส `.pin-form` `.pin-box` `.login-pane`) — ก่อนแก้ล้น 187px ที่ 1536x791 ปุ่มเข้าตกขอบ (เห็นชัดในหน้าต่างแอปที่ติดตั้ง) · เพิ่มของในฟอร์ม PIN = วัดที่ความสูง 791 ใหม่

## พฤติกรรม

- **`<LiveRefresh>` นับว่า "สด" จาก event `pos-ready` ไม่ใช่ `open`** (proxy/tunnel ที่กักข้อมูลส่ง header มาครบแต่ body ไม่มา) ·
  ไม่ได้ `pos-ready` ใน 8 วิ → โหมด "Tự tải lại" `router.refresh()` ทุก 10 วิ (เฉพาะแท็บที่มองเห็น) · `pos-ready` มาทีหลัง = กลับเป็นสด
  · Cloudflare **Quick** Tunnel ไม่รองรับ SSE (เอกสาร Cloudflare · วัดแล้ว body 0 ไบต์) — ใช้ได้ด้วยโหมดนี้ · named tunnel/โฮสต์จริงใช้ SSE ได้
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
- **(ชิ้นที่ 2 · 2026-09-26)** ปุ่ม "การกระทำ" (Tính tiền) ห้ามอยู่แถวเดียวกับ "หมวด/มุมมอง" · **ห้ามใส่ยอดสะสมในปุ่มคิดเงิน**
  (ตัวเลขในปุ่มจ่ายถูกอ่านเป็นยอดที่ต้องจ่าย แต่ไม่ตรงกับหน้าคิดเงิน) · ของที่ใช้นาน ๆ ครั้งพับหลัง `<details>` (มื้อพนักงาน)
- **ปุ่มใน `.ink-row` ต้องมีพื้นของตัวเอง** (`.btn` พื้นโปร่งใส) — มีกฎ `.ink-row > .btn-secondary` แล้ว ·
  **`audit:screens` ไม่จับปุ่มล้นหัวจอ 390px และไม่จับแถวที่ถูกตัดใน container ที่เลื่อนได้** — ดูภาพเสมอ

- **(2026-10-03)** การ์ดคิวซื้อกลับมีปุ่ม "Tính tiền" ตรงไปหน้าบิล (เฉพาะ `sentOrderCount > 0`) · หน้าคิดเงิน: เลือกชื่อในแผงมื้อพนักงาน
  แต่ยังไม่กดลด = ฟอร์มรับเงินไม่ยอมปิดบิล (`data-staff-meal-pending` + event `STAFF_MEAL_PENDING_EVENT`) — **ห้ามเปลี่ยนเป็นลดทันทีที่เลือก**
  (ติดธง = AuditLog พร้อมชื่อคนกิน) · ลองติดธงผ่านจอ dev แล้วต้องลบแถว AuditLog ของรอบนั้นด้วย ไม่งั้น `smoke:staff-meal` แดง

## จอพนักงานเสิร์ฟ / ใบพิมพ์ก่อนจ่าย (2026-11-07)

- พนักงานเสิร์ฟ (`usesWaiterScreen`) ล็อกอินแล้วไป `/pos/serve` (`posHomePath()`) · แถบโมดูลกรองด้วย `forWaiter` ใน `pos-sidebar.tsx`
- ใบ "Phiếu tạm tính" = `components/pre-bill-document.tsx` **หน้าตาตามใบเสร็จ** · ขึ้นเฉพาะตอนพิมพ์ · ห้ามก๊อป receipt-document
- **ทุกใบที่พิมพ์มี QR สถานะบิล (2026-11-08 · `lib/server/bill-qr.ts`):** ใบก่อนจ่าย (ปุ่ม "In phiếu tạm tính" บนหัวแพเนลขวา — ไม่ต้องสร้าง QR ก่อน)
  และใบเสร็จ (`statusQrSvg`) ชี้ `/b/<code>` (code = payload เซ็นแล้ว `.`→`~`) · หน้าสถานะอ่านจากฐานตอนสแกน: จ่ายแล้ว = "Đã thanh toán" ·
  ยังไม่จ่าย = ยอดปัจจุบัน + ปุ่มไป DemoPay ในนามคนที่พิมพ์ใบ · QR บนจอ (แท็บ QR · `?qr=`) ยังเป็นคำขอ DemoPay ตรงเหมือนเดิม

## เสียงเตือน (2026-11-07)

- `components/order-chime.tsx` ดังเมื่อ `at` (epoch ms จาก `lib/server/order-alerts.ts` หรือคิดในหน้า) **มากกว่าที่เคยเห็น** — ห้ามส่งข้อมูลเสียงผ่าน SSE
  · จอครัว/POS อยู่ที่ layout (วาดใหม่ทุก refresh) · ปุ่มกระดิ่ง **ซ่อนที่ < sm ที่ `<div>` ครอบ** (หัวจอ 390px ล้น) แต่ห้ามถอด component ออก
  · ทดสอบเสียงจริง: CDP + `--autoplay-policy=no-user-gesture-required` ดัก `createOscillator` (วิธีอยู่ใน `archive/report/2026-11-07-order-sound-cart-images.md`)

## ราคาโปร (2026-09-29)

- ราคาบนเมนูใช้ `components/price-tag.tsx` (~~ราคาเดิม~~ + ราคาโปร + ป้าย) · บรรทัดตะกร้า/บิล/ใบเสร็จใช้ `components/promo-line-note.tsx`
  (อ่าน snapshot ของบรรทัด) · **ห้ามคิดส่วนลดบนจอ** — `basePrice` จาก `lib/server/menu.ts` เป็นราคาหลังโปรแล้ว (`listPrice` = ราคาก่อนลด)
- จอเมนูลูกค้า + หน้าโต๊ะ/ซื้อกลับ POS มี `<RefreshAt at={nextPromotionChangeAt}>` — โหลดใหม่ตอนโปรเริ่ม/จบ (ไม่มี event ตอน 17:00)
- ตัวเงินในบรรทัดเล็กต้อง `whitespace-nowrap` ("₫" เคยตกบรรทัดในตะกร้า POS)

## ภาษา / วันที่ / ฟอนต์

- `intlLocale()` ใช้ได้เฉพาะวันที่ที่ render บน server รูปแบบที่มีชื่อเดือน (dd/mm/yyyy ใช้ `"en-GB"`) · client component ห้ามใช้ `Intl`
  (hydration mismatch) · จอแคบกว่า `sm` สลับภาษาที่หน้าล็อกจอ
- ฟอนต์ self-host: `app/fonts.css` (@font-face + unicode-range) → `public/fonts/*.woff2` · ฟอนต์ตั้งต้นของทุกหน้า = `--font-sans` ใน `@theme`
  · **ไม่ใช้ `next/font/google`** — Turbopack เครื่อง dev โหลดจาก Google ไม่ได้ (`Failed to download`) แล้วตกไปฟอนต์ระบบเงียบ ๆ
  · Noto Sans Lao **ไม่มี subset vietnamese** → ห้ามถอด `noto-sans-vietnamese.woff2` / "Noto Sans" ออกจากสแตก (ế ộ ữ จะตกไปฟอนต์ระบบกลางคำ)
  · **แตะฟอนต์ทุกครั้งต้องตรวจในเบราว์เซอร์** (`document.fonts` ว่า loaded จริง)

## พิมพ์

- `@media print` ใน `globals.css` ต้องปลด `height: auto` + `overflow: visible` ให้ `html, body, .pos-skin` (ไม่งั้นพิมพ์ได้แค่ความสูงจอ)
- **แปะ `data-print-hide` ที่ chrome ใน layout ของ route group ด้วย** ไม่ใช่แค่ในหน้า · `@page { size: 80mm auto }`
- นับการพิมพ์ใบเสร็จจากปุ่ม ไม่ใช่ `onafterprint` · ใบซ้ำขึ้น "สำเนา" · ใบสรุปกะไม่มีปุ่มพิมพ์ของตัวเอง (Ctrl+P) —
  **ห้ามก๊อป `receipt-print-button.tsx`** (ตัวนับจะชี้ผิดเอกสาร)
- `@page` ตั้งต้นเป็นม้วน 80mm ของใบเสร็จ — เอกสาร A4 (แผ่น QR โต๊ะ `/admin/settings/qr`) ใช้ **named page** `@page qr-sheet` +
  `page: qr-sheet` ห้ามแก้ `@page` ตัวตั้งต้น · ข้อความที่คนต้องพิมพ์ตาม (URL · รหัส) **ห้ามใช้ `.kicker`** (แปลงเป็นตัวพิมพ์ใหญ่ รหัสโต๊ะเป็นตัวเล็ก)
- QR ของโต๊ะชี้ `APP_ORIGIN` (ว่าง = โดเมนของ request) · สาธิตบนเครื่องตัวเองต้องตั้งเป็น IP ในวง LAN

## แอปบนเครื่อง (PWA · 2026-11-10)

- `app/manifest.ts` = ไอคอนเดียว "Restaurant POS" เปิด `/pos/login` (standalone · scope `/`) · iPhone ใช้ `appleWebApp` ใน `app/layout.tsx` + `app/apple-icon.png`
- ไอคอนทุกขนาดสร้างจาก `scripts/app-icon/counter-icon.svg` ด้วย `npm run icons` (sharp) — **ห้ามแก้ PNG ตรง ๆ** · คอมเมนต์ใน SVG ห้ามมีขีดคู่ (XML พัง)
- **ไม่มี service worker โดยตั้งใจ** (หน้าออฟไลน์ = บิลเก่าที่ผิด) · แอปเต็มจอได้เฉพาะ HTTPS/localhost — IP LAN แบบ http ได้แค่ทางลัด
- ตรวจว่าติดตั้งได้: เปิดหน้าแล้วฟัง `beforeinstallprompt` (Chrome ยิง = ผ่านเกณฑ์)

## ก่อน deploy

- `next.config.ts` → `images.remotePatterns` ยังเปิดกว้าง ต้องแคบเหลือ host ของร้าน
- `app/page.tsx` = redirect 307 ไป `/pos` (2026-12-21 · เดิมเป็นหน้า dev index · คีย์ `dev.*` ถูกลบแล้ว)
