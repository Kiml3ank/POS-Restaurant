# POS ร้านอาหารหลายสาขา (Đồ án 2)

ระบบ POS บนเว็บสำหรับเชนร้านอาหาร/เครื่องดื่ม — เริ่มจาก e-book `claude-pos-restaurant-2026.pdf` (16 บท)
แล้วขยายตาม feedback อาจารย์ที่ปรึกษา · **ประวัติและรายละเอียดของทุกก้อนงานอยู่ใน `archive/report/`**
(ชื่อไฟล์ขึ้นต้นด้วยวันที่) · spec หลังร้านของผู้ใช้อยู่ที่ `docs/admin/` · เอกสารวิทยานิพนธ์ที่ `docs/do-an-2/`

**กฎเฉพาะส่วนอยู่ในไฟล์ CLAUDE.md ของโฟลเดอร์นั้น** (โหลดเองเมื่อทำงานในโฟลเดอร์):
`lib/server/CLAUDE.md` (ตรรกะธุรกิจ) · `app/CLAUDE.md` (หน้าจอ) · `scripts/CLAUDE.md` (smoke/dev tools/วัดจอ) ·
`prisma/CLAUDE.md` (schema/migration/seed) — **อ่านไฟล์ของโฟลเดอร์ก่อนแก้โค้ดในนั้นเสมอ**

## 1. ภาพรวม

สี่จอบนข้อมูลชุดเดียว คุยกันแบบ realtime: ลูกค้าสแกน QR (`app/(customer)/t/[tableCode]`) ·
พนักงาน/แคชเชียร์ (`app/(pos)/pos`) · ครัว KDS (`app/(kds)/kds`) · หลังร้าน (`app/(admin)/admin`)

- เชน = `Tenant` · สาขา = `Branch` (บนจอภาษาเวียดนามเรียก "nhà hàng") · เจ้าของเชน (OWNER) ข้ามสาขาได้ ตำแหน่งอื่นผูกสาขาบ้าน
- `OrderStatus`: `DRAFT` (= ตะกร้า) → `PLACED` → `IN_PROGRESS` → `READY` → `SERVED` → `PAID` (+ `CANCELLED`)
  · `OrderItemStatus` แยกต่างหาก — ครัวทำงานที่ระดับ **รายการ** สถานะบิล = สถานะของรายการที่ช้าที่สุด
- หนึ่งบิล = หนึ่ง **รอบขาย** (`ServiceSession`) ไม่ใช่หนึ่ง `Order` · ช่องทาง (ทานที่ร้าน/ซื้อกลับ) ตัดสินจาก `kind` ของจุดขาย
  · ทุกรอบเป็นของ **จุดขาย** (`SalePoint`: โต๊ะ · เคาน์เตอร์ · ช่องไรเดอร์) มีแต่ `kind = DINE_IN` ที่เป็นโต๊ะ ·
  เคาน์เตอร์ซื้อกลับ = แถว `SalePoint` ที่ `kind = COUNTER` (สายบิล → รับเงิน → ใบเสร็จจึงใช้ร่วมกันได้)
- ตาราง transition ที่อนุญาตของสถานะอยู่ที่ `lib/order-status.ts` ที่เดียว

## 2. กฎเหล็กทั้งระบบ

- **Realtime = SSE ผ่าน Route Handler ห้าม WebSocket** (Route Handler อัปเกรดไม่ได้ · Vercel ถือ connection ไม่ได้)
  · event เป็นแค่ **สัญญาณให้โหลดใหม่** ห้ามแบกข้อมูลบิล/ราคา/ชื่อเมนู · `publishRealtimeEvent()` เรียก **หลัง commit** เท่านั้น
- **เงินเป็นจำนวนเต็ม "หน่วยย่อยที่สุดของสกุลเงินสาขา" ทุกจุด ห้าม float** — `6000` = ฿60.00 / ₭6,000 / 6.000 ₫
  · ห้ามหาร 100 นอก `lib/money.ts` · ห้ามเขียนสัญลักษณ์เงินเอง ใช้ `formatMoney(amount, branch.currency)`
  · แปลงข้อความเป็นเงินด้วย `parseMoneyInput()` (แยกที่จุดทศนิยม ไม่คูณแบบ float) · ลำดับคิด **เซอร์วิสชาร์จ → VAT**
  ผ่าน `calculateBill()` ที่เดียว · `pricesIncludeVat` true = **ถอด** VAT ออกมาแสดง / false = **บวกเพิ่ม** (คนละสูตร คนละตัวเลข)
  · ยอดเงินจริงมาจาก `Payment` ไม่ใช่ผลรวมของ `Order` (ยอดใน Order เป็นแค่ส่วนแบ่ง)
  · `formatAmount()` ประกอบสตริงเอง **ไม่ใช้ `Intl.NumberFormat`** (locale ของ server กับ browser ต่างกัน → hydration mismatch)
