# เชน: เจ้าของเดียวหลายสาขา — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เจ้าของเชนใช้บัญชีเดียวได้ทุกสาขา เพิ่มสาขาและสลับสาขาได้เอง · ทุกเครื่องผูกกับสาขาเดียว ·
คนของสาขา A แตะข้อมูลสาขา B ไม่ได้

**Architecture:** รหัสพนักงานไม่ซ้ำทั้งเชน (`Staff.tenantId`) · เครื่องผูกกับสาขาด้วย cookie ที่เซ็น
HMAC (`pos_device`) ซึ่งเจ้าของ/ผู้จัดการตั้งครั้งเดียว · **สาขาที่ทำงานอยู่มาจาก `StaffSession.branchId`**
ผ่าน `getCurrentStaff()` จุดเดียว โค้ดเดิมที่กรอง `staff.branchId` จึงได้สาขาที่ถูกโดยไม่ต้องแก้ ·
ตรรกะทุกตัวที่ไม่แตะ `cookies()` แยกไฟล์ให้ smoke เรียกตรงได้

**Tech Stack:** Next.js 16.2 App Router · Prisma 7 · PostgreSQL 17 · TypeScript

**Spec:** `archive/report/2026-09-14-plan-chain-design.md`

## Global Constraints

- **`lib/server/*` ห้ามแปลภาษา — คืน `errorKey` + `params` เท่านั้น** หน้าจอเป็นคนแปล
- **`lib/i18n/vi.ts` เป็นต้นฉบับของคีย์** · เพิ่มคีย์ต้องเพิ่ม `en.ts` ด้วยเสมอ (build พังถ้าลืม)
- ทุก query ข้อมูลสาขากรอง `staff.branchId` · ทุก query ข้อมูลเชนกรอง `tenantId`
- ไฟล์ใน `lib/server/` ขึ้นต้นด้วย `import "server-only"`
- ไฟล์ `"use server"` export ได้เฉพาะ async function
- import Prisma client จาก `@/lib/generated/prisma/client` ไม่ใช่ `@prisma/client`
- migration สร้างด้วย `--create-only` แล้ว **อ่าน SQL ก่อน apply เสมอ**
- รัน `prisma generate`/`migrate` ขณะ `npm run dev` เปิดอยู่ = ต้องรีสตาร์ท dev server
- **เงื่อนไข "session ยังใช้ได้ไหม" อยู่ที่ `loadActiveStaffSession()` ที่เดียว** ห้ามกระจาย
- **เงื่อนไข "คนนี้ทำงานในสาขานี้ได้ไหม" อยู่ที่ `canActInBranch()` ที่เดียว**
- ตรวจตัวนับ PIN ผิด **ก่อน** ตรวจ PIN เสมอ
- หน้าใหม่ใน `(admin)` ต้องใส่ `min-h-0` + `overflow-auto` เอง
- ซ่อน/แสดงตามขนาดจอให้ทำที่ `<div>` ครอบ ไม่ใช่ที่คลาสของ design system (`.pos-skin .xxx` ชนะ utility)
- `audit:screens` วัดกับ `build` + `start` และ **สองภาษาเสมอ** (`pos_locale` ใน `AUDIT_COOKIES`)
- Git Bash: ตั้ง `MSYS_NO_PATHCONV=1` เมื่ออาร์กิวเมนต์ขึ้นต้นด้วย `/`
- คอมเมนต์ในโค้ดเป็นภาษาไทย · ข้อความบนจอเป็นคีย์ vi/en
- Docker ต้องรันก่อน: `docker compose up -d`

## File Structure

| ไฟล์ | หน้าที่ | Task |
|---|---|---|
| `prisma/schema.prisma` · `prisma/migrations/<ts>_chain_tenant_scoped_staff/` | `Tenant.slug` · `Staff.tenantId` · ตัวนับ PIN ต่อเชน | 1 |
| `prisma/seed.ts` | เชน `sen-vang` · สาขาที่สอง `Q7` | 1 |
| `lib/receipt.ts` | `DOCUMENT_SERIES` (ย้ายจาก seed) | 1 |
| `lib/server/staff-login-throttle.ts` | คีย์ `(tenantId, staffCode)` | 1 |
| `lib/server/staff-admin.ts` | ตรวจรหัสซ้ำทั้งเชน · เจ้าของต่อเชน | 1, 4 |
| `scripts/_shared/seed-branch.ts` | `seedHqBranch()` ให้ smoke/dev ใช้แทน `findFirstOrThrow()` | 1 |
| `scripts/smoke-chain.ts` | smoke ชุดที่ 19 | 1-5 |
| `lib/server/signed-token.ts` | เซ็น/อ่าน payload HMAC ที่เดียว (ย้ายจาก staff-session.ts) | 2 |
| `lib/device-cookie.ts` | ชื่อ + อายุ cookie เครื่อง (ไม่มี server-only) | 2 |
| `lib/server/device-binding.ts` | token เครื่อง + `verifyDeviceSetup()` (ไม่แตะ cookie) | 2 |
| `lib/server/staff-login.ts` | `authenticateStaff()` (ไม่แตะ cookie) | 2 |
| `lib/server/staff-session.ts` | `loginStaff()` / `setUpDevice()` / `readDeviceOnRequest()` / `switchBranch()` = ชั้นบาง ๆ ที่แตะ cookie | 2, 3, 5 |
| `lib/rbac.ts` | `canActInBranch` · `canBindDevice` · `isStaffScreen` · `canEditChainInfo` · `canManageChain` | 2-5 |
| `app/_actions/device.ts` | `deviceSetupAction` ที่สามหน้าล็อกอินใช้ร่วมกัน | 2 |
| `components/device-setup-form.tsx` · `components/staff-login-panel.tsx` | ฟอร์มตั้งเครื่อง · แผงล็อกอินที่เลือกว่าจะโชว์ฟอร์มไหน | 2 |
| `app/(pos\|kds\|admin)/*/login/page.tsx` | ใช้ `StaffLoginPanel` | 2 |
| `scripts/dev-device-cookie.ts` | ออก cookie เครื่องไว้ทดสอบ | 2 |
| `lib/server/staff-session-store.ts` | `loadActiveStaffSession()` ตรวจสาขา · `toActingStaff()` · `createStaffSession(input, db)` | 3, 5 |
| `app/api/realtime/route.ts` · 7 จุดที่ใช้ `<LiveRefresh>` ของพนักงาน | บังคับ `?screen=` | 3 |
| `lib/server/settings.ts` · `settings-forms.tsx` · `settings/page.tsx` | ชื่อเชน/เลขผู้เสียภาษีแก้ได้เฉพาะเจ้าของ | 4 |
| `app/(admin)/admin/staff/page.tsx` · `staff-forms.tsx` · `lib/server/audit.ts` | เจ้าของเชนที่เข้าสาขานี้ได้ | 4 |
| `lib/server/chain.ts` | ภาพรวมเชน · เพิ่มสาขา · สลับสาขา | 5 |
| `lib/server/dashboard.ts` | `paidTodayWhere()` ใช้ร่วมกับหน้าเชน | 5 |
| `app/(admin)/admin/chain/page.tsx` · `chain/new/page.tsx` · `chain/_components/chain-forms.tsx` | หน้าเชน | 5 |
| `app/(admin)/layout.tsx` · `app/(admin)/admin/page.tsx` | ทางเข้าหน้าเชน | 5 |
| `lib/audit-log.ts` · `app/(admin)/admin/staff/[staffId]/page.tsx` | ป้าย action/เหตุผลใหม่ | 2, 5 |
| `scripts/dev-staff-cookie.ts` | อาร์กิวเมนต์รหัสสาขาสำหรับเจ้าของ | 5 |

**smoke ที่มีอยู่ 18 ชุด** (ใช้คำสั่งนี้ทุกครั้งที่ plan บอกว่า "รัน smoke ทั้งหมด"):

```bash
for s in order pos kds bill payment menu receipt staff-meal takeaway staff-session staff-admin settings dashboard table-move shift reports tables i18n; do
  npm run smoke:$s > /tmp/smoke-$s.log 2>&1; echo "$s exit=$? $(grep -c '^PASS' /tmp/smoke-$s.log) pass $(grep -c '^FAIL' /tmp/smoke-$s.log) fail"
done
```

Expected: ทุกบรรทัด `exit=0` และ `0 fail`

---

### Task 1: ฐานข้อมูลเชน + seed สาขาที่สอง (ผู้ใช้ยังไม่เห็นอะไรเปลี่ยน)

**Files:**
- Modify: `prisma/schema.prisma` · `prisma/seed.ts` · `lib/receipt.ts` · `lib/server/staff-login-throttle.ts` ·
  `lib/server/staff-session.ts:149,162,185` · `lib/server/staff-admin.ts:193-210,265-272` ·
  `lib/i18n/vi.ts:253` · `lib/i18n/en.ts:244` · `scripts/smoke-staff-session.ts` ·
  `scripts/smoke-bill.ts:237` · `scripts/smoke-menu.ts:109` · `scripts/smoke-payment.ts:92` ·
  `scripts/smoke-receipt.ts:124` · `scripts/smoke-staff-meal.ts:101` · `scripts/dev-emit-event.ts:41` · `package.json`
- Create: `prisma/migrations/<timestamp>_chain_tenant_scoped_staff/migration.sql` ·
  `scripts/_shared/seed-branch.ts` · `scripts/smoke-chain.ts`

**Interfaces:**
- Produces:
  - `Tenant.slug: string` (unique) · `Staff.tenantId: string` · `StaffLoginThrottle.tenantId: string`
  - `DOCUMENT_SERIES: readonly ["ABB"]` จาก `lib/receipt.ts`
  - `checkLoginThrottle(tenantId: string, staffCode: string): Promise<ThrottleState>`
  - `recordFailedLogin(tenantId: string, staffCode: string): Promise<number>`
  - `clearLoginThrottle(tenantId: string, staffCode: string): Promise<void>`
  - `SEED_TENANT_SLUG = "sen-vang"` · `SEED_HQ_CODE = "HQ"` · `SEED_SECOND_CODE = "Q7"` · `seedHqBranch(): Promise<Branch>`
  - ข้อมูล seed: สาขา Q7 (id ตามตัวสร้าง) · พนักงาน `101` MANAGER PIN `5678` (`seed-q7-manager`) ·
    `102` CASHIER PIN `6789` (`seed-q7-cashier`) · โต๊ะ `C1` `C2` `C3` (tableCode `q7c1hx` `q7c2jv` `q7c3kw`)

- [ ] **Step 1: เขียนเคสที่ยังไม่ผ่าน**

สร้าง `scripts/smoke-chain.ts`:

```ts
import "dotenv/config";

import { DOCUMENT_SERIES } from "@/lib/receipt";
import { prisma } from "@/lib/server/db";
import {
  SEED_SECOND_CODE,
  SEED_TENANT_SLUG,
  seedHqBranch,
} from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของเชน — เจ้าของเดียวหลายสาขา (spec 2026-09-14-plan-chain-design.md)
 *
 *     npm run smoke:chain
 *
 * ── สิ่งที่ชุดนี้ต้องพิสูจน์ ──────────────────────────────────────────────
 *   1. รหัสพนักงานไม่ซ้ำ **ทั้งเชน** แต่ซ้ำข้ามเชนได้
 *   2. เครื่องผูกกับสาขาเดียว และคนตั้งเครื่องต้องเป็นเจ้าของ/ผู้จัดการของสาขานั้น
 *   3. คนของสาขา A แตะสาขา B ไม่ได้ · เจ้าของเชนทำงานได้ทุกสาขา
 *
 * สร้างเชนชั่วคราวที่สอง (`smoke-chain-x`) เพื่อทดสอบการแยกเชน แล้วลบทิ้งใน finally
 */

const OTHER_SLUG = "smoke-chain-x";

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
  }
}

/** ลบเชนชั่วคราวทั้งก้อน — Cascade จาก Tenant ลงไปถึงสาขา/พนักงาน/session */
async function dropOtherChain() {
  await prisma.tenant.deleteMany({ where: { slug: OTHER_SLUG } });
}

async function main() {
  await dropOtherChain();

  const hq = await seedHqBranch();
  const q7 = await prisma.branch.findFirstOrThrow({
    where: { code: SEED_SECOND_CODE, tenant: { slug: SEED_TENANT_SLUG } },
  });

  try {
    console.log("── 1. ข้อมูลเชน ─────────────────────────────────────────────────\n");

    check("HQ กับ Q7 อยู่เชนเดียวกัน", hq.tenantId === q7.tenantId);
    check("seedHqBranch() คืนสาขา HQ", hq.code === "HQ", hq.code);

    const counters = await prisma.documentCounter.findMany({ where: { branchId: q7.id } });
    check(
      "Q7 มีตัวเดินเลขเอกสารครบทุกชุด",
      DOCUMENT_SERIES.every((series) => counters.some((row) => row.series === series)),
      counters.map((row) => row.series).join(","),
    );

    const owner = await prisma.staff.findUniqueOrThrow({ where: { id: "seed-staff-owner" } });
    check("พนักงาน seed มี tenantId ตรงกับสาขา", owner.tenantId === hq.tenantId);

    let duplicateRejected = false;
    try {
      await prisma.staff.create({
        data: {
          tenantId: q7.tenantId,
          branchId: q7.id,
          code: "001",
          name: "ซ้ำในเชน",
          role: "SERVER",
          pinHash: "x",
        },
      });
    } catch (error) {
      duplicateRejected = (error as { code?: string }).code === "P2002";
    }
    check("รหัสพนักงานซ้ำกับสาขาอื่นในเชนเดียวกัน = ฐานปฏิเสธ", duplicateRejected);

    const other = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Smoke chain X" } });
    const otherBranch = await prisma.branch.create({
      data: { tenantId: other.id, code: "X1", name: "X1", currency: "VND", timezone: "Asia/Ho_Chi_Minh" },
    });
    const sameCodeOtherChain = await prisma.staff.create({
      data: {
        tenantId: other.id,
        branchId: otherBranch.id,
        code: "001",
        name: "รหัสเดียวกัน คนละเชน",
        role: "OWNER",
        pinHash: "x",
      },
    });
    check("รหัสพนักงานเดียวกันในเชนอื่น = ได้", sameCodeOtherChain.code === "001");
  } finally {
    await dropOtherChain();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}`);
}

main()
  .catch((error) => {
    console.error(error);
    failed += 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(failed > 0 ? 1 : 0);
  });
```

สร้าง `scripts/_shared/seed-branch.ts`:

```ts
import { prisma } from "@/lib/server/db";

/** รหัสเชน/สาขาของ seed — ต้องตรงกับ prisma/seed.ts */
export const SEED_TENANT_SLUG = "sen-vang";
export const SEED_HQ_CODE = "HQ";
export const SEED_SECOND_CODE = "Q7";

/**
 * สาขา HQ ของเชนใน seed — smoke/dev ที่เคยใช้ `branch.findFirstOrThrow()` ต้องใช้ตัวนี้แทน
 *
 * `findFirstOrThrow()` ที่ไม่มี where/orderBy คืนแถวไหนก็ได้ พอมีสาขาที่สอง
 * เทสต์จะเขียวบ้างแดงบ้างแบบสุ่มโดยไม่มีใครแก้โค้ดเลย (spec เชน §4 ข้อ 6)
 */
export function seedHqBranch() {
  return prisma.branch.findFirstOrThrow({
    where: { code: SEED_HQ_CODE, tenant: { slug: SEED_TENANT_SLUG } },
  });
}
```

ใน `package.json` ต่อท้าย `"smoke:i18n": ...`:

```json
    "smoke:chain": "tsx --conditions=react-server scripts/smoke-chain.ts"
```

- [ ] **Step 2: ยืนยันว่ายังไม่ผ่าน**

Run: `npx tsc --noEmit`
Expected: FAIL — `Property 'slug' does not exist` / `'tenantId' does not exist in type ... StaffCreateInput`

- [ ] **Step 3: แก้ schema**

ใน `prisma/schema.prisma` โมเดล `Tenant` แทนที่ทั้งบล็อก:

```prisma
/// ผู้เช่าระบบ = กิจการ/แบรนด์ร้านอาหาร 1 ราย (เชน) — มีได้หลายสาขา
model Tenant {
  id        String   @id @default(cuid())
  /// รหัสเชนที่พิมพ์ตอนตั้งเครื่อง (spec เชน §5.2) — ตัวเล็ก ตัวเลข ขีด
  ///
  /// ไม่ซ้ำ **ทั้งระบบ** เพราะเครื่องที่ยังไม่ได้ตั้งไม่รู้ว่าตัวเองอยู่เชนไหน
  /// (เหตุผลเดียวกับ `RestaurantTable.tableCode`) · ไม่ใช่ความลับ — PIN ของคนตั้งเครื่องคือตัวกัน
  slug      String   @unique
  name      String
  /// เลขประจำตัวผู้เสียภาษี 13 หลัก — ใช้ออกใบกำกับภาษีอย่างย่อในบทที่ 12
  taxId     String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  branches       Branch[]
  staff          Staff[]
  loginThrottles StaffLoginThrottle[]

  @@map("tenants")
}
```

ในโมเดล `Branch` ลบบรรทัด `loginThrottles   StaffLoginThrottle[]`

ในโมเดล `Staff`:
- ใต้ `id` เพิ่ม:

```prisma
  /// เชนของพนักงาน — รหัสพนักงานไม่ซ้ำ **ทั้งเชน** (spec เชน §3)
  ///
  /// เก็บซ้ำกับ `branch.tenantId` โดยตั้งใจ เพราะ unique constraint ข้ามตารางไม่ได้
  /// ตัวสร้างพนักงานทุกตัวต้องตั้งค่านี้จากสาขาเดียวกับ `branchId` เสมอ
  tenantId String
```

- เปลี่ยนคอมเมนต์ของ `branchId` เป็น `/// สาขาบ้าน — เจ้าของเชน (OWNER) ทำงานได้ทุกสาขา ตำแหน่งอื่นทำงานได้เฉพาะสาขานี้`
- เปลี่ยนคอมเมนต์ของ `code` เป็น `/// รหัสพนักงานที่ใช้พิมพ์คู่กับ PIN — ไม่ซ้ำภายในเชน`
- ใต้บรรทัด `branch            Branch ...` เพิ่ม `tenant            Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)`
- เปลี่ยน `@@unique([branchId, code])` เป็น `@@unique([tenantId, code])`

แทนที่โมเดล `StaffLoginThrottle` ทั้งบล็อก:

```prisma
/// ตัวนับ "กรอก PIN ผิด" ที่ทุก instance เห็นตรงกัน (บทที่ 13b · ย้ายเป็นต่อเชนในก้อนเชน)
///
/// ผูกกับ "รหัสพนักงานที่พิมพ์เข้ามา" ไม่ใช่กับ staffId เพราะต้องนับกรณีพิมพ์รหัส
/// ที่ไม่มีอยู่จริงด้วย
///
/// **นับต่อเชน ไม่ใช่ต่อสาขา** — PIN ของเจ้าของเชนใช้ได้ทุกสาขา ถ้านับต่อสาขา
/// คนที่เดา PIN จะได้ 5 ครั้ง × จำนวนสาขา · รหัสพนักงานไม่ซ้ำทั้งเชน จึงเท่ากับ "ต่อคน" พอดี
model StaffLoginThrottle {
  id       String @id @default(cuid())
  tenantId String

  /// รหัสพนักงานตามที่พิมพ์เข้ามา (trim แล้ว)
  staffCode String

  failedCount Int       @default(0)
  /// ล็อกถึงเมื่อไหร่ — null = ไม่ได้ถูกล็อกอยู่
  lockedUntil DateTime?

  firstFailedAt DateTime @default(now())
  updatedAt     DateTime @updatedAt

  tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@unique([tenantId, staffCode])
  @@map("staff_login_throttle")
}
```

- [ ] **Step 4: สร้าง migration แล้วเขียน SQL เอง**

Run: `npx prisma migrate dev --create-only --name chain_tenant_scoped_staff`

Prisma จะเตือนว่าเพิ่มคอลัมน์ NOT NULL ให้ตารางที่มีแถวอยู่ไม่ได้ — **แทนที่ไฟล์ `migration.sql`
ที่ได้ทั้งไฟล์** ด้วย:

