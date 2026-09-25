import "dotenv/config";

import { randomBytes } from "node:crypto";

import type { Currency } from "@/lib/generated/prisma/enums";
import { branchDayRangeUtc } from "@/lib/server/branch-time";
import { COMPARE_ITEM_ROWS, COMPARE_TOP_ITEMS, getChainComparison } from "@/lib/server/chain-compare";
import { prisma } from "@/lib/server/db";
import { stopRealtime } from "@/lib/server/realtime";
import { getSalesReport } from "@/lib/server/reports";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { seedHqBranch } from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของรายงานเทียบข้ามร้าน (ขั้นที่ 5b · spec 2026-09-25-plan-chain-compare-design.md)
 *
 * ร้านทดสอบชั่วคราว SMK-CMP-* ในเชน sen-vang + เชนทดสอบ smk-cmp-other · บิลจ่ายแล้วแทรกตรงด้วย Prisma
 * ช่วงวันตรึงไว้ที่ 2026-01-15 (ไม่ใช่ "วันนี้") เพื่อไม่ชนข้อมูลจริง · ร้านจริงเทียบกับ getSalesReport ไม่ใช่ค่าสัมบูรณ์
 * ล้างทิ้งทั้งก่อนและหลัง
 */

const D = "2026-01-15";
const D_PREV = "2026-01-14";
const OTHER_SLUG = "smk-cmp-other";
const [ITEM_A, ITEM_B, ITEM_C, ITEM_D, ITEM_E] = [
  "seed-item-banana-roti",
  "seed-item-bingsu",
  "seed-item-chicken-basil-fried-rice",
  "seed-item-chicken-cashew",
  "seed-item-chicken-fried-rice",
];

let passed = 0;
let failed = 0;
let seq = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    process.exitCode = 1;
  }
}

async function cleanup() {
  const branches = await prisma.branch.findMany({ where: { code: { startsWith: "SMK-CMP-" } }, select: { id: true } });
  const ids = branches.map((b) => b.id);
  await prisma.order.deleteMany({ where: { branchId: { in: ids } } });
  await prisma.payment.deleteMany({ where: { branchId: { in: ids } } });
  await prisma.serviceSession.deleteMany({ where: { branchId: { in: ids } } });
  await prisma.salePoint.deleteMany({ where: { branchId: { in: ids } } });
  await prisma.branch.deleteMany({ where: { id: { in: ids } } });
  await prisma.tenant.deleteMany({ where: { slug: OTHER_SLUG } });
}

type TestBranch = { id: string; currency: Currency };

/** บิลที่จ่ายแล้วหนึ่งใบ: จุดขาย → รอบปิด → ออร์เดอร์ PAID (รายการ SERVED) → Payment */
async function paidBill(branch: TestBranch, paidAt: Date, lines: Array<[string, number]>, grandTotal: number) {
  seq += 1;
  const point = await prisma.salePoint.create({
    data: { branchId: branch.id, name: `P${seq}`, tableCode: `smk-cmp-${Date.now()}-${seq}`, isActive: false },
  });
  const session = await prisma.serviceSession.create({
    data: {
      branchId: branch.id,
      salePointId: point.id,
      token: randomBytes(16).toString("base64url"),
      expiresAt: paidAt,
      status: "CLOSED",
    },
  });
  const payment = await prisma.payment.create({
    data: {
      branchId: branch.id,
      serviceSessionId: session.id,
      method: "CASH",
      currency: branch.currency,
      subtotal: grandTotal,
      serviceChargeAmount: 0,
      vatAmount: 0,
      netAmount: grandTotal,
      grandTotal,
      serviceChargeBp: 0,
      vatRateBp: 0,
      pricesIncludeVat: false,
      paidAt,
    },
  });
  await prisma.order.create({
    data: {
      branchId: branch.id,
      serviceSessionId: session.id,
      orderNumber: `SMK-CMP-${Date.now()}-${seq}`,
      status: "PAID",
      placedAt: paidAt,
      paymentId: payment.id,
      items: {
        create: lines.map(([menuItemId, quantity]) => ({
          branchId: branch.id,
          menuItemId,
          nameSnapshot: menuItemId,
          unitPriceSnapshot: 100,
          quantity,
          lineTotal: 100 * quantity,
          status: "SERVED",
        })),
      },
    },
  });
}

/** instant ที่เป็นเวลา `hh:mm` ของวัน `ymd` ตาม timezone ที่ offset คงที่ (ไม่มี DST ในเขตที่ใช้) */
function at(ymd: string, hhmm: string, offset: string): Date {
  return new Date(`${ymd}T${hhmm}:00${offset}`);
}