- **ทุกตารางที่ผูกร้านมี `branchId` · ทุก query กรอง `staff.branchId`** · ข้อมูลระดับเชนกรอง `tenantId`
  · **ยกเว้นตารางเมนู** (`branchId = null` = ของเชน): กรองด้วย `menuScopeFor()` · ราคาจริง/ขายได้ไหม/สถานีไหน
  ตัดสินที่ `lib/server/menu-resolve.ts` ที่เดียว (ลูกค้า · POS · ตะกร้า · หลังร้าน · หน้าเชน ใช้ตัวเดียวกัน)
- ทุกไฟล์ใน `lib/server/` ขึ้นต้นด้วย `import "server-only"` · **ห้าม import Prisma ใน client component**
- **ไฟล์ `"use server"` export ได้เฉพาะ async function** — ค่าคงที่/state ตั้งต้นของฟอร์มอยู่ที่ `lib/form-state.ts`
  (ฝ่าฝืนแล้วไม่โผล่ตอน `tsc`/`build` แต่ได้ 500 ทั้งหน้าตอนกดปุ่ม)
- **ห้ามเชื่อค่าจาก client** — ยอดเงินคิดใหม่ในทรานแซกชันเสมอ · `kind`/`Order.type` ห้ามรับจากฟอร์ม
  (ข้อยกเว้นเดียว: แผงจัดการจุดขายใน `/admin/settings`) · `sessionId` จากฟอร์มต้องตรวจว่าเปิดอยู่ในสาขานั้นจริง
- **แก้หลายแถว/หลายตาราง = `$transaction` เดียว** (ย้าย/รวมโต๊ะ · ส่งออร์เดอร์ · รับเงิน · ปิดกะ)
- **สิทธิ์ตัดสินที่ `lib/rbac.ts` ที่เดียว** ห้าม `role === "OWNER"` กระจาย · ซ่อนปุ่ม ≠ กันสิทธิ์ ·
  "เข้าจอได้" กับ "กดปุ่มบนจอได้" เป็นสิทธิ์คนละตัว
- **พนักงานที่ล็อกอิน:** `getCurrentStaff(screen)` ต้องระบุจอ · `staff.branchId` ที่ได้ = **สาขาที่ session ทำงานอยู่
  ไม่ใช่สาขาบ้าน** (`toActingStaff()` · อยากได้สาขาบ้านให้ query `Staff.branchId` จาก DB ตรง ๆ) ·
  เงื่อนไข "session ใช้ได้ไหม" อยู่ที่ `loadActiveStaffSession()` ที่เดียว ·
  "ทำงานในสาขานี้ได้ไหม" อยู่ที่ `canActInBranch()` ที่เดียว · ทุกเบราว์เซอร์ต้อง **ตั้งเครื่อง** (cookie `pos_device`) ก่อนล็อกอิน
- **กติกาของช่องทางขายอยู่ที่ `lib/sale-point.ts` ที่เดียว** ห้ามกระจาย `kind === "DINE_IN"` ·
  ชื่อเรียกบิลใช้ `salePointDisplayName()` ห้ามเขียน `โต๊ะ {table.name}` เอง
- **`ServiceSession.expiresAt` กรองได้ที่ด่านลูกค้าที่เดียว** (`resolveSessionByToken()`) query ฝั่งพนักงานห้ามกรองอายุรอบ
  · มีสถานะ `MERGED` อยู่จริง — `status: { not: "CLOSED" }` ไม่ปลอดภัย ใช้ `status: "OPEN"`
- **i18n:** `lib/server/*` ห้ามแปลภาษา คืน `errorKey` + `params` ให้หน้าจอแปล · `lib/i18n/vi.ts` คือต้นฉบับรายชื่อคีย์
  (`en.ts` เป็น `Record<MessageKey, string>` ขาดคีย์ = build พัง) · **ห้ามใส่ locale ใน URL** (QR ที่พิมพ์แล้วใช้ `/t/<code>`)
  ภาษาอยู่ใน cookie `pos_locale` · `isLocale()` ห้าม cast — ค่าที่อ่านไม่ออก/ยังไม่เคยเลือกตกกลับเป็น `en` (`DEFAULT_LOCALE` · ผู้ใช้ตัดสิน 2026-12-22) · ภาษาของชื่อหลักในฐาน = `MENU_BASE_LOCALE` (`en` ตั้งแต่ 2026-12-22 · เวียดนาม/ลาวเป็นคำแปลใน `translations`) คนละตัวกัน · ไม่เดาจาก `Accept-Language`
  · **คอมเมนต์ในโค้ดเป็นภาษาไทย ข้อความบนจอเป็นคีย์ vi/en**
- `AuditLog` เขียนอย่างเดียว ห้าม update/delete จากโค้ดแอป · **เนื้อหาภาษี/ใบกำกับภาษีไม่ใช่คำแนะนำทางกฎหมาย**
- **อย่าให้ Claude เสนอ WebSocket, float, หรือ hardcode คอลัมน์เมนู (size/topping1)** — เมนูเป็นสามชั้น Item → ModifierGroup → Modifier

## 3. กับดักของสภาพแวดล้อม dev

