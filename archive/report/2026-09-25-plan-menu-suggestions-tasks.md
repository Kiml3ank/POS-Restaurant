# เมนูกำลังฮิต + เมนูที่คุณสั่งบ่อย — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หน้าเมนูลูกค้าโชว์แถบ "Món đang hot" (ต่อสาขา · 7 วัน · นับรอบขาย) และ "Món bạn hay gọi" (เครื่องที่ยินยอม · ประวัติในเชน)

**Architecture:** ตัวนับอยู่ใน `lib/server/menu-suggestions.ts` (คืน id + จำนวนรอบ ไม่คืนชื่อ/ราคา) · ฟังก์ชันบริสุทธิ์
`pickSuggestions()` กรองด้วย id ที่ขายได้จากเมนูที่หน้าโหลดมาแล้ว → ไม่ตัดสิน "ขายได้" ซ้ำนอก `menu-resolve.ts` ·
หน้าจอเป็น server component แถบเลื่อนแนวนอนใน `<main>`

**Tech Stack:** Next.js 16.2 (App Router · server components) · Prisma 7 (`@/lib/generated/prisma/client`) · smoke ด้วย `tsx --conditions=react-server`

**Spec:** `archive/report/2026-09-25-plan-menu-suggestions-design.md`

## Global Constraints

- ค่าคงที่: `HOT_WINDOW_DAYS = 7` · `HOT_MIN_SESSIONS = 3` · `HOT_LIMIT = 5` · `HOT_MIN_SHOWN = 3` · `FAVORITES_LIMIT = 4`
- หน่วยนับ = **จำนวน `serviceSessionId` ที่ต่างกัน** ไม่ใช่ quantity · ไม่นับ `OrderItem.status` `DRAFT`/`CANCELLED` · ไม่นับออร์เดอร์ที่ `placedAt` null หรือ `status` `DRAFT`/`CANCELLED`
- เสมอกัน: `lastOrderedAt` ใหม่กว่ามาก่อน แล้ว `menuItemId` น้อยกว่ามาก่อน
- กรอง "ขายได้" **ก่อน** ตัดจำนวน · hot เหลือ < 3 = ซ่อน · favorites เหลือ 0 = ซ่อน
- favorites: เฉพาะ `consented` · ไม่นับรอบขายปัจจุบัน · ข้ามสาขาในเชนได้
- `lib/server/*` ไม่แปลภาษา ไม่คืนชื่อเมนู · ไม่มีตัวเลขยอดขายบนการ์ด · ห้ามคำว่า "AI"/"thông minh" บนจอ
- คีย์: `customer.suggest.hot` "Món đang hot" / "Popular right now" · `customer.suggest.favorites` "Món bạn hay gọi" / "You often order"
- ไม่มี migration · คอมเมนต์ภาษาไทย · commit เมื่อผู้ใช้สั่งเท่านั้น (CLAUDE.md §4) · สาขา `feat/menu-suggestions`

## Review Focus

1. **เมนูที่ขายไม่ได้อยู่ในอันดับต้น ๆ** — แถบต้องยังมีครบ 5 จากตัวที่ขายได้ ไม่ใช่เหลือ 3 → Task 1 เคส 7 (กรองก่อนตัด)
2. **ลูกค้าเพิ่งสั่งในรอบนี้แล้วเห็นเมนูนั้นใน "Món bạn hay gọi" ทันที** — ต้องไม่เห็น (ไม่นับรอบปัจจุบัน) → Task 1 เคส 8
3. **กด "Quên thiết bị này" แล้วแถบยังค้าง** — ต้องหายทันที (ไม่ query เมื่อไม่ `consented` · SetNull) → Task 1 เคส 8 + Task 3 curl
4. **banner + สองแถบดันเมนูจนหัวหมวดแรกไม่เห็นบนมือถือ** — ภาพหน้าจอ 390x844 ต้องเห็นแถบหมวด → Task 3
5. **ออร์เดอร์ที่ยกเลิกทั้งใบ (order CANCELLED แต่ item ยังไม่ CANCELLED)** ต้องไม่นับ → Task 1 เคส 2

---

### Task 1: ตัวนับ + smoke (test first)

**Files:**
- Create: `lib/server/menu-suggestions.ts`
- Create: `scripts/smoke-menu-suggestions.ts`
- Modify: `package.json` (เพิ่ม script ต่อจาก `smoke:guest-device`)