```sql
-- เชน: เจ้าของเดียวหลายสาขา (archive/report/2026-09-14-plan-chain-design.md §5.1)
--
-- เขียนเองแทน SQL ที่ generator สร้าง เพราะของที่สร้างให้เพิ่มคอลัมน์ NOT NULL ตรง ๆ
-- ซึ่งล้มกับตารางที่มีแถวอยู่แล้ว — ที่นี่เติมค่าก่อนแล้วค่อยตั้ง NOT NULL

-- 1. รหัสเชน — เติมด้วย id (ไม่ซ้ำแน่นอน) · seed เปลี่ยนเป็น "sen-vang" ทีหลัง
ALTER TABLE "tenants" ADD COLUMN "slug" TEXT;
UPDATE "tenants" SET "slug" = "id";
ALTER TABLE "tenants" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- 2. พนักงานผูกกับเชน · รหัสพนักงานไม่ซ้ำทั้งเชน
ALTER TABLE "staff" ADD COLUMN "tenantId" TEXT;
UPDATE "staff" SET "tenantId" = "branches"."tenantId"
  FROM "branches" WHERE "branches"."id" = "staff"."branchId";
ALTER TABLE "staff" ALTER COLUMN "tenantId" SET NOT NULL;
DROP INDEX "staff_branchId_code_key";
-- ⚠ ล้มตรงนี้ = มีรหัสพนักงานซ้ำข้ามสาขาในเชนเดียวกันอยู่แล้ว ต้องแก้ข้อมูลก่อน ห้ามเดาให้
CREATE UNIQUE INDEX "staff_tenantId_code_key" ON "staff"("tenantId", "code");
ALTER TABLE "staff" ADD CONSTRAINT "staff_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. ตัวนับ PIN ผิดนับต่อเชน — แถวเดิมเป็นข้อมูลชั่วคราว (หน้าต่าง 30 นาที) ไม่ใช่ประวัติ
DELETE FROM "staff_login_throttle";
ALTER TABLE "staff_login_throttle" DROP CONSTRAINT "staff_login_throttle_branchId_fkey";
DROP INDEX "staff_login_throttle_branchId_staffCode_key";
ALTER TABLE "staff_login_throttle" DROP COLUMN "branchId";
ALTER TABLE "staff_login_throttle" ADD COLUMN "tenantId" TEXT NOT NULL;
CREATE UNIQUE INDEX "staff_login_throttle_tenantId_staffCode_key"
  ON "staff_login_throttle"("tenantId", "staffCode");
ALTER TABLE "staff_login_throttle" ADD CONSTRAINT "staff_login_throttle_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 5: apply แล้วพิสูจน์ว่า SQL ตรงกับ schema**

Run: `npx prisma migrate dev`
Expected: `Applying migration ..._chain_tenant_scoped_staff` แล้ว generate client ใหม่

Run: `npx prisma migrate dev --create-only --name drift_check`
Expected: `Already in sync, no schema change or pending migration was found.`
ถ้าได้ไฟล์ migration ใหม่แทน = SQL ข้างบนไม่ตรง schema → ลบโฟลเดอร์ `drift_check` ที่เพิ่งเกิด
แล้วแก้ SQL ของ Step 4 ให้ตรงกับที่ generator ต้องการ (เทียบชื่อ index/constraint) ห้ามปล่อยสองไฟล์ไว้คู่กัน

- [ ] **Step 6: ตัวนับ PIN ผิดใช้ `tenantId`**

ใน `lib/server/staff-login-throttle.ts` เปลี่ยนสามฟังก์ชัน (ตัวเลขและตรรกะเดิมทุกอย่าง):

```ts
/** ตอนนี้รหัสนี้ถูกล็อกอยู่ไหม — เรียก **ก่อน** ตรวจ PIN เสมอ */
export async function checkLoginThrottle(
  tenantId: string,
  staffCode: string,
): Promise<ThrottleState> {
  const row = await prisma.staffLoginThrottle.findUnique({
    where: { tenantId_staffCode: { tenantId, staffCode } },
  });
```

```ts
export async function recordFailedLogin(tenantId: string, staffCode: string): Promise<number> {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const row = await tx.staffLoginThrottle.findUnique({
      where: { tenantId_staffCode: { tenantId, staffCode } },
    });
```

และใน `upsert` ของฟังก์ชันเดียวกัน:

```ts
    await tx.staffLoginThrottle.upsert({
      where: { tenantId_staffCode: { tenantId, staffCode } },
      create: { tenantId, staffCode, failedCount, lockedUntil, firstFailedAt: now },
```

```ts
/** ล็อกอินสำเร็จ = ล้างตัวนับทิ้ง (ลบแถวไปเลย ไม่ต้องเก็บแถวที่เป็นศูนย์ไว้) */
export async function clearLoginThrottle(tenantId: string, staffCode: string) {
  await prisma.staffLoginThrottle.deleteMany({ where: { tenantId, staffCode } });
}
```

เติมท้ายคอมเมนต์หัวไฟล์ (ต่อจากย่อหน้า "สิ่งที่ตัวนับนี้ป้องกัน"):

```ts
 *
 * ── นับต่อเชน ไม่ใช่ต่อสาขา (ก้อนเชน) ──────────────────────────────────────
 * PIN ของเจ้าของเชนใช้ได้ทุกสาขา ถ้านับต่อสาขา คนที่ไล่เดาจะได้โควตาคูณจำนวนสาขา
```

ใน `lib/server/staff-session.ts` สามบรรทัด (149, 162, 185) เปลี่ยน `staff.branchId` ที่ส่งเข้า
`checkLoginThrottle` / `recordFailedLogin` / `clearLoginThrottle` เป็น `staff.tenantId`
(บรรทัดอื่นในฟังก์ชันยังไม่แตะ — Task 2 เขียนฟังก์ชันนี้ใหม่ทั้งตัว)

ใน `scripts/smoke-staff-session.ts`:
- ใต้ `const branchId = cashier.branchId;` เพิ่ม `const tenantId = cashier.tenantId;`
- ฟังก์ชัน `cleanup` เปลี่ยนพารามิเตอร์ตัวที่สองเป็น `tenantId: string` และ `where: { tenantId, staffCode: ... }`
  · สองจุดที่เรียก `cleanup(...)` ส่ง `tenantId` แทน `branchId`
- **ทุกการเรียก** `recordFailedLogin(branchId, …)` / `checkLoginThrottle(branchId, …)` /
  `clearLoginThrottle(branchId, …)` ในหัวข้อ 1 เปลี่ยน `branchId` → `tenantId`
- `findUnique`/`update` ของ `staffLoginThrottle` เปลี่ยน `branchId_staffCode: { branchId, …}` →
  `tenantId_staffCode: { tenantId, … }` · `count({ where: { branchId, … } })` → `{ tenantId, … }`
- หัวข้อ 2-4 (session) ใช้ `branchId` ต่อเหมือนเดิม

- [ ] **Step 7: สร้าง/แก้พนักงานตรวจรหัสซ้ำทั้งเชน**

ใน `lib/server/staff-admin.ts` ฟังก์ชัน `createStaffMember`:

```ts
  // รหัสพนักงานไม่ซ้ำ **ทั้งเชน** (spec เชน §3) — ตรวจก่อนให้ได้ข้อความที่อ่านรู้เรื่อง
  // แทนที่จะปล่อยให้ unique constraint ของฐานโยน P2002 ขึ้นไปถึงหน้าจอ
  const duplicate = await prisma.staff.findFirst({
    where: { tenantId: actor.tenantId, code },
    select: { id: true },
  });

  if (duplicate) {
    return fail("error.staff_code_duplicate", { code });
  }

  const created = await prisma.staff.create({
    data: {
      tenantId: actor.tenantId,
      branchId: actor.branchId,
      code,
      name,
      role: input.role,
      pinHash: hashPin(input.pin),
    },
    select: { id: true },
  });
```

ฟังก์ชัน `updateStaffMember` ตัวตรวจซ้ำ:

```ts
  const duplicate = await prisma.staff.findFirst({
    where: { tenantId: actor.tenantId, code, id: { not: target.id } },
    select: { id: true },
  });
```

ข้อ 1 ในคอมเมนต์หัวไฟล์ เปลี่ยนเป็น:
`1. **แก้ได้เฉพาะคนในสาขาตัวเอง** — เหมือนทุก query ในระบบนี้ · แต่รหัสพนักงานไม่ซ้ำทั้งเชน`

ข้อความ: `lib/i18n/vi.ts:253` → `"error.staff_code_duplicate": "Mã nhân viên {code} đã được dùng trong chuỗi nhà hàng này",`
· `lib/i18n/en.ts:244` → `"error.staff_code_duplicate": "Staff code {code} is already used in this restaurant chain",`

- [ ] **Step 8: ย้ายรายชื่อชุดเอกสารไป `lib/receipt.ts`**

ใน `lib/receipt.ts` ใต้ `export const RECEIPT_SERIES = "ABB";`:

```ts
/**
 * ชุดเอกสารทุกชุดที่สาขาต้องมีตัวเดินเลขพร้อมใช้ **ตั้งแต่วินาทีแรกของสาขา**
 *
 * รายชื่อนี้มีที่เดียว — seed กับการเพิ่มสาขาจากหน้าเชนใช้ร่วมกัน (spec เชน §4 ข้อ 4)
 * ขาดแถวไหน `issueReceipt()` จะล้มตอนรับเงิน **ทั้งที่ลูกค้าจ่ายไปแล้ว**
 * (มันใช้ `update` ไม่ใช่ `upsert` โดยตั้งใจ — ดู lib/server/receipt-issue.ts)
 */
export const DOCUMENT_SERIES = [RECEIPT_SERIES] as const;
```

- [ ] **Step 9: seed เชน `sen-vang` + สาขา Q7**

ใน `prisma/seed.ts`:

แก้คอมเมนต์หัวไฟล์บรรทัดแรกเป็น `* Seed สำหรับ dev — 1 เชน 2 สาขา (HQ มีเมนูครบ · Q7 ยังไม่มีเมนูจนถึงขั้นที่ 2 ของงานเชน)`

เพิ่ม import ใต้ `import { hashPin } ...`:

```ts
import { DOCUMENT_SERIES } from "../lib/receipt";
```

ลบบรรทัด `const DOCUMENT_SERIES = ["ABB"] as const;` และคอมเมนต์เหนือมัน

ใต้ค่าคงที่ `SELLER` เพิ่ม:

```ts
/** รหัสเชนที่พิมพ์ตอนตั้งเครื่อง — scripts/_shared/seed-branch.ts อ้างถึงค่านี้ */
const TENANT_SLUG = "sen-vang";

/**
 * สาขาที่สองของเชน (ก้อนเชน 2026-09-14)
 *
 * มีไว้ให้ทุกเส้นทางที่ "ต้องแยกสาขา" ถูกทดสอบจริง — ก่อนก้อนนี้เคส `otherBranch`
 * ใน smoke สามชุดข้ามไปเงียบ ๆ ตลอด เพราะฐาน dev มีสาขาเดียว
 *
 * **ยังไม่มีเมนู** โดยตั้งใจ — ขั้นที่ 2 (เมนูกลางของเชน) จะเป็นคนเติม
 * ชื่อโต๊ะ C1-C3 ไม่ชนกับ A1-B2 ของ HQ และรหัสพนักงาน 1xx ไม่ชนกับ 00x (ไม่ซ้ำทั้งเชน)
 */
const SECOND_BRANCH = {
  code: "Q7",
  name: "Chi nhánh Quận 7",
  addressLine: "45 Nguyễn Thị Thập, Quận 7, TP. Hồ Chí Minh",
  phone: "028 3777 5678",
  stations: [
    { id: "seed-q7-station-hot", code: "HOT", name: "Bếp nóng", sortOrder: 1 },
    { id: "seed-q7-station-bar", code: "BAR", name: "Quầy pha chế", sortOrder: 2 },
  ],
  tables: [
    { id: "seed-q7-table-c1", name: "C1", tableCode: "q7c1hx", seats: 4, sortOrder: 1, kind: "DINE_IN" as const },
    { id: "seed-q7-table-c2", name: "C2", tableCode: "q7c2jv", seats: 4, sortOrder: 2, kind: "DINE_IN" as const },
    { id: "seed-q7-table-c3", name: "C3", tableCode: "q7c3kw", seats: 6, sortOrder: 3, kind: "DINE_IN" as const },
  ],
  staff: [
    { id: "seed-q7-manager", code: "101", name: "Võ Thị Hạnh", role: "MANAGER" as const, pin: "5678" },
    { id: "seed-q7-cashier", code: "102", name: "Đặng Văn Khoa", role: "CASHIER" as const, pin: "6789" },
  ],
};
```

`tenant.upsert` เปลี่ยนเป็น:

```ts
  const tenant = await prisma.tenant.upsert({
    where: { id: "seed-tenant" },
    update: { taxId: SELLER.taxId, slug: TENANT_SLUG },
    create: {
      id: "seed-tenant",
      slug: TENANT_SLUG,
      name: SELLER.tenantName,
      taxId: SELLER.taxId,
    },
  });
```

ลูป `STAFF` บรรทัด `create:` เปลี่ยนเป็น:

```ts
      create: { ...staffData, tenantId: tenant.id, branchId: branch.id, pinHash: hashPin(pin) },
```

ต่อจากลูป `DOCUMENT_SERIES` ของ HQ (ก่อน `console.log`) เพิ่ม:

```ts
  // ── สาขาที่สอง ────────────────────────────────────────────────────────────
  const second = await prisma.branch.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: SECOND_BRANCH.code } },
    // เหตุผลเดียวกับ HQ: update ไม่แตะสกุลเงิน/timezone/อัตรา
    update: { addressLine: SECOND_BRANCH.addressLine, phone: SECOND_BRANCH.phone },
    create: {
      tenantId: tenant.id,
      code: SECOND_BRANCH.code,
      name: SECOND_BRANCH.name,
      addressLine: SECOND_BRANCH.addressLine,
      phone: SECOND_BRANCH.phone,
      receiptFooter: SELLER.receiptFooter,
      serviceChargeBp: 500,
      vatRateBp: 800,
      pricesIncludeVat: false,
      currency: "VND",
      timezone: "Asia/Ho_Chi_Minh",
    },
  });

  for (const station of SECOND_BRANCH.stations) {
    await prisma.station.upsert({
      where: { id: station.id },
      update: { name: station.name, sortOrder: station.sortOrder },
      create: { ...station, branchId: second.id },
    });
  }

  for (const table of SECOND_BRANCH.tables) {
    await prisma.restaurantTable.upsert({
      where: { id: table.id },
      update: { name: table.name, seats: table.seats, sortOrder: table.sortOrder, kind: table.kind },
      create: { ...table, branchId: second.id },
    });
  }

  for (const member of SECOND_BRANCH.staff) {
    const { pin, ...staffData } = member;

    await prisma.staff.upsert({
      where: { id: staffData.id },
      update: { name: staffData.name, role: staffData.role },
      create: { ...staffData, tenantId: tenant.id, branchId: second.id, pinHash: hashPin(pin) },
    });
  }

  for (const series of DOCUMENT_SERIES) {
    await prisma.documentCounter.upsert({
      where: { branchId_series: { branchId: second.id, series } },
      update: {},
      create: { branchId: second.id, series },
    });
  }
```

ใน `console.log` ต่อท้ายอาร์เรย์ (หลังบรรทัด `PIN พนักงาน dev`):

```ts
      `  เชน ${TENANT_SLUG} · สาขาที่สอง ${second.code} (${second.id}) tables=${SECOND_BRANCH.tables.length} ` +
        `staff=${SECOND_BRANCH.staff.map((s) => `${s.code}=${s.pin}`).join(" ")} · ยังไม่มีเมนู`,
```

- [ ] **Step 10: smoke/dev ที่หยิบ "สาขาแรก" ใช้ HQ แทน**

ใน `scripts/smoke-bill.ts` `scripts/smoke-menu.ts` `scripts/smoke-payment.ts` `scripts/smoke-receipt.ts`
`scripts/smoke-staff-meal.ts` — เปลี่ยนบรรทัด:

```ts
  const branch = await prisma.branch.findFirstOrThrow();
```

เป็น:

```ts
  const branch = await seedHqBranch();
```

และเพิ่ม import ในแต่ละไฟล์: `import { seedHqBranch } from "@/scripts/_shared/seed-branch";`

ใน `scripts/dev-emit-event.ts:41` เปลี่ยนเป็น `const branch = await seedHqBranch();` พร้อม import เดียวกัน

- [ ] **Step 11: ยืนยันว่าผ่าน**

Run: `npx tsc --noEmit && npx eslint`
Expected: ไม่มี error

Run: `npm run db:seed`
Expected: บรรทัด `เชน sen-vang · สาขาที่สอง Q7 ...`

Run: `npm run smoke:chain`
Expected: `PASS 6 · FAIL 0`

Run: smoke ทั้งหมด 18 ชุด (คำสั่งในหัวข้อ File Structure)
Expected: ทุกชุด `exit=0` · **เคส `otherBranch` ใน `smoke-shift` `smoke-reports` `smoke-table-move` ต้องขึ้น PASS จริง**
(ยืนยันด้วย `grep -n "สาขาอื่น\|ข้ามสาขา" /tmp/smoke-shift.log /tmp/smoke-reports.log`)

- [ ] **Step 12: Commit**

```bash
git add prisma/ lib/receipt.ts lib/server/staff-login-throttle.ts lib/server/staff-session.ts \
  lib/server/staff-admin.ts lib/i18n/ scripts/ package.json
git commit -m "Chain data: staff codes unique per chain, a second seeded branch"
```

---
### Task 2: ผูกเครื่องกับสาขา + ล็อกอินค้นเฉพาะสาขาของเครื่อง

**Files:**
- Create: `lib/server/signed-token.ts` · `lib/device-cookie.ts` · `lib/server/device-binding.ts` ·
  `lib/server/staff-login.ts` · `app/_actions/device.ts` · `components/device-setup-form.tsx` ·
  `components/staff-login-panel.tsx` · `scripts/dev-device-cookie.ts`
- Modify: `lib/server/staff-session.ts` · `lib/server/staff-session-store.ts:30-39` · `lib/rbac.ts` ·
  `lib/audit-log.ts` · `app/(admin)/admin/staff/[staffId]/page.tsx:45-50` ·
  `app/(pos)/pos/login/page.tsx` · `app/(kds)/kds/login/page.tsx` · `app/(admin)/admin/login/page.tsx` ·
  `lib/i18n/vi.ts` · `lib/i18n/en.ts` · `scripts/smoke-staff-session.ts` · `scripts/smoke-chain.ts` · `package.json`

**Interfaces:**
- Consumes (Task 1): `checkLoginThrottle/recordFailedLogin/clearLoginThrottle(tenantId, code)` · `Staff.tenantId` · `Tenant.slug`
- Produces:
  - `signPayload(payload: unknown): string` · `readSignedPayload(token: string): unknown`
  - `DEVICE_COOKIE = "pos_device"` · `DEVICE_COOKIE_MAX_AGE_DAYS = 400`
  - `type DeviceBinding = { branchId: string; tenantId: string; branchCode: string; branchName: string }`
  - `createDeviceToken(branch: { id: string; tenantId: string }): string`
  - `resolveDeviceToken(token: string | null | undefined): Promise<DeviceBinding | null>`
  - `type DeviceSetupInput = { tenantSlug: string; branchCode: string; staffCode: string; pin: string }`
  - `verifyDeviceSetup(input: DeviceSetupInput): Promise<DeviceSetupResult>`
    (`{ ok: true; branch: { id; tenantId; code; name }; staff: { id; name; role } } | { ok: false; errorKey; params? }`)
  - `authenticateStaff(device: DeviceBinding, staffCode: string, pin: string, screen: StaffScreen)`
    → `{ ok: true; staff: Staff & { branch: Branch }; session: StaffSession } | { ok: false; errorKey; params? }`
  - `canActInBranch(role: StaffRole, homeBranchId: string, branchId: string): boolean`
  - `canBindDevice(role: StaffRole, homeBranchId: string, branchId: string): boolean`
  - `readDeviceOnRequest(): Promise<DeviceBinding | null>` · `setUpDevice(input: DeviceSetupInput)`
  - `SESSION_REVOKE_REASONS.deviceRebind = "device_rebind"`
  - action `"device.bind"` ใน AuditLog

- [ ] **Step 1: เขียนเคสที่ยังไม่ผ่าน**

ใน `scripts/smoke-chain.ts` เพิ่ม import:

```ts
import { hashPin } from "@/lib/server/pin";
import { signPayload } from "@/lib/server/signed-token";
import {
  createDeviceToken,
  resolveDeviceToken,
  verifyDeviceSetup,
} from "@/lib/server/device-binding";
import { authenticateStaff } from "@/lib/server/staff-login";
import {
  MAX_FAILED_ATTEMPTS,
  clearLoginThrottle,
  recordFailedLogin,
} from "@/lib/server/staff-login-throttle";
import { createStaffToken } from "@/lib/server/staff-session";
```

ใต้ `const OTHER_SLUG = ...` เพิ่ม:

```ts
/** พนักงาน seed ที่ชุดนี้ใช้ — ล้าง session/log/ตัวนับของคนกลุ่มนี้ที่เกิด "ระหว่างรอบนี้" เท่านั้น */
const SEED_STAFF = {
  owner: { id: "seed-staff-owner", code: "001", pin: "1234" },
  cashierHq: { id: "seed-staff-cashier", code: "002", pin: "2345" },
  managerQ7: { id: "seed-q7-manager", code: "101", pin: "5678" },
  cashierQ7: { id: "seed-q7-cashier", code: "102", pin: "6789" },
};
const SEED_IDS = Object.values(SEED_STAFF).map((staff) => staff.id);
const SEED_CODES = Object.values(SEED_STAFF).map((staff) => staff.code);

/** ล้างของที่รอบนี้สร้างให้พนักงาน seed — ของเก่าก่อน `startedAt` ไม่แตะ */
async function cleanupRun(tenantId: string, startedAt: Date) {
  await prisma.staffSession.deleteMany({
    where: { staffId: { in: SEED_IDS }, createdAt: { gte: startedAt } },
  });
  await prisma.auditLog.deleteMany({
    where: {
      staffId: { in: SEED_IDS },
      createdAt: { gte: startedAt },
      action: { in: ["staff.login", "staff.login_failed", "device.bind"] },
    },
  });
  await prisma.staffLoginThrottle.deleteMany({ where: { tenantId, staffCode: { in: SEED_CODES } } });
}
```

ใน `main()` บรรทัดแรกเพิ่ม `const startedAt = new Date();` · ใน `finally` เพิ่ม
`await cleanupRun(hq.tenantId, startedAt);` **ก่อน** `await dropOtherChain();`

ต่อท้ายหัวข้อ 1 **ภายใน `try`** (หลังเคส "รหัสพนักงานเดียวกันในเชนอื่น = ได้"):

```ts
    console.log("\n── 2. ผูกเครื่องกับสาขา ──────────────────────────────────────────\n");

    const hqToken = createDeviceToken(hq);
    const hqDevice = await resolveDeviceToken(hqToken);
    check(
      "token เครื่องอ่านกลับเป็นสาขา HQ ได้",
      hqDevice?.branchId === hq.id && hqDevice.branchName === hq.name,
    );
    check("token ที่ถูกแก้ = ยังไม่ได้ตั้งเครื่อง", (await resolveDeviceToken(`${hqToken}x`)) === null);
    check("ไม่มี cookie = ยังไม่ได้ตั้งเครื่อง", (await resolveDeviceToken(undefined)) === null);

    const staffToken = createStaffToken({ jti: "x", sid: "x", bid: hq.id, exp: Date.now() + 60_000 });
    check(
      "token ของพนักงานใช้แทน token เครื่องไม่ได้ (กุญแจเดียวกัน)",
      (await resolveDeviceToken(staffToken)) === null,
    );

    const crossChain = signPayload({ typ: "device", bid: hq.id, tid: other.id, iat: Date.now() });
    check("token ที่เชนไม่ตรงกับสาขา = ใช้ไม่ได้", (await resolveDeviceToken(crossChain)) === null);

    const closedBranch = await prisma.branch.create({
      data: {
        tenantId: other.id,
        code: "X2",
        name: "X2",
        isActive: false,
        currency: "VND",
        timezone: "Asia/Ho_Chi_Minh",
      },
    });
    check(
      "สาขาที่ถูกปิด = เครื่องใช้ไม่ได้",
      (await resolveDeviceToken(createDeviceToken(closedBranch))) === null,
    );

    const setup = (staff: { code: string; pin: string }, branchCode: string, slug = SEED_TENANT_SLUG) =>
      verifyDeviceSetup({ tenantSlug: slug, branchCode, staffCode: staff.code, pin: staff.pin });

    const ownerQ7 = await setup(SEED_STAFF.owner, "Q7");
    check(
      "เจ้าของเชนตั้งเครื่องให้ Q7 ได้",
      ownerQ7.ok && ownerQ7.branch.id === q7.id,
      ownerQ7.ok ? "" : ownerQ7.errorKey,
    );
    const ownerHq = await setup(SEED_STAFF.owner, "hq");
    check("เจ้าของเชนตั้งเครื่องให้ HQ ได้ (รหัสสาขาตัวเล็กก็ได้)", ownerHq.ok && ownerHq.branch.id === hq.id);
    const managerOwn = await setup(SEED_STAFF.managerQ7, "Q7");
    check("ผู้จัดการตั้งเครื่องให้สาขาตัวเองได้", managerOwn.ok, managerOwn.ok ? "" : managerOwn.errorKey);

    const refusals = [
      await setup(SEED_STAFF.managerQ7, "HQ"),
      await setup(SEED_STAFF.cashierHq, "HQ"),
      await setup(SEED_STAFF.owner, "HQ", "no-such-chain"),
      await setup(SEED_STAFF.owner, "ZZ"),
      await setup({ code: SEED_STAFF.owner.code, pin: "0000" }, "HQ"),
    ];
    check("ผู้จัดการตั้งเครื่องให้สาขาอื่นไม่ได้", !refusals[0].ok);
    check("แคชเชียร์ตั้งเครื่องไม่ได้", !refusals[1].ok);
    check("รหัสเชนผิด = ไม่ได้", !refusals[2].ok);
    check("รหัสสาขาผิด = ไม่ได้", !refusals[3].ok);
    check("PIN ผิด = ไม่ได้", !refusals[4].ok);
    check(
      "ทุกกรณีที่ปฏิเสธใช้ข้อความเดียวกัน (ไม่บอกว่าข้อไหนผิด)",
      refusals.every((result) => !result.ok && result.errorKey === "error.device_setup_invalid"),
      refusals.map((result) => (result.ok ? "ok" : result.errorKey)).join(","),
    );

    const ownerThrottle = await prisma.staffLoginThrottle.findUnique({
      where: { tenantId_staffCode: { tenantId: hq.tenantId, staffCode: SEED_STAFF.owner.code } },
    });
    check(
      "PIN ผิดตอนตั้งเครื่องนับรวมกับตัวนับล็อกอิน",
      ownerThrottle?.failedCount === 1,
      String(ownerThrottle?.failedCount),
    );

    const empty = await verifyDeviceSetup({ tenantSlug: "", branchCode: "", staffCode: "", pin: "" });
    check("ช่องว่าง = ข้อความให้กรอกให้ครบ", !empty.ok && empty.errorKey === "error.device_setup_fields_required");

    check(
      "ตั้งเครื่องสำเร็จเขียน AuditLog device.bind ในสาขาปลายทาง",
      (await prisma.auditLog.count({
        where: {
          action: "device.bind",
          branchId: q7.id,
          staffId: SEED_STAFF.owner.id,
          createdAt: { gte: startedAt },
        },
      })) > 0,
    );

    await clearLoginThrottle(hq.tenantId, SEED_STAFF.owner.code);

    console.log("\n── 3. ล็อกอินค้นเฉพาะสาขาของเครื่อง ─────────────────────────────\n");

    const q7Device = (await resolveDeviceToken(createDeviceToken(q7)))!;

    const wrongBranch = await authenticateStaff(
      hqDevice!,
      SEED_STAFF.cashierQ7.code,
      SEED_STAFF.cashierQ7.pin,
      "pos",
    );
    check(
      "แคชเชียร์ของ Q7 ที่เครื่อง HQ = ข้อความเดียวกับ PIN ผิด",
      !wrongBranch.ok && wrongBranch.errorKey === "error.bad_pin",
      wrongBranch.ok ? "ผ่าน ซึ่งไม่ควรผ่าน" : wrongBranch.errorKey,
    );
    const wrongBranchThrottle = await prisma.staffLoginThrottle.findUnique({
      where: { tenantId_staffCode: { tenantId: hq.tenantId, staffCode: SEED_STAFF.cashierQ7.code } },
    });
    check("ล็อกอินผิดสาขานับเป็นครั้งที่ผิด", wrongBranchThrottle?.failedCount === 1);

    const failedLog = await prisma.auditLog.findFirst({
      where: { action: "staff.login_failed", staffId: SEED_STAFF.cashierQ7.id, createdAt: { gte: startedAt } },
    });
    check(
      "log ของครั้งที่ผิดสาขาอยู่ในสาขาของเครื่อง และบอกเหตุผล",
      failedLog?.branchId === hq.id &&
        (failedLog.metadata as { reason?: string } | null)?.reason === "other_branch",
    );

    const ownerAtQ7 = await authenticateStaff(q7Device, SEED_STAFF.owner.code, SEED_STAFF.owner.pin, "admin");
    check(
      "เจ้าของเชนล็อกอินที่เครื่อง Q7 ได้ session ของ Q7",
      ownerAtQ7.ok && ownerAtQ7.session.branchId === q7.id,
      ownerAtQ7.ok ? ownerAtQ7.session.branchId : ownerAtQ7.errorKey,
    );
    const managerAtQ7 = await authenticateStaff(
      q7Device,
      SEED_STAFF.managerQ7.code,
      SEED_STAFF.managerQ7.pin,
      "pos",
    );
    check("ผู้จัดการ Q7 ล็อกอินที่เครื่อง Q7 ได้", managerAtQ7.ok && managerAtQ7.session.branchId === q7.id);

    const otherStaff = await prisma.staff.create({
      data: {
        tenantId: other.id,
        branchId: otherBranch.id,
        code: "777",
        name: "คนละเชน",
        role: "OWNER",
        pinHash: hashPin("7777"),
      },
    });
    const foreign = await authenticateStaff(hqDevice!, otherStaff.code, "7777", "pos");
    check("เจ้าของเชนอื่นล็อกอินที่เครื่องของเชนนี้ไม่ได้", !foreign.ok && foreign.errorKey === "error.bad_pin");

    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(hq.tenantId, SEED_STAFF.managerQ7.code);
    }
    const lockedLogin = await authenticateStaff(
      q7Device,
      SEED_STAFF.managerQ7.code,
      SEED_STAFF.managerQ7.pin,
      "pos",
    );
    check(
      "ถูกล็อกแล้ว PIN ถูกก็เข้าไม่ได้",
      !lockedLogin.ok && lockedLogin.errorKey.startsWith("error.locked_out."),
      lockedLogin.ok ? "" : lockedLogin.errorKey,
    );
    const lockedSetup = await setup(SEED_STAFF.managerQ7, "Q7");
    check(
      "ตัวนับเดียวกันกันการตั้งเครื่องด้วย",
      !lockedSetup.ok && lockedSetup.errorKey.startsWith("error.locked_out."),
    );
    await clearLoginThrottle(hq.tenantId, SEED_STAFF.managerQ7.code);