- **Next.js 16.2 ไม่ใช่รุ่นที่รู้จัก** — อ่าน `node_modules/next/dist/docs/` ก่อนเขียน · middleware ชื่อ `proxy.ts`
- **`proxy.ts`: regex ใน `config.matcher` ต้อง escape สองชั้น** (`"\\."` ไม่ใช่ `"\."`) ผิดแล้ว proxy ถูกข้ามทุก request
  แบบเงียบ (เคยเกิดจริงตั้งแต่บทที่ 5 ถึง 9) · **แก้ `proxy.ts` ทุกครั้งต้องยิง
  `curl -o /dev/null -w "%{http_code} %{redirect_url}"` ตรวจ** · ห้ามแตะ DB ใน proxy (เช็คได้แค่ว่ามี cookie ไหม)
  · ชื่อ cookie อยู่ในไฟล์ที่ไม่มี `server-only` (`lib/*-cookie.ts` · `lib/i18n/cookie.ts`) เพราะ proxy ต้อง import ได้
- **Prisma 7:** import จาก `@/lib/generated/prisma/client` (ไม่ใช่ `@prisma/client`) · ต้องส่ง adapter `PrismaPg` เสมอ
  (รายละเอียดใน `prisma/CLAUDE.md`)
- **`prisma generate`/`migrate` ขณะ `npm run dev` เปิดอยู่ = ต้องรีสตาร์ท dev** ไม่งั้นได้
  `Jest worker encountered 2 child process exceptions` แล้วหน้าเป็น 500 (stack ไม่มีโค้ดเราเลย) และ Server Action
  ที่ redirect ไปหน้านั้นขึ้น `An unexpected response was received from the server.` ที่เบราว์เซอร์
  · แยกบั๊กจริงกับ dev เพี้ยน: `npm run build` + `npm run start -- -p 3002` ยิงเส้นทางเดิม — prod 200 แต่ dev 500 = รีสตาร์ท dev
  · error จริงของ dev server อยู่ที่ `.next/dev/logs/next-development.log` **อ่านก่อนเดาเสมอ**
- **dev ตอบ 404 ทุกหน้าใน route group** (`/pos/login` `/kds/login` `/t/...`) แต่ `/` = 200 · log ไม่มี error · prod 200
  = **cache ของ Turbopack ค้าง** → หยุด dev แล้วลบ `.next/dev/cache/turbopack` (เจอ 2026-09-22)
- **Tailwind v4 สแกนทุกไฟล์ในโปรเจกต์รวม `.md`** (ยกเว้นที่ gitignore) — เขียนตัวอย่างคลาสที่ไม่ใช่ค่าจริงในเอกสาร เช่น
  คลาส rounded ที่ครอบ var ของ radius ด้วยดอกจัน (ไม่เขียนตรง ๆ ที่นี่ — เขียนแล้ว dev พังอีก) = Tailwind สร้าง CSS ผิดไวยากรณ์ → **dev 500 ทุกหน้า** (`Parsing CSS source code failed`)
  แก้ไฟล์แล้วยังค้างใน cache → ลบ `.next/dev/cache/turbopack` แล้วรีสตาร์ท dev (เจอ 2026-09-26) · **เอกสารห้ามเขียนคลาสที่มี `*`**
- **ลองกับมือถือจริง:** เปิดทุกจอผ่าน `http://<IP เครื่อง>:3000` ไม่ใช่ `localhost` (แผ่น QR ใช้ origin ของ request เมื่อไม่ตั้ง
  `APP_ORIGIN`) · `allowedDevOrigins` อ่าน IP ของเครื่องตอนสตาร์ท dev — เปลี่ยน Wi-Fi แล้วรีสตาร์ท dev · Wi-Fi สาธารณะอาจกั้น
  เครื่องในวงเดียวกัน → ใช้ hotspot มือถือ · error `removeChild`/`Rendered more hooks` บนมือถือ = ดูว่าเบราว์เซอร์แปลหน้าอยู่ไหม
  (log มี `translated-ltr`) — `<html translate="no">` ใน `app/layout.tsx` ห้ามลบ
- `npm` บล็อก install script ของ dependency — แพ็กเกจที่ต้องคอมไพล์ต้อง `npm approve-scripts <pkg>` แล้ว `npm rebuild`
- **ที่อยู่ Docker Desktop ต่างกันตามเครื่อง:** เครื่อง `ADMIN` ติดตั้งแบบ per-user ที่ `C:\Users\ADMIN\AppData\Local\Programs\DockerDesktop` ·
  เครื่อง `Trainer AM` อยู่ที่ `C:\Program Files\Docker\Docker` — สั่ง `docker` ไม่เจอให้เติม `...\resources\bin` เข้า PATH ·
  daemon ไม่ขึ้น (`dockerDesktopLinuxEngine` not found) = ยังไม่ได้เปิดแอป Docker Desktop · ย้ายเครื่องแล้วฐานว่าง →
  `npx prisma migrate deploy` + `npm run db:seed` · ต้อง `docker compose up -d` ก่อนทุกอย่าง (Postgres 17 · container `posrestaurant-db-1`)
  · ถ้ามี PostgreSQL แบบ native บน Windows ต้องปิด service ไม่งั้นชนพอร์ต 5432