**Interfaces:**
- Produces:
  - `type RankedItem = { menuItemId: string; sessionCount: number; lastOrderedAt: Date }`
  - `getHotItems(branchId: string, now?: Date): Promise<RankedItem[]>` — ผ่านเกณฑ์ ≥ 3 แล้ว เรียงแล้ว ยังไม่กรองขายได้/ไม่ตัด
  - `getDeviceFavorites(customerDeviceId: string, excludeSessionId: string): Promise<RankedItem[]>`
  - `pickSuggestions(ranked: RankedItem[], sellableIds: ReadonlySet<string>, limit: number, minShown: number): RankedItem[]`
  - ค่าคงที่ทั้งห้าตัวใน Global Constraints (export)

- [ ] **Step 1: เพิ่ม script ใน `package.json`** ต่อจากบรรทัด `smoke:guest-device`:

```json
    "smoke:menu-suggestions": "tsx --conditions=react-server scripts/smoke-menu-suggestions.ts"
```

- [ ] **Step 2: เขียน smoke** `scripts/smoke-menu-suggestions.ts`

แนวทาง: สร้าง **สาขาทดสอบชั่วคราว** `SMK-SUGG` ในเชน `sen-vang` (สาขาว่าง → ค่าสัมบูรณ์ของ hot เชื่อได้ ไม่ต้อง baseline) + จุดขาย 1 ตัว ·
แทรก `ServiceSession`/`Order`/`OrderItem` ตรงด้วย Prisma (สิ่งที่ทดสอบคือการนับ ไม่ใช่ flow ตะกร้า) · เคส "ต่อสาขา" วัดส่วนต่างของ HQ
จาก baseline · ล้างทั้งก่อนและหลัง (ลำดับ: ออร์เดอร์ → รอบ → จุดขาย → เครื่อง → สาขา)

