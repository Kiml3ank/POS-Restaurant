# POS ร้านอาหารหลายสาขา

ระบบ POS บนเว็บสำหรับเชนร้านอาหาร/เครื่องดื่ม — สี่จอบนข้อมูลชุดเดียว คุยกันแบบ realtime (SSE)
· กฎประจำโปรเจกต์และสถานะงานล่าสุดอยู่ที่ [`CLAUDE.md`](./CLAUDE.md) · ประวัติแต่ละก้อนงานอยู่ใน [`archive/report/`](./archive/report/)

| หน้าจอ | เส้นทาง | ทำอะไร |
|---|---|---|
| มือถือลูกค้า (QR) | `/t/[tableCode]` | ดูเมนู · สั่งอาหาร · ติดตามออร์เดอร์ · เรียกเช็คบิล |
| เครื่องพนักงาน (POS) | `/pos` | ผังโต๊ะ · ซื้อกลับหน้าร้าน · ย้าย/รวมโต๊ะ · รับเงิน · ใบเสร็จ · กะ |
| จอครัว (KDS) | `/kds` | ตั๋วรายการตามสถานี · ทำ → เสร็จ |
| หลังร้าน | `/admin` | เมนู · พนักงาน · ตั้งค่า · โปรโมชัน · รายงาน + CSV · AuditLog · เทียบข้ามสาขา |

## Tech stack

Next.js 16.2 (App Router · `proxy.ts` แทน middleware) · React 19 · TypeScript · Tailwind CSS 4 · Prisma 7 (`PrismaPg` adapter)
· PostgreSQL 17 (docker-compose) · UI สองภาษา vi/en

## เริ่มใช้งาน

ต้องมี Node.js 20+ และ Docker Desktop เปิดอยู่ · `npm run build` ต้องต่อเน็ตได้ (โหลดฟอนต์จาก Google Fonts)

```bash
cp .env.example .env      # แล้วสร้าง AUTH_SECRET ใหม่ตามคำแนะนำในไฟล์
npm install               # postinstall = prisma generate
npm run db:up             # ยก PostgreSQL 17 ขึ้นมา
npm run db:migrate        # prisma migrate dev
npm run db:seed           # เชนตัวอย่าง sen-vang · สาขา HQ (มีเมนู) + Q7
npm run dev               # http://localhost:3000
```

ข้อมูลล็อกอิน dev (รหัสเชน · สาขา · PIN) อยู่ใน `CLAUDE.md` หัวข้อ 5

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run dev` / `build` / `start` | dev server · build production · รัน build |
| `npm run typecheck` · `npm run lint` | `tsc --noEmit` · ESLint |
| `npm run smoke:all` | รัน smoke ทุกชุดเรียงกันแล้วสรุป (`-- bill shift` = เฉพาะชุดที่ชื่อตรง) |
| `npm run smoke:<ชุด>` | smoke ทีละชุด — รายชื่อใน `package.json` |
| `npm run audit:screens` | วัดจอล้น/ถูกตัดกับ build จริง (วิธีใช้ใน `scripts/CLAUDE.md`) |
| `npm run dev:<เครื่องมือ>` | เครื่องมือ dev (เปิดรอบ · ออก cookie · ล้างโต๊ะ · สร้างบิลตัวอย่าง) |
| `npm run db:up` / `db:down` | เปิด / ปิด Postgres container |
| `npm run db:reset` | ล้าง volume แล้วยก Postgres ใหม่ (ข้อมูลหายทั้งหมด) |
| `npm run db:migrate` · `db:seed` · `db:studio` | migration · seed (สั่งซ้ำได้) · Prisma Studio |

## โครงโฟลเดอร์

```
app/
  (customer)/t/[tableCode]/   จอลูกค้า — เข้าจากการสแกน QR
  (pos)/pos/                  เครื่องพนักงาน / แคชเชียร์
  (kds)/kds/                  จอครัว
  (admin)/admin/              หลังร้าน (menu · staff · settings · promotions · reports · chain · …)
  api/realtime/               SSE stream (สัญญาณให้โหลดใหม่เท่านั้น)
  api/menu-images/            เสิร์ฟรูปเมนู
components/                   คอมโพเนนต์ที่หลายจอใช้ร่วม
lib/                          ตรรกะที่ client ใช้ได้ (เงิน · บิล · สิทธิ์ · ช่องทางขาย · i18n · ชื่อ cookie)
lib/server/                   ตรรกะธุรกิจฝั่ง server (`import "server-only"` ทุกไฟล์)
lib/generated/prisma/         Prisma client ที่ generate ออกมา (ไม่ commit)
prisma/                       schema · migrations · seed
scripts/                      smoke test · เครื่องมือ dev · วัดจอ
docs/admin/                   spec หลังร้าน + สิ่งที่ตั้งใจไม่ทำตาม spec
docs/do-an-2/                 เอกสารวิทยานิพนธ์ (ภาษาเวียดนาม)
archive/report/               รายงานแต่ละก้อนงาน (ขึ้นต้นด้วยวันที่) · e-book ต้นทาง
proxy.ts                      Next.js 16.2 ใช้ไฟล์นี้แทน middleware.ts
```

แต่ละโฟลเดอร์หลัก (`app/` · `lib/server/` · `prisma/` · `scripts/`) มี `CLAUDE.md` ของตัวเองบอกกฎเฉพาะส่วน