- **Git Bash แปลงอาร์กิวเมนต์ที่ขึ้นต้นด้วย `/`** เป็น `C:/Program Files/Git/...` → ตั้ง `MSYS_NO_PATHCONV=1`
  (แต่ตั้งแล้ว `-o /dev/null` ของ curl จะพัง) · heredoc ยาว ๆ ผ่าน Bash tool พังได้ ให้เขียนเป็นไฟล์แทน

## 4. วิธีทำงาน

- **ทีละก้อน อย่าสั่งหลายบทรวดเดียว** · ก้อนใหญ่: spec → plan → โค้ด แล้ว **รายงานผู้ใช้ก่อนเริ่ม Task ถัดไป**
- **จบก้อนต้องเขียนรายงานใน `archive/report/`** (ภาษาไทย) และอัปเดตหัวข้อ 6-7 ของไฟล์นี้
- ตรวจก่อนบอกว่าเสร็จ: `npx tsc --noEmit` · `npx eslint` · `npm run build` · **smoke ทุกชุด กับค่า seed** (ฐานที่ตั้งค่าบริการ 0% ไว้สาธิต → seed **ไม่**รีเซ็ตอัตรา ต้องตั้งกลับก่อน ดูหัวข้อ 7) (`npm run smoke:all` —
  รันทีละชุดจากรายชื่อใน `package.json` แล้วสรุปท้าย) · วัดจอ **สองภาษา** กับ build จริง (วิธีอยู่ใน `scripts/CLAUDE.md`)
- **เทสต์เขียวไม่ได้แปลว่าจอถูก** (เกิดมาแล้วอย่างน้อยสามครั้ง) — เปิด HTML/ภาพหน้าจอจริงดูทุกครั้งที่แตะจอ
- แผนที่เขียนก่อนก้อน i18n อาจมีโค้ดคืนประโยคไทยจาก `lib/server/*` — แปลงเป็น `errorKey` ตอนลงมือ อย่าลอกตรง ๆ
- commit/push เฉพาะเมื่อผู้ใช้สั่ง · สาขางานแยกจาก `main` แล้ว fast-forward merge เมื่อผู้ใช้เลือก

## 5. ข้อมูล dev

- ลูกค้า: `/t/a1x7qk` · ตั้งเครื่องในเบราว์เซอร์: รหัสเชน `sen-vang` · พนักงาน `001` · PIN `1234` (เครื่องได้สาขาบ้านของคนกรอก — อยากได้ Q7 ใช้ `101`/`5678`)
- PIN สาขา HQ: `001=1234` (เจ้าของเชน) · `002=2345` · `003=3456` · `004=4567` · สาขา Q7: `101=5678` (ผู้จัดการ) · `102=6789` (แคชเชียร์)
- HQ + เมนูเชนเป็น **LAK (₭)** ตั้งแต่ 2026-12-22 · Q7 เป็น VND (เมนูเชนจึงไม่มีราคาที่ Q7) · HQ อยู่เวียงจันทน์ (`Asia/Vientiane` · ชื่อร้าน "LAORUM Restaurant" · 2026-12-21) · Q7 `Asia/Ho_Chi_Minh` · VAT 8% บวกเพิ่ม · เซอร์วิสชาร์จ 5% · ชื่อหลักของเมนู/สาขา/สถานีเป็นภาษาอังกฤษ (`archive/report/2026-12-22-english-main-merge-button.md`) · Q7 ยังไม่มีเมนู
- รีเซ็ตฐานสะอาด: `npm run db:reset` → `npx prisma migrate dev` → `npm run db:seed`

## 6. สถานะ (2026-11-25)