```ts
import "dotenv/config";

import { randomBytes } from "node:crypto";

import type { OrderItemStatus, OrderStatus } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/server/db";
import { hashGuestKey, newGuestKey, upsertGuestDevice } from "@/lib/server/guest-device-store";
import {
  getDeviceFavorites,
  getHotItems,
  HOT_MIN_SESSIONS,
  pickSuggestions,
  type RankedItem,
} from "@/lib/server/menu-suggestions";
import { stopRealtime } from "@/lib/server/realtime";
import { seedHqBranch } from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของแถบ "Món đang hot" / "Món bạn hay gọi" (ขั้นที่ 5a · spec 2026-09-25-plan-menu-suggestions-design.md)
 *
 * ใช้สาขาทดสอบชั่วคราว SMK-SUGG (ว่างเปล่า → นับค่าสัมบูรณ์ได้) · แทรกออร์เดอร์ตรงด้วย Prisma
 * ล้างทิ้งทั้งก่อนและหลัง · เมนูใช้ id ของ seed (เมนูเชน)
 */

const BRANCH_CODE = "SMK-SUGG";
const TABLE_CODE = "smk-sugg-1";
const DAY = 24 * 60 * 60 * 1000;
const [ITEM_A, ITEM_B, ITEM_C, ITEM_D, ITEM_E] = [
  "seed-item-banana-roti",
  "seed-item-bingsu",
  "seed-item-chicken-basil-fried-rice",
  "seed-item-chicken-cashew",
  "seed-item-chicken-fried-rice",
];

let passed = 0;
let failed = 0;
let orderSeq = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    process.exitCode = 1;
  }
}

function countOf(ranked: RankedItem[], menuItemId: string): number {
  return ranked.find((row) => row.menuItemId === menuItemId)?.sessionCount ?? 0;
}

async function cleanup() {
  const branch = await prisma.branch.findFirst({ where: { code: BRANCH_CODE }, select: { id: true } });
  if (branch) {
    await prisma.order.deleteMany({ where: { branchId: branch.id } });
    await prisma.serviceSession.deleteMany({ where: { branchId: branch.id } });
    await prisma.salePoint.deleteMany({ where: { branchId: branch.id } });
    await prisma.customerDevice.deleteMany({ where: { keyHash: { startsWith: "smk-sugg-" } } });
    await prisma.branch.delete({ where: { id: branch.id } });
  }
  await prisma.customerDevice.deleteMany({ where: { keyHash: { startsWith: "smk-sugg-" } } });
}

type Ctx = { branchId: string; salePointId: string };

/** รอบขายปิดแล้วหนึ่งรอบ */
async function session(ctx: Ctx) {
  return prisma.serviceSession.create({
    data: {
      branchId: ctx.branchId,
      salePointId: ctx.salePointId,
      token: randomBytes(16).toString("base64url"),
      expiresAt: new Date(),
      status: "CLOSED",
    },
  });
}

/** ออร์เดอร์หนึ่งใบในรอบนั้น พร้อมรายการ [menuItemId, quantity, status?] */
async function order(
  ctx: Ctx,
  sessionId: string,
  placedAt: Date | null,
  lines: Array<[string, number, OrderItemStatus?]>,
  extra: { status?: OrderStatus; customerDeviceId?: string } = {},
) {
  orderSeq += 1;
  return prisma.order.create({
    data: {
      branchId: ctx.branchId,
      serviceSessionId: sessionId,
      orderNumber: `SMK-${Date.now()}-${orderSeq}`,
      status: extra.status ?? "PLACED",
      placedAt,
      customerDeviceId: extra.customerDeviceId ?? null,
      items: {
        create: lines.map(([menuItemId, quantity, status]) => ({
          branchId: ctx.branchId,
          menuItemId,
          nameSnapshot: "smoke",
          unitPriceSnapshot: 1000,
          quantity,
          lineTotal: 1000 * quantity,
          status: status ?? "PLACED",
        })),
      },
    },
  });
}

async function main() {
  await cleanup();
  const hq = await seedHqBranch();
  const branch = await prisma.branch.create({
    data: { tenantId: hq.tenantId, code: BRANCH_CODE, name: "smoke suggestions" },
  });
  const point = await prisma.salePoint.create({
    data: { branchId: branch.id, name: "S1", tableCode: TABLE_CODE },
  });
  const ctx: Ctx = { branchId: branch.id, salePointId: point.id };
  const now = new Date();
  // baseline ของ HQ ก่อนแทรกอะไรเลย (กฎ scripts/CLAUDE.md: baseline ก่อนสร้างข้อมูลทดสอบ)
  const hqBaseline = JSON.stringify(await getHotItems(hq.id, now));

  try {
    console.log("\n── 0. ข้อมูลทดสอบ: สาขาว่าง ────────────────────────────────────\n");
    check("สาขาทดสอบยังไม่มีเมนูฮิต", (await getHotItems(branch.id, now)).length === 0);

    console.log("\n── 1. นับรอบขาย ไม่ใช่ชิ้น ───────────────────────────────────────\n");
    // A: รอบเดียว 10 ชิ้น · B: สามรอบ รอบละ 1 ชิ้น
    const s1 = await session(ctx);
    await order(ctx, s1.id, new Date(now.getTime() - 1 * DAY), [[ITEM_A, 10]]);
    for (let i = 0; i < 3; i += 1) {
      const s = await session(ctx);
      await order(ctx, s.id, new Date(now.getTime() - 2 * DAY), [[ITEM_B, 1]]);
    }
    // สองออร์เดอร์ในรอบเดียวกันสั่ง B อีก = ยังเป็น 1 รอบ
    const sDup = await session(ctx);
    await order(ctx, sDup.id, new Date(now.getTime() - 2 * DAY), [[ITEM_C, 1]]);
    await order(ctx, sDup.id, new Date(now.getTime() - 2 * DAY), [[ITEM_C, 1]]);

    let hot = await getHotItems(branch.id, now);
    check("B สามรอบ = 3", countOf(hot, ITEM_B) === 3, String(countOf(hot, ITEM_B)));
    check("A รอบเดียว 10 ชิ้น ไม่ติดอันดับ (1 รอบ < 3)", countOf(hot, ITEM_A) === 0);
    check("C สองออร์เดอร์ในรอบเดียว ไม่ติดอันดับ (1 รอบ)", countOf(hot, ITEM_C) === 0);

    console.log("\n── 2. ไม่นับ DRAFT / CANCELLED ───────────────────────────────────\n");
    // D: 2 รอบปกติ + 1 รอบที่รายการถูกยกเลิก + 1 รอบในตะกร้า + 1 รอบที่ออร์เดอร์ถูกยกเลิกทั้งใบ = 2
    for (let i = 0; i < 2; i += 1) {
      const s = await session(ctx);
      await order(ctx, s.id, new Date(now.getTime() - 3 * DAY), [[ITEM_D, 1]]);
    }
    const sCancelItem = await session(ctx);
    await order(ctx, sCancelItem.id, new Date(now.getTime() - 3 * DAY), [[ITEM_D, 1, "CANCELLED"]]);
    const sDraft = await session(ctx);
    await order(ctx, sDraft.id, null, [[ITEM_D, 1, "DRAFT"]], { status: "DRAFT" });
    const sCancelOrder = await session(ctx);
    await order(ctx, sCancelOrder.id, new Date(now.getTime() - 3 * DAY), [[ITEM_D, 1]], { status: "CANCELLED" });

    hot = await getHotItems(branch.id, now);
    check("D ไม่ติดอันดับ — ยกเลิก/ตะกร้า/ออร์เดอร์ยกเลิกทั้งใบไม่นับ (เหลือ 2)", countOf(hot, ITEM_D) === 0);

    console.log("\n── 3. เกณฑ์ ≥ 3 รอบ ──────────────────────────────────────────────\n");
    check(`ค่าคงที่ HOT_MIN_SESSIONS = 3`, HOT_MIN_SESSIONS === 3);
    const sD3 = await session(ctx);
    await order(ctx, sD3.id, new Date(now.getTime() - 3 * DAY), [[ITEM_D, 1]]);
    hot = await getHotItems(branch.id, now);
    check("D ครบ 3 รอบแล้วติดอันดับ", countOf(hot, ITEM_D) === 3, String(countOf(hot, ITEM_D)));

    console.log("\n── 4. ช่วง 7 วัน ─────────────────────────────────────────────────\n");
    const eightDaysAgo = new Date(now.getTime() - 8 * DAY);
    const sixDaysAgo = new Date(now.getTime() - 6 * DAY);
    check("เวลาที่สร้าง: 8 วันก่อน ห่างจากตอนนี้ > 7 วัน", now.getTime() - eightDaysAgo.getTime() > 7 * DAY);
    check("เวลาที่สร้าง: 6 วันก่อน ห่างจากตอนนี้ < 7 วัน", now.getTime() - sixDaysAgo.getTime() < 7 * DAY);
    // E: 3 รอบเมื่อ 8 วันก่อน (ไม่นับ) + 2 รอบเมื่อ 6 วันก่อน = 2 → ไม่ติด · เพิ่มอีก 1 รอบ 6 วันก่อน = 3 → ติด
    for (let i = 0; i < 3; i += 1) {
      const s = await session(ctx);
      await order(ctx, s.id, eightDaysAgo, [[ITEM_E, 1]]);
    }
    for (let i = 0; i < 2; i += 1) {
      const s = await session(ctx);
      await order(ctx, s.id, sixDaysAgo, [[ITEM_E, 1]]);
    }
    hot = await getHotItems(branch.id, now);
    check("E: ออร์เดอร์ 8 วันก่อนไม่นับ (เหลือ 2 → ไม่ติด)", countOf(hot, ITEM_E) === 0);
    const sE3 = await session(ctx);
    await order(ctx, sE3.id, sixDaysAgo, [[ITEM_E, 1]]);
    hot = await getHotItems(branch.id, now);
    check("E: 6 วันก่อนนับ (3 รอบ → ติด)", countOf(hot, ITEM_E) === 3, String(countOf(hot, ITEM_E)));

    console.log("\n── 5. ต่อสาขา ────────────────────────────────────────────────────\n");
    // ออร์เดอร์ทั้งหมดข้างบนอยู่สาขาทดสอบ — อันดับของ HQ ต้องเหมือน baseline ทุกตัว
    check("ออร์เดอร์ของสาขาทดสอบไม่ถูกนับใน HQ", JSON.stringify(await getHotItems(hq.id, now)) === hqBaseline);
    check("อันดับของสาขาทดสอบมีแค่ B · D · E", hot.map((r) => r.menuItemId).sort().join(",") === [ITEM_B, ITEM_D, ITEM_E].sort().join(","));

    console.log("\n── 6. เสมอกัน = สั่งล่าสุดมาก่อน ────────────────────────────────────\n");
    // B (2 วันก่อน) · D (3 วันก่อน) · E (6 วันก่อน) ทั้งหมด 3 รอบ
    check("ลำดับ B → D → E", hot.map((r) => r.menuItemId).join(",") === [ITEM_B, ITEM_D, ITEM_E].join(","), hot.map((r) => r.menuItemId).join(","));

    console.log("\n── 7. pickSuggestions ─────────────────────────────────────────────\n");
    const ranked: RankedItem[] = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"].map((id, i) => ({
      menuItemId: id,
      sessionCount: 10 - i,
      lastOrderedAt: now,
    }));
    const allButTop2 = new Set(["p3", "p4", "p5", "p6", "p7"]);
    const picked = pickSuggestions(ranked, allButTop2, 5, 3);
    check("กรองขายไม่ได้ก่อนตัด — ได้ครบ 5 ตัว p3..p7", picked.map((r) => r.menuItemId).join(",") === "p3,p4,p5,p6,p7", picked.map((r) => r.menuItemId).join(","));
    check("ไม่เกิน limit", pickSuggestions(ranked, new Set(ranked.map((r) => r.menuItemId)), 5, 3).length === 5);
    check("เหลือน้อยกว่า minShown = ว่าง", pickSuggestions(ranked, new Set(["p1", "p2"]), 5, 3).length === 0);
    check("minShown 1 กับ 1 ตัว = ได้ 1", pickSuggestions(ranked, new Set(["p4"]), 4, 1).length === 1);

    console.log("\n── 8. favorites ───────────────────────────────────────────────────\n");
    const mine = await upsertGuestDevice(hq.tenantId, `smk-sugg-${hashGuestKey(newGuestKey())}`, {
      deviceKind: "MOBILE",
      osFamily: "IOS",
      locale: "vi",
    });
    const other = await upsertGuestDevice(hq.tenantId, `smk-sugg-${hashGuestKey(newGuestKey())}`, {
      deviceKind: "MOBILE",
      osFamily: "ANDROID",
      locale: "vi",
    });
    const past1 = await session(ctx);
    await order(ctx, past1.id, new Date(now.getTime() - 5 * DAY), [[ITEM_A, 1], [ITEM_C, 1]], { customerDeviceId: mine.id });
    const past2 = await session(ctx);
    await order(ctx, past2.id, new Date(now.getTime() - 1 * DAY), [[ITEM_C, 2]], { customerDeviceId: mine.id });
    const current = await session(ctx);
    await order(ctx, current.id, now, [[ITEM_E, 1]], { customerDeviceId: mine.id });
    const otherSession = await session(ctx);
    await order(ctx, otherSession.id, now, [[ITEM_B, 1]], { customerDeviceId: other.id });
    // ออร์เดอร์ POS ในรอบก่อนของเครื่องนี้ (ไม่มีเครื่อง) — ต้องไม่ปน
    await order(ctx, past1.id, new Date(now.getTime() - 5 * DAY), [[ITEM_D, 1]]);

    let fav = await getDeviceFavorites(mine.id, current.id);
    check("C สองรอบมาก่อน A หนึ่งรอบ", fav.map((r) => r.menuItemId).join(",") === [ITEM_C, ITEM_A].join(","), fav.map((r) => r.menuItemId).join(","));
    check("C นับ 2 รอบ", countOf(fav, ITEM_C) === 2);
    check("รอบปัจจุบันไม่นับ (ไม่มี E)", countOf(fav, ITEM_E) === 0);
    check("เครื่องอื่นไม่ปน (ไม่มี B)", countOf(fav, ITEM_B) === 0);
    check("ออร์เดอร์ที่ไม่ผูกเครื่องไม่ปน (ไม่มี D)", countOf(fav, ITEM_D) === 0);

    console.log("\n── 9. favorites ข้ามสาขาในเชน ─────────────────────────────────────\n");
    // ออร์เดอร์ทั้งหมดอยู่สาขาทดสอบ — ดึงได้โดยไม่ต้องรู้สาขา (หน้าจอกรองด้วยเมนูที่ HQ ขายได้)
    check("favorites ไม่ผูกกับสาขา", fav.length === 2);

    await prisma.customerDevice.delete({ where: { id: mine.id } });
    fav = await getDeviceFavorites(mine.id, current.id);
    check("ลบเครื่อง (SetNull) → favorites ว่าง", fav.length === 0);
  } finally {
    await cleanup();
    await stopRealtime();
    await prisma.$disconnect();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}\n`);
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await cleanup().catch(() => {});
  await prisma.$disconnect();
});
```

(ถ้า `tsc` บอกว่า `Order`/`Branch` ต้องการฟิลด์บังคับเพิ่ม ให้เติมค่าที่ถูกต้องตาม schema แล้ว ledger เป็น ruling — ห้ามแก้ schema)

- [ ] **Step 3: รันให้เห็นว่าพัง**

Run: `npm run smoke:menu-suggestions`
Expected: FAIL — `Cannot find module '@/lib/server/menu-suggestions'`

- [ ] **Step 4: เขียน `lib/server/menu-suggestions.ts`**

```ts
import "server-only";