```

แก้ `scripts/smoke-staff-session.ts`:
- import: ลบ `import { loginStaff } from "@/lib/server/staff-session";` แล้วเพิ่ม
  `import { createDeviceToken, resolveDeviceToken } from "@/lib/server/device-binding";` และ
  `import { authenticateStaff } from "@/lib/server/staff-login";`
- ใต้ `const tenantId = cashier.tenantId;` เพิ่ม
  `const device = (await resolveDeviceToken(createDeviceToken(cashier.branch)))!;`
- สามจุด `loginStaff(X, Y, "pos")` → `authenticateStaff(device, X, Y, "pos")`
- ย่อหน้าคอมเมนต์หัวไฟล์ที่ขึ้นต้นด้วย "ทดสอบ `loginStaff()` ได้เฉพาะ **เส้นทางที่ผิด**" แทนที่ทั้งย่อหน้าด้วย:

```ts
 * ทดสอบผ่าน `authenticateStaff()` ซึ่งเป็นตรรกะล็อกอินทั้งหมดที่ไม่แตะ cookie (ก้อนเชน)
 * — `loginStaff()` เหลือแค่อ่าน/เขียน cookie ซึ่งเรียกนอก request ของ Next ไม่ได้
```

- [ ] **Step 2: ยืนยันว่ายังไม่ผ่าน**

Run: `npx tsc --noEmit`
Expected: FAIL — `Cannot find module '@/lib/server/device-binding'` (และ `staff-login`, `signed-token`)

- [ ] **Step 3: ย้ายการเซ็นลายเซ็นไปไฟล์กลาง**

สร้าง `lib/server/signed-token.ts`:

```ts
import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * เซ็น/อ่าน payload ด้วย HMAC-SHA256 + `AUTH_SECRET` — **ที่เดียวของทั้งระบบ**
 *
 * ย้ายมาจาก staff-session.ts ตอนก้อนเชน เพราะ cookie ของเครื่อง (device-binding.ts)
 * ใช้กุญแจและรูปแบบเดียวกัน — โค้ดเซ็นลายเซ็นสองสำเนาคือสองที่ที่วันหนึ่งจะเพี้ยนออกจากกัน
 *
 * รูปแบบ: base64url(JSON).base64url(hmac)
 *
 * ⚠ ไฟล์นี้ตอบได้แค่ "เราเซ็นเองจริง" — **ผู้เรียกต้องตรวจรูปร่าง payload เองเสมอ**
 * token พนักงานกับ token เครื่องใช้กุญแจเดียวกัน ตัวที่กันไม่ให้ยัดสลับช่องกันได้คือ
 * การตรวจฟิลด์ (`jti` ของพนักงาน · `typ: "device"` ของเครื่อง) — มีเทสต์ใน smoke:chain
 */

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("ไม่พบ AUTH_SECRET (หรือสั้นเกินไป) — ดูวิธีสร้างค่าใหม่ที่ .env.example");
  }

  return secret;
}

const sign = (data: string) => createHmac("sha256", authSecret()).update(data).digest("base64url");

export function signPayload(payload: unknown): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** คืน payload ที่ลายเซ็นผ่าน — `null` เมื่อรูปแบบผิด ลายเซ็นไม่ตรง หรือ JSON อ่านไม่ออก */
export function readSignedPayload(token: string): unknown {
  const [body, signature] = token.split(".");

  if (!body || !signature) {
    return null;
  }

  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);

  // เทียบลายเซ็นแบบ timing-safe เหมือนตอนเทียบ PIN
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    return null;
  }
}
```

ใน `lib/server/staff-session.ts`:
- ลบ `import { createHmac, timingSafeEqual } from "node:crypto";` แล้วเพิ่ม
  `import { readSignedPayload, signPayload } from "@/lib/server/signed-token";`
- ลบฟังก์ชัน `authSecret()` และ `const sign = ...`
- แทนที่ `createStaffToken` และ `readToken` ด้วย:

```ts
export function createStaffToken(payload: StaffTokenPayload): string {
  return signPayload(payload);
}

function readToken(token: string): StaffTokenPayload | null {
  const payload = readSignedPayload(token) as Partial<StaffTokenPayload> | null;

  // ไม่มี jti = cookie รุ่นก่อนบทที่ 13b หรือ token ของเครื่องที่ถูกยัดมาผิดช่อง — ใช้ไม่ได้
  if (
    !payload ||
    typeof payload.jti !== "string" ||
    typeof payload.sid !== "string" ||
    typeof payload.bid !== "string" ||
    typeof payload.exp !== "number" ||
    payload.exp <= Date.now()
  ) {
    return null;
  }

  return payload as StaffTokenPayload;
}
```

- [ ] **Step 4: สิทธิ์ใหม่สองตัวใน `lib/rbac.ts`**

ต่อท้ายไฟล์:

```ts
/**
 * คนนี้ทำงานในสาขานี้ได้ไหม (ก้อนเชน) — **ที่เดียวของทั้งระบบ**
 *
 * เจ้าของเชนทำงานได้ทุกสาขาในเชนตัวเอง · ตำแหน่งอื่นทำงานได้เฉพาะสาขาบ้าน
 * ใช้ทั้งตอนล็อกอิน (staff-login.ts) และทุก request (loadActiveStaffSession)
 *
 * ⚠ ฟังก์ชันนี้ไม่เห็น tenantId — **ผู้เรียกต้องตรวจเองว่าสาขาอยู่เชนเดียวกับพนักงาน**
 */
export function canActInBranch(role: StaffRole, homeBranchId: string, branchId: string): boolean {
  return role === "OWNER" || homeBranchId === branchId;
}

/**
 * ตั้งเครื่องให้สาขาได้ไหม (ก้อนเชน · spec §5.2)
 *
 * แคบกว่า `canActInBranch()` โดยตั้งใจ — แคชเชียร์ทำงานที่สาขาตัวเองได้ แต่ **ต้องไม่
 * เปลี่ยนโน้ตบุ๊กที่บ้านให้เป็นเครื่องของร้านเองได้** คนที่ตัดสินว่าเครื่องไหนเป็นของร้าน
 * คือคนที่รับผิดชอบสาขา
 */
export function canBindDevice(role: StaffRole, homeBranchId: string, branchId: string): boolean {
  if (role === "OWNER") {
    return true;
  }

  return role === "MANAGER" && homeBranchId === branchId;
}
```

- [ ] **Step 5: cookie เครื่อง + ตัวตรวจการตั้งเครื่อง**

สร้าง `lib/device-cookie.ts`:

```ts
/**
 * cookie ที่บอกว่าเบราว์เซอร์นี้เป็น "เครื่องของสาขาไหน" (ก้อนเชน · spec §5.2)
 *
 * แยกไฟล์และไม่มี `server-only` ด้วยเหตุผลเดียวกับ lib/staff-session-cookie.ts
 *
 * **ใบเดียวใช้ทั้งสามจอ** ต่างจาก session ที่แยกใบต่อจอ — session ตอบว่า "ใครกดอยู่"
 * ซึ่งต่างกันได้ในแต่ละจอ ส่วนคำถาม "เครื่องนี้อยู่ร้านไหน" มีคำตอบเดียวไม่ว่าเปิดจอไหน
 */
export const DEVICE_COOKIE = "pos_device";

/** Chrome ตัดอายุ cookie ที่ 400 วันอยู่แล้ว ตั้งยาวกว่านี้ไม่มีผล */
export const DEVICE_COOKIE_MAX_AGE_DAYS = 400;
```

สร้าง `lib/server/device-binding.ts`:

```ts
import "server-only";

import type { StaffRole } from "@/lib/generated/prisma/enums";
import { countKey, type MessageParams } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";
import { canBindDevice } from "@/lib/rbac";
import { clientIp } from "@/lib/server/client-ip";
import { prisma } from "@/lib/server/db";
import { verifyPin } from "@/lib/server/pin";
import { readSignedPayload, signPayload } from "@/lib/server/signed-token";
import {
  MAX_FAILED_ATTEMPTS,
  checkLoginThrottle,
  clearLoginThrottle,
  recordFailedLogin,
} from "@/lib/server/staff-login-throttle";

/**
 * ผูกเครื่องกับสาขา (ก้อนเชน · spec §5.2) — ส่วนที่ **ไม่แตะ cookie**
 *
 * ตัวที่อ่าน/เขียน cookie จริงอยู่ที่ lib/server/staff-session.ts (`readDeviceOnRequest`
 * / `setUpDevice`) แยกไว้ด้วยเหตุผลเดียวกับ staff-session-store.ts: `cookies()` เรียกนอก
 * request ของ Next ไม่ได้ ตรรกะที่อยู่ปนกับมันจึงทดสอบไม่ได้เลย
 *
 * ── ทำไมต้องมี ──────────────────────────────────────────────────────────
 * รหัสพนักงานไม่ซ้ำ **ทั้งเชน** แต่พนักงานส่วนใหญ่ทำงานได้สาขาเดียว หน้าล็อกอินจึงต้องรู้
 * ว่าตัวเองอยู่ร้านไหนก่อนมีใครล็อกอิน — และคำตอบนั้นต้อง **ไม่ใช่ลิสต์ร้านให้เลือก**
 * (แจกชื่อทุกร้านในระบบให้คนนอก) และ **ไม่ใช่ช่องให้พิมพ์ทุกครั้ง** (หน้าร้านสลับคนทุกไม่กี่นาที)
 */

export type DeviceBinding = {
  branchId: string;
  tenantId: string;
  branchCode: string;
  branchName: string;
};

type DeviceTokenPayload = { typ: "device"; bid: string; tid: string; iat: number };

export function createDeviceToken(branch: { id: string; tenantId: string }): string {
  const payload: DeviceTokenPayload = {
    typ: "device",
    bid: branch.id,
    tid: branch.tenantId,
    iat: Date.now(),
  };

  return signPayload(payload);
}

/**
 * เครื่องนี้เป็นของสาขาไหน — `null` = ถือว่ายังไม่ได้ตั้ง
 *
 * ครบสามชั้น: ลายเซ็นผ่าน · payload เป็นของเครื่องจริง (`typ`) · สาขายังเปิดอยู่และอยู่เชนที่
 * token บอก — สาขาที่ถูกปิดทีหลังทำให้ทุกเครื่องของสาขานั้นกลับไปหน้าตั้งเครื่องเอง
 */
export async function resolveDeviceToken(
  token: string | null | undefined,
): Promise<DeviceBinding | null> {
  if (!token) {
    return null;
  }

  const payload = readSignedPayload(token) as Partial<DeviceTokenPayload> | null;

  if (
    !payload ||
    payload.typ !== "device" ||
    typeof payload.bid !== "string" ||
    typeof payload.tid !== "string"
  ) {
    return null;
  }

  const branch = await prisma.branch.findFirst({
    where: { id: payload.bid, tenantId: payload.tid, isActive: true },
    select: { id: true, tenantId: true, code: true, name: true },
  });

  return branch
    ? {
        branchId: branch.id,
        tenantId: branch.tenantId,
        branchCode: branch.code,
        branchName: branch.name,
      }
    : null;
}

export type DeviceSetupInput = {
  tenantSlug: string;
  branchCode: string;
  staffCode: string;
  pin: string;
};

export type DeviceSetupResult =
  | {
      ok: true;
      branch: { id: string; tenantId: string; code: string; name: string };
      staff: { id: string; name: string; role: StaffRole };
    }
  | { ok: false; errorKey: MessageKey; params?: MessageParams };

/**
 * ตรวจการตั้งเครื่อง — ผ่านเมื่อคนกรอกเป็นเจ้าของเชน หรือผู้จัดการของสาขานั้น
 *
 * ผิดข้อไหนก็ตามได้ **ข้อความเดียว** (`error.device_setup_invalid`) — ไม่บอกว่ารหัสเชน/
 * รหัสสาขามีจริงไหม และไม่บอกว่า PIN ถูกแต่ตำแหน่งไม่พอ (ท่าเดียวกับหน้าล็อกอิน)
 * · ตรวจตัวนับ PIN ผิด **ก่อน** ตรวจ PIN และนับรวมกับตัวนับของการล็อกอิน
 */
export async function verifyDeviceSetup(input: DeviceSetupInput): Promise<DeviceSetupResult> {
  const slug = input.tenantSlug.trim().toLowerCase();
  const branchCode = input.branchCode.trim().toUpperCase();
  const staffCode = input.staffCode.trim();

  if (!slug || !branchCode || !staffCode || !input.pin) {
    return { ok: false, errorKey: "error.device_setup_fields_required" };
  }

  const invalid: DeviceSetupResult = { ok: false, errorKey: "error.device_setup_invalid" };

  const tenant = await prisma.tenant.findUnique({ where: { slug }, select: { id: true } });

  if (!tenant) {
    return invalid;
  }

  const throttle = await checkLoginThrottle(tenant.id, staffCode);

  if (throttle.locked) {
    return {
      ok: false,
      errorKey: countKey("error.locked_out", throttle.minutesLeft),
      params: { count: throttle.minutesLeft },
    };
  }

  const [branch, staff] = await Promise.all([
    prisma.branch.findFirst({
      where: { tenantId: tenant.id, code: branchCode, isActive: true },
      select: { id: true, tenantId: true, code: true, name: true },
    }),
    prisma.staff.findFirst({
      where: { tenantId: tenant.id, code: staffCode, isActive: true },
      select: { id: true, name: true, role: true, branchId: true, pinHash: true },
    }),
  ]);

  // รหัสที่ไม่มีอยู่จริงไม่มีแถวให้นับ — กันการไล่สุ่มรหัสต้องเป็น rate limit ระดับ IP (งานก่อน deploy)
  if (!staff) {
    return invalid;
  }

  const ipAddress = await clientIp();

  if (!verifyPin(input.pin, staff.pinHash)) {
    const attempt = await recordFailedLogin(tenant.id, staffCode);

    await prisma.auditLog.create({
      data: {
        branchId: staff.branchId,
        staffId: staff.id,
        action: "staff.login_failed",
        entityType: "staff",
        entityId: staff.id,
        ipAddress,
        metadata: {
          staffCode,
          screen: "device_setup",
          attempt,
          locked: attempt >= MAX_FAILED_ATTEMPTS,
        },
      },
    });

    return invalid;
  }

  // PIN ถูกแต่ไม่มีสิทธิ์ตั้งเครื่องให้สาขานี้ — ไม่นับเป็นการเดา PIN แต่ตอบข้อความเดียวกัน
  if (!branch || !canBindDevice(staff.role, staff.branchId, branch.id)) {
    return invalid;
  }

  await clearLoginThrottle(tenant.id, staffCode);

  await prisma.auditLog.create({
    data: {
      branchId: branch.id,
      staffId: staff.id,
      action: "device.bind",
      entityType: "branch",
      entityId: branch.id,
      ipAddress,
      metadata: { staffCode, role: staff.role, branchCode: branch.code },
    },
  });

  return { ok: true, branch, staff: { id: staff.id, name: staff.name, role: staff.role } };
}
```

- [ ] **Step 6: ตรรกะล็อกอินที่ไม่แตะ cookie**

ใน `lib/server/staff-session-store.ts` ต่อท้ายอ็อบเจกต์ `SESSION_REVOKE_REASONS` (ก่อน `} as const;`):

```ts
  /** เครื่องถูกตั้งให้สาขาอื่น — session ที่ค้างในเบราว์เซอร์เป็นของสาขาเดิม (ก้อนเชน) */
  deviceRebind: "device_rebind",
```

สร้าง `lib/server/staff-login.ts`:

```ts
import "server-only";

import { countKey } from "@/lib/i18n/translate";
import { canActInBranch, type StaffScreen } from "@/lib/rbac";
import { clientIp } from "@/lib/server/client-ip";
import { prisma } from "@/lib/server/db";
import type { DeviceBinding } from "@/lib/server/device-binding";
import { verifyPin } from "@/lib/server/pin";
import {
  MAX_FAILED_ATTEMPTS,
  checkLoginThrottle,
  clearLoginThrottle,
  recordFailedLogin,
} from "@/lib/server/staff-login-throttle";
import { createStaffSession, purgeExpiredStaffSessions } from "@/lib/server/staff-session-store";

/**
 * ตรรกะล็อกอินทั้งหมดที่ **ไม่แตะ cookie** (ก้อนเชน — แยกออกจาก staff-session.ts)
 *
 * ค้นพนักงานเฉพาะในเชนของเครื่อง แล้วผ่านเมื่อเป็นคนของสาขาเครื่องหรือเป็นเจ้าของเชน
 * (`canActInBranch`) — คนของสาขาอื่นได้ข้อความเดียวกับ PIN ผิดและนับเป็นครั้งที่ผิด
 * เพื่อไม่ให้หน้าล็อกอินกลายเป็นที่ไล่ถามว่ารหัสไหนมีอยู่ที่สาขาอื่น
 *
 * session ที่ออกให้เป็นของ **สาขาเครื่อง** ไม่ใช่สาขาบ้าน — เจ้าของที่ยืนอยู่ที่ Q7
 * กดอะไรก็ต้องลงบัญชีของ Q7
 */
export async function authenticateStaff(
  device: DeviceBinding,
  staffCode: string,
  pin: string,
  screen: StaffScreen,
) {
  const code = staffCode.trim();

  if (!code || !pin) {
    return { ok: false as const, errorKey: "error.pin_fields_required" as const };
  }

  // ข้อความเดียวกันทั้งรหัสไม่มีจริง · PIN ผิด · ผิดสาขา
  const invalid = { ok: false as const, errorKey: "error.bad_pin" as const };

  const staff = await prisma.staff.findFirst({
    where: { tenantId: device.tenantId, code, isActive: true },
    include: { branch: true },
  });

  if (!staff) {
    return invalid;
  }

  const throttle = await checkLoginThrottle(device.tenantId, code);

  if (throttle.locked) {
    return {
      ok: false as const,
      errorKey: countKey("error.locked_out", throttle.minutesLeft),
      params: { count: throttle.minutesLeft },
    };
  }

  const ipAddress = await clientIp();

  // ตรวจ PIN ทุกครั้งแม้จะรู้แล้วว่าผิดสาขา — ไม่งั้นเวลาที่ใช้ตอบจะบอกได้ว่ารหัสนี้อยู่สาขาอื่น
  const pinOk = verifyPin(pin, staff.pinHash);
  const allowedHere = canActInBranch(staff.role, staff.branchId, device.branchId);

  if (!pinOk || !allowedHere) {
    const attempt = await recordFailedLogin(device.tenantId, code);

    // ตารางนี้เขียนอย่างเดียว ห้าม update/delete — เป็นหลักฐานเวลามีคนไล่สุ่ม PIN
    // `reason` ใส่เฉพาะเมื่อ PIN ถูกแต่ผิดสาขา — PIN ผิดด้วยคือการกรอกผิดธรรมดา
    await prisma.auditLog.create({
      data: {
        branchId: device.branchId,
        staffId: staff.id,
        action: "staff.login_failed",
        entityType: "staff",
        entityId: staff.id,
        ipAddress,
        metadata: {
          staffCode: code,
          screen,
          attempt,
          locked: attempt >= MAX_FAILED_ATTEMPTS,
          ...(pinOk ? { reason: "other_branch" } : {}),
        },
      },
    });

    return invalid;
  }

  await clearLoginThrottle(device.tenantId, code);

  const session = await createStaffSession({
    staffId: staff.id,
    branchId: device.branchId,
    screen,
    ipAddress,
  });

  await prisma.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } });

  /**
   * บันทึกการเข้าที่ **สำเร็จ** ด้วย ไม่ใช่เฉพาะที่ผิด (spec §26 Login history) —
   * คำถามสำคัญที่สุดตอนสืบสวนคือ "ตอนที่บิลนั้นถูกยกเลิก ใครล็อกอินอยู่บ้าง"
   */
  await prisma.auditLog.create({
    data: {
      branchId: device.branchId,
      staffId: staff.id,
      action: "staff.login",
      entityType: "staff_session",
      entityId: session.id,
      ipAddress,
      metadata: { staffCode: code, screen, role: staff.role },
    },
  });

  // เก็บกวาดของเก่าแบบเงียบ ๆ — ล้มเหลวก็ไม่ควรทำให้การล็อกอินล้มตาม
  void purgeExpiredStaffSessions().catch(() => {});

  return { ok: true as const, staff, session };
}
```

- [ ] **Step 7: ชั้นบางที่แตะ cookie ใน `lib/server/staff-session.ts`**

imports: ลบตัวที่ไม่ได้ใช้แล้วหลังแก้ (`countKey` · `clientIp` · `prisma` · `verifyPin` ·
`MAX_FAILED_ATTEMPTS` · `checkLoginThrottle` · `clearLoginThrottle` · `recordFailedLogin` ·
`createStaffSession` · `purgeExpiredStaffSessions` — eslint บอกครบ) แล้วเพิ่ม:

```ts
import { DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE_DAYS } from "@/lib/device-cookie";
import {
  createDeviceToken,
  resolveDeviceToken,
  verifyDeviceSetup,
  type DeviceBinding,
  type DeviceSetupInput,
} from "@/lib/server/device-binding";
import { authenticateStaff } from "@/lib/server/staff-login";
```

แทนที่ฟังก์ชัน `loginStaff` ทั้งตัว (รวมคอมเมนต์เหนือมัน) ด้วย:

```ts
/**
 * ล็อกอินบน "เครื่องที่ตั้งแล้ว" แล้วออก session ให้หน้าจอนั้นหน้าจอเดียว
 *
 * ตรรกะทั้งหมดอยู่ที่ `authenticateStaff()` (lib/server/staff-login.ts) — ที่นี่ทำแค่
 * อ่าน cookie ของเครื่อง แล้วเขียน cookie ของ session กับ "คนล่าสุดที่ใช้เครื่องนี้"
 *
 * ล็อกอินเข้าจอครัวไม่แตะ session ของเครื่อง POS ที่เปิดค้างอยู่ในเบราว์เซอร์เดียวกัน
 */