**ทำแล้ว:** บทที่ 1-13 · 15 (กะ/ปิดกะ) · ซื้อกลับหน้าร้าน · ย้าย/รวมโต๊ะ · หลังร้าน (เมนู · พนักงาน · ตั้งค่า ·
จุดขาย · ใบเสร็จ · AuditLog · สรุปวันนี้ · รายงาน + CSV) · UI สองภาษา vi/en · **เชน: เจ้าของเดียวหลายสาขา**
(ขั้นที่ 1 ของ feedback อาจารย์) · **เมนูกลางของเชน** (ขั้นที่ 2) · **รอบขายเป็นของจุดขาย** (ขั้นที่ 3) · งาน UI ชิ้นที่ 1 (ลบข้อความ dev + คำศัพท์เดียว) ·
พิมพ์ QR โต๊ะ (A4) · **จำเครื่องลูกค้าแบบ opt-in** (ขั้นที่ 4) · **เมนูกำลังฮิต + เมนูที่คุณสั่งบ่อย** (ขั้นที่ 5a) ·
**เทียบข้ามร้าน** (ขั้นที่ 5b · `/admin/chain/compare`) · **งาน UI ชิ้นที่ 2 (จอ POS)** · **สไตล์ "Organic" ขั้น A** (ทั้งระบบ · ฟอนต์ Fraunces/Nunito) · **อัปโหลดรูปเมนูจากหลังร้าน** (ลูกค้าเห็นรูปตอนสแกน QR) · **ลูกค้าเรียกเช็คบิลผ่าน QR** · **ตั้งเครื่องด้วย PIN ของตัวเอง** (ไม่ต้องใช้ผู้จัดการ · 2026-11-08) · โหมดสำรอง "Tự tải lại" · **ชื่อเมนูหลายภาษา** (คอลัมน์ `translations` · seed มีชื่ออังกฤษครบ) ·
**หน้าตั้งค่าแบบรายการหัวข้อ** (`/admin/settings/{tax,receipt,stations,sale-points}`) · **โปรโมชันอัตโนมัติตามเวลา/เมนู** (`/admin/promotions` · ส่วนลดล็อกบนบรรทัดตอนใส่ตะกร้า) ·
**เลขบิล `HQ-261107-07` + เวลาเริ่มเลือก/ส่งบนจอ** (feedback อาจารย์รอบ 2 ข้อ 6-7 · 2026-11-07) ·
**เสียงออร์เดอร์ใหม่/ครัวรับ + รูปเมนูในตะกร้า** (ข้อ 3 และ 1 · `components/order-chime.tsx`) ·
**แปลชื่อเมนูรายจาน ไทย/ลาว/จีน/เกาหลี** (ข้อ 5 · AI เติมในหลังร้าน · ต้องมี `ANTHROPIC_API_KEY`) ·
**ธนาคารสาธิต DemoPay + ใบพิมพ์ก่อนจ่ายพร้อม QR + ซ่อน VAT/ค่าบริการเมื่อราคาเมนูเป็นราคาสุดท้าย** (ข้อ 8 · `/pay/<token>`) ·
**QR สถานะบิลบนทุกใบที่พิมพ์** (ใบก่อนจ่าย + ใบเสร็จ → `/b/<code>` เช็คว่าจ่ายแล้วหรือยัง · 2026-11-08) · **รูปเมนูครบ 31 จาน** (Unsplash · `scripts/import-menu-photos.ts`) ·
**จอ POS บนแท็บเล็ต + ติดตั้งเป็นแอป (PWA) + ฟอนต์ Noto Sans Lao + เลขบิลเดียวบนใบเสร็จ + ชื่อสาขาสองภาษา** (`Branch.translations` · 2026-11-10 · ยังไม่มีรายงานใน `archive/report/`) ·
**ตรวจ/รีวิว/ทำความสะอาด + ชื่อจานบนจอพนักงานตามภาษา (ทาง ก)** (2026-11-25 · `archive/report/2026-11-25-review-cleanup-staff-names.md` · ยังไม่ commit) ·
**โลโก้ + ชื่อ "LAORUM POS"** (2026-12-09 · `archive/report/2026-12-09-laorum-brand.md` · `components/brand-logo.tsx`) ·
**หน้าแรก `/` → `/pos` + ขัดเกลาผังโต๊ะ** (ชิปกรอง `?filter=` · ป้ายมุม · เวลานั่ง · ตัวเลขบนแถบข้าง · 2026-12-21 · `archive/report/2026-12-21-plan-table-map-polish.md` · ยังไม่ commit) ·
**ขัดเกลาจอซื้อกลับ + จอสั่งโต๊ะ + ไอคอนแถบข้างจอกว้าง** (2026-12-21 · `archive/report/2026-12-21-plan-takeaway-order-screens.md` · ยังไม่ commit) ·
**รีวิว UI รอบ 1: โต๊ะยังไม่สั่ง/เปิดนาน · เตือนกะค้าง · วันที่ dd/MM/yyyy (`lib/date-format.ts`)** + **รอบ 2 หน้าจ่ายเงิน: ปุ่มลัดเงินสด 1-2-5 (`lib/cash-quick.ts`) · ยอดบนหัวแพเนล · แถบจ่ายติดล่างมือถือ** + **ปุ่ม "Đóng bàn" บนหัวจอเฉพาะบิลที่ยังไม่มีของเข้าครัว** + **หน้าเลือกตัวเลือกใหม่ (POS + ลูกค้า · `lib/option-selection.ts` · กลุ่ม "Bỏ bớt")** (2026-12-21 · `archive/report/2026-12-21-ui-review-round1.md` · ยังไม่ commit) ·
**หน้าลูกค้า QR แบบ "จานกลม" + รูปของตัวเลือก (`Modifier.imageUrl`) + รอบ A รีวิวมือถือ** + หน้าเลือกหมวด · เลื่อนหน้า/ปัดจาน (View Transitions) · หน้าโลโก้ + หน้าต้อนรับ · รูปจานตัดพื้น 22 จาน (`MenuImage.isCutout`) · POS โต๊ะบนผัง↔จอโต๊ะขยาย/หด (`lib/table-morph.ts`) (2026-12-21 · `archive/report/2026-12-21-plan-customer-qr-redesign.md` · ยังไม่ commit · smoke:all 29/29 ผ่าน) ·
**อังกฤษเป็นชื่อหลัก + ปุ่ม ⇄ Move / Merge บนหัวจอโต๊ะ** (2026-12-22 · `archive/report/2026-12-22-english-main-merge-button.md`) · **DemoPay: ใบเสร็จขึ้นหลังจ่าย + ดาวน์โหลด PNG + ธีมแอป** (2026-12-22 · `archive/report/2026-12-22-demopay-receipt-download.md`) · **เล่ม Word + สไลด์อัปเดตถึง 2026-12-22** (แก้ที่ `docs/do-an-2/phan-*.md` + `build-slides.py` แล้วสร้างใหม่ ห้ามแก้ไฟล์ .docx/.pptx ตรง ๆ) ·
smoke 29 ชุด **ผ่านทั้งหมด ณ 2026-12-22** (กับอัตราของ seed) (`npm run smoke:all` · ตรวจโปรเจกต์ + จัดโฟลเดอร์ `archive/report/2026-10-21-project-checkup.md`)

