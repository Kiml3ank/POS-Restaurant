# 2026-10-21 · ตรวจสุขภาพโปรเจกต์ + รีวิวโค้ดตามกฎเหล็ก + จัดโฟลเดอร์

ผู้ใช้ขอ: "เช็กว่าขาดอะไร · รีวิวโค้ด · จัดโฟลเดอร์ให้ไม่รก" · ทำบนเครื่อง `Trainer AM` (เครื่องใหม่ ฐานว่าง)

## ผลตรวจ

| ตรวจ | ผล |
|---|---|
| `npx tsc --noEmit` | ผ่าน |
| `npx eslint` | 0 error 0 warning (เดิมมี 2 warning จาก `thesis weekly report/_tools/` → ตั้ง ignore แล้ว) |
| smoke 27 ชุด (`npm run smoke:all`) | **27/27 ผ่าน** · staff-admin 45 → 47 เคส |
| `npm run build` | **ตรวจไม่ได้บนเครื่องนี้** — `next/font/google` โหลด Fraunces/Nunito/Noto Sans Lao Looped ไม่ได้ (`fonts.gstatic.com` timeout ทั้งใน/นอก sandbox) ไม่ใช่บั๊กโค้ด |

เตรียมเครื่อง: Docker อยู่ที่ `C:\Program Files\Docker\Docker` (ไม่ใช่ path per-user ของเครื่อง `ADMIN`) · ฐานว่าง →
`prisma migrate deploy` (19 migration) + `db:seed`

## รีวิวโค้ดตามกฎใน `CLAUDE.md` ราก (grep ทั้ง `app/` `lib/` `components/` `proxy.ts`)

สะอาด: ไม่มี `@prisma/client` · ไฟล์ `lib/server/*` มี `server-only` ครบ · ไม่มี `Intl.NumberFormat`/`toLocaleString` ·
ไม่มี `status: { not: "CLOSED" }` · ไม่มี update/delete `AuditLog` · ไม่มี WebSocket · ไม่มีเงิน float ·
`receivedAmount` ส่งเป็นจำนวนเต็มจาก `parseMoneyInput()` แล้ว server ตรวจซ้ำ

### แก้แล้ว: ตำแหน่งพนักงานจากฟอร์มไม่ถูกตรวจ

`createStaffAction`/`updateStaffAction` cast `formData.get("role") as StaffRole` ตรง ๆ แล้ว `canAssignRole()` คืน `true`
ให้ OWNER ทันทีโดยไม่ดูค่า → ฟอร์มที่ถูกแก้ส่ง `role=อะไรก็ได้` ไปถึง Prisma → enum ผิด → **500 ทั้งหน้า** (ผู้จัดการไม่โดน
เพราะ `ROLE_RANK[ค่าแปลก]` เป็น `undefined` แล้วเทียบได้ `false`) · แก้ที่ `canAssignRole()` ใน `lib/rbac.ts`
(ที่เดียวของสิทธิ์ · ครอบทั้งสร้างและแก้) ให้ตก `isStaffRole()` ก่อน → คืน `error.cannot_assign_role` · smoke +2 เคส

### ยังไม่แก้ (เสนอเป็นก้อนเล็กถัดไป — ไม่แตะเพราะเป็นการย้ายตรรกะข้ามหลายไฟล์)

1. **`kind === "DINE_IN"` กระจายอยู่ 5 ไฟล์** ผิดกฎ "กติกาช่องทางอยู่ที่ `lib/sale-point.ts` ที่เดียว":
   `lib/server/pos.ts:304` · `lib/server/table-move.ts:109,245` · `lib/server/dashboard.ts:178-179` ·
   `app/(admin)/admin/settings/page.tsx:39` · `app/(admin)/admin/settings/sale-points/page.tsx:62,72,89`
   — เสนอเพิ่ม `canMoveBetweenTables(kind)` / `isSeatedTable(kind)` ใน `sale-point.ts` แล้วให้ทุกที่เรียกตัวนั้น
2. **`formatShare()` ใน `app/(admin)/admin/chain/compare/page.tsx`** ซ้ำกับ `formatBp()` ใน `lib/bill.ts` (คนละความละเอียด: 1 ตำแหน่ง vs 2)
3. **build พึ่ง Google Fonts ตอน build** — เครื่อง/เครือข่ายที่บล็อก gstatic build ไม่ผ่านเลย · ก่อน deploy ควรย้ายเป็น
   `next/font/local` (ไฟล์ฟอนต์อยู่ใน repo)
4. smoke 6 ชุดเก่า (order · pos · kds · bill · payment · menu) ไม่พิมพ์บรรทัดสรุป `รวม N เคส` แบบชุดใหม่

## จัดโฟลเดอร์

- **skill ของ Prisma ซ้ำสามชุด** (`.agents/skills` · `.claude/skills/prisma-*` · `.windsurf/skills` ชุดละ 71 ไฟล์) — ใน working tree
  ชุด `.claude` กับ `.windsurf` ถูกลบไว้แล้ว (ยังไม่ commit) · ลบโฟลเดอร์ `.windsurf` ที่ว่างแล้วทิ้ง · คง `.agents/skills`
  ไว้ชุดเดียว (คู่กับ `archive/skills-lock.json`) · `.claude/skills` เหลือ skill ของโปรเจกต์เอง 3 ตัว
- `thesis weekly report/` **ไม่ย้าย** (รายงานเก่า ~10 ฉบับอ้าง path นี้ และเป็นของผู้ใช้) → ใส่ `.gitignore` + ignore ใน ESLint
  (Tailwind ก็ไม่สแกนแล้วเพราะ gitignore)
- `package.json`: จัดสคริปต์เป็นกลุ่ม (แอป → db → smoke → dev → audit) · เพิ่ม `smoke:all` (`scripts/smoke-all.mjs`
  อ่านรายชื่อจาก `package.json` · รันทีละชุดเพราะใช้ฐานเดียวกัน · `-- <คำ>` กรองชุด · exit 1 ถ้ามีชุดพัง)
- `README.md` เขียนใหม่ (ของเดิมยังเป็นสภาพโครงเดือน 8: "schema มีแค่ Tenant/Branch", ทุกจอ "โครง")
- `CLAUDE.md`: path Docker ของสองเครื่อง + วิธีเตรียมฐานบนเครื่องใหม่ · คำสั่ง `smoke:all` · สถานะ smoke