export async function loginStaff(staffCode: string, pin: string, screen: StaffScreen) {
  const device = await readDeviceOnRequest();

  if (!device) {
    return { ok: false as const, errorKey: "error.device_not_set_up" as const };
  }

  const result = await authenticateStaff(device, staffCode, pin, screen);

  if (!result.ok) {
    return result;
  }

  const { staff, session } = result;
  const store = await cookies();

  store.set(
    STAFF_SESSION_COOKIES[screen],
    createStaffToken({
      jti: session.id,
      sid: staff.id,
      bid: session.branchId,
      exp: session.expiresAt.getTime(),
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: session.expiresAt,
    },
  );

  /**
   * จำไว้ว่าใครใช้เครื่องนี้ล่าสุด เพื่อโชว์บนหน้าล็อกจอครั้งถัดไป
   *
   * อยู่คนละ cookie กับ session โดยตั้งใจ เพราะอายุคนละแบบ: session ต้องหมดใน
   * 8 ชั่วโมง (กะเดียว) แต่ชื่อคนล่าสุดต้องอยู่ข้ามกะ
   */
  store.set(
    lastStaffCookieName(screen),
    encodeLastStaff({ name: staff.name, role: staff.role, at: Date.now() }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: LAST_STAFF_TTL_DAYS * 24 * 60 * 60,
    },
  );

  return { ok: true as const, staff, sessionId: session.id };
}

/** เครื่องนี้เป็นของสาขาไหน — `null` = ยังไม่ได้ตั้ง / cookie ปลอม / สาขาถูกปิด */
export async function readDeviceOnRequest(): Promise<DeviceBinding | null> {
  const store = await cookies();
  return resolveDeviceToken(store.get(DEVICE_COOKIE)?.value);
}

/**
 * ตั้งเครื่องนี้ให้สาขา (spec เชน §5.2) — **ไม่ล็อกอินให้** พากลับหน้าล็อกอินเสมอ
 *
 * สำเร็จแล้วปิด session ทุกจอที่ค้างอยู่ในเบราว์เซอร์นี้ (ใบเก่าเป็นของสาขาเดิม) และล้างชื่อ
 * "คนล่าสุดที่ใช้เครื่องนี้" (ชื่อคนของอีกสาขาจะหลอกคนที่มารับกะ) · ล้มเหลว = ไม่แตะอะไรเลย
 * เครื่องยังเป็นของสาขาเดิมต่อไป
 */
export async function setUpDevice(input: DeviceSetupInput) {
  const result = await verifyDeviceSetup(input);

  if (!result.ok) {
    return result;
  }

  const store = await cookies();

  for (const screen of Object.keys(STAFF_SESSION_COOKIES) as StaffScreen[]) {
    const token = store.get(STAFF_SESSION_COOKIES[screen])?.value;
    const payload = token ? readToken(token) : null;

    if (payload) {
      await revokeStaffSession(payload.jti, { reason: SESSION_REVOKE_REASONS.deviceRebind });
    }

    store.delete(STAFF_SESSION_COOKIES[screen]);
    store.delete(lastStaffCookieName(screen));
  }

  store.set(DEVICE_COOKIE, createDeviceToken(result.branch), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DEVICE_COOKIE_MAX_AGE_DAYS * 24 * 60 * 60,
  });

  return { ok: true as const, branch: result.branch };
}
```

- [ ] **Step 8: ป้ายของ action/เหตุผลใหม่**

`lib/audit-log.ts` ใน `AUDIT_ACTION_KEYS` ต่อจาก `"staff.login": ...`:

```ts
  "device.bind": "audit.action.device_bind",
```

(ไม่ใส่ใน `AUDIT_SENSITIVE_ACTIONS` — การตั้งเครื่องต้องใช้ PIN ของเจ้าของ/ผู้จัดการอยู่แล้ว
และไม่ได้ทำให้ร้านได้เงินน้อยลง ซึ่งเป็นเกณฑ์ของรายชื่อนั้น)

`app/(admin)/admin/staff/[staffId]/page.tsx` ใน `REVOKE_KEYS` ต่อจาก `deactivated: ...`:

```ts
  device_rebind: "revokeReason.device_rebind",
```

- [ ] **Step 9: ข้อความสองภาษา**

`lib/i18n/vi.ts` ต่อจากบรรทัด `"error.bad_pin": ...`:

```ts
  "error.device_not_set_up": "Máy này chưa được thiết lập cho nhà hàng nào — chủ chuỗi hoặc quản lý cần thiết lập trước",
  "error.device_setup_fields_required": "Vui lòng nhập đủ mã chuỗi, mã nhà hàng, mã nhân viên và PIN",
  "error.device_setup_invalid": "Thông tin không đúng, hoặc tài khoản này không được thiết lập máy cho nhà hàng đó",
```

`lib/i18n/en.ts` ต่อจากบรรทัด `"error.bad_pin": ...`:

```ts
  "error.device_not_set_up": "This device isn't set up for a restaurant yet — a chain owner or manager must set it up first",
  "error.device_setup_fields_required": "Enter the chain code, restaurant code, staff code and PIN",
  "error.device_setup_invalid": "Those details are wrong, or this account can't set up devices for that restaurant",
```

`lib/i18n/vi.ts` ต่อจากบรรทัด `"pin.lastUsed": ...`:

```ts
  "device.title": "Thiết lập máy",
  "device.intro": "Máy này chưa thuộc nhà hàng nào. Chủ chuỗi hoặc quản lý của nhà hàng nhập mã một lần — sau đó nhân viên chỉ cần mã nhân viên và PIN.",
  "device.changeIntro": "Đổi nhà hàng cho máy này. Máy vẫn thuộc nhà hàng hiện tại cho đến khi thiết lập mới thành công.",
  "device.tenantSlug": "Mã chuỗi nhà hàng",
  "device.branchCode": "Mã nhà hàng",
  "device.managerCode": "Mã nhân viên (chủ chuỗi hoặc quản lý)",
  "device.submit": "Thiết lập máy",
  "device.keep": "Giữ nhà hàng hiện tại",
  "device.branch": "Máy của nhà hàng",
  "device.change": "Đổi nhà hàng",
  "login.devDevice": "Mã chuỗi · nhà hàng dùng thử",
```

`lib/i18n/en.ts` ต่อจากบรรทัด `"pin.lastUsed": ...`:

```ts
  "device.title": "Set up this device",
  "device.intro": "This device doesn't belong to a restaurant yet. A chain owner or the restaurant's manager enters these codes once — after that, staff only need their staff code and PIN.",
  "device.changeIntro": "Move this device to another restaurant. It stays with the current restaurant until the new setup succeeds.",
  "device.tenantSlug": "Chain code",
  "device.branchCode": "Restaurant code",
  "device.managerCode": "Staff code (chain owner or manager)",
  "device.submit": "Set up device",
  "device.keep": "Keep the current restaurant",
  "device.branch": "This device belongs to",
  "device.change": "Change",
  "login.devDevice": "Dev chain · restaurant code",
```

ต่อจาก `"audit.action.staff_login": ...` — vi: `"audit.action.device_bind": "Thiết lập máy cho nhà hàng",` ·
en: `"audit.action.device_bind": "Device set up for a restaurant",`

ต่อจาก `"revokeReason.deactivated": ...` — vi: `"revokeReason.device_rebind": "Máy được chuyển sang nhà hàng khác",` ·
en: `"revokeReason.device_rebind": "Device moved to another restaurant",`

- [ ] **Step 10: รันเคสฝั่ง server**

Run: `npx tsc --noEmit && npx eslint`
Expected: ไม่มี error

Run: `npm run smoke:chain`
Expected: `PASS 32 · FAIL 0`

Run: `npm run smoke:staff-session`
Expected: `FAIL 0`

- [ ] **Step 11: action ตั้งเครื่องที่สามหน้าใช้ร่วมกัน**

สร้าง `app/_actions/device.ts` (โฟลเดอร์ขึ้นต้นด้วย `_` = ไม่เป็นเส้นทางของ App Router):

```ts
"use server";

import { redirect } from "next/navigation";

import { formError, type FormState } from "@/lib/form-state";
import type { StaffScreen } from "@/lib/rbac";
import { setUpDevice } from "@/lib/server/staff-session";

/**
 * ตั้งเครื่องให้สาขา (ก้อนเชน · spec §5.2) — action เดียวของทั้งสามหน้าล็อกอิน
 *
 * อยู่นอก route group เพราะไม่ใช่ของจอไหนจอหนึ่ง — cookie เครื่องใบเดียวใช้ทั้งสามจอ
 * สำเร็จแล้ว **พากลับหน้าล็อกอินของจอเดิม** ไม่ล็อกอินให้ (คนตั้งเครื่องไม่ใช่คนที่จะใช้เครื่อง)
 *
 * `screen` จากฟอร์มใช้แค่เลือกหน้าที่จะพากลับ ค่าที่ไม่รู้จักตกไปที่ POS — ไม่มีสิทธิ์อะไรผูกกับค่านี้
 */
const LOGIN_PATHS: Record<StaffScreen, string> = {
  pos: "/pos/login",
  kds: "/kds/login",
  admin: "/admin/login",
};

export async function deviceSetupAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const result = await setUpDevice({
    tenantSlug: String(formData.get("tenantSlug") ?? ""),
    branchCode: String(formData.get("branchCode") ?? ""),
    staffCode: String(formData.get("staffCode") ?? ""),
    pin: String(formData.get("pin") ?? ""),
  });

  if (!result.ok) {
    return formError(result);
  }

  const screen = String(formData.get("screen") ?? "");
  redirect(Object.hasOwn(LOGIN_PATHS, screen) ? LOGIN_PATHS[screen as StaffScreen] : LOGIN_PATHS.pos);
}
```

- [ ] **Step 12: ฟอร์มตั้งเครื่อง + แผงล็อกอิน**

สร้าง `components/device-setup-form.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useActionState } from "react";

import { deviceSetupAction } from "@/app/_actions/device";
import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import type { StaffScreen } from "@/lib/rbac";

/**
 * ฟอร์มตั้งเครื่องให้สาขา (ก้อนเชน · spec §5.2) — ใช้ร่วมกันทั้งสามหน้าล็อกอิน
 *
 * ช่อง PIN เป็น input ธรรมดา ไม่ใช่แป้นของ PinForm โดยตั้งใจ — งานนี้ทำครั้งเดียวต่อเครื่อง
 * โดยเจ้าของ/ผู้จัดการ ไม่ใช่งานที่ต้องกดเร็วทุกกะ
 * **ห้ามก๊อปไฟล์นี้ไปทำอีกใบต่อจอ** — จอที่ต่างกันมีแค่ `screen` ที่ action ใช้พากลับถูกหน้า
 */
export function DeviceSetupForm({
  screen,
  keepHref,
}: {
  screen: StaffScreen;
  /** ลิงก์ "ไม่เปลี่ยน" — null เมื่อเครื่องยังไม่เคยถูกตั้ง (ไม่มีอะไรให้กลับไป) */
  keepHref: string | null;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(deviceSetupAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex w-full flex-col gap-4">
      <input type="hidden" name="screen" value={screen} />

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("device.tenantSlug")}</span>
        <input
          name="tenantSlug"
          type="text"
          required
          autoComplete="off"
          autoCapitalize="none"
          maxLength={40}
          className="input h-14 text-[20px]"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("device.branchCode")}</span>
        <input
          name="branchCode"
          type="text"
          required
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={10}
          className="input h-14 text-[20px] uppercase"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("device.managerCode")}</span>
        <input
          name="staffCode"
          type="text"
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          className="input h-14 text-[20px]"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="kicker">{t("pin.pin")}</span>
        <input
          name="pin"
          type="password"
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          className="input h-14 text-[20px]"
        />
      </label>

      {state.status === "error" ? (
        <p role="alert" className="alert">
          {t(state.messageKey, state.params)}
        </p>
      ) : null}

      <SubmitButton pendingLabel={t("pin.checking")} className="btn btn-primary btn-block h-14 text-lg">
        {t("device.submit")}
      </SubmitButton>

      {keepHref ? (
        <Link href={keepHref} className="kicker text-center underline">
          {t("device.keep")}
        </Link>
      ) : null}
    </form>
  );
}
```

สร้าง `components/staff-login-panel.tsx`:

```tsx
import Link from "next/link";

import { DeviceSetupForm } from "@/components/device-setup-form";
import { PinForm } from "@/components/pin-form";
import type { FormState } from "@/lib/form-state";
import type { StaffScreen } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { readDeviceOnRequest, readLastStaffOnDevice } from "@/lib/server/staff-session";

/**
 * แผงขวาของหน้าล็อกอินทั้งสามจอ (ก้อนเชน) — ตัดสินว่าจะโชว์ "ฟอร์มตั้งเครื่อง" หรือ "แป้น PIN"
 *
 *   - เครื่องยังไม่ได้ตั้ง            → ฟอร์มตั้งเครื่อง (ล็อกอินยังไม่ได้ เพราะไม่รู้ว่าอยู่สาขาไหน)
 *   - ตั้งแล้ว + `?setup=1`         → ฟอร์มตั้งเครื่อง พร้อมลิงก์ "ไม่เปลี่ยน"
 *   - ตั้งแล้ว                      → ชื่อสาขาของเครื่อง + แป้น PIN
 *
 * ชื่อสาขาอยู่เหนือแป้นเสมอ — พนักงานที่ทำงานสองร้านต้องเห็นทันทีว่ายืนอยู่เครื่องของร้านไหน
 * รวมไว้ที่เดียวด้วยเหตุผลเดียวกับ PinForm: สามหน้าต่างกันแค่ action กับข้อความบนปุ่ม
 */
export async function StaffLoginPanel({
  screen,
  action,
  submitLabel,
  setup,
}: {
  screen: StaffScreen;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  submitLabel?: string;
  setup: boolean;
}) {
  const { t } = await getT();
  const device = await readDeviceOnRequest();
  const loginPath = `/${screen}/login`;

  if (!device || setup) {
    return (
      <div className="flex w-full flex-col gap-5">
        <div className="flex flex-col gap-2">
          <p className="display text-[26px]">{t("device.title")}</p>
          <p className="leading-relaxed text-[var(--color-neutral-700)]">
            {t(device ? "device.changeIntro" : "device.intro")}
          </p>
        </div>
        <DeviceSetupForm screen={screen} keepHref={device ? loginPath : null} />
      </div>
    );
  }

  const lastStaff = await readLastStaffOnDevice(screen);

  return (
    <div className="flex w-full flex-col gap-5">
      <div className="flex items-center justify-between gap-3 border-2 border-[var(--color-text)] px-4 py-3">
        <span className="flex min-w-0 flex-col">
          <span className="kicker">{t("device.branch")}</span>
          <span className="display truncate text-[16px]">{device.branchName}</span>
        </span>
        <Link href={`${loginPath}?setup=1`} className="kicker whitespace-nowrap underline">
          {t("device.change")}
        </Link>
      </div>

      <PinForm action={action} submitLabel={submitLabel} lastStaff={lastStaff} />
    </div>
  );
}
```

- [ ] **Step 13: สามหน้าล็อกอินใช้แผงกลาง**

`app/(pos)/pos/login/page.tsx`:
- imports: ลบ `PinForm` และ `readLastStaffOnDevice` · เพิ่ม `import { StaffLoginPanel } from "@/components/staff-login-panel";`
- ลายเซ็นฟังก์ชัน:

```tsx
export default async function PosLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  const { t } = await getT();
  const staff = await getCurrentStaff("pos");
  const { setup } = await searchParams;
```

- ลบบรรทัด `const lastStaff = await readLastStaffOnDevice("pos");`
- แทนที่ `<PinForm action={loginAction} lastStaff={lastStaff} />` ด้วย
  `<StaffLoginPanel screen="pos" action={loginAction} setup={setup === "1"} />`
- ใต้ `<div className="kicker flex flex-wrap justify-between gap-3">…</div>` ของคำใบ้ dev เพิ่ม:

```tsx
          <div className="kicker flex flex-wrap justify-between gap-3">
            <span>{t("login.devDevice")}</span>
            <span>sen-vang · HQ · Q7</span>
          </div>
```

- เพิ่มบรรทัดท้ายคอมเมนต์หัวฟังก์ชัน:
  `* ก้อนเชน: แผงขวาเป็น StaffLoginPanel — เครื่องที่ยังไม่ได้ตั้งจะเห็นฟอร์มตั้งเครื่องแทนแป้น PIN`

`app/(kds)/kds/login/page.tsx` — แก้แบบเดียวกันทุกข้อ (ชื่อฟังก์ชัน `KdsLoginPage`, `getCurrentStaff("kds")`)
แทนที่ `<PinForm action={kdsLoginAction} submitLabel={t("kds.login.submit")} lastStaff={lastStaff} />` ด้วย:

```tsx
          <StaffLoginPanel
            screen="kds"
            action={kdsLoginAction}
            submitLabel={t("kds.login.submit")}
            setup={setup === "1"}
          />
```

`app/(admin)/admin/login/page.tsx` — แก้แบบเดียวกัน (ชื่อฟังก์ชัน `AdminLoginPage`, `getCurrentStaff("admin")`)
แทนที่ `<PinForm action={adminLoginAction} ... />` ด้วย:

```tsx
          <StaffLoginPanel
            screen="admin"
            action={adminLoginAction}
            submitLabel={t("admin.login.submit")}
            setup={setup === "1"}
          />
```

- [ ] **Step 14: เครื่องมือ dev ออก cookie เครื่อง**

สร้าง `scripts/dev-device-cookie.ts`:

```ts
import "dotenv/config";

import { DEVICE_COOKIE } from "@/lib/device-cookie";
import { prisma } from "@/lib/server/db";
import { createDeviceToken } from "@/lib/server/device-binding";

/**
 * ออก cookie "เครื่องของสาขา" ไว้ทดสอบหน้าล็อกอินด้วย curl / audit:screens (ก้อนเชน)
 * (คู่กับ `dev:staff-cookie` ที่ออก session พนักงาน)
 *
 *     npm run -s dev:device-cookie HQ             # เชน sen-vang เป็นค่าเริ่มต้น
 *     npm run -s dev:device-cookie Q7 sen-vang
 *     curl -H "Cookie: pos_device=<token>" http://localhost:3002/pos/login
 *
 * ข้ามการตรวจ PIN ของเจ้าของ/ผู้จัดการทั้งหมด — ใช้ได้เฉพาะเครื่อง dev
 * token พิมพ์ออก stdout · ข้อความอื่นออก stderr (จึงเก็บใส่ตัวแปรใน shell ได้ตรง ๆ)
 */
async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("สคริปต์นี้ใช้ได้เฉพาะเครื่อง dev");
  }

  const branchCode = (process.argv[2] ?? "").trim().toUpperCase();
  const slug = (process.argv[3] ?? "sen-vang").trim().toLowerCase();

  if (!branchCode) {
    console.error("ใช้: npm run -s dev:device-cookie <รหัสสาขา> [รหัสเชน]");
    process.exit(1);
  }

  const branch = await prisma.branch.findFirst({
    where: { code: branchCode, tenant: { slug } },
    select: { id: true, tenantId: true, name: true, isActive: true },
  });

  if (!branch) {
    throw new Error(`ไม่พบสาขา ${branchCode} ในเชน ${slug}`);
  }

  if (!branch.isActive) {
    throw new Error(`สาขา ${branchCode} ถูกปิดอยู่ — cookie ของสาขาที่ปิดใช้ไม่ได้`);
  }

  console.error(`${branch.name} · cookie ${DEVICE_COOKIE}`);
  console.log(createDeviceToken(branch));
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
```

ใน `package.json` ต่อจาก `"dev:sell-bill": ...`:

```json
    "dev:device-cookie": "tsx --conditions=react-server scripts/dev-device-cookie.ts",
```

- [ ] **Step 15: ยืนยันกับเซิร์ฟเวอร์จริง**

Run: `npx tsc --noEmit && npx eslint && npm run build`
Expected: ผ่านทั้งหมด

Run (terminal แยก): `npm run start -- -p 3002`

Run:

```bash
export MSYS_NO_PATHCONV=1
TOKEN=$(npm run -s dev:device-cookie HQ)
for screen in pos kds admin; do
  echo "$screen no-device setup-form=$(curl -s http://localhost:3002/$screen/login | grep -c 'name="tenantSlug"')"
  echo "$screen device pin-form=$(curl -s -H "Cookie: pos_device=$TOKEN" http://localhost:3002/$screen/login | grep -c 'name="staffCode"')"
  echo "$screen device ?setup=1 setup-form=$(curl -s -H "Cookie: pos_device=$TOKEN" "http://localhost:3002/$screen/login?setup=1" | grep -c 'name="tenantSlug"')"
  curl -o /dev/null -s -w "$screen proxy %{http_code} %{redirect_url}\n" http://localhost:3002/$screen
done
curl -s -H "Cookie: pos_device=${TOKEN}x" http://localhost:3002/pos/login | grep -c 'name="tenantSlug"'
```

Expected:
- ทุกบรรทัด `setup-form=1` และ `pin-form=1`
- `pos proxy 307 http://localhost:3002/pos/login` (และ kds/admin ไปหน้าล็อกอินของตัวเอง)
- บรรทัดสุดท้าย `1` (cookie ที่ถูกแก้ = ขึ้นฟอร์มตั้งเครื่อง)

ทดสอบด้วยมือในเบราว์เซอร์ (หน้าต่างไม่ระบุตัวตน) ที่ `http://localhost:3002/admin/login`:
1. กรอก `sen-vang` · `HQ` · `002` · `2345` → ขึ้นข้อความ "ไม่ถูกต้อง" (แคชเชียร์ตั้งเครื่องไม่ได้)
2. กรอก `sen-vang` · `HQ` · `001` · `1234` → กลับหน้าล็อกอิน เห็น "Chi nhánh trung tâm" เหนือแป้น
3. ล็อกอิน `102` · `6789` → ข้อความ PIN ผิด (แคชเชียร์ Q7 ที่เครื่อง HQ)
4. ล็อกอิน `001` · `1234` → เข้าหลังร้านได้

- [ ] **Step 16: Commit**

```bash
git add lib/ app/_actions components/device-setup-form.tsx components/staff-login-panel.tsx \
  "app/(pos)/pos/login" "app/(kds)/kds/login" "app/(admin)/admin/login" \
  "app/(admin)/admin/staff/[staffId]/page.tsx" scripts/ package.json
git commit -m "Bind each device to one restaurant; login only searches that restaurant"
```

---

### Task 3: สาขาที่ session ทำงานอยู่ + ท่อ realtime ต้องบอกจอ

**Files:**
- Modify: `lib/server/staff-session-store.ts:63-86` · `lib/server/staff-session.ts` (`getCurrentStaff`) ·
  `lib/rbac.ts` · `app/api/realtime/route.ts:25-30,181-207` ·
  `app/(admin)/admin/menu/page.tsx:49` · `app/(admin)/admin/page.tsx:65` · `app/(admin)/admin/receipts/page.tsx:64` ·
  `app/(kds)/layout.tsx:55` · `app/(pos)/pos/counter/page.tsx:59` · `app/(pos)/pos/page.tsx:68` ·
  `app/(pos)/pos/shift/page.tsx:47` · `scripts/smoke-chain.ts`

**Interfaces:**
- Consumes (Task 2): `canActInBranch(role, homeBranchId, branchId)` · seed ids `seed-q7-table-c1`
- Produces:
  - `loadActiveStaffSession(sessionId: string, screen?: StaffScreen)` — เพิ่ม `branch` ของ session ในผลลัพธ์ และคืน `null`
    เมื่อสาขาปิด / คนละเชน / ไม่ใช่เจ้าของแต่ session ชี้สาขาอื่น
  - `toActingStaff(session)` → `Staff & { branch: Branch }` ที่ `branchId`/`branch` เป็นของ **session**
  - `getCurrentStaff(screen: StaffScreen)` — **`screen` บังคับแล้ว**
  - `isStaffScreen(value: string | null | undefined): value is StaffScreen`
  - `/api/realtime?screen=pos|kds|admin` (ไม่มี/ผิด = 401)

- [ ] **Step 1: เขียนเคสที่ยังไม่ผ่าน**

ใน `scripts/smoke-chain.ts` เพิ่ม import:

```ts
import { isStaffScreen } from "@/lib/rbac";
import { openTableByStaff } from "@/lib/server/pos";
import {
  createStaffSession,
  loadActiveStaffSession,
  toActingStaff,
} from "@/lib/server/staff-session-store";
```

ใต้ `const SEED_CODES = ...` เพิ่ม:

```ts
/** เจ้าของชั่วคราวที่ชุดนี้สร้างเพื่อทดสอบการลดตำแหน่ง — ห้ามแตะเจ้าของใน seed */
const TEMP_OWNER_CODE = "S-OWN";
const Q7_TABLE_ID = "seed-q7-table-c1";

/** ล้างรอบโต๊ะที่ชุดนี้เปิดที่ Q7 — ยังไม่มีออร์เดอร์/การรับเงิน จึงลบรอบได้ตรง ๆ */
async function resetQ7Table() {
  await prisma.tableSession.deleteMany({ where: { tableId: Q7_TABLE_ID } });
  await prisma.restaurantTable.update({ where: { id: Q7_TABLE_ID }, data: { status: "AVAILABLE" } });
}
```