**ตั้งใจเป็นโหมดสาธิต/ยังไม่ทำ:** รับเงินเป็นโหมดสาธิต (ไม่ต่อ gateway — ต่อจริงต้องแตก `takePayment()` เป็นสองขั้น) ·
e-Tax ตัดออก · แยกบิล · บทที่ 14 สต็อก · Refund · `costPrice`/กำไรขั้นต้น · ปุ่มส่วนลดแบบกรอกเอง
(ต้องมาพร้อมจำกัดตามตำแหน่ง + เหตุผล + AuditLog) · Deploy (บทที่ 16)

ข้อที่ **ตั้งใจไม่ทำตาม spec หลังร้าน** พร้อมเหตุผล: `docs/admin/spec-vs-current.md`
· รายการฟังก์ชันหลังร้านฉบับเต็มเทียบของที่มี: `archive/report/2026-08-22-admin-roadmap.md`

## 7. ขั้นถัดไป

**▶ เริ่มที่นี่ (2026-12-21):** `archive/report/2026-12-21-next-steps-laorum.md` — ผู้ใช้ตัดสินแล้ว: ~~เปลี่ยนเป็นกีบ (เก็บบิลเก่า)~~ ✅ 2026-12-22 (`archive/report/2026-12-22-lak-currency.md` · มีวิธีรัน smoke บนฐานสำเนาแบบขนาน) → ~~เพิ่มหมวดอาหารลาว 42 จาน~~ ✅ 2026-12-22 (`archive/report/2026-12-22-lao-menu.md` · รูปยังไม่มี · เมนูเต็มที่ `docs/menu/laorum-menu.md`) → **กำลังทำ:** ภาษาลาวทั้งแอป (`archive/report/2026-12-22-plan-lao-ui.md` · ก้อน 3/5 เสร็จ — `lib/i18n/lo.ts` 721/1196 คีย์ · ศัพท์กลาง `docs/i18n/lao-glossary.md` · ปุ่ม ລາວ ยังปิดจนแปลครบ) · งาน UI วันนี้ (กระดาษบิล · จอจ่ายแล้ว · ล็อกอินเคลื่อนไหว · กริดจาน · จอโหลดส่งออร์เดอร์) commit แล้ว (`caa462a`) · smoke 29/29 ผ่าน 2026-12-22

~~ตั้งเครื่องไม่ต้องใช้ผู้จัดการ~~ ✅ 2026-11-08 (`archive/report/2026-11-08-self-device-setup.md`) — รหัสเชน + รหัสพนักงาน + PIN →
ผูกสาขาบ้าน + ล็อกอินจอที่เปิดอยู่ให้เลย · commit + push แล้วในสาขา `feat/demo-payment-qr` (2026-11-11 · ยังไม่ merge เข้า `main`)

**ค้างอื่น ๆ (2026-11-07):** ~~บั๊กชื่อจานบนจอพนักงานเป็นเวียดนามเมื่อเลือก EN~~ ✅ 2026-11-25 ทาง ก (จอครัว/ใบที่พิมพ์คงชื่อหลัก) · ฟอนต์ — ข้อความผู้ใช้ขาด ("Lao serif" / "simple and…") ต้องถามก่อน ·
เปลี่ยน `ANTHROPIC_API_KEY` (หลุดใน log ของ session) + เติมเครดิตถ้าจะใช้ปุ่ม AI แปล · ข้อ (4) หน้าเพิ่มเมนู ยังไม่รู้ว่าอาจารย์หมายถึงอะไร
· ฐาน dev ตั้งค่าบริการ 0% + ราคารวม VAT ไว้สาธิต → **`npm run db:seed` ไม่รีเซ็ตอัตรา** (seed ตั้งใจไม่ทับอัตราของสาขาที่มีอยู่)
  smoke:takeaway / smoke:staff-meal จะ FAIL — ก่อนรัน smoke ตั้ง `branches."serviceChargeBp"=500, "pricesIncludeVat"=false`
  (HQ/Q7) แล้วคืนค่าสาธิต `0`/`true` หลังรัน (หรือ `npm run db:reset` ถ้าไม่ต้องการค่าสาธิต)
  · **dump ใหม่ทุกครั้งก่อนรัน แล้ว restore เฉพาะ dump ของรอบนั้น ห้าม restore dump เก่า** (2026-12-21: ผู้ใช้จ่าย/ปิด A1-A3 เองหลัง dump `before-smoke5` — restore ใบเก่า = บิลที่ปิดแล้วกลับมาเปิด)
  · **smoke ชุดเดี่ยวที่แตะฐานก็ต้องครอบ dump/restore** (2026-12-21: `smoke:payment` จ่ายเงิน+ลบรอบโต๊ะ A3 ของฐานสาธิต)
  · **ทางที่ปลอดภัยกว่า (2026-11-25):** `pg_dump -Fc` ก่อนรัน → ตั้งอัตรา seed → `smoke:all` → `pg_restore --clean` (คืนบิลเปิด/อัตรา/ของหยุดขายของผู้ใช้ครบ)
  · `BVKL/` = วิทยานิพนธ์ของเพื่อนร่วมงาน (แม่แบบรูปเล่ม) อยู่ใน `.gitignore` — ห้าม commit

