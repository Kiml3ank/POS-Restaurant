# scripts — smoke test · เครื่องมือ dev · วัดจอ

โหลดเมื่อทำงานในโฟลเดอร์นี้ · กฎทั้งระบบอยู่ที่ `CLAUDE.md` ราก

## รันโค้ด lib/server นอก Next.js

- ทุกสคริปต์รันด้วย `tsx --conditions=react-server` — flag นี้ทำให้ `server-only` resolve เป็นโมดูลเปล่า
- **ห้ามใช้ `prisma.branch.findFirstOrThrow()` ที่ไม่มี where** (ฐาน dev มีสองสาขา เทสต์จะเขียวแดงแบบสุ่ม) → `seedHqBranch()`
  จาก `scripts/_shared/seed-branch.ts`
- สคริปต์ที่ `subscribeToBranch()` ต้องเรียก `stopRealtime()` ตอนจบ (ไม่งั้นค้างเมื่อ `REALTIME_DRIVER=postgres`)
- ลบข้อมูลต้องตามลำดับ **ออร์เดอร์ → ใบเสร็จ → การรับเงิน → รอบโต๊ะ** (FK เป็น Restrict)

## เขียน smoke

- ตรวจ **คีย์** (`errorKey`) ไม่ใช่ประโยค · เทียบด้วย id ไม่ใช่ชื่อเมนู (ชื่อเปลี่ยนตามภาษา/seed)
- ยอดที่คาดหวังคิดจากราคาใน DB + `calculateBill()` **ห้ามเขียนตัวเลขไว้เอง** (สาขาเป็น VND บวก VAT เพิ่ม)
- **ราคาที่คาดหวังของเมนูใช้ `chargedBasePrice()`** (`scripts/_shared/charged-price.ts` · ราคาหลังโปรจาก resolver) **ไม่ใช่ `menuItem.basePrice` ดิบ**
  — เปิดโปรในฐาน dev แล้ว smoke:order/bill/pos เคยแดง 9 เคสทั้งที่โค้ดถูก (2026-09-29) · smoke:promotions ใช้เชนทดสอบของตัวเอง `smk-promo`
- ค่าที่ข้อมูลอื่นในฐานมีผล (รายงาน · เงินนอกกะ) **วัดส่วนต่างจาก baseline ไม่ใช่ค่าสัมบูรณ์**
- เทสต์ที่สร้าง "เวลา" เอง **ต้องมีเคสพิสูจน์ก่อนว่าสร้างถูก** (เคยได้ offset 0 แล้วเทสต์ไปกล่าวหาโค้ดที่ถูก)
- เทสต์ที่ด่านหลายชั้นปฏิเสธได้ ให้ชื่อเคสบอกว่าด่านไหนปฏิเสธ
- เทสต์รอบหมดอายุต้องตรึง **สองด้าน**: พนักงานยังเห็นบิล **และ** `resolveSessionByToken()` ยังคืน `null`
  (ถ้าข้อหลัง resolve ได้ = รูโหว่ "ถ่ายรูป QR แล้วสั่งจากบ้าน" กลับมา)
- `smoke:shift` ลบแถว `Shift` ของสาขา **ทุกแถว** (จำเป็นเพราะ partial unique index) · `prisma:error` ตอนเดินเคสกะซ้อน = ด่านทำงาน ไม่ใช่เทสต์พัง
- smoke ใช้โต๊ะคนละตัวกันเพื่อไม่ชนกัน (A1 ลูกค้า · B1/B2 POS · A3 รับเงิน · A2 DemoPay) และลบข้อมูลของตัวเองทิ้งเสมอ
  · **⚠ ลบ "ทุกบิล" ของโต๊ะนั้น รวมบิลที่ผู้ใช้กดลองเอง** (2026-11-08 smoke:demo-bank ลบบิลทดสอบของผู้ใช้บน A2 ไป) → ถามก่อนรันถ้าผู้ใช้กำลังสาธิตบนฐานนี้

## เครื่องมือ dev (ฐาน dev เท่านั้น)