ใน `main()` ต่อจาก `await dropOtherChain();` บรรทัดแรก เพิ่ม:

```ts
  await prisma.staff.deleteMany({ where: { code: TEMP_OWNER_CODE } });
  await resetQ7Table();
```

ใน `finally` เพิ่มสองบรรทัดเดียวกันนี้ **ก่อน** `await cleanupRun(...)`

ต่อท้ายหัวข้อ 3 ภายใน `try`:

```ts
    console.log("\n── 4. สาขาที่ session ทำงานอยู่ ──────────────────────────────────\n");

    const forged = await createStaffSession({ staffId: SEED_STAFF.managerQ7.id, branchId: hq.id, screen: "admin" });
    check(
      "session ของผู้จัดการ Q7 ที่ชี้ไปสาขา HQ = ใช้ไม่ได้",
      (await loadActiveStaffSession(forged.id, "admin")) === null,
    );

    const ownerSessionQ7 = await createStaffSession({ staffId: SEED_STAFF.owner.id, branchId: q7.id, screen: "admin" });
    const ownerLoaded = await loadActiveStaffSession(ownerSessionQ7.id, "admin");
    check("session ของเจ้าของเชนที่ Q7 ใช้ได้", ownerLoaded !== null);

    const acting = ownerLoaded ? toActingStaff(ownerLoaded) : null;
    check(
      "toActingStaff() คืนสาขาของ session ไม่ใช่สาขาบ้าน",
      acting?.branchId === q7.id && acting.branch.id === q7.id,
      acting?.branchId ?? "null",
    );

    const crossTenant = await createStaffSession({
      staffId: SEED_STAFF.owner.id,
      branchId: otherBranch.id,
      screen: "admin",
    });
    check(
      "session ของเจ้าของเชนนี้ที่สาขาของเชนอื่น = ใช้ไม่ได้",
      (await loadActiveStaffSession(crossTenant.id, "admin")) === null,
    );

    const tempOwner = await prisma.staff.create({
      data: {
        tenantId: hq.tenantId,
        branchId: hq.id,
        code: TEMP_OWNER_CODE,
        name: "เจ้าของชั่วคราว",
        role: "OWNER",
        pinHash: hashPin("9999"),
      },
    });
    const tempAtQ7 = await createStaffSession({ staffId: tempOwner.id, branchId: q7.id, screen: "admin" });
    const tempAtHq = await createStaffSession({ staffId: tempOwner.id, branchId: hq.id, screen: "admin" });
    check("ก่อนลดตำแหน่ง: session ของเจ้าของที่ Q7 ใช้ได้", (await loadActiveStaffSession(tempAtQ7.id, "admin")) !== null);

    await prisma.staff.update({ where: { id: tempOwner.id }, data: { role: "MANAGER" } });
    check(
      "ลดตำแหน่งเจ้าของ → session ที่สาขาอื่นใช้ไม่ได้ทันที",
      (await loadActiveStaffSession(tempAtQ7.id, "admin")) === null,
    );
    check("session ที่สาขาบ้านยังใช้ได้", (await loadActiveStaffSession(tempAtHq.id, "admin")) !== null);

    const closedStaff = await prisma.staff.create({
      data: {
        tenantId: other.id,
        branchId: closedBranch.id,
        code: "X2-1",
        name: "คนของสาขาที่ปิด",
        role: "MANAGER",
        pinHash: hashPin("9999"),
      },
    });
    const closedSession = await createStaffSession({ staffId: closedStaff.id, branchId: closedBranch.id, screen: "pos" });
    check("สาขาถูกปิด = session ของสาขานั้นใช้ไม่ได้", (await loadActiveStaffSession(closedSession.id, "pos")) === null);

    if (acting) {
      await openTableByStaff(acting, Q7_TABLE_ID, 2);
    }
    const q7Session = await prisma.tableSession.findFirst({ where: { tableId: Q7_TABLE_ID, status: "OPEN" } });
    check(
      "เจ้าของที่ทำงานอยู่ Q7 เปิดโต๊ะ → รอบโต๊ะลงบัญชี Q7",
      q7Session?.branchId === q7.id,
      q7Session?.branchId ?? "ไม่มีรอบ",
    );

    check(
      "isStaffScreen รับเฉพาะชื่อจอที่รู้จัก",
      isStaffScreen("admin") && isStaffScreen("pos") && !isStaffScreen("root") && !isStaffScreen("") && !isStaffScreen(null),
    );
```

- [ ] **Step 2: ยืนยันว่ายังไม่ผ่าน**

Run: `npx tsc --noEmit`
Expected: FAIL — `'toActingStaff'` / `'isStaffScreen'` has no exported member

- [ ] **Step 3: เงื่อนไขสาขาใน `loadActiveStaffSession()`**

ใน `lib/server/staff-session-store.ts` เปลี่ยน import `import type { StaffScreen } from "@/lib/rbac";` เป็น:

```ts
import { canActInBranch, type StaffScreen } from "@/lib/rbac";
```

แทนที่ `loadActiveStaffSession` ทั้งตัว (รวมคอมเมนต์) ด้วย:

```ts
/**
 * อ่าน session ที่ **ยังใช้ได้จริง** พร้อมข้อมูลพนักงานและสาขาของ session — query ครั้งเดียวจบ
 *
 * เงื่อนไขครบชุดอยู่ที่นี่ที่เดียว: ยังไม่ถูกยกเลิก · ยังไม่หมดอายุ · เป็นของจอนี้ ·
 * บัญชียัง `isActive` · **สาขาของ session ยังเปิด · อยู่เชนเดียวกับพนักงาน ·
 * พนักงานทำงานในสาขานั้นได้** (สามข้อหลังเพิ่มในก้อนเชน) — **ห้ามกระจายเงื่อนไขพวกนี้
 * ไปเขียนซ้ำที่ไหนอีก** เพราะที่ที่ลืมไปข้อหนึ่งจะกลายเป็นประตูหลังที่เปิดค้างอยู่
 *
 * ผลพลอยได้ที่ตั้งใจ: ลดตำแหน่งเจ้าของเชนเป็นผู้จัดการ = session ที่เปิดค้างอยู่ที่สาขาอื่น
 * ใช้ไม่ได้ใน request ถัดไปทันที ไม่ต้องรอหมดอายุ
 *
 * `screen` ต้องตรงเสมอ ยกเว้นผู้เรียกที่ตั้งใจไม่ระบุจอ (ตอนนี้เหลือแค่ smoke)
 */
export async function loadActiveStaffSession(sessionId: string, screen?: StaffScreen) {
  const session = await prisma.staffSession.findFirst({
    where: {
      id: sessionId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      ...(screen ? { screen: STAFF_SCREEN_KIND[screen] } : {}),
      staff: { isActive: true },
      branch: { isActive: true },
    },
    include: { staff: { include: { branch: true } }, branch: true },
  });

  if (!session) {
    return null;
  }

  // สองข้อที่ `where` ของ Prisma เทียบข้ามคอลัมน์ไม่ได้ — ตรวจที่นี่ ในฟังก์ชันเดียวกันเสมอ
  if (session.branch.tenantId !== session.staff.tenantId) {
    return null;
  }

  if (!canActInBranch(session.staff.role, session.staff.branchId, session.branchId)) {
    return null;
  }

  return session;
}

/**
 * พนักงาน "ในฐานะที่กำลังทำงานอยู่" — `branchId`/`branch` เป็นของ **session** ไม่ใช่สาขาบ้าน
 *
 * ⚠ **ความหมายของ `staff.branchId` เปลี่ยนตั้งแต่ก้อนเชน:** ทุกที่ที่ได้พนักงานจาก
 * `getCurrentStaff()` จะได้ "สาขาที่กำลังทำงาน" — เจ้าของที่ล็อกอินที่เครื่อง Q7 หรือสลับไป Q7
 * กดอะไรก็ลงบัญชี Q7 โดยที่ query เดิมทุกตัวที่กรอง `staff.branchId` ไม่ต้องแก้เลย
 * วันที่ต้องใช้สาขาบ้านจริง ๆ ให้ query `Staff.branchId` จาก DB ตรง ๆ
 */
export function toActingStaff(
  session: NonNullable<Awaited<ReturnType<typeof loadActiveStaffSession>>>,
) {
  return { ...session.staff, branchId: session.branchId, branch: session.branch };
}
```

- [ ] **Step 4: `getCurrentStaff()` บังคับจอ + คืนสาขาที่ทำงาน**

ใน `lib/server/staff-session.ts`:
- import จาก `@/lib/staff-session-cookie` เหลือแค่ `STAFF_SESSION_COOKIES` (ลบ `ALL_STAFF_SESSION_COOKIES`)
- เพิ่ม `toActingStaff` เข้า import จาก `@/lib/server/staff-session-store`
- แทนที่ `getCurrentStaff` ทั้งตัว (รวมคอมเมนต์) ด้วย:

```ts
/**
 * พนักงานที่ล็อกอินอยู่ตอนนี้ "ในสาขาที่ session นี้ทำงานอยู่" — null เมื่อ cookie หาย /
 * ลายเซ็นไม่ผ่าน / หมดอายุ / ถูกยกเลิก / บัญชีถูกปิด / สาขาถูกปิด / ทำงานในสาขานั้นไม่ได้แล้ว
 *
 * เงื่อนไข "ยังใช้ได้ไหม" ทั้งหมดอยู่ที่ `loadActiveStaffSession()` ที่เดียว
 * ที่นี่ทำแค่แกะ cookie แล้วส่งต่อ
 *
 * **`screen` บังคับตั้งแต่ก้อนเชน** — เดิม /api/realtime ละไว้แล้วหยิบ cookie ใบแรกที่ใช้ได้
 * ซึ่งผิดทันทีที่เบราว์เซอร์เดียวถือ session ของสองสาขา (POS ของสาขาเครื่อง + หลังร้าน
 * ที่เจ้าของสลับไปอีกสาขา)
 *
 * ⚠ `branchId` ของผลลัพธ์คือสาขาที่ทำงานอยู่ ไม่ใช่สาขาบ้าน (ดู `toActingStaff()`)
 */
export async function getCurrentStaff(screen: StaffScreen) {
  const store = await cookies();
  const token = store.get(STAFF_SESSION_COOKIES[screen])?.value;
  const payload = token ? readToken(token) : null;

  if (!payload) {
    return null;
  }

  const session = await loadActiveStaffSession(payload.jti, screen);

  // cookie ต้องพูดตรงกับแถวใน DB ทุกช่อง — ไม่ตรงแม้ช่องเดียวคือของปลอม/ของเก่า
  if (!session || session.staffId !== payload.sid || session.branchId !== payload.bid) {
    return null;
  }

  return toActingStaff(session);
}
```

ใน `lib/rbac.ts` ใต้ `export function canAccessScreen(...) {...}` เพิ่ม:

```ts
/**
 * ชื่อจอที่อ่านมาเป็น string ดิบ (query string ของ /api/realtime) — ตรวจก่อนใช้ ห้าม cast
 * (เหตุผลเดียวกับ `isStaffRole()`)
 */
export function isStaffScreen(value: string | null | undefined): value is StaffScreen {
  return typeof value === "string" && Object.hasOwn(SCREEN_ROLES, value);
}
```

- [ ] **Step 5: ท่อ realtime ต้องบอกจอ**

ใน `app/api/realtime/route.ts`:
- import เพิ่ม `import { isStaffScreen } from "@/lib/rbac";`
- คอมเมนต์หัวไฟล์ บรรทัด `*   (ไม่มี query)        พนักงานที่ล็อกอินแล้ว           → ได้ทุก event ของสาขาตัวเอง`
  เปลี่ยนเป็น `*   ?screen=pos|kds|admin  พนักงานที่ล็อกอินจอนั้นอยู่  → ได้ทุก event ของสาขาที่ session ทำงานอยู่`
- ใน `resolveAudience()` แทนที่ส่วนพนักงาน (ตั้งแต่ `const staff = await getCurrentStaff();` ถึงก่อน `}` ปิดฟังก์ชัน) ด้วย:

```ts
  /**
   * ต้องบอกจอเสมอ (ก้อนเชน) — ห้ามถอยไปใช้ cookie ใบแรกที่เจอ
   *
   * เบราว์เซอร์เดียวถือ session ได้สามใบ และตั้งแต่มีการสลับสาขา แต่ละใบอาจเป็น
   * **คนละสาขา** กัน การหยิบใบแรกทำให้จอหลังร้านที่ดู Q7 อยู่ไปฟัง event ของ HQ
   * แล้วตัวเลขบนจอค้างอยู่เงียบ ๆ
   */
  const screen = request.nextUrl.searchParams.get("screen");

  if (!isStaffScreen(screen)) {
    return null;
  }

  const staff = await getCurrentStaff(screen);

  if (!staff) {
    return null;
  }

  return { branchId: staff.branchId, onlyTableId: null, label: `staff:${staff.code}:${screen}` };
```

- [ ] **Step 6: เจ็ดจุดที่ต่อท่อของพนักงาน**

เปลี่ยน `src="/api/realtime"` เป็น:

| ไฟล์:บรรทัด | ค่าใหม่ |
|---|---|
| `app/(admin)/admin/menu/page.tsx:49` | `src="/api/realtime?screen=admin"` |
| `app/(admin)/admin/page.tsx:65` | `src="/api/realtime?screen=admin"` |
| `app/(admin)/admin/receipts/page.tsx:64` | `src="/api/realtime?screen=admin"` |
| `app/(kds)/layout.tsx:55` | `src="/api/realtime?screen=kds"` |
| `app/(pos)/pos/counter/page.tsx:59` | `src="/api/realtime?screen=pos"` |
| `app/(pos)/pos/page.tsx:68` | `src="/api/realtime?screen=pos"` |
| `app/(pos)/pos/shift/page.tsx:47` | `src="/api/realtime?screen=pos"` |

ยืนยันว่าไม่เหลือ: Run `grep -rn 'src="/api/realtime"' app components` → Expected: ไม่มีผลลัพธ์

- [ ] **Step 7: ยืนยันว่าผ่าน**

Run: `npx tsc --noEmit && npx eslint`
Expected: ไม่มี error (ถ้ามีจุดที่ยังเรียก `getCurrentStaff()` แบบไม่มีจอ tsc จะชี้ให้ — ทุกจุดต้องระบุจอ)

Run: `npm run smoke:chain`
Expected: `PASS 42 · FAIL 0`

Run: smoke ทั้งหมด 18 ชุด (คำสั่งในหัวข้อ File Structure)
Expected: ทุกชุด `exit=0` — ชุดที่สร้าง actor จากแถว DB ตรง ๆ (`as CurrentStaff`) ยังได้สาขาบ้านซึ่งเท่ากับสาขาที่ทำงาน

Run: `npm run build` แล้ว (terminal แยก) `npm run start -- -p 3002` แล้ว:

```bash
ADMIN=$(npm run -s dev:staff-cookie 001 admin)
curl -s -o /dev/null -w "no-screen %{http_code}\n" -H "Cookie: admin_staff_session=$ADMIN" http://localhost:3002/api/realtime
curl -s -o /dev/null --max-time 2 -w "screen=admin %{http_code}\n" -H "Cookie: admin_staff_session=$ADMIN" "http://localhost:3002/api/realtime?screen=admin"
curl -s -o /dev/null -w "screen=pos %{http_code}\n" -H "Cookie: admin_staff_session=$ADMIN" "http://localhost:3002/api/realtime?screen=pos"
curl -s -o /dev/null -w "admin page %{http_code}\n" -H "Cookie: admin_staff_session=$ADMIN" http://localhost:3002/admin
```

Expected: `no-screen 401` · `screen=admin 200` (curl จบด้วย timeout เพราะเป็นสายค้าง — ปกติ) ·
`screen=pos 401` (cookie ของหลังร้านใช้ฟังในนามจอ POS ไม่ได้) · `admin page 200`

- [ ] **Step 8: Commit**

```bash
git add lib/server/staff-session-store.ts lib/server/staff-session.ts lib/rbac.ts app/ scripts/smoke-chain.ts
git commit -m "Sessions act in their own branch; realtime must name the screen it listens for"
```

---

### Task 4: ข้อมูลเชนแก้ได้เฉพาะเจ้าของ + เจ้าของนับทั้งเชน

**Files:**
- Modify: `lib/rbac.ts` · `lib/server/settings.ts:276-360` · `app/(admin)/admin/settings/_components/settings-forms.tsx:180-230` ·
  `app/(admin)/admin/settings/page.tsx` · `lib/server/staff-admin.ts` · `app/(admin)/admin/staff/page.tsx` ·
  `app/(admin)/admin/staff/_components/staff-forms.tsx:29-52` · `lib/server/audit.ts:97-101` ·
  `lib/i18n/vi.ts` · `lib/i18n/en.ts` · `scripts/smoke-chain.ts`

**Interfaces:**
- Consumes (Task 3): `toActingStaff` · ตัวแปร `acting` (เจ้าของที่ทำงานอยู่ Q7) ในหัวข้อ 4 ของ smoke
- Produces:
  - `canEditChainInfo(role: StaffRole): boolean` (OWNER)
  - `listChainOwnersOutsideBranch(tenantId: string, branchId: string): Promise<{ id: string; name: string }[]>`
  - `updateBusinessInfo()` คืน `error.cannot_edit_chain_info` เมื่อคนที่ไม่ใช่เจ้าของเปลี่ยนชื่อเชน/เลขผู้เสียภาษี
  - `BusinessInfoForm` รับ prop `chainLocked?: boolean`

- [ ] **Step 1: เขียนเคสที่ยังไม่ผ่าน**

ใน `scripts/smoke-chain.ts` เพิ่ม import:

```ts
import { canEditChainInfo } from "@/lib/rbac";
import { updateBusinessInfo } from "@/lib/server/settings";
import { listChainOwnersOutsideBranch } from "@/lib/server/staff-admin";
import type { CurrentStaff } from "@/lib/server/staff-session";
```

(รวม `canEditChainInfo` เข้ากับบรรทัด import `isStaffScreen` เดิมจาก `@/lib/rbac`)

ต่อท้ายหัวข้อ 4 ภายใน `try`:

```ts
    console.log("\n── 5. ข้อมูลเชนแก้ได้เฉพาะเจ้าของ ─────────────────────────────────\n");

    check("เจ้าของแก้ข้อมูลเชนได้", canEditChainInfo("OWNER"));
    check("ผู้จัดการแก้ข้อมูลเชนไม่ได้", !canEditChainInfo("MANAGER"));

    const tenantBefore = await prisma.tenant.findUniqueOrThrow({ where: { id: hq.tenantId } });
    const q7Before = await prisma.branch.findUniqueOrThrow({ where: { id: q7.id } });
    const managerActor = (await prisma.staff.findUniqueOrThrow({
      where: { id: SEED_STAFF.managerQ7.id },
      include: { branch: true },
    })) as CurrentStaff;

    // ค่าที่ฟอร์มของผู้จัดการส่งมาจริง — ช่องชื่อเชน/เลขผู้เสียภาษีเป็น readOnly จึงส่งค่าปัจจุบัน
    const baseInfo = {
      tenantName: tenantBefore.name,
      taxId: tenantBefore.taxId ?? "",
      branchName: q7Before.name,
      addressLine: q7Before.addressLine ?? "",
      phone: q7Before.phone ?? "",
      receiptFooter: q7Before.receiptFooter ?? "",
    };

    try {
      const renameChain = await updateBusinessInfo(managerActor, { ...baseInfo, tenantName: "เชนที่ผู้จัดการตั้งเอง" });
      check(
        "ผู้จัดการเปลี่ยนชื่อเชนไม่ได้",
        !renameChain.ok && renameChain.errorKey === "error.cannot_edit_chain_info",
        renameChain.ok ? "เปลี่ยนได้ ซึ่งไม่ควรได้" : renameChain.errorKey,
      );

      const retax = await updateBusinessInfo(managerActor, { ...baseInfo, taxId: "0319999999" });
      check(
        "ผู้จัดการเปลี่ยนเลขผู้เสียภาษีไม่ได้",
        !retax.ok && retax.errorKey === "error.cannot_edit_chain_info",
        retax.ok ? "" : retax.errorKey,
      );

      const ownAddress = await updateBusinessInfo(managerActor, { ...baseInfo, addressLine: "Địa chỉ thử Q7" });
      check("ผู้จัดการแก้ที่อยู่สาขาตัวเองได้", ownAddress.ok, ownAddress.ok ? "" : ownAddress.errorKey);
      check(
        "การแก้ของผู้จัดการไม่แตะชื่อเชน",
        (await prisma.tenant.findUniqueOrThrow({ where: { id: hq.tenantId } })).name === tenantBefore.name,
      );

      if (acting) {
        const ownerRename = await updateBusinessInfo(acting, {
          ...baseInfo,
          tenantName: `${tenantBefore.name} (thử)`,
        });
        check("เจ้าของเชนเปลี่ยนชื่อเชนได้ขณะทำงานอยู่ Q7", ownerRename.ok, ownerRename.ok ? "" : ownerRename.errorKey);
      }
    } finally {
      await prisma.tenant.update({
        where: { id: hq.tenantId },
        data: { name: tenantBefore.name, taxId: tenantBefore.taxId },
      });
      await prisma.branch.update({ where: { id: q7.id }, data: { addressLine: q7Before.addressLine } });
      await prisma.auditLog.deleteMany({
        where: { action: "settings.business_update", entityId: q7.id, createdAt: { gte: startedAt } },
      });
    }

    const ownersAtQ7 = await listChainOwnersOutsideBranch(q7.tenantId, q7.id);
    check("หน้าพนักงานของ Q7 เห็นเจ้าของเชนที่อยู่สาขาอื่น", ownersAtQ7.some((row) => row.id === SEED_STAFF.owner.id));
    check("รายชื่อเจ้าของเชนไม่คืนรหัสพนักงาน", ownersAtQ7.every((row) => !("code" in row)));
    const ownersAtHq = await listChainOwnersOutsideBranch(hq.tenantId, hq.id);
    check(
      "หน้าพนักงานของ HQ ไม่ซ้ำเจ้าของที่อยู่ในรายชื่อ HQ อยู่แล้ว",
      ownersAtHq.every((row) => row.id !== SEED_STAFF.owner.id),
    );
```

- [ ] **Step 2: ยืนยันว่ายังไม่ผ่าน**

Run: `npx tsc --noEmit`
Expected: FAIL — `'canEditChainInfo'` / `'listChainOwnersOutsideBranch'` has no exported member

- [ ] **Step 3: สิทธิ์ + ตัวตรวจฝั่ง server**

ใน `lib/rbac.ts` ใต้ `canEditTaxSettings`:

```ts
/**
 * แก้ **ชื่อกิจการและเลขผู้เสียภาษี** ได้ไหม (ก้อนเชน)
 *
 * สองค่านี้อยู่ที่ `Tenant` = **ของทุกสาขาในเชน** และขึ้นหัวใบเสร็จของทุกสาขา —
 * ผู้จัดการของสาขาเดียวแก้แล้ว ใบเสร็จของทุกสาขาเปลี่ยนตามทันที ซึ่งเป็นอำนาจที่ข้ามสาขา
 * · ผู้จัดการยังแก้ชื่อสาขา/ที่อยู่/เบอร์/ท้ายใบของสาขาตัวเองได้ตามเดิม (`canEditSettings`)
 */
export function canEditChainInfo(role: StaffRole): boolean {
  return role === "OWNER";
}
```

ใน `lib/server/settings.ts`:
- import เปลี่ยนเป็น `import { canEditChainInfo, canEditSettings, canEditTaxSettings } from "@/lib/rbac";`
- ใน `updateBusinessInfo` แทนที่ตั้งแต่บรรทัด `const taxId = input.taxId.replace(...)` ถึงก่อน
  `const before = {` ด้วย:

```ts
  const taxId = input.taxId.replace(/\s|-/g, "").trim();

  const branch = await prisma.branch.findUniqueOrThrow({
    where: { id: actor.branchId },
    include: { tenant: true },
  });

  /**
   * ชื่อกิจการกับเลขผู้เสียภาษีอยู่ที่ `Tenant` = **ของทุกสาขาในเชน** (ก้อนเชน)
   *
   * ฟอร์มของผู้จัดการส่งค่าปัจจุบันมาเสมอ (ช่อง readOnly) — จึงตรวจที่ "ค่าเปลี่ยนไหม"
   * ไม่ใช่ "ส่งมาไหม" · POST ที่ยิงตรงมาพร้อมชื่อใหม่ถูกปฏิเสธที่นี่ ไม่ใช่ที่ฟอร์ม
   */
  const chainChanged =
    tenantName !== branch.tenant.name || (taxId || null) !== branch.tenant.taxId;

  if (chainChanged && !canEditChainInfo(actor.role)) {
    return fail("error.cannot_edit_chain_info");
  }

  /**
   * ตรวจรูปแบบเฉพาะเมื่อเลขเปลี่ยน — เลขเดียวใช้ทุกสาขาในเชน แต่สาขาต่างสกุลเงินมีกฎคนละแบบ
   * ตรวจทุกครั้งแล้วผู้จัดการสาขาสกุลอื่นจะบันทึกที่อยู่ตัวเองไม่ได้เลย เพราะเลขที่ไม่ได้แตะ
   * (ข้อจำกัดของ "เลขผู้เสียภาษีระดับเชน" — จดไว้ใน spec เชน §6)
   */
  if (taxId && taxId !== branch.tenant.taxId && !TAX_ID_PATTERN[branch.currency].test(taxId)) {
    return fail(taxIdErrorKey(branch.currency));
  }
```

- แทนที่ `await prisma.$transaction([...])` ของฟังก์ชันนี้ด้วย:

```ts
  /**
   * แก้สองตารางในคำสั่งเดียว — ถ้าอันหนึ่งสำเร็จอีกอันล้ม ใบเสร็จจะพิมพ์ข้อมูลผสมสองยุค
   * · ไม่เขียน `Tenant` เลยเมื่อค่าเชนไม่เปลี่ยน (ผู้จัดการบันทึกที่อยู่ = ไม่แตะแถวของเชน)
   */
  await prisma.$transaction([
    ...(chainChanged
      ? [
          prisma.tenant.update({
            where: { id: branch.tenantId },
            data: { name: after.tenantName, taxId: after.taxId },
          }),
        ]
      : []),
    prisma.branch.update({
      where: { id: branch.id },
      data: {
        name: after.branchName,
        addressLine: after.addressLine,
        phone: after.phone,
        receiptFooter: after.receiptFooter,
      },
    }),
  ]);
```

- [ ] **Step 4: เจ้าของนับทั้งเชน + รายชื่อเจ้าของเชนของสาขา**

ใน `lib/server/staff-admin.ts`:
- ใน `updateStaffMember` ตัวนับ `otherOwners` เปลี่ยน `branchId: actor.branchId,` เป็น `tenantId: actor.tenantId,`
  และเติมบรรทัดท้ายคอมเมนต์ "ตาข่ายรองรับ" ว่า `* · ก้อนเชน: นับทั้งเชน เพราะเจ้าของทำงานได้ทุกสาขา`
- ต่อจากฟังก์ชัน `getStaffMember` เพิ่ม:

```ts
/**
 * เจ้าของเชนที่เข้าสาขานี้ได้ แต่ไม่อยู่ในรายชื่อพนักงานของสาขา (ก้อนเชน)
 *
 * ผู้จัดการต้องรู้ว่าใครเข้าสาขาตัวเองได้บ้าง — ไม่งั้นหน้านี้บอกไม่ครบ
 * คืน **แค่ชื่อ ไม่คืนรหัสพนักงาน** (รหัสคือครึ่งหนึ่งของสิ่งที่ต้องใช้ล็อกอิน —
 * เหตุผลเดียวกับ lib/last-staff-cookie.ts)
 */
export async function listChainOwnersOutsideBranch(tenantId: string, branchId: string) {
  return prisma.staff.findMany({
    where: { tenantId, role: "OWNER", isActive: true, branchId: { not: branchId } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
```

ใน `lib/server/audit.ts:97-101` ตัวเลือกพนักงานในกล่องกรอง เปลี่ยน `where` เป็น:

```ts
      // เจ้าของเชนเขียน log ในสาขานี้ได้ทั้งที่อยู่สาขาอื่น — ต้องกรองหาคนนั้นได้ด้วย (ก้อนเชน)
      where: { OR: [{ branchId: staff.branchId }, { tenantId: staff.tenantId, role: "OWNER" }] },
```

- [ ] **Step 5: หน้าจอ**

`app/(admin)/admin/settings/_components/settings-forms.tsx` — `BusinessInfoForm`:
- เพิ่ม prop `chainLocked = false` ในทั้ง destructuring และชนิด (`chainLocked?: boolean;`)
- ช่อง `tenantName` และ `taxId` เพิ่ม `readOnly={chainLocked}`
- ต่อจาก `</label>` ของช่อง `taxId` เพิ่ม:

```tsx
        {chainLocked ? (
          <p className="kicker sm:col-span-2">{t("admin.settings.chainLockedNote")}</p>
        ) : null}
```

`app/(admin)/admin/settings/page.tsx`:
- import เพิ่ม `canEditChainInfo` จาก `@/lib/rbac`
- `<BusinessInfoForm ... receiptFooter={branch.receiptFooter} />` เพิ่ม prop `chainLocked={!canEditChainInfo(staff.role)}`
- คอมเมนต์หัวไฟล์ข้อ 2 เปลี่ยนเป็น
  `*   2. ข้อมูลร้านบนใบเสร็จ — เจ้าของร้าน/ผู้จัดการ (ชื่อกิจการ/เลขผู้เสียภาษีเป็นของทั้งเชน = เจ้าของเท่านั้น)`

`app/(admin)/admin/staff/page.tsx`:
- import เพิ่ม `listChainOwnersOutsideBranch` จาก `@/lib/server/staff-admin`
- เปลี่ยน `const rows = await listStaff(staff.branchId);` เป็น:

```tsx
  const [rows, chainOwners] = await Promise.all([
    listStaff(staff.branchId),
    listChainOwnersOutsideBranch(staff.tenantId, staff.branchId),
  ]);
```

- ภายใน `<div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">` ก่อน `<ul ...>` เพิ่ม:

```tsx
        {chainOwners.length > 0 ? (
          <p className="kicker mx-auto mb-3 w-full max-w-[900px]">
            {t("admin.staff.chainOwners", { names: chainOwners.map((owner) => owner.name).join(", ") })}
          </p>
        ) : null}
```

`app/(admin)/admin/staff/_components/staff-forms.tsx` — `RoleSelect` ต่อจาก `</select>`:

```tsx
      {roles.includes("OWNER") ? <span className="kicker">{t("admin.staff.ownerHint")}</span> : null}
```

- [ ] **Step 6: ข้อความสองภาษา**

ต่อจาก `"error.cannot_edit_business_info": ...`
- vi: `"error.cannot_edit_chain_info": "Chỉ chủ chuỗi mới sửa được tên doanh nghiệp và mã số thuế — hai mục này dùng chung cho mọi nhà hàng trong chuỗi",`
- en: `"error.cannot_edit_chain_info": "Only the chain owner can change the business name and tax ID — they're shared by every restaurant in the chain",`

ต่อจาก `"admin.settings.businessNote": ...`
- vi: `"admin.settings.chainLockedNote": "Tên doanh nghiệp và mã số thuế dùng chung cho cả chuỗi — chỉ chủ chuỗi sửa được",`
- en: `"admin.settings.chainLockedNote": "Business name and tax ID are shared by the whole chain — only the chain owner can change them",`

ต่อจาก `"admin.staff.add": ...`
- vi: `"admin.staff.chainOwners": "Chủ chuỗi cũng vào được nhà hàng này: {names}",` และ
  `"admin.staff.ownerHint": "Chủ nhà hàng vào được mọi nhà hàng trong chuỗi",`
- en: `"admin.staff.chainOwners": "Chain owners can also access this restaurant: {names}",` และ
  `"admin.staff.ownerHint": "An owner can access every restaurant in the chain",`

- [ ] **Step 7: ยืนยันว่าผ่าน**

Run: `npx tsc --noEmit && npx eslint`
Expected: ไม่มี error

Run: `npm run smoke:chain`
Expected: `PASS 52 · FAIL 0`

Run: `npm run smoke:settings && npm run smoke:staff-admin && npm run smoke:dashboard`
Expected: FAIL 0 ทั้งสามชุด (smoke:settings ใช้เจ้าของแก้ชื่อกิจการ — ต้องยังผ่าน)

Run: `npm run build` แล้ว (terminal แยก) `npm run start -- -p 3002` แล้ว:

```bash
MANAGER=$(npm run -s dev:staff-cookie 101 admin)
OWNER=$(npm run -s dev:staff-cookie 001 admin)
echo "manager readonly=$(curl -s -H "Cookie: admin_staff_session=$MANAGER" http://localhost:3002/admin/settings | grep -o 'name="tenantName"[^>]*readOnly\|readonly[^>]*name="tenantName"' | wc -l)"
echo "owner readonly=$(curl -s -H "Cookie: admin_staff_session=$OWNER" http://localhost:3002/admin/settings | grep -o 'name="tenantName"[^>]*readOnly\|readonly[^>]*name="tenantName"' | wc -l)"
echo "q7 staff page owner line=$(curl -s -H "Cookie: admin_staff_session=$MANAGER" http://localhost:3002/admin/staff | grep -c 'Nguyễn Văn An')"
```

Expected: `manager readonly=1` · `owner readonly=0` · `q7 staff page owner line=1`
(ถ้า grep แรกได้ 0 ทั้งคู่ ให้ดูว่า React render เป็น `readOnly=""` หรือ `readonly=""` แล้วแก้ pattern — ห้ามสรุปว่าผ่าน)

- [ ] **Step 8: Commit**

```bash
git add lib/rbac.ts lib/server/settings.ts lib/server/staff-admin.ts lib/server/audit.ts lib/i18n/ \
  "app/(admin)/admin/settings" "app/(admin)/admin/staff" scripts/smoke-chain.ts
git commit -m "Only the chain owner edits chain-wide business info; owners count per chain"
```

---

### Task 5: หน้าภาพรวมเชน + เพิ่มสาขา + สลับสาขา

**Files:**
- Create: `lib/server/chain.ts` · `app/(admin)/admin/chain/page.tsx` · `app/(admin)/admin/chain/new/page.tsx` ·
  `app/(admin)/admin/chain/_components/chain-forms.tsx`
- Modify: `lib/rbac.ts` · `lib/server/staff-session-store.ts` (`SESSION_REVOKE_REASONS` · `createStaffSession`) ·
  `lib/server/staff-session.ts` (`switchBranch`) · `lib/server/dashboard.ts:44-48` · `lib/server/settings.ts:90` ·
  `app/(admin)/admin/actions.ts` · `app/(admin)/layout.tsx:40-46` · `app/(admin)/admin/page.tsx` ·
  `lib/audit-log.ts` · `app/(admin)/admin/staff/[staffId]/page.tsx` · `scripts/dev-staff-cookie.ts` ·
  `lib/i18n/vi.ts` · `lib/i18n/en.ts` · `scripts/smoke-chain.ts`

**Interfaces:**
- Consumes: `DOCUMENT_SERIES` (Task 1) · `toActingStaff` / `loadActiveStaffSession` (Task 3) · `canActInBranch` (Task 2)
- Produces:
  - `canManageChain(role: StaffRole): boolean` (OWNER)
  - `paidTodayWhere(branchId: string, today: { gte: Date; lt: Date })` จาก `lib/server/dashboard.ts`
  - `invalidTimezone(timezone: string): boolean` export จาก `lib/server/settings.ts`
  - `createStaffSession(input, db: Prisma.TransactionClient = prisma)`
  - `SESSION_REVOKE_REASONS.switchBranch = "switch_branch"`
  - `getChainOverview(actor: CurrentStaff)` → `{ ok: true; data: { tenant: { name; slug }; branches: ChainBranchRow[]; totalsByCurrency: { currency; salesTotal; billCount }[] } } | { ok: false; errorKey }`
  - `createBranch(actor: CurrentStaff, input: { name: string; code: string; currency: string; timezone: string })` → `{ ok: true; branchId: string } | { ok: false; errorKey; params? }`
  - `switchActingBranch(actor: CurrentStaff, currentSessionId: string, targetBranchId: string, ipAddress: string | null)` → `{ ok: true; session: StaffSession; branch: { id; code; name } } | { ok: false; errorKey }`
  - `switchBranch(targetBranchId: string)` (แตะ cookie) ใน `lib/server/staff-session.ts`
  - actions `"branch.create"` · `"staff.switch_branch"` ใน AuditLog

- [ ] **Step 1: เขียนเคสที่ยังไม่ผ่าน**

ใน `scripts/smoke-chain.ts` เพิ่ม import (รวม `canManageChain` เข้ากับบรรทัด import เดิมของ `@/lib/rbac`):

```ts
import { canManageChain } from "@/lib/rbac";
import { getTableBill } from "@/lib/server/billing";
import { addToCart, placeOrder } from "@/lib/server/cart";
import { createBranch, getChainOverview, switchActingBranch } from "@/lib/server/chain";
import { takePayment } from "@/lib/server/payment";
import { openOrJoinTableSession } from "@/lib/server/table-session";
```

ใต้ `const Q7_TABLE_ID = ...` เพิ่ม:

```ts
/** สาขาที่ชุดนี้สร้างผ่าน createBranch() — สกุล LAK เพื่อให้หน้าเชนมีสองสกุลเงินจริง */
const SMOKE_BRANCH_CODE = "SMK";

/**
 * ลบสาขาทดสอบทั้งก้อน — ลำดับสำคัญ: ออร์เดอร์ → ใบเสร็จ → การรับเงิน → รอบโต๊ะ → สาขา
 * (Restrict ทั้งสาย · ที่เหลือ Cascade จาก Branch)
 */
async function dropSmokeBranch(tenantId: string) {
  const branch = await prisma.branch.findFirst({ where: { tenantId, code: SMOKE_BRANCH_CODE } });

  if (!branch) {
    return;
  }

  await prisma.order.deleteMany({ where: { branchId: branch.id } });
  await prisma.receipt.deleteMany({ where: { branchId: branch.id } });
  await prisma.payment.deleteMany({ where: { branchId: branch.id } });
  await prisma.tableSession.deleteMany({ where: { branchId: branch.id } });
  await prisma.branch.delete({ where: { id: branch.id } });
}
```

ใน `main()` ต่อจาก `await resetQ7Table();` บรรทัดแรก เพิ่ม `await dropSmokeBranch(hq.tenantId);`
(ต้องย้ายบรรทัด `const hq = await seedHqBranch();` ขึ้นมาก่อนบรรทัดนี้) · ใน `finally` เพิ่มบรรทัดเดียวกันเป็นบรรทัดแรก

ใน `cleanupRun()` เพิ่ม `"staff.switch_branch"` เข้ารายการ `action: { in: [...] }`

ต่อท้ายหัวข้อ 5 ภายใน `try`:

```ts
    console.log("\n── 6. เพิ่มสาขา ──────────────────────────────────────────────────\n");

    check("เจ้าของจัดการเชนได้", canManageChain("OWNER"));
    check("ผู้จัดการจัดการเชนไม่ได้", !canManageChain("MANAGER"));

    const ownerHqRow = await prisma.staff.findUniqueOrThrow({
      where: { id: SEED_STAFF.owner.id },
      include: { branch: true },
    });
    const ownerAtHq = ownerHqRow as CurrentStaff;

    const validInput = { name: "Chi nhánh thử", code: "smk", currency: "LAK", timezone: "Asia/Vientiane" };
    const byManager = await createBranch(managerActor, validInput);
    check("ผู้จัดการเพิ่มสาขาไม่ได้", !byManager.ok && byManager.errorKey === "error.cannot_manage_chain");

    const badCode = await createBranch(ownerAtHq, { ...validInput, code: "a b!" });
    check("รหัสสาขามีอักขระแปลก = ปฏิเสธ", !badCode.ok && badCode.errorKey === "error.branch_code_invalid");
    const dupCode = await createBranch(ownerAtHq, { ...validInput, code: "HQ" });
    check("รหัสสาขาซ้ำในเชน = ปฏิเสธ", !dupCode.ok && dupCode.errorKey === "error.branch_code_duplicate");
    const badZone = await createBranch(ownerAtHq, { ...validInput, timezone: "Mars/Olympus" });
    check("timezone ที่ไม่มีจริง = ปฏิเสธ", !badZone.ok && badZone.errorKey === "error.timezone_unknown");
    const badCurrency = await createBranch(ownerAtHq, { ...validInput, currency: "USD" });
    check("สกุลเงินที่ระบบไม่รู้จัก = ปฏิเสธ", !badCurrency.ok && badCurrency.errorKey === "error.currency_unknown");

    const created = await createBranch(ownerAtHq, validInput);
    check("เจ้าของเพิ่มสาขาได้ (รหัสตัวเล็กถูกทำเป็นตัวใหญ่)", created.ok, created.ok ? "" : created.errorKey);

    const smk = await prisma.branch.findFirstOrThrow({
      where: { tenantId: hq.tenantId, code: SMOKE_BRANCH_CODE },
      include: { documentCounters: true },
    });
    check(
      "สาขาใหม่มีตัวเดินเลขเอกสารครบทุกชุดตั้งแต่วินาทีแรก",
      DOCUMENT_SERIES.every((series) => smk.documentCounters.some((row) => row.series === series)),
    );
    check(
      "อัตราภาษี/ค่าบริการคัดลอกจากสาขาที่กำลังทำงาน",
      smk.vatRateBp === hq.vatRateBp &&
        smk.serviceChargeBp === hq.serviceChargeBp &&
        smk.pricesIncludeVat === hq.pricesIncludeVat &&
        smk.staffMealDiscountBp === hq.staffMealDiscountBp,
    );
    check(
      "เพิ่มสาขาเขียน AuditLog branch.create ในสาขาใหม่",
      (await prisma.auditLog.count({ where: { action: "branch.create", branchId: smk.id } })) === 1,
    );

    const overviewRefused = await getChainOverview(managerActor);
    check("ผู้จัดการเปิดหน้าเชนไม่ได้", !overviewRefused.ok);

    const overview = await getChainOverview(ownerAtHq);
    const smkRow = overview.ok ? overview.data.branches.find((row) => row.id === smk.id) : undefined;
    check(
      "หน้าเชนเห็นสาขาใหม่ พร้อมจำนวนเมนู/โต๊ะ/พนักงานตามจริง",
      smkRow !== undefined && smkRow.menuItemCount === 0 && smkRow.tableCount === 0 && smkRow.staffCount === 0,
    );
    check(
      "ป้าย 'กำลังดู' อยู่ที่สาขาของ session เท่านั้น",
      overview.ok && overview.data.branches.filter((row) => row.isCurrent).map((row) => row.id).join() === hq.id,
    );

    console.log("\n── 7. รับเงินเต็มเส้นทางที่สาขาใหม่ ─────────────────────────────\n");

    const smkTable = await prisma.restaurantTable.create({
      data: { branchId: smk.id, name: "T1", tableCode: `smk-${Date.now()}`, kind: "DINE_IN" },
    });
    const smkCategory = await prisma.menuCategory.create({ data: { branchId: smk.id, name: "Thử" } });
    const smkItem = await prisma.menuItem.create({
      data: { branchId: smk.id, categoryId: smkCategory.id, name: "Nước suối", basePrice: 10_000 },
    });

    const smkSession = await openOrJoinTableSession({ tableId: smkTable.id, branchId: smk.id, pax: 1 });
    await addToCart({
      tableSessionId: smkSession.id,
      branchId: smk.id,
      tableId: smkTable.id,
      timezone: smk.timezone,
      note: null,
      menuItemId: smkItem.id,
      quantity: 1,
      modifierIds: [],
    });
    await placeOrder(smkSession.id);

    const smkBill = (await getTableBill(smk.id, smkTable.id))!.bill;
    const ownerAtSmk = { ...ownerHqRow, branchId: smk.id, branch: smk } as CurrentStaff;
    const smkPaid = await takePayment(ownerAtSmk, smkTable.id, {
      method: "CASH",
      receivedAmount: smkBill.grandTotal,
      expectedTotal: smkBill.grandTotal,
    });
    check("รับเงินที่สาขาใหม่ได้", smkPaid.ok, smkPaid.ok ? "" : smkPaid.errorKey);

    const smkReceipt = await prisma.receipt.findFirst({ where: { branchId: smk.id } });
    check(
      "ใบเสร็จใบแรกของสาขาใหม่เลข SMK-00000001",
      smkReceipt?.number === "SMK-00000001",
      smkReceipt?.number ?? "ไม่มีใบเสร็จ",
    );

    const overviewAfter = await getChainOverview(ownerAtHq);
    if (overviewAfter.ok) {
      const currencies = new Set(overviewAfter.data.branches.map((row) => row.currency));
      check(
        "ยอดรวมหนึ่งบรรทัดต่อสกุลเงิน ไม่บวกข้ามสกุล",
        overviewAfter.data.totalsByCurrency.length === currencies.size,
        overviewAfter.data.totalsByCurrency.map((row) => row.currency).join(","),
      );
      check(
        "ยอดรวมของแต่ละสกุล = ผลบวกของสาขาในสกุลนั้น",
        overviewAfter.data.totalsByCurrency.every(
          (total) =>
            total.salesTotal ===
            overviewAfter.data.branches
              .filter((row) => row.currency === total.currency)
              .reduce((sum, row) => sum + row.salesTotal, 0),
        ),
      );
      check(
        "ยอดวันนี้ของสาขาใหม่ = เงินที่เพิ่งรับ",
        overviewAfter.data.branches.find((row) => row.id === smk.id)?.salesTotal === smkBill.grandTotal,
      );
    } else {
      check("หน้าเชนเปิดได้หลังรับเงิน", false, overviewAfter.errorKey);
    }

    console.log("\n── 8. สลับสาขา ───────────────────────────────────────────────────\n");

    const hqAdminSession = await createStaffSession({ staffId: SEED_STAFF.owner.id, branchId: hq.id, screen: "admin" });

    const switchByManager = await switchActingBranch(managerActor, hqAdminSession.id, hq.id, null);
    check("ผู้จัดการสลับสาขาไม่ได้", !switchByManager.ok && switchByManager.errorKey === "error.cannot_manage_chain");

    const switchForeign = await switchActingBranch(ownerAtHq, hqAdminSession.id, otherBranch.id, null);
    check("สลับไปสาขาของเชนอื่นไม่ได้", !switchForeign.ok && switchForeign.errorKey === "error.branch_not_found");

    const switchSame = await switchActingBranch(ownerAtHq, hqAdminSession.id, hq.id, null);
    check("สลับไปสาขาที่อยู่แล้ว = ปฏิเสธ", !switchSame.ok && switchSame.errorKey === "error.branch_already_current");

    const switched = await switchActingBranch(ownerAtHq, hqAdminSession.id, q7.id, null);
    check(
      "เจ้าของสลับไป Q7 ได้ session ใบใหม่ของ Q7",
      switched.ok && switched.session.branchId === q7.id && switched.session.screen === "ADMIN",
      switched.ok ? switched.session.branchId : switched.errorKey,
    );
    const oldSession = await prisma.staffSession.findUniqueOrThrow({ where: { id: hqAdminSession.id } });
    check("ใบเดิมถูกปิดด้วยเหตุผล switch_branch", oldSession.revokedAt !== null && oldSession.revokedReason === "switch_branch");
    check(
      "สลับสาขาเขียน AuditLog ในสาขาปลายทาง",
      (await prisma.auditLog.count({
        where: { action: "staff.switch_branch", branchId: q7.id, staffId: SEED_STAFF.owner.id, createdAt: { gte: startedAt } },
      })) === 1,
    );
```

- [ ] **Step 2: ยืนยันว่ายังไม่ผ่าน**

Run: `npx tsc --noEmit`
Expected: FAIL — `Cannot find module '@/lib/server/chain'`

- [ ] **Step 3: ของที่ `chain.ts` ต้องใช้จากไฟล์เดิม**

`lib/rbac.ts` ต่อท้ายไฟล์:

```ts
/**
 * จัดการเชน (ก้อนเชน) — หน้าภาพรวมเชน · เพิ่มสาขา · สลับสาขาที่กำลังจัดการ
 *
 * OWNER เท่านั้น — ตรงกับนิยามของเจ้าของเชนใน `canActInBranch()` คนเดียวที่ทำงานได้ทุกสาขา
 * จึงเป็นคนเดียวที่มีเหตุผลจะเห็นทุกสาขาพร้อมกัน
 */
export function canManageChain(role: StaffRole): boolean {
  return role === "OWNER";
}
```

`lib/server/staff-session-store.ts`:
- บรรทัด import เพิ่ม `import type { Prisma } from "@/lib/generated/prisma/client";`
- ต่อท้าย `SESSION_REVOKE_REASONS` (ก่อน `} as const;`):