async function main() {
  await cleanup();
  const hq = await seedHqBranch();
  const range = { fromDay: D, toDay: D };

  const owner = (await prisma.staff.findUniqueOrThrow({
    where: { id: "seed-staff-owner" },
    include: { branch: true },
  })) as CurrentStaff;
  const manager = (await prisma.staff.findUniqueOrThrow({
    where: { id: "seed-q7-manager" },
    include: { branch: true },
  })) as CurrentStaff;

  const vn = await prisma.branch.create({
    data: { tenantId: hq.tenantId, code: "SMK-CMP-VN", name: "Smoke VN", currency: "VND", timezone: "Asia/Ho_Chi_Minh" },
  });
  const th = await prisma.branch.create({
    data: { tenantId: hq.tenantId, code: "SMK-CMP-TH", name: "Smoke TH", currency: "THB", timezone: "Asia/Tokyo" },
  });
  const off = await prisma.branch.create({
    data: { tenantId: hq.tenantId, code: "SMK-CMP-OFF", name: "Smoke off", currency: "VND", isActive: false },
  });
  const otherTenant = await prisma.tenant.create({ data: { slug: OTHER_SLUG, name: "Other chain", menuCurrency: "VND" } });
  const foreign = await prisma.branch.create({
    data: { tenantId: otherTenant.id, code: "SMK-CMP-X", name: "Foreign", currency: "VND", timezone: "Asia/Ho_Chi_Minh" },
  });

  try {
    console.log("\n── 0. เวลาที่สร้าง ────────────────────────────────────────────────\n");
    const noonVn = at(D, "12:00", "+07:00");
    const thEarly = at(D, "00:30", "+09:00");
    const thDay = branchDayRangeUtc(D, D, "Asia/Tokyo");
    const vnPrev = branchDayRangeUtc(D_PREV, D_PREV, "Asia/Ho_Chi_Minh");
    check("00:30 โตเกียววัน D อยู่ในวัน D ของโตเกียว", !!thDay?.gte && thEarly >= thDay.gte && thEarly < thDay.lt!);
    check("instant เดียวกันอยู่ในวัน D−1 ของโฮจิมินห์", !!vnPrev?.gte && thEarly >= vnPrev.gte && thEarly < vnPrev.lt!);

    // VN: สองบิล (A×3 + B×1 = 300_000) (A×1 + C×2 = 100_000) · TH: บิลเดียว 00:30 โตเกียว (A×2 + D×5 = 5_000)
    await paidBill(vn, noonVn, [[ITEM_A, 3], [ITEM_B, 1]], 300_000);
    await paidBill(vn, noonVn, [[ITEM_A, 1], [ITEM_C, 2]], 100_000);
    await paidBill(th, thEarly, [[ITEM_A, 2], [ITEM_D, 5]], 5_000);
    await paidBill(off, noonVn, [[ITEM_E, 9]], 999_000);
    await paidBill(foreign, noonVn, [[ITEM_E, 9]], 999_000);

    console.log("\n── 1. สิทธิ์ ─────────────────────────────────────────────────────\n");
    const denied = await getChainComparison(manager, range);
    check("ผู้จัดการ → ok: false", !denied.ok);
    check("errorKey = error.cannot_manage_chain", !denied.ok && denied.errorKey === "error.cannot_manage_chain");

    const result = await getChainComparison(owner, range);
    if (!result.ok) {
      throw new Error("เจ้าของเปิดไม่ได้");
    }
    const { groups, items } = result.data;
    const rows = groups.flatMap((g) => g.rows);
    const row = (branchId: string) => rows.find((r) => r.branchId === branchId);

    console.log("\n── 2. ทุกแถว = getSalesReport ของร้านนั้น ────────────────────────────\n");
    const activeBranches = await prisma.branch.findMany({ where: { tenantId: hq.tenantId, isActive: true } });
    for (const branch of activeBranches) {
      const report = await getSalesReport(branch.id, range, branch.timezone);
      const r = row(branch.id);
      check(
        `${branch.code}: revenue/bills/avg/items ตรงหน้ารายงาน`,
        !!r &&
          r.revenue === report.revenue &&
          r.billCount === report.billCount &&
          r.averageBill === report.averageBill &&
          r.itemsSold === report.itemsSold,
        r ? `${r.revenue}/${r.billCount}/${r.averageBill}/${r.itemsSold}` : "ไม่มีแถว",
      );
    }
    check("จำนวนแถว = ร้านที่เปิดอยู่ในเชน", rows.length === activeBranches.length, `${rows.length}/${activeBranches.length}`);
    check("ค่าของ VN ที่คาด: 400000 · 2 บิล · 200000 · 7 ชิ้น", row(vn.id)?.revenue === 400_000 && row(vn.id)?.billCount === 2 && row(vn.id)?.averageBill === 200_000 && row(vn.id)?.itemsSold === 7);

    console.log("\n── 3. ร้านปิดใช้งาน / เชนอื่น ไม่อยู่ ──────────────────────────────────\n");
    check("ร้านปิดใช้งานไม่อยู่", !row(off.id));
    check("ร้านเชนอื่นไม่อยู่", !row(foreign.id));
    check("เมนู E (ขายแค่ร้านปิด/เชนอื่น) ไม่อยู่ในตารางเมนู", !items.some((i) => i.menuItemId === ITEM_E));

    console.log("\n── 4. สกุลเงินไม่ปน ───────────────────────────────────────────────\n");
    const thb = groups.find((g) => g.currency === "THB");
    const vnd = groups.find((g) => g.currency === "VND");
    check("ร้าน TH อยู่กลุ่ม THB", !!thb?.rows.some((r) => r.branchId === th.id));
    check("กลุ่ม THB มีแต่ร้าน THB", !!thb && thb.rows.every((r) => activeBranches.find((b) => b.id === r.branchId)?.currency === "THB"));
    check("ยอดรวม VND = ผลรวมแถว VND", !!vnd && vnd.revenue === vnd.rows.reduce((s, r) => s + r.revenue, 0));
    check("บิลรวม VND = ผลรวมแถว VND", !!vnd && vnd.billCount === vnd.rows.reduce((s, r) => s + r.billCount, 0));
    check("กลุ่มเรียงตามรหัสสกุล", groups.map((g) => g.currency).join(",") === [...groups.map((g) => g.currency)].sort().join(","));

    console.log("\n── 5. shareBp ────────────────────────────────────────────────────\n");
    for (const group of groups) {
      const sum = group.rows.reduce((s, r) => s + r.shareBp, 0);
      check(
        `${group.currency}: shareBp เป็นจำนวนเต็ม และผลรวมอยู่ในช่วง`,
        group.rows.every((r) => Number.isInteger(r.shareBp)) &&
          (group.revenue === 0 ? sum === 0 : sum <= 10000 && sum >= 10000 - group.rows.length),
        String(sum),
      );
    }
    const prevResult = await getChainComparison(owner, { fromDay: "2025-01-01", toDay: "2025-01-01" });
    check(
      "ช่วงที่ไม่มีบิลเลย: ทุกแถว 0 · shareBp 0 (ไม่หารศูนย์)",
      prevResult.ok && prevResult.data.groups.every((g) => g.revenue === 0 && g.rows.every((r) => r.shareBp === 0 && r.averageBill === 0)),
    );

    console.log("\n── 6. ร้านที่ไม่มียอดยังอยู่ ─────────────────────────────────────────\n");
    check("ช่วงว่าง: ยังมีแถวครบทุกร้าน", prevResult.ok && prevResult.data.groups.flatMap((g) => g.rows).length === activeBranches.length);
    check("ช่วงว่าง: ตารางเมนูว่าง", prevResult.ok && prevResult.data.items.length === 0);

    console.log("\n── 7. topItems / items ────────────────────────────────────────────\n");
    check(`topItems ≤ ${COMPARE_TOP_ITEMS} ทุกร้าน`, rows.every((r) => r.topItems.length <= COMPARE_TOP_ITEMS));
    const vnTop = row(vn.id)?.topItems ?? [];
    check("topItems ของ VN: A(4) ก่อน C(2) ก่อน B(1)", vnTop.map((i) => `${i.menuItemId}:${i.quantity}`).join(",") === `${ITEM_A}:4,${ITEM_C}:2,${ITEM_B}:1`, vnTop.map((i) => `${i.menuItemId}:${i.quantity}`).join(","));
    check(`items ≤ ${COMPARE_ITEM_ROWS}`, items.length <= COMPARE_ITEM_ROWS);
    check("items: total = ผลรวม byBranch", items.every((i) => i.total === Object.values(i.byBranch).reduce((s, n) => s + n, 0)));
    const itemA = items.find((i) => i.menuItemId === ITEM_A);
    check("A ขายสองร้านรวมกัน: VN 4 + TH 2 (+ ร้านจริงถ้ามี)", !!itemA && itemA.byBranch[vn.id] === 4 && itemA.byBranch[th.id] === 2);
    check("items เรียง total มากไปน้อย", items.every((i, idx) => idx === 0 || items[idx - 1].total >= i.total));

    console.log("\n── 8. วันตามเวลาของแต่ละร้าน ─────────────────────────────────────\n");
    check("TH: บิล 00:30 โตเกียววัน D นับในช่วง D", row(th.id)?.billCount === 1 && row(th.id)?.revenue === 5_000);
    const prevDay = await getChainComparison(owner, { fromDay: D_PREV, toDay: D_PREV });
    const thPrev = prevDay.ok ? prevDay.data.groups.flatMap((g) => g.rows).find((r) => r.branchId === th.id) : undefined;
    check("TH: ช่วง D−1 ไม่นับบิลนั้น", thPrev?.billCount === 0);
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
