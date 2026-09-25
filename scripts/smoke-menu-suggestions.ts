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