```ts
  /** เจ้าของเชนสลับไปจัดการสาขาอื่น — ใบใหม่ของสาขาปลายทางถูกออกแทน (ก้อนเชน) */
  switchBranch: "switch_branch",
```

- `createStaffSession` เพิ่มพารามิเตอร์ตัวที่สอง:

```ts
export async function createStaffSession(
  input: {
    staffId: string;
    branchId: string;
    screen: StaffScreen;
    ipAddress?: string | null;
  },
  /** ส่ง `tx` มาเมื่อต้องสร้างใบใหม่ในทรานแซกชันเดียวกับการปิดใบเดิม (สลับสาขา) */
  db: Prisma.TransactionClient = prisma,
) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  return db.staffSession.create({
```

`lib/server/dashboard.ts` ใต้ชนิด `DashboardResult` เพิ่ม:

```ts
/**
 * เงื่อนไข "เงินที่รับวันนี้ของสาขา" — ใช้ร่วมกับหน้าภาพรวมเชน (ก้อนเชน)
 *
 * ห้ามเขียนเงื่อนไขนี้ชุดที่สองที่อื่น ไม่งั้นวันหนึ่งยอดวันนี้บนสองหน้าจะไม่ตรงกัน
 */
export function paidTodayWhere(branchId: string, today: { gte: Date; lt: Date }) {
  return { branchId, paidAt: { gte: today.gte, lt: today.lt } };
}
```

และใน `buildDashboard` เปลี่ยน `const paidToday = { branchId, paidAt: { gte: today.gte, lt: today.lt } };`
เป็น `const paidToday = paidTodayWhere(branchId, today);`

`lib/server/settings.ts:90` เปลี่ยน `function invalidTimezone(` เป็น `export function invalidTimezone(`

`lib/audit-log.ts` ใน `AUDIT_ACTION_KEYS` ต่อจาก `"device.bind": ...`:

```ts
  "staff.switch_branch": "audit.action.staff_switch_branch",
  "branch.create": "audit.action.branch_create",
```

`app/(admin)/admin/staff/[staffId]/page.tsx` ใน `REVOKE_KEYS` ต่อจาก `device_rebind: ...`:

```ts
  switch_branch: "revokeReason.switch_branch",
```

- [ ] **Step 4: ตรรกะของเชน**

สร้าง `lib/server/chain.ts`:

```ts
import "server-only";

import type { Currency } from "@/lib/generated/prisma/enums";
import type { MessageParams } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/vi";
import { CURRENCIES } from "@/lib/money";
import { DOCUMENT_SERIES } from "@/lib/receipt";
import { canManageChain } from "@/lib/rbac";
import { branchTodayRangeUtc } from "@/lib/server/branch-time";
import { clientIp } from "@/lib/server/client-ip";
import { paidTodayWhere } from "@/lib/server/dashboard";
import { prisma } from "@/lib/server/db";
import { invalidTimezone } from "@/lib/server/settings";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { SESSION_REVOKE_REASONS, createStaffSession } from "@/lib/server/staff-session-store";

/**
 * เชน — ภาพรวมทุกสาขา · เพิ่มสาขา · สลับสาขาที่กำลังจัดการ (ก้อนเชน · spec §5.4-5.6)
 *
 * **ไม่แตะ cookie** — ตัวที่เขียน cookie ของการสลับสาขาอยู่ที่ `switchBranch()` ใน
 * staff-session.ts (ท่าเดียวกับ staff-session-store.ts) smoke จึงเรียกทุกฟังก์ชันตรงได้
 *
 * ทุกฟังก์ชันตรวจ `canManageChain()` เองเสมอ และทุก query กรอง `actor.tenantId`
 * — id สาขาที่มาจากฟอร์มเชื่อไม่ได้ ต้องพิสูจน์ว่าอยู่เชนเดียวกันก่อนใช้
 */

function fail(errorKey: MessageKey, params?: MessageParams) {
  return { ok: false as const, errorKey, params };
}

/** รหัสสาขาไปอยู่ในเลขใบเสร็จ (`Q7-00000001`) จึงจำกัดตัวอักษรให้พิมพ์ลงกระดาษแล้วอ่านออก */
const BRANCH_CODE_PATTERN = /^[A-Z0-9-]{2,10}$/;

function isCurrency(value: string): value is Currency {
  return Object.hasOwn(CURRENCIES, value);
}

export async function getChainOverview(actor: CurrentStaff) {
  if (!canManageChain(actor.role)) {
    return fail("error.cannot_manage_chain");
  }

  const [tenant, branches] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId }, select: { name: true, slug: true } }),
    prisma.branch.findMany({
      where: { tenantId: actor.tenantId, isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, currency: true, timezone: true },
    }),
  ]);

  /**
   * query ต่อสาขา N รอบ — ยอมรับได้สำหรับเชนหลักสิบสาขา (จดไว้ใน spec §9)
   * "วันนี้" ของแต่ละสาขาคิดตาม timezone ของสาขานั้นเอง ไม่ใช่ของสาขาที่กำลังดู
   */
  const rows = await Promise.all(
    branches.map(async (branch) => {
      const today = branchTodayRangeUtc(branch.timezone);

      const [sales, openBills, openShifts, tableCount, menuItemCount, staffCount] = await Promise.all([
        prisma.payment.aggregate({
          where: paidTodayWhere(branch.id, today),
          _sum: { grandTotal: true },
          _count: { _all: true },
        }),
        prisma.tableSession.count({ where: { branchId: branch.id, status: "OPEN" } }),
        prisma.shift.count({ where: { branchId: branch.id, status: "OPEN" } }),
        prisma.restaurantTable.count({ where: { branchId: branch.id, isActive: true } }),
        prisma.menuItem.count({ where: { branchId: branch.id } }),
        prisma.staff.count({ where: { branchId: branch.id, isActive: true } }),
      ]);

      return {
        ...branch,
        day: today.ymd,
        salesTotal: sales._sum.grandTotal ?? 0,
        billCount: sales._count._all,
        openBills,
        hasOpenShift: openShifts > 0,
        tableCount,
        menuItemCount,
        staffCount,
        isCurrent: branch.id === actor.branchId,
      };
    }),
  );

  // ฿ กับ ₫ บวกกันไม่ได้ — ยอดรวมหนึ่งก้อนต่อสกุลเงินเสมอ
  const totals = new Map<Currency, { salesTotal: number; billCount: number }>();

  for (const row of rows) {
    const current = totals.get(row.currency) ?? { salesTotal: 0, billCount: 0 };
    totals.set(row.currency, {
      salesTotal: current.salesTotal + row.salesTotal,
      billCount: current.billCount + row.billCount,
    });
  }

  return {
    ok: true as const,
    data: {
      tenant,
      branches: rows,
      totalsByCurrency: [...totals.entries()].map(([currency, value]) => ({ currency, ...value })),
    },
  };
}

export type ChainBranchRow = Extract<
  Awaited<ReturnType<typeof getChainOverview>>,
  { ok: true }
>["data"]["branches"][number];

/**
 * เพิ่มสาขาใหม่ในเชน — อัตราภาษี/ค่าบริการคัดลอกจากสาขาที่กำลังทำงาน แก้ทีหลังที่หน้าตั้งค่า
 *
 * **ทรานแซกชันเดียว:** สาขา + แถว `DocumentCounter` ของทุกชุด + AuditLog
 * ขาดแถว counter = การรับเงินครั้งแรกของสาขาล้มทั้งที่ลูกค้าจ่ายแล้ว (spec §4 ข้อ 4)
 * · สาขาใหม่ไม่มีสถานีครัว/โต๊ะ/พนักงาน/เมนู — หน้าภาพรวมเชนแสดงจำนวนตามจริง
 */
export async function createBranch(
  actor: CurrentStaff,
  input: { name: string; code: string; currency: string; timezone: string },
) {
  if (!canManageChain(actor.role)) {
    return fail("error.cannot_manage_chain");
  }

  const name = input.name.trim();
  const code = input.code.trim().toUpperCase();
  const timezone = input.timezone.trim();
  const currency = input.currency.trim();

  if (!name || name.length > 120) {
    return fail("error.branch_name_required");
  }

  if (!BRANCH_CODE_PATTERN.test(code)) {
    return fail("error.branch_code_invalid");
  }

  if (!isCurrency(currency)) {
    return fail("error.currency_unknown", { currency });
  }

  if (!timezone || invalidTimezone(timezone)) {
    return fail("error.timezone_unknown", { timezone });
  }

  const duplicate = await prisma.branch.findFirst({
    where: { tenantId: actor.tenantId, code },
    select: { id: true },
  });

  if (duplicate) {
    return fail("error.branch_code_duplicate", { code });
  }

  const source = actor.branch;
  const ipAddress = await clientIp();

  try {
    const branch = await prisma.$transaction(async (tx) => {
      const created = await tx.branch.create({
        data: {
          tenantId: actor.tenantId,
          code,
          name,
          currency,
          timezone,
          vatRateBp: source.vatRateBp,
          serviceChargeBp: source.serviceChargeBp,
          pricesIncludeVat: source.pricesIncludeVat,
          staffMealDiscountBp: source.staffMealDiscountBp,
        },
        select: { id: true },
      });

      await tx.documentCounter.createMany({
        data: DOCUMENT_SERIES.map((series) => ({ branchId: created.id, series })),
      });

      await tx.auditLog.create({
        data: {
          branchId: created.id,
          staffId: actor.id,
          action: "branch.create",
          entityType: "branch",
          entityId: created.id,
          ipAddress,
          metadata: { code, name, currency, timezone, ratesCopiedFrom: source.code },
        },
      });

      return created;
    });

    return { ok: true as const, branchId: branch.id };
  } catch (error) {
    // สองเครื่องกดสร้างรหัสเดียวกันพร้อมกัน — ตัวตรวจข้างบนผ่านทั้งคู่ ฐานกันให้ที่ unique
    if ((error as { code?: string }).code === "P2002") {
      return fail("error.branch_code_duplicate", { code });
    }

    throw error;
  }
}

/**
 * สลับสาขาที่เจ้าของเชนกำลังจัดการบนจอหลังร้าน — ออกใบใหม่ของสาขาปลายทาง แล้วปิดใบเดิม
 *
 * **ไม่แก้ `branchId` ของใบเดิม** เพราะ token ผูก `bid` ไว้ และประวัติล็อกอินต้องบอกได้ว่า
 * ช่วงไหนทำงานในนามสาขาไหน · สร้างก่อนปิดในทรานแซกชันเดียว — ล้มกลางทาง = ยังล็อกอินอยู่
 * ที่สาขาเดิม ไม่ใช่ถูกเตะออกเงียบ ๆ · POS/KDS ไม่มีการสลับ (เป็นเครื่องในร้านจริง)
 */
export async function switchActingBranch(
  actor: CurrentStaff,
  currentSessionId: string,
  targetBranchId: string,
  ipAddress: string | null,
) {
  if (!canManageChain(actor.role)) {
    return fail("error.cannot_manage_chain");
  }

  const target = await prisma.branch.findFirst({
    where: { id: targetBranchId, tenantId: actor.tenantId, isActive: true },
    select: { id: true, code: true, name: true },
  });

  if (!target) {
    return fail("error.branch_not_found");
  }

  if (target.id === actor.branchId) {
    return fail("error.branch_already_current");
  }

  const session = await prisma.$transaction(async (tx) => {
    const created = await createStaffSession(
      { staffId: actor.id, branchId: target.id, screen: "admin", ipAddress },
      tx,
    );

    await tx.staffSession.updateMany({
      where: { id: currentSessionId, staffId: actor.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: SESSION_REVOKE_REASONS.switchBranch },
    });

    await tx.auditLog.create({
      data: {
        branchId: target.id,
        staffId: actor.id,
        action: "staff.switch_branch",
        entityType: "branch",
        entityId: target.id,
        ipAddress,
        metadata: { fromBranchId: actor.branchId, fromBranchCode: actor.branch.code, toBranchCode: target.code },
      },
    });

    return created;
  });

  return { ok: true as const, session, branch: target };
}
```

- [ ] **Step 5: ชั้นบางที่เขียน cookie ของการสลับสาขา**

ใน `lib/server/staff-session.ts`:
- import เพิ่ม `import { clientIp } from "@/lib/server/client-ip";` และ `import { switchActingBranch } from "@/lib/server/chain";`
- ต่อท้ายไฟล์ (ก่อน `export type CurrentStaff`):

```ts
/**
 * สลับสาขาที่เจ้าของเชนกำลังจัดการบนจอหลังร้าน (ก้อนเชน) — ตรรกะอยู่ที่ `switchActingBranch()`
 * ที่นี่ทำแค่หา id ของใบปัจจุบันจาก cookie แล้วเขียน cookie ใบใหม่หลังทรานแซกชันสำเร็จ
 */
export async function switchBranch(targetBranchId: string) {
  const staff = await getCurrentStaff("admin");
  const store = await cookies();
  const payload = readToken(store.get(STAFF_SESSION_COOKIES.admin)?.value ?? "");

  if (!staff || !payload) {
    return { ok: false as const, errorKey: "error.session_expired" as const };
  }

  const result = await switchActingBranch(staff, payload.jti, targetBranchId, await clientIp());

  if (!result.ok) {
    return result;
  }

  store.set(
    STAFF_SESSION_COOKIES.admin,
    createStaffToken({
      jti: result.session.id,
      sid: staff.id,
      bid: result.session.branchId,
      exp: result.session.expiresAt.getTime(),
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: result.session.expiresAt,
    },
  );

  return { ok: true as const, branch: result.branch };
}
```

⚠ `chain.ts` import `CurrentStaff` จาก `staff-session.ts` แบบ **`import type` เท่านั้น** — ห้ามเปลี่ยนเป็น import ค่า
ไม่งั้นเกิดวงจร import ระหว่างสองไฟล์นี้

- [ ] **Step 6: ข้อความฝั่ง server + รันเคส**

`lib/i18n/vi.ts` ต่อจาก `"error.cannot_view_dashboard": ...`:

```ts
  "error.cannot_manage_chain": "Chỉ chủ chuỗi mới quản lý được các nhà hàng trong chuỗi",
  "error.branch_name_required": "Vui lòng nhập tên nhà hàng (tối đa 120 ký tự)",
  "error.branch_code_invalid": "Mã nhà hàng gồm 2–10 ký tự: chữ in hoa, số hoặc dấu gạch ngang",
  "error.branch_code_duplicate": "Mã nhà hàng {code} đã có trong chuỗi",
  "error.branch_not_found": "Không tìm thấy nhà hàng này trong chuỗi",
  "error.branch_already_current": "Bạn đang quản lý nhà hàng này rồi",
```

`lib/i18n/en.ts` ต่อจาก `"error.cannot_view_dashboard": ...`:

```ts
  "error.cannot_manage_chain": "Only the chain owner can manage the chain's restaurants",
  "error.branch_name_required": "Enter a restaurant name (up to 120 characters)",
  "error.branch_code_invalid": "Restaurant codes are 2–10 characters: capital letters, digits or hyphens",
  "error.branch_code_duplicate": "Restaurant code {code} already exists in the chain",
  "error.branch_not_found": "That restaurant isn't in this chain",
  "error.branch_already_current": "You're already managing this restaurant",
```


ต่อจาก `"audit.action.device_bind": ...`
- vi: `"audit.action.staff_switch_branch": "Chuyển nhà hàng đang quản lý",` · `"audit.action.branch_create": "Thêm nhà hàng vào chuỗi",`
- en: `"audit.action.staff_switch_branch": "Switched restaurant being managed",` · `"audit.action.branch_create": "Restaurant added to the chain",`

ต่อจาก `"revokeReason.device_rebind": ...`
- vi: `"revokeReason.switch_branch": "Chuyển sang quản lý nhà hàng khác",`
- en: `"revokeReason.switch_branch": "Switched to another restaurant",`

Run: `npx tsc --noEmit && npx eslint`
Expected: ไม่มี error

Run: `npm run smoke:chain`
Expected: `PASS 77 · FAIL 0`

- [ ] **Step 7: action ของหน้าเชน**

ใน `app/(admin)/admin/actions.ts`:
- import เพิ่ม `import { createBranch } from "@/lib/server/chain";` และเพิ่ม `switchBranch` เข้า import จาก `@/lib/server/staff-session`
- ต่อท้ายไฟล์:

```ts
/**
 * สลับสาขาที่เจ้าของเชนกำลังจัดการ (ก้อนเชน) — สำเร็จแล้วพาไปหน้าแรกของสาขาปลายทาง
 *
 * ไม่เรียก requireAdminStaff() ซ้ำ เพราะ `switchBranch()` อ่าน session ของหลังร้านเองอยู่แล้ว
 * และตรวจ `canManageChain()` ที่ชั้นธุรกิจ
 */
export async function switchBranchAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const result = await switchBranch(String(formData.get("branchId") ?? ""));

  if (!result.ok) {
    return formError(result);
  }

  redirect("/admin");
}

export async function createBranchAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const staff = await requireAdminStaff();

  if (!staff) {
    return NOT_SIGNED_IN;
  }

  const result = await createBranch(staff, {
    name: String(formData.get("name") ?? ""),
    code: String(formData.get("code") ?? ""),
    currency: String(formData.get("currency") ?? ""),
    timezone: String(formData.get("timezone") ?? ""),
  });

  if (!result.ok) {
    return formError(result);
  }

  redirect("/admin/chain");
}
```

- [ ] **Step 8: ฟอร์มของหน้าเชน**

สร้าง `app/(admin)/admin/chain/_components/chain-forms.tsx`:

```tsx
"use client";

import { useActionState } from "react";

import { useT } from "@/components/i18n-provider";
import { SubmitButton } from "@/components/submit-button";
import type { Currency } from "@/lib/generated/prisma/enums";
import { IDLE_FORM_STATE, type FormState } from "@/lib/form-state";
import { CURRENCIES } from "@/lib/money";

import { createBranchAction, switchBranchAction } from "../../actions";

/**
 * ฟอร์มของหน้าเชน (ก้อนเชน) — ปุ่มสลับสาขา + ฟอร์มเพิ่มสาขา
 *
 * ปุ่มสลับเป็นฟอร์มเล็กต่อสาขา ไม่ใช่ลิงก์ เพราะการสลับ **ออก session ใบใหม่** (เขียน DB + cookie)
 * ซึ่งห้ามเกิดจาก GET — ลิงก์ที่ถูก prefetch จะสลับสาขาให้เองโดยไม่มีใครกด
 */

function ErrorMessage({ state }: { state: FormState }) {
  const { t } = useT();

  return state.status === "error" ? (
    <p role="alert" className="alert">
      {t(state.messageKey, state.params)}
    </p>
  ) : null;
}

export function SwitchBranchForm({ branchId }: { branchId: string }) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(switchBranchAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col items-end gap-2">
      <input type="hidden" name="branchId" value={branchId} />
      <SubmitButton pendingLabel={t("admin.chain.switching")} className="btn btn-secondary h-10 text-[14px] whitespace-nowrap">
        {t("admin.chain.switch")}
      </SubmitButton>
      <ErrorMessage state={state} />
    </form>
  );
}

export function CreateBranchForm({
  defaultCurrency,
  defaultTimezone,
}: {
  defaultCurrency: Currency;
  defaultTimezone: string;
}) {
  const { t } = useT();
  const [state, formAction] = useActionState<FormState, FormData>(createBranchAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="kicker">{t("admin.chain.name")}</span>
          <input name="name" type="text" required maxLength={120} className="input h-12" />
        </label>

        <label className="flex flex-col gap-1">
          <span className="kicker">{t("admin.chain.code")}</span>
          <input
            name="code"
            type="text"
            required
            maxLength={10}
            autoCapitalize="characters"
            className="input h-12 uppercase"
          />
          <span className="kicker">{t("admin.chain.codeHint")}</span>
        </label>

        <label className="flex flex-col gap-1">
          <span className="kicker">{t("admin.chain.currency")}</span>
          <select name="currency" defaultValue={defaultCurrency} className="input h-12">
            {(Object.keys(CURRENCIES) as Currency[]).map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="kicker">{t("admin.chain.timezone")}</span>
          <input
            name="timezone"
            type="text"
            required
            defaultValue={defaultTimezone}
            className="input h-12"
          />
        </label>
      </div>

      <ErrorMessage state={state} />

      <SubmitButton pendingLabel={t("common.saving")} className="btn btn-primary h-12">
        {t("admin.chain.create")}
      </SubmitButton>
    </form>
  );
}
```

- [ ] **Step 9: สองหน้าของเชน**

สร้าง `app/(admin)/admin/chain/page.tsx`:

```tsx
import Link from "next/link";
import { redirect } from "next/navigation";

import { formatMoney } from "@/lib/money";
import { canAccessScreen, canManageChain } from "@/lib/rbac";
import { getChainOverview } from "@/lib/server/chain";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { SwitchBranchForm } from "./_components/chain-forms";

/**
 * ภาพรวมเชน (ก้อนเชน · spec §5.6) — ยอดวันนี้ของทุกสาขาในหน้าเดียว + ทางเข้าเพิ่ม/สลับสาขา
 *
 * ── สิ่งที่หน้านี้ตั้งใจไม่ทำ ─────────────────────────────────────────────
 *   - **ไม่ live refresh** — event แยกท่อตามสาขา หน้านี้ต้องฟังทุกท่อพร้อมกัน จึงบอกเวลาที่โหลดแทน
 *   - **ไม่บวกยอดข้ามสกุลเงิน** — ฿ กับ ₫ บวกกันไม่ได้ ยอดรวมหนึ่งบรรทัดต่อสกุล
 *   - **ไม่มีรายงานช่วงวันที่ข้ามสาขา** — สลับไปสาขานั้นแล้วใช้หน้ารายงานเดิม (spec §6)
 *
 * ตำแหน่งที่ไม่ใช่เจ้าของเชนถูกพากลับ `/admin` ไม่ใช่ขึ้นว่า "ไม่มีสิทธิ์" (ท่าเดียวกับหน้าสรุปวันนี้)
 */
export default async function ChainPage() {
  const { t, tc } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canManageChain(staff.role)) {
    redirect("/admin");
  }

  const result = await getChainOverview(staff);

  if (!result.ok) {
    redirect("/admin");
  }

  const { tenant, branches, totalsByCurrency } = result.data;
  const loadedAt = new Intl.DateTimeFormat("en-GB", {
    timeZone: staff.branch.timezone,
    timeStyle: "short",
  }).format(new Date());

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--color-text)] px-4 py-3 lg:px-6">
        <div className="flex min-w-0 items-baseline gap-3">
          <span className="display text-[19px] whitespace-nowrap">{t("admin.chain.title")}</span>
          <span className="kicker truncate">{tenant.name}</span>
        </div>

        <Link href="/admin/chain/new" className="btn btn-primary h-10 text-[14px] whitespace-nowrap">
          {t("admin.chain.add")}
        </Link>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto flex w-full max-w-[900px] flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <section className="panel flex flex-col gap-2 p-5">
              <span className="kicker">{t("admin.chain.slug")}</span>
              <code className="display text-[22px] break-all">{tenant.slug}</code>
              <p className="kicker">{t("admin.chain.slugHint")}</p>
            </section>

            <section className="panel flex flex-col gap-3 p-5">
              <span className="kicker">{t("admin.chain.totals")}</span>
              {totalsByCurrency.map((total) => (
                <div key={total.currency} className="flex flex-wrap items-baseline justify-between gap-3">
                  <span className="kicker">{tc("admin.dash.billCount", total.billCount)}</span>
                  <span className="display text-[24px] tabular-nums">
                    {formatMoney(total.salesTotal, total.currency)}
                  </span>
                </div>
              ))}
              <p className="kicker">{t("admin.chain.loadedAt", { time: loadedAt })}</p>
            </section>
          </div>

          <ul className="flex flex-col gap-4">
            {branches.map((branch) => (
              <li key={branch.id} className="panel flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="display text-[17px]">{branch.name}</span>
                    <span className="kicker">
                      {branch.code} · {branch.currency} · {branch.timezone}
                    </span>
                  </span>

                  {branch.isCurrent ? (
                    <span className="tag tag-solid whitespace-nowrap">{t("admin.chain.current")}</span>
                  ) : (
                    <SwitchBranchForm branchId={branch.id} />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat
                    label={t("admin.dash.sales")}
                    value={formatMoney(branch.salesTotal, branch.currency)}
                    hint={tc("admin.dash.billCount", branch.billCount)}
                  />
                  <Stat
                    label={t("admin.dash.openBills")}
                    value={`${branch.openBills}`}
                    hint={t(branch.hasOpenShift ? "admin.chain.shiftOpen" : "admin.chain.shiftClosed")}
                  />
                  <Stat label={t("admin.chain.tables")} value={`${branch.tableCount}`} />
                  <Stat
                    label={t("admin.chain.menuStaff")}
                    value={`${branch.menuItemCount} · ${branch.staffCount}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="kicker">{label}</span>
      <span className="display truncate text-[20px] tabular-nums">{value}</span>
      {hint ? <span className="kicker">{hint}</span> : null}
    </div>
  );
}
```

สร้าง `app/(admin)/admin/chain/new/page.tsx`:

```tsx
import Link from "next/link";
import { redirect } from "next/navigation";