**feedback อาจารย์รอบ 2 (2026-11-07 · รายการเต็มใน `archive/report/2026-11-07-bill-number-order-time.md`)** — ลำดับที่ตกลง:
~~(6) เลขบิล + (7) เวลาสั่ง~~ ✅ · ~~(3) เสียง + (1) รูปในตะกร้า~~ ✅ 2026-11-07 (`archive/report/2026-11-07-order-sound-cart-images.md`) ·
~~(5) แปลชื่อเมนูรายจาน~~ ✅ 2026-11-07 (`archive/report/2026-11-07-dish-translate.md`) · ~~(8) QR สาธิต~~ ✅ 2026-11-07 DemoPay (`archive/report/2026-11-07-demopay.md`)
→ (4) หน้าเพิ่มเมนู รวมกับงาน UI หลังร้าน → (2) ล็อกอินผ่านลิงก์ (ถ้าผู้ใช้ไม่ระบุ = ทางเลือก A: ลิงก์/QR ตั้งเครื่องแทนขั้นกรอกรหัสเชน แต่ยังต้องใส่ PIN) · **ข้อ 4 ยังต้องถามผู้ใช้ว่าอาจารย์หมายถึงอะไร**

**⚠ อ่าน `archive/report/2026-09-22-handoff.md` ก่อน** — ผลสำรวจจอสำหรับงานลด UI · **บั๊กที่เจอแต่ยังไม่แก้ 4 ข้อ**
(~~ข้อ 2~~ ~~ข้อ 3~~ แก้แล้วในชิ้นที่ 2 · ข้อ 4-5 เครื่องมือ dev)
· ~~ข้อ 1 `parseMoneyInput()` อ่านเงินเพี้ยนเงียบ ๆ~~ ✅ 2026-09-23 (`archive/report/2026-09-23-money-parse-fix.md`)

**feedback อาจารย์ — ทำตามลำดับ ทีละขั้น ไม่รีบ** (ที่มา: `archive/report/2026-09-14-handoff-chain.md` ·
`2026-09-22-advisor-feedback-fnb-scope.md` · ชื่อเรื่องใหม่ *Xây dựng hệ thống quản lý điểm bán hàng đa chi nhánh
cho lĩnh vực ăn uống trên nền tảng Web*)

1. ~~เชน: เจ้าของเดียวหลายสาขา~~ ✅ 2026-09-22 (`archive/report/2026-09-14-chain.md`)
2. ~~เมนูกลางของเชน (ทางเลือก B)~~ ✅ 2026-09-24 (`archive/report/2026-09-24-chain-menu.md`)
3. ~~รอบขายเป็นของจุดขาย + ป้าย "khu chế biến"~~ ✅ 2026-09-24 (`archive/report/2026-09-24-service-session.md`)
4. ~~เก็บข้อมูลเครื่องลูกค้าตอนสั่ง (opt-in)~~ ✅ 2026-09-25 (`archive/report/2026-09-25-guest-device.md`)
5. ~~5a เมนูกำลังฮิต + แนะนำเมนูรายเครื่อง~~ ✅ 2026-09-25 (`archive/report/2026-09-25-menu-suggestions.md`)
   · ~~5b รายงานเทียบข้ามสาขา~~ ✅ 2026-09-25 (`archive/report/2026-09-25-chain-compare.md`)
   · **คิวของอาจารย์ครบทั้ง 5 ขั้นแล้ว**

~~ผังโต๊ะวาดเป็นรูปโต๊ะจริง (หน้าโต๊ะ + เก้าอี้ตามที่นั่ง)~~ ✅ 2026-10-03 (`archive/report/2026-10-03-table-map-shapes.md` · สาขา `feat/table-map-shapes` merge เข้า `main` แล้ว 2026-10-13)
· **ผังตามตำแหน่งจริงในร้าน** (พิกัดที่ `SalePoint` + โซน + ตัวจัดผังในหลังร้าน) ยังไม่ทำ — ก้อนใหญ่ ต้อง spec → plan ก่อน