- `npm run dev:session <tableCode>` — เปิด/เข้าร่วมรอบแล้วพิมพ์ token (ใช้กับ `Cookie: pos_table_session=`)
- `npm run -s dev:device-cookie <HQ|Q7>` — cookie `pos_device`
- `npm run -s dev:staff-cookie <รหัส> [pos|kds|admin] [รหัสสาขา]` — สร้างแถว session จริง · **หนึ่ง token ต่อคนต่อจอ:
  ออกใบใหม่แล้วใบเก่าของเครื่องมือ dev (ที่ไม่มี IP) ตาย ไม่ว่าสาขาไหน** — ออก token ทีละใบก่อนใช้
- `npm run dev:reset-table <tableCode>` — **รับ `tableCode` ไม่ใช่ชื่อโต๊ะ** · ล้างรอบ/บิล/การรับเงิน/ใบเสร็จของโต๊ะนั้น
- `npm run dev:sell-bill [บิล] [ย้อนหลังกี่วัน]` — เขียนบิลที่จ่ายแล้วลงโต๊ะ `DEV-SALES` ให้หน้ารายงาน "มีของ"
  · ของในบิลไม่ได้ทำ **ตั๋วจึงค้างบนจอครัว** · ข้อความท้ายสคริปต์บอกให้ล้างด้วยชื่อ `DEV-SALES` ซึ่ง **ใช้ไม่ได้** —
  หา `tableCode` ก่อน (`dev-sales-<timestamp>`) · ข้อมูลนี้ถูกนับในรายงานจริง
- `REALTIME_DRIVER=postgres npm run dev:emit [type] [tableCode]` — ยิง event ข้าม process (ต้องตั้ง env ทั้งสคริปต์และ server)

- รูปตัวเลือก (2026-12-21): `python scripts/cutout-addons.py [addon-photos]` (ตัดพื้นหลังบนเครื่อง · rembg) →
  `npx tsx --conditions=react-server scripts/import-modifier-images.ts <โฟลเดอร์>` (ชื่อไฟล์ = `Modifier.id` · `.svg` แปลงเป็น PNG) ·
  ไอคอนต้นฉบับ `scripts/addon-icons/*.svg`

## วัดจอ `npm run audit:screens` (`scripts/audit-screens.mjs`)

- **วัดกับ `npm run build` + `npm run start -- -p 3002` เท่านั้น** ไม่ใช่ dev server · ขับ Chrome ผ่าน CDP (ไม่ต้องลง puppeteer)
- env: `AUDIT_PAGES` (`[{path, mustSee?, openDetails?, scrolls?}]`) · `AUDIT_COOKIES` · `AUDIT_ORIGIN` · `AUDIT_VIEWPORTS`
- วัดห้าอย่าง: ล้นแนวนอน · ล้นแนวตั้ง · ของที่ต้องเห็นถูกกล่องแม่ตัด · โซน `overflow-auto` ถูกบีบแบน · ของใน header/nav ยื่นนอกกล่อง
- **รันสองภาษาเสมอ** (`pos_locale` = `vi` และ `en` ใน `AUDIT_COOKIES`)
- เตรียมข้อมูลให้หน้ามีของจริงก่อนวัด ไม่งั้นได้ FAIL ที่ไม่ใช่บั๊กจอ · ยืนยัน `location.href` ก่อนเชื่อผล
- `mustSee` ห้ามชี้ของที่ตั้งใจซ่อนตามขนาดจอ · `scrolls: true` เฉพาะหน้าลูกค้าและหน้าล็อกอิน (หน้าล็อกอินซ้อนคอลัมน์และเลื่อนได้
  ต่ำกว่า `xl` โดยตั้งใจ · ที่ 1280x700 เลื่อนอยู่แล้ว ~140px ก่อนก้อนเชน) **ห้ามใส่ `scrolls` เพื่อกลบของที่เพิ่งทำพัง**
- วัดหน้าล็อกอินต้อง **ไม่ใส่ cookie พนักงาน** (คนที่ล็อกอินอยู่ถูก redirect ไป `/admin/menu`)
- ตั้ง `MSYS_NO_PATHCONV=1` เมื่อส่ง path ที่ขึ้นต้นด้วย `/`
- ถ่ายภาพหน้าจอ: `thesis weekly report/_tools/shoot.mjs` (ไม่อยู่ใน git · ท่า CDP เดียวกัน)