import { canAccessScreen, canManageChain } from "@/lib/rbac";
import { getT } from "@/lib/server/locale";
import { getCurrentStaff } from "@/lib/server/staff-session";

import { CreateBranchForm } from "../_components/chain-forms";

/**
 * เพิ่มสาขาในเชน (ก้อนเชน · spec §5.5)
 *
 * ฟอร์มสั้นโดยตั้งใจ — อัตราภาษี/ค่าบริการคัดลอกจากสาขาที่กำลังดู แล้วแก้ทีหลังที่หน้าตั้งค่า
 * (ฟอร์มภาษีเต็มมีอยู่แล้วที่ /admin/settings ไม่สร้างชุดที่สอง)
 */
export default async function NewBranchPage() {
  const { t } = await getT();
  const staff = await getCurrentStaff("admin");

  if (!staff || !canAccessScreen(staff.role, "admin")) {
    redirect("/admin/login");
  }

  if (!canManageChain(staff.role)) {
    redirect("/admin");
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--color-text)] px-4 py-3 lg:px-6">
        <span className="display text-[19px]">{t("admin.chain.newTitle")}</span>
        <Link href="/admin/chain" className="kicker whitespace-nowrap">
          ‹ {t("admin.chain.title")}
        </Link>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4 lg:p-6">
        <div className="panel mx-auto flex w-full max-w-[640px] flex-col gap-4 p-5">
          <p className="kicker">{t("admin.chain.newNote", { branch: staff.branch.name })}</p>
          <CreateBranchForm defaultCurrency={staff.branch.currency} defaultTimezone={staff.branch.timezone} />
        </div>
      </div>
    </main>
  );
}
```

- [ ] **Step 10: ทางเข้าหน้าเชน**

`app/(admin)/layout.tsx`:
- import เพิ่ม `canManageChain` จาก `@/lib/rbac`
- ใน `<Link href="/admin" ...>` แทนที่บรรทัด `<span className="kicker hidden truncate sm:inline">{staff.branch.name}</span>` ด้วย:

```tsx
          {canManageChain(staff.role) ? null : (
            <span className="kicker hidden truncate sm:inline">{staff.branch.name}</span>
          )}
```

- ต่อจาก `</Link>` ของแบรนด์ (ก่อน `<div className="flex min-w-0 flex-1 ...">`) เพิ่ม:

```tsx
        {/*
          เจ้าของเชน: ชื่อสาขาที่กำลังจัดการเป็นลิงก์ไปหน้าเชน (ก้อนเชน)
          แยกออกจากลิงก์แบรนด์เพราะลิงก์ซ้อนลิงก์ไม่ได้ · ซ่อนที่ <div> ครอบ (กฎ specificity ของ .pos-skin)
          จอแคบเข้าหน้าเชนจากลิงก์บนหน้าสรุปวันนี้แทน
        */}
        {canManageChain(staff.role) ? (
          <div className="hidden min-w-0 items-center border-r-2 border-[var(--color-text)] px-4 sm:flex lg:px-6">
            <Link href="/admin/chain" className="kicker truncate underline">
              {staff.branch.name} · {t("admin.chain.switch")}
            </Link>
          </div>
        ) : null}
```

`app/(admin)/admin/page.tsx`:
- import เพิ่ม `canManageChain` จาก `@/lib/rbac`
- ต่อจากลิงก์ `/admin/reports` เพิ่ม:

```tsx
          {/* ทางเข้าหน้าเชน — เหตุผลเดียวกับประวัติกะ/รายงาน: ไม่เพิ่มโมดูลในแถบเมนู */}
          {canManageChain(staff.role) ? (
            <Link href="/admin/chain" className="kicker">
              {t("admin.chain.link")} ›
            </Link>
          ) : null}
```

- [ ] **Step 11: ข้อความบนจอของเชน**

`lib/i18n/vi.ts` ต่อจาก `"admin.reports.link": ...`:

```ts
  "admin.chain.link": "Xem tất cả nhà hàng trong chuỗi",
  "admin.chain.title": "Chuỗi nhà hàng",
  "admin.chain.add": "Thêm nhà hàng",
  "admin.chain.slug": "Mã chuỗi",
  "admin.chain.slugHint": "Nhập mã này (cùng mã nhà hàng) khi thiết lập một máy mới",
  "admin.chain.totals": "Doanh thu hôm nay theo đơn vị tiền",
  "admin.chain.loadedAt": "Số liệu lúc {time} — tải lại trang để cập nhật",
  "admin.chain.current": "Đang quản lý",
  "admin.chain.switch": "Chuyển nhà hàng",
  "admin.chain.switching": "Đang chuyển…",
  "admin.chain.shiftOpen": "Đang mở ca",
  "admin.chain.shiftClosed": "Chưa mở ca",
  "admin.chain.tables": "Bàn / quầy",
  "admin.chain.menuStaff": "Món · nhân viên",
  "admin.chain.newTitle": "Thêm nhà hàng",
  "admin.chain.newNote": "Thuế và phí phục vụ được sao chép từ {branch} — sửa lại ở trang Cài đặt sau khi chuyển sang nhà hàng mới. Nhà hàng mới chưa có bàn, khu bếp, nhân viên và thực đơn.",
  "admin.chain.name": "Tên nhà hàng",
  "admin.chain.code": "Mã nhà hàng",
  "admin.chain.codeHint": "2–10 ký tự in hoa · in trên số phiếu, không đổi được sau khi có phiếu",
  "admin.chain.currency": "Đơn vị tiền",
  "admin.chain.timezone": "Múi giờ (ví dụ Asia/Ho_Chi_Minh)",
  "admin.chain.create": "Tạo nhà hàng",
```

`lib/i18n/en.ts` ต่อจาก `"admin.reports.link": ...`:

```ts
  "admin.chain.link": "See every restaurant in the chain",
  "admin.chain.title": "Restaurant chain",
  "admin.chain.add": "Add restaurant",
  "admin.chain.slug": "Chain code",
  "admin.chain.slugHint": "Enter this code (with the restaurant code) when setting up a new device",
  "admin.chain.totals": "Today's sales by currency",
  "admin.chain.loadedAt": "Figures as of {time} — reload the page to update",
  "admin.chain.current": "Managing now",
  "admin.chain.switch": "Switch restaurant",
  "admin.chain.switching": "Switching…",
  "admin.chain.shiftOpen": "Shift open",
  "admin.chain.shiftClosed": "No open shift",
  "admin.chain.tables": "Tables / counters",
  "admin.chain.menuStaff": "Items · staff",
  "admin.chain.newTitle": "Add restaurant",
  "admin.chain.newNote": "Tax and service charge are copied from {branch} — adjust them in Settings after switching to the new restaurant. The new restaurant starts with no tables, kitchen stations, staff or menu.",
  "admin.chain.name": "Restaurant name",
  "admin.chain.code": "Restaurant code",
  "admin.chain.codeHint": "2–10 capital letters · printed in receipt numbers, can't change once receipts exist",
  "admin.chain.currency": "Currency",
  "admin.chain.timezone": "Time zone (for example Asia/Ho_Chi_Minh)",
  "admin.chain.create": "Create restaurant",
```

⚠ `admin.chain.codeHint` บอกว่า "เปลี่ยนไม่ได้หลังมีใบเสร็จ" — ตอนนี้ **ไม่มีหน้าไหนแก้รหัสสาขาได้เลย** ประโยคนี้จึงจริง
ถ้าวันหนึ่งเพิ่มช่องแก้รหัสสาขา ต้องบังคับกฎนั้นที่ชั้นธุรกิจด้วย ไม่ใช่แค่ข้อความ

- [ ] **Step 12: `dev:staff-cookie` ออก session ของสาขาอื่นให้เจ้าของได้**

ใน `scripts/dev-staff-cookie.ts`:
- import เพิ่ม `import { canActInBranch } from "@/lib/rbac";` (รวมกับ `import type { StaffScreen }` เดิมเป็น `import { canActInBranch, type StaffScreen } from "@/lib/rbac";`)
- คอมเมนต์หัวไฟล์ต่อจากบรรทัด `npm run dev:staff-cookie 001 kds` เพิ่ม
  ` *     npm run dev:staff-cookie 001 admin Q7   # เจ้าของเชนทำงานในนามสาขา Q7 (ก้อนเชน)`
- ข้อความ usage เปลี่ยนเป็น `"ใช้: npm run dev:staff-cookie <รหัสพนักงาน> [pos|kds|admin] [รหัสสาขา]"`
- ต่อจากบล็อก `if (!staff) { throw ... }` เพิ่ม:

```ts
  /**
   * สาขาที่ session จะทำงาน — ค่าเริ่มต้นคือสาขาบ้าน · ระบุรหัสสาขาได้เฉพาะคนที่ทำงานข้ามสาขาได้
   * ตรวจด้วย `canActInBranch()` ตัวเดียวกับระบบจริง ไม่งั้นได้ token ที่ getCurrentStaff() ปฏิเสธ
   */
  const branchCode = process.argv[4]?.trim().toUpperCase();
  const actingBranch = branchCode
    ? await prisma.branch.findFirst({ where: { tenantId: staff.tenantId, code: branchCode, isActive: true } })
    : staff.branch;

  if (!actingBranch) {
    throw new Error(`ไม่พบสาขา ${branchCode} ในเชนของพนักงานคนนี้`);
  }

  if (!canActInBranch(staff.role, staff.branchId, actingBranch.id)) {
    throw new Error(`${staff.name} (${staff.role}) ทำงานที่สาขา ${actingBranch.code} ไม่ได้ — ข้ามสาขาได้เฉพาะเจ้าของเชน`);
  }
```

- สองจุด `branchId: staff.branchId` (ใน `createStaffSession`) และ `bid: staff.branchId` (ใน `createStaffToken`)
  เปลี่ยนเป็น `actingBranch.id`
- บรรทัดพิมพ์ `สาขา ${staff.branch.name}` เปลี่ยนเป็น `สาขา ${actingBranch.name}`

- [ ] **Step 13: ยืนยันทั้งหมดของ Task 5**

Run: `npx tsc --noEmit && npx eslint`
Expected: ไม่มี error

Run: `npm run smoke:chain` → Expected: `PASS 77 · FAIL 0`
Run: smoke ทั้งหมด 18 ชุด → Expected: ทุกชุด `exit=0`

Run: `npm run build` แล้ว (terminal แยก) `npm run start -- -p 3002` แล้ว:

```bash
export MSYS_NO_PATHCONV=1
OWNER=$(npm run -s dev:staff-cookie 001 admin)
MANAGER=$(npm run -s dev:staff-cookie 101 admin)
OWNERQ7=$(npm run -s dev:staff-cookie 001 admin Q7)
curl -s -o /dev/null -w "owner chain %{http_code}\n" -H "Cookie: admin_staff_session=$OWNER" http://localhost:3002/admin/chain
curl -s -o /dev/null -w "manager chain %{http_code} %{redirect_url}\n" -H "Cookie: admin_staff_session=$MANAGER" http://localhost:3002/admin/chain
echo "chain code on page=$(curl -s -H "Cookie: admin_staff_session=$OWNER" http://localhost:3002/admin/chain | grep -c 'sen-vang')"
echo "owner acting Q7 sees Q7 settings=$(curl -s -H "Cookie: admin_staff_session=$OWNERQ7" http://localhost:3002/admin/settings | grep -c 'Chi nhánh Quận 7')"
curl -s -o /dev/null -w "new page %{http_code}\n" -H "Cookie: admin_staff_session=$OWNER" http://localhost:3002/admin/chain/new
```

Expected: `owner chain 200` · `manager chain 307 http://localhost:3002/admin` · `chain code on page=1` (หรือมากกว่า) ·
`owner acting Q7 sees Q7 settings=1` (หรือมากกว่า) · `new page 200`

ทดสอบด้วยมือในเบราว์เซอร์ (ต่อจาก Step 15 ของ Task 2 ที่ตั้งเครื่องเป็น HQ แล้ว):
1. ล็อกอินหลังร้าน `001` · `1234` → หน้าสรุปวันนี้มีลิงก์ "Xem tất cả nhà hàng trong chuỗi"
2. หน้าเชนเห็นสองสาขา HQ มีป้าย "Đang quản lý" · กด "Chuyển nhà hàng" ที่ Q7 → กลับ `/admin` แถบหัวจอเป็น "Chi nhánh Quận 7"
3. เปิดแท็บ `/pos` บนเบราว์เซอร์เดียวกัน ล็อกอิน `001` → ผังโต๊ะเป็นของ **HQ** (สาขาของเครื่อง ไม่ใช่สาขาที่หลังร้านสลับไป)
4. `/admin/chain/new` สร้าง `Thử` · `TST` · `VND` · `Asia/Ho_Chi_Minh` → กลับหน้าเชนเห็นแถว TST ที่ `0 · 0`
   → **ลบทิ้งหลังทดสอบ:** `docker exec posrestaurant-db-1 psql -U postgres -d pos_restaurant_dev -c "DELETE FROM branches WHERE code='TST'"`

วัดจอสองภาษา:

```bash
DEVICE=$(npm run -s dev:device-cookie HQ)
for locale in vi en; do
  AUDIT_COOKIES="[{\"name\":\"admin_staff_session\",\"value\":\"$OWNER\",\"domain\":\"localhost\",\"path\":\"/\"},{\"name\":\"pos_device\",\"value\":\"$DEVICE\",\"domain\":\"localhost\",\"path\":\"/\"},{\"name\":\"pos_locale\",\"value\":\"$locale\",\"domain\":\"localhost\",\"path\":\"/\"}]" \
  AUDIT_PAGES='[{"path":"/admin/chain","mustSee":["sen-vang"]},{"path":"/admin/chain/new"},{"path":"/admin"},{"path":"/admin/staff"},{"path":"/pos/login"},{"path":"/kds/login?setup=1"}]' \
  npm run audit:screens
  AUDIT_COOKIES="[{\"name\":\"pos_locale\",\"value\":\"$locale\",\"domain\":\"localhost\",\"path\":\"/\"}]" \
  AUDIT_PAGES='[{"path":"/admin/login","scrolls":true},{"path":"/pos/login","scrolls":true}]' \
  npm run audit:screens
done
```

Expected: ไม่มี FAIL ทั้งสองภาษา — ถ้าหน้าล็อกอินเดิมไม่ได้ตั้ง `scrolls` มาก่อน ให้ลองรันแบบไม่ใส่ `scrolls` ก่อน
แล้วใส่เฉพาะเมื่อผลเดิม (ก่อนก้อนนี้) ก็เลื่อนได้อยู่แล้ว — **ห้ามใส่ `scrolls` เพื่อกลบของที่ก้อนนี้ทำพัง**

- [ ] **Step 14: Commit**

```bash
git add lib/ app/ scripts/ 
git commit -m "Chain overview, add restaurant, and switch restaurant for the chain owner"
```

---

### Task 6: ตรวจทั้งก้อน + รายงาน + CLAUDE.md + เอกสาร Đồ án

**Files:**
- Create: `archive/report/2026-09-14-chain.md`
- Modify: `CLAUDE.md` (หัวข้อ 4 · 6 · 7) · `docs/do-an-2/phan-1-mo-dau.md:28`

**Interfaces:**
- Consumes: ทุกอย่างจาก Task 1-5
- Produces: ตัวเลขทดสอบจริงของวันที่ปิดก้อน · กฎใหม่ใน `CLAUDE.md` ที่ขั้นที่ 2 (เมนูกลางของเชน) ต้องอ่านก่อนเริ่ม

- [ ] **Step 1: ตรวจจากฐานที่ seed ใหม่**

Run: `npm run db:seed && npx tsc --noEmit && npx eslint && npm run build`
Expected: ผ่านทั้งหมด

Run: smoke ทั้งหมด **19 ชุด** (คำสั่งในหัวข้อ File Structure โดยเติม `chain` ท้ายรายการ)
Expected: ทุกชุด `exit=0` · **จดจำนวน PASS ของแต่ละชุดจากผลที่รันจริงวันนี้** ห้ามลอกจาก plan หรือรายงานเก่า

- [ ] **Step 2: วัดจอทุกหน้าที่ก้อนนี้แตะ สองภาษา**

เปิด `npm run start -- -p 3002` แล้วรันชุดคำสั่ง audit ของ Task 5 Step 13 อีกครั้ง เพิ่มหน้า:
- `/admin/settings` ด้วย cookie ของผู้จัดการ `101` (ช่องชื่อเชนเป็น readOnly + ข้อความใต้ช่อง)
- `/admin/staff` ด้วย cookie ของผู้จัดการ `101` (บรรทัดเจ้าของเชน)
- `/kds/login` และ `/admin/login` ทั้งแบบมี `pos_device` และไม่มี

Expected: ไม่มี FAIL ทั้ง vi และ en · จดจำนวนเคสที่วัดจริง

- [ ] **Step 3: proxy ยังทำงาน (กฎหัวข้อ 4 ของ CLAUDE.md)**

```bash
for path in /pos /kds /admin /t/a1x7qk/cart; do
  curl -o /dev/null -s -w "$path %{http_code} %{redirect_url}\n" "http://localhost:3002$path"
done
```

Expected: ทุกบรรทัด `307` ไปหน้าล็อกอินของจอนั้น (ของลูกค้าไป `/t/a1x7qk`)

- [ ] **Step 4: เขียนรายงาน**

สร้าง `archive/report/2026-09-14-chain.md` (ภาษาไทย ตามคอนเวนชันของ `archive/report/`) มีหัวข้อ:

1. **ที่มา** — ข้อความของอาจารย์ (ต้นฉบับเวียดนาม) · ลำดับสามขั้น · ขั้นนี้คือขั้นที่ 1
2. **สิ่งที่ได้** — เจ้าของเชนบัญชีเดียว · ผูกเครื่อง · สลับสาขา · เพิ่มสาขา · หน้าเชน (อ้าง spec แทนการเขียนซ้ำ)
3. **ของหกอย่างที่พังทันทีที่มีสาขาที่สอง และแก้แล้ว** (spec §4) — แต่ละข้อบอกไฟล์ที่แก้
4. **กฎใหม่ที่ต้องรู้ก่อนเขียนโค้ดต่อ** — ความหมายของ `staff.branchId` · `getCurrentStaff(screen)` บังคับจอ ·
   ห้าม `branch.findFirstOrThrow()` ไม่มี where ในสคริปต์ · เงื่อนไข session อยู่ที่ `loadActiveStaffSession()` ·
   `canActInBranch()` ที่เดียว · token เครื่องกับ token พนักงานใช้กุญแจเดียวกัน ต้องตรวจรูปร่าง payload เสมอ
5. **ผลทดสอบ** — ตัวเลขจริงจาก Step 1-3 (smoke รายชุด · audit · proxy)
6. **สิ่งที่เจอระหว่างทำ** — ทุกจุดที่โค้ดจริงต่างจาก plan และเหตุผล (ถ้าไม่มีให้เขียนว่าไม่มี ห้ามเว้นหัวข้อ)
7. **ยังไม่ได้ทำ** — ตาราง spec §6 ทั้งตาราง
8. **คำสั่งที่ใช้บ่อย** — `npm run -s dev:device-cookie <สาขา>` · `npm run -s dev:staff-cookie <รหัส> [จอ] [สาขา]` ·
   `npm run smoke:chain` · PIN dev ของ Q7 (`101=5678` · `102=6789`) · รหัสเชน `sen-vang`
9. **ขั้นถัดไป** — ขั้นที่ 2 เมนูกลางของเชน (ทางเลือก B ที่ผู้ใช้เลือกแล้ว) ต้องเขียน spec ก่อน ·
   จุดที่ขั้นที่ 2 ต้องคิด: สถานีครัวเป็นของสาขา (ผูกด้วยรหัส HOT/BAR) · "ของหมด" ต้องอยู่ที่สาขา ·
   ราคาต่อสาขา · `menuItem.count` ในหน้าเชนต้องเปลี่ยนความหมาย

- [ ] **Step 5: อัปเดต `CLAUDE.md`**

หัวข้อ 4 (จุดที่ต้องระวังเป็นพิเศษ) เพิ่มสี่ข้อ:

```markdown
- **`staff.branchId` ที่ได้จาก `getCurrentStaff()` คือ "สาขาที่ session ทำงานอยู่" ไม่ใช่สาขาบ้าน**
  (ก้อนเชน 2026-09-14 · `toActingStaff()`) — เจ้าของเชนที่ล็อกอินที่เครื่อง Q7 หรือสลับไป Q7
  กดอะไรก็ลงบัญชี Q7 · อยากได้สาขาบ้านให้ query `Staff.branchId` จาก DB ตรง ๆ
- **`getCurrentStaff(screen)` บังคับระบุจอ และ `/api/realtime` ต้องมี `?screen=`** — ห้ามกลับไปหยิบ
  cookie ใบแรกที่ใช้ได้ เบราว์เซอร์เดียวถือ session ของสองสาขาได้แล้ว
- **สคริปต์ smoke/dev ห้ามใช้ `prisma.branch.findFirstOrThrow()` ที่ไม่มี where** — ฐาน dev มีสองสาขาแล้ว
  ใช้ `seedHqBranch()` จาก `scripts/_shared/seed-branch.ts`
- **ทุกเบราว์เซอร์ต้อง "ตั้งเครื่อง" ก่อนล็อกอินได้** (cookie `pos_device` · เจ้าของเชนหรือผู้จัดการของสาขาเป็นคนตั้ง)
  ทดสอบด้วย curl ใช้ `npm run -s dev:device-cookie HQ` · รหัสเชน dev = `sen-vang`
```

หัวข้อ 6 (สถานะปัจจุบัน) เพิ่มหัวข้อย่อยใหม่ต่อจากก้อนล่าสุด:
`### เชน: เจ้าของเดียวหลายสาขา ✅ (ขั้นที่ 1 จาก 3 ของ feedback อาจารย์ · วันที่ปิดก้อนจริง)`
เนื้อหา: ตัวเลข smoke/audit จริง · เส้นทางใหม่ (`/admin/chain` · `/admin/chain/new`) · สรุปการตัดสินใจจาก spec §3 ·
ลิงก์รายงาน `archive/report/2026-09-14-chain.md` · และบรรทัด **"smoke ... ชุด"** ของก้อนก่อนหน้าไม่ต้องแก้

แก้บรรทัด PIN dev ในหัวข้อ 6 ส่วน schema ให้มี `Q7: 101=5678 (ผู้จัดการ) · 102=6789 (แคชเชียร์)`

หัวข้อ 7 (ขั้นถัดไป): บรรทัด **"ก้อนถัดไป:"** เปลี่ยนเป็น
`**ก้อนถัดไป = ขั้นที่ 2 ของ feedback อาจารย์: เมนูกลางของเชน (ทางเลือก B)** → ขั้นที่ 3 เก็บข้อมูลเครื่องลูกค้า → เมนูฮิต/แนะนำ`
แล้วต่อด้วยรายการเดิม (แยกบิล · บทที่ 14 · Refund · costPrice · ปุ่มส่วนลด) เป็น "หลังจากนั้น"
และเติม `device.bind` · `staff.switch_branch` · `branch.create` เข้ารายชื่อ action ที่เขียน log แล้ว

- [ ] **Step 6: แก้ขอบเขตในเอกสาร Đồ án**

`docs/do-an-2/phan-1-mo-dau.md:28` แทนที่ทั้งบรรทัดด้วย:

```markdown
- Đề tài tập trung phân tích, thiết kế và xây dựng hệ thống POS dạng web cho **chuỗi nhà hàng**: một chủ chuỗi dùng một tài khoản để quản lý nhiều nhà hàng (điểm bán), mỗi nhà hàng có thiết bị, nhân viên, bàn và dữ liệu bán hàng riêng.
```

(ไม่เขียนเรื่องเมนูใช้ร่วมกันหรือการแนะนำเมนู — ยังไม่ได้ทำ เอกสารต้องตรงกับของที่มีจริง)

- [ ] **Step 7: Commit**

```bash
git add archive/report/2026-09-14-chain.md CLAUDE.md docs/do-an-2/phan-1-mo-dau.md
git commit -m "Chain step 1: report, project rules, and thesis scope"
```

แล้วใช้ superpowers:finishing-a-development-branch ปิดสาขา `feat/chain`