~~โปรโมชันอัตโนมัติตามเวลา/เมนู~~ ✅ 2026-09-29 (`archive/report/2026-09-29-promotions.md` · สาขา `feat/promotions` merge เข้า `main` แล้ว)
· ชนิดโปรที่เหลือของ spec หลังร้าน §17 (ทั้งบิล · กรอกเอง · คูปอง · ซื้อ 1 แถม 1) ยังไม่ทำ · deploy (ที่อยู่ QR ถาวร) รอผู้ใช้เลือกลำดับ

**ถัดไป (2026-09-26):** ~~(ก) ปุ่ม "Gọi thanh toán"~~ ✅ (`archive/report/2026-09-26-bill-request.md`) · (ข) **สไตล์ "Organic"** — ~~ขั้น A (สี/ฟอนต์/รูปทรงทั้งระบบ)~~ ✅ 2026-09-26 (`archive/report/2026-09-26-organic-style.md`)
· **ขั้น B (layout หน้าสั่ง: หมวดแถบซ้าย · แถบออร์เดอร์ล่างมือถือ · แผงตัวเลือกจากล่าง · หน้าลูกค้า) รอผู้ใช้สั่ง**

**งานแทรกที่ผู้ใช้ขอ (2026-09-22): ลดความรก + ภาษาบนจอ** — ผู้ใช้เลือก **ทางเลือก A** (เก็บ layout/design system เดิม
ทำความสะอาดทีละจอ ไม่แตะตรรกะธุรกิจ) แบ่งสี่ชิ้น: (1) ลบข้อความ dev/วิทยานิพนธ์ที่หลุดขึ้นจอ + คำศัพท์เดียวกันทั้งระบบ ·
(2) จอ POS · (3) หลังร้าน · (4) ครัว/ลูกค้า/ล็อกอิน — ~~ชิ้นที่ 1~~ ✅ 2026-09-24 (`archive/report/2026-09-24-ui-cleanup-1.md`) · ~~ชิ้นที่ 2~~ ✅ 2026-09-26 (`archive/report/2026-09-26-ui-cleanup-2.md`)
· ชิ้นที่ 3-4 (หลังร้าน · ครัว/ลูกค้า/ล็อกอิน) ยังไม่ทำ — อาจรวมเข้ากับการเปลี่ยนสไตล์ (ข)

**หลังจากนั้น:** แยกบิล (design ใน `archive/report/2026-09-12-handoff.md` §2) → บทที่ 14 สต็อก → Refund →
`costPrice` (ปลดล็อกกำไรในรายงาน/Dashboard) → ปุ่มส่วนลดแบบกรอกเอง

**เปิดให้มือถือจากนอกวงเข้า (ยังไม่มี server):** Cloudflare Quick Tunnel (`cloudflared tunnel --url http://localhost:3002`) ·
เริ่ม `next start` ด้วย `APP_ORIGIN=<URL tunnel>` (QR ชี้ถูก) และ **`POS_DEMO_HINTS=0`** (ลิงก์สาธารณะห้ามโชว์ PIN) ·
Quick Tunnel **ไม่รองรับ SSE** → จอใช้โหมด "Tự tải lại" · URL เปลี่ยนทุกครั้งที่เปิดใหม่ = ต้องพิมพ์ QR ใหม่ ·
**ใช้กับ `next dev` ได้ถ้าเริ่ม dev ด้วย `APP_ORIGIN=<URL tunnel>`** (host นี้ถูกเติมใน `allowedDevOrigins` — ไม่ตั้งแล้วหน้าเปิดได้แต่ปุ่มกดไม่ติด) ·
Quick Tunnel **ตายเองได้** (`Tunnel not found` ใน log ของ cloudflared · มือถือขึ้น "หาไม่เจอ") → เปิดใหม่ + รีสตาร์ท dev ด้วย URL ใหม่ ·
Wi-Fi สาธารณะมักกั้นเครื่องในวงเดียวกัน (IP LAN ใช้ไม่ได้) · ทดสอบสั่งข้าม process ต้อง `REALTIME_DRIVER=postgres` ทั้งสองฝั่ง

**ก่อน deploy (บทที่ 16):** ตั้ง `REALTIME_DRIVER=postgres` ถ้ามีหลาย instance · rate limit ระดับ IP ที่ proxy
(`StaffLoginThrottle` ผูกกับ (เชน, รหัสที่พิมพ์) ไม่กันการไล่สุ่มรหัส) · proxy ข้างหน้าเสมอ (`x-forwarded-for` ปลอมได้) ·
แคบ `images.remotePatterns` ใน `next.config.ts` · hosting ผูกกับ SSE (Vercel + managed Postgres)
· วิธีรับเงินผูกกับสกุลเงิน/ประเทศของสาขา (PromptPay ไทย · LAO QR ลาว · VietQR เวียดนาม) ห้าม hardcode PromptPay

@AGENTS.md