import type { OrderItemStatus, OrderStatus } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/server/db";

/**
 * แถบ "Món đang hot" / "Món bạn hay gọi" บนหน้าเมนูลูกค้า (ขั้นที่ 5a)
 *
 * **เป็นการนับ ไม่ใช่ ML** — หน่วยคือจำนวนรอบขายที่ต่างกัน ไม่ใช่จำนวนชิ้น
 * (โต๊ะเดียวสั่งน้ำ 20 ขวดต้องไม่ขึ้นอันดับหนึ่ง)
 *
 * ไฟล์นี้ **ไม่ตัดสินว่าเมนูขายได้ไหม** และไม่คืนชื่อ/ราคา — หน้าจอกรองด้วยเมนูที่ `getCustomerMenu()`
 * โหลดมาแล้ว (ขายได้ = ตัดสินที่ menu-resolve.ts ที่เดียว) ผ่าน `pickSuggestions()`
 */

export const HOT_WINDOW_DAYS = 7;
export const HOT_MIN_SESSIONS = 3;
export const HOT_LIMIT = 5;
/** hot เหลือน้อยกว่านี้หลังกรอง = ซ่อนทั้งแถบ (ร้านใหม่ไม่โชว์อันดับจากไม่กี่บิล) */
export const HOT_MIN_SHOWN = 3;
export const FAVORITES_LIMIT = 4;

export type RankedItem = { menuItemId: string; sessionCount: number; lastOrderedAt: Date };

/** ของในตะกร้ายังไม่ใช่การขาย · ของที่ยกเลิกไม่ใช่ความนิยม — กรองทั้งระดับรายการและระดับออร์เดอร์ */
const NOT_COUNTED_ITEM: OrderItemStatus[] = ["DRAFT", "CANCELLED"];
const NOT_COUNTED_ORDER: OrderStatus[] = ["DRAFT", "CANCELLED"];

type Row = { menuItemId: string; order: { serviceSessionId: string | null; placedAt: Date | null } };

function rank(rows: Row[]): RankedItem[] {
  const buckets = new Map<string, { sessions: Set<string>; last: Date }>();

  for (const row of rows) {
    const { serviceSessionId, placedAt } = row.order;

    if (!serviceSessionId || !placedAt) {
      continue;
    }

    const bucket = buckets.get(row.menuItemId) ?? { sessions: new Set<string>(), last: placedAt };
    bucket.sessions.add(serviceSessionId);
    if (placedAt > bucket.last) {
      bucket.last = placedAt;
    }
    buckets.set(row.menuItemId, bucket);
  }

  return [...buckets.entries()]
    .map(([menuItemId, bucket]) => ({
      menuItemId,
      sessionCount: bucket.sessions.size,
      lastOrderedAt: bucket.last,
    }))
    .sort(
      (a, b) =>
        b.sessionCount - a.sessionCount ||
        b.lastOrderedAt.getTime() - a.lastOrderedAt.getTime() ||
        (a.menuItemId < b.menuItemId ? -1 : a.menuItemId > b.menuItemId ? 1 : 0),
    );
}

const ROW_SELECT = {
  menuItemId: true,
  order: { select: { serviceSessionId: true, placedAt: true } },
} as const;

/** เมนูฮิตของร้านนี้ใน 7 × 24 ชม. ล่าสุด — ผ่านเกณฑ์ ≥ 3 รอบแล้ว ยังไม่กรองขายได้/ไม่ตัดจำนวน */
export async function getHotItems(branchId: string, now: Date = new Date()): Promise<RankedItem[]> {
  const since = new Date(now.getTime() - HOT_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const rows = await prisma.orderItem.findMany({
    where: {
      branchId,
      status: { notIn: NOT_COUNTED_ITEM },
      order: { branchId, status: { notIn: NOT_COUNTED_ORDER }, placedAt: { gte: since, lte: now } },
    },
    select: ROW_SELECT,
  });

  return rank(rows).filter((row) => row.sessionCount >= HOT_MIN_SESSIONS);
}

/**
 * เมนูที่เครื่องนี้เคยสั่งในรอบก่อน ๆ (ทุกสาขาในเชน — แถว CustomerDevice เป็นของเชนเดียวอยู่แล้ว)
 * ไม่นับรอบปัจจุบัน: ของที่เพิ่งสั่งไปไม่ใช่ "เคยสั่ง"
 * ผู้เรียกต้องตรวจความยินยอมก่อน (`currentGuestDeviceId()` คืน null = ห้ามเรียก)
 */
export async function getDeviceFavorites(customerDeviceId: string, excludeSessionId: string): Promise<RankedItem[]> {
  const rows = await prisma.orderItem.findMany({
    where: {
      status: { notIn: NOT_COUNTED_ITEM },
      order: {
        customerDeviceId,
        status: { notIn: NOT_COUNTED_ORDER },
        placedAt: { not: null },
        serviceSessionId: { not: excludeSessionId },
      },
    },
    select: ROW_SELECT,
  });

  return rank(rows);
}

/**
 * กรองด้วยเมนูที่ขายได้ **ก่อน** ตัดจำนวน — ไม่งั้นของหมด 2 ตัวในห้าอันดับทำให้แถบเหลือ 3
 * เหลือน้อยกว่า `minShown` = รายการว่าง (หน้าจอซ่อนแถบ)
 */
export function pickSuggestions(
  ranked: RankedItem[],
  sellableIds: ReadonlySet<string>,
  limit: number,
  minShown: number,
): RankedItem[] {
  const picked = ranked.filter((row) => sellableIds.has(row.menuItemId)).slice(0, limit);
  return picked.length < minShown ? [] : picked;
}
```

- [ ] **Step 5: รันให้ผ่าน**

Run: `npm run smoke:menu-suggestions`
Expected: `รวม 27 เคส — PASS 27 · FAIL 0` (จำนวนเคสตามที่เขียนจริง · ต้อง FAIL 0)

- [ ] **Step 6: tsc**

Run: `npx tsc --noEmit`
Expected: ไม่มี error

### Task 2: หน้าจอลูกค้า + i18n

**Files:**
- Create: `app/(customer)/t/[tableCode]/_components/menu-suggestions.tsx`
- Modify: `app/(customer)/t/[tableCode]/page.tsx` (โหลดข้อมูล + วางแถบใต้ banner เหนือแถบหมวด)
- Modify: `lib/i18n/vi.ts` · `lib/i18n/en.ts` (ต่อจากคีย์ `customer.menu.*`)

**Interfaces:**
- Consumes: `getHotItems` · `getDeviceFavorites` · `pickSuggestions` · ค่าคงที่ จาก Task 1 · `currentGuestDeviceId(tenantId)` จาก `lib/server/guest-device.ts` · `getCustomerMenu()` type `CustomerMenu`
- Produces: `<SuggestionStrip title tableCode currency items />`

- [ ] **Step 1: คีย์ i18n** — `lib/i18n/vi.ts`:

```ts
  "customer.suggest.hot": "Món đang hot",
  "customer.suggest.favorites": "Món bạn hay gọi",
```

`lib/i18n/en.ts`:

```ts
  "customer.suggest.hot": "Popular right now",
  "customer.suggest.favorites": "You often order",
```

Run: `npm run smoke:i18n` → Expected: FAIL 0

- [ ] **Step 2: component** `_components/menu-suggestions.tsx`

```tsx
import Image from "next/image";
import Link from "next/link";

import type { Currency } from "@/lib/generated/prisma/enums";
import { formatMoney } from "@/lib/money";
import type { CustomerMenu } from "@/lib/server/menu";

type MenuCard = CustomerMenu[number]["items"][number];

/**
 * แถบแนะนำเมนูแนวนอน (ขั้นที่ 5a) — อยู่ใน <main> ที่เลื่อนได้ ไม่ fixed ห้ามบังปุ่มตะกร้า
 *
 * ไม่มีตัวเลขยอดขายบนการ์ด (ไม่เปิดยอดขายของร้านให้ลูกค้า) · ไม่มีปุ่มใส่ตะกร้า — ไปหน้ารายละเอียดเดิม
 * ว่าง = ไม่แสดงอะไรเลย
 */
export function SuggestionStrip({
  title,
  tableCode,
  currency,
  items,
}: {
  title: string;
  tableCode: string;
  currency: Currency;
  items: MenuCard[];
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {items.map((item) => (
          <li key={item.id} className="w-32 shrink-0">
            <Link
              href={`/t/${tableCode}/item/${item.id}`}
              className="flex h-full flex-col gap-1 rounded-xl border border-neutral-200 bg-white p-2"
            >
              {item.imageUrl ? (
                <Image src={item.imageUrl} alt="" width={112} height={72} className="h-18 w-full rounded-lg object-cover" />
              ) : null}
              <span className="line-clamp-2 text-sm font-medium">{item.name}</span>
              <span className="mt-auto text-sm text-neutral-600">{formatMoney(item.basePrice, currency)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
```

(ตรวจชนิดของ `currency` ที่หน้าใช้กับ `formatMoney` อยู่แล้ว — ใช้ชนิดเดียวกัน)

- [ ] **Step 3: ต่อเข้าหน้าเมนู** `page.tsx` — import เพิ่ม: `currentGuestDeviceId` (จาก `@/lib/server/guest-device` ข้างๆ `getGuestConsent`) ·
  `FAVORITES_LIMIT, getDeviceFavorites, getHotItems, HOT_LIMIT, HOT_MIN_SHOWN, pickSuggestions, type RankedItem` จาก `@/lib/server/menu-suggestions` ·
  `SuggestionStrip` จาก `./_components/menu-suggestions` — แล้วแทน `Promise.all` เดิม:

```tsx
  const [menu, cart, guestConsent, hotRanked, deviceId] = await Promise.all([
    getCustomerMenu(branch),
    getCart(session.id),
    getGuestConsent(branch.tenantId),
    getHotItems(branch.id),
    currentGuestDeviceId(branch.tenantId),
  ]);
  // ไม่ยินยอม = null = ไม่ query ประวัติเลย (ขั้นที่ 4)
  const favoriteRanked = deviceId ? await getDeviceFavorites(deviceId, session.id) : [];

  // เมนูที่ขายได้ตอนนี้ — ตัวกรองของทั้งสองแถบ (ไม่ตัดสิน "ขายได้" ซ้ำ)
  const sellable = new Map(menu.flatMap((category) => category.items).map((item) => [item.id, item]));
  const sellableIds = new Set(sellable.keys());
  const toCards = (ranked: RankedItem[]) => ranked.map((row) => sellable.get(row.menuItemId)!);
  const hotItems = toCards(pickSuggestions(hotRanked, sellableIds, HOT_LIMIT, HOT_MIN_SHOWN));
  const favoriteItems = toCards(pickSuggestions(favoriteRanked, sellableIds, FAVORITES_LIMIT, 1));
```

วางต่อจาก banner ความยินยอม ก่อน `<nav>` หมวด:

```tsx
        {/* แนะนำเมนู (ขั้นที่ 5a) — เฉพาะตัวก่อน แล้วค่อยของทั้งร้าน · ว่าง = ไม่แสดง */}
        <SuggestionStrip title={t("customer.suggest.favorites")} tableCode={table.tableCode} currency={currency} items={favoriteItems} />
        <SuggestionStrip title={t("customer.suggest.hot")} tableCode={table.tableCode} currency={currency} items={hotItems} />
```

- [ ] **Step 4: ตรวจ**

Run: `npx tsc --noEmit` · `npx eslint` · `npm run smoke:i18n`
Expected: tsc ผ่าน · eslint 0 error · i18n FAIL 0

### Task 3: ตรวจทั้งระบบ · วัดจอ · เอกสาร

- [ ] `npm run build` · smoke **22 ชุด** ทุกชุด FAIL 0 (รายชื่อจาก `package.json`)
- [ ] เตรียมข้อมูลจอ (สคริปต์ใน scratchpad ไม่ commit): ใน HQ สร้างรอบปิด 3 รอบ แต่ละรอบสั่งเมนูเดิม 3 ตัว (ผ่านเกณฑ์) ·
  เครื่องยินยอม 1 เครื่อง + รอบก่อน 1 รอบผูกเครื่อง · **ลบทิ้งหลังวัด**
- [ ] `npm run start -- -p 3002` · `audit:screens` vi + en สามสถานะ: (ก) มีทั้งสองแถบ + banner ไม่มี (consented) ·
  (ข) unknown: banner + hot · (ค) ไม่มีข้อมูล hot (ลบข้อมูลแล้ว) — `mustSee` หัวแถบ/หัวหมวดแรก · `scrolls: true`
- [ ] ภาพหน้าจอ 390x844 สถานะ (ข) — **ต้องเห็นแถบหมวด** ในจอแรก ถ้าไม่เห็น: ย่อการ์ด (ไม่ซ่อนเมนู)
- [ ] curl: เครื่องยินยอม → เห็น "Món bạn hay gọi" · Quên → โหลดใหม่ไม่เห็น
- [ ] `lib/server/CLAUDE.md` (หัวข้อ "แนะนำเมนู" สั้น ๆ) · เล่มบทที่ 2 §2.5.2 (ทางแยก "gợi ý món") · รายงาน
  `archive/report/2026-09-25-menu-suggestions.md` · `CLAUDE.md` §6-7 (5a ✅ · ถัดไป 5b)
