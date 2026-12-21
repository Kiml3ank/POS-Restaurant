import "dotenv/config";

import { posHomePath } from "@/lib/rbac";
import { addToCart, placeOrder } from "@/lib/server/cart";
import { prisma } from "@/lib/server/db";
import { advanceKitchenItem, serveOrderReadyItems } from "@/lib/server/kds";
import { stopRealtime } from "@/lib/server/realtime";
import { countReadyItems, getServeQueue } from "@/lib/server/serve-queue";
import { openOrJoinServiceSession } from "@/lib/server/service-session";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { seedHqBranch } from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของจอพนักงานเสิร์ฟ "อาหารพร้อมเสิร์ฟ" (feedback ผู้ใช้ 2026-11-07)
 *
 *     npm run smoke:serve
 *
 * พิสูจน์: หน้าแรกของพนักงานเสิร์ฟ · ของไม่ผ่านครัวขึ้นคิวทันที · ของผ่านครัวขึ้นเมื่อครัวกดพร้อม (และสัญญาณเสียงขยับ)
 * · ครัวกดเสิร์ฟไม่ได้ · พนักงานเสิร์ฟกด "เสิร์ฟแล้ว" = ทั้งออร์เดอร์หายจากคิว · กดซ้ำไม่ error · สาขาอื่นไม่เห็น
 * ใช้โต๊ะ A2 · ล้างข้อมูลของตัวเองก่อนและหลัง
 */

const TABLE_ID = "seed-table-a2";
const PHO = "seed-item-tomyum";
const PHO_OPTIONS = ["seed-mod-spice-mild", "seed-mod-size-regular"];
const WATER = "seed-item-water";

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) passed++;
  else {
    failed++;
    process.exitCode = 1;
  }
}

async function loadStaff(id: string): Promise<CurrentStaff> {
  return prisma.staff.findUniqueOrThrow({ where: { id }, include: { branch: true } });
}

async function resetTable() {
  const sessions = await prisma.serviceSession.findMany({ where: { salePointId: TABLE_ID }, select: { id: true } });
  const sessionIds = sessions.map((session) => session.id);
  const paymentIds = (
    await prisma.payment.findMany({ where: { serviceSessionId: { in: sessionIds } }, select: { id: true } })
  ).map((payment) => payment.id);

  await prisma.auditLog.deleteMany({ where: { entityId: { in: [...sessionIds, ...paymentIds] } } });
  await prisma.order.deleteMany({ where: { serviceSessionId: { in: sessionIds } } });
  await prisma.receipt.deleteMany({ where: { paymentId: { in: paymentIds } } });
  await prisma.payment.deleteMany({ where: { serviceSessionId: { in: sessionIds } } });
  await prisma.serviceSession.deleteMany({ where: { id: { in: sessionIds } } });
  await prisma.salePoint.update({ where: { id: TABLE_ID }, data: { status: "AVAILABLE" } });
}

async function main() {
  const branch = await seedHqBranch();
  const waiter = await loadStaff("seed-staff-server");
  const kitchen = await loadStaff("seed-staff-kitchen");

  check("พนักงานเสิร์ฟล็อกอินแล้วไป /pos/serve", posHomePath("SERVER") === "/pos/serve");
  check("ตำแหน่งอื่นไปผังโต๊ะ", posHomePath("CASHIER") === "/pos" && posHomePath("OWNER") === "/pos");

  await resetTable();

  // ตัวเลขบนแถบข้าง (2026-12-21) — ฐาน dev อาจมีของพร้อมค้างอยู่ จึงเทียบส่วนต่าง ไม่ใช่ค่าตายตัว
  const otherBranch = await prisma.branch.findFirstOrThrow({ where: { tenantId: branch.tenantId, code: "Q7" } });
  const readyBefore = await countReadyItems(branch.id);
  const otherReadyBefore = await countReadyItems(otherBranch.id);

  try {
    const session = await openOrJoinServiceSession({ tableId: TABLE_ID, branchId: branch.id, pax: 2 });
    const base = { serviceSessionId: session.id, branchId: branch.id, tableId: TABLE_ID, timezone: branch.timezone };
    await addToCart({ ...base, menuItemId: PHO, quantity: 1, modifierIds: PHO_OPTIONS, note: null });
    await addToCart({ ...base, menuItemId: WATER, quantity: 2, modifierIds: [], note: null });
    const placed = await placeOrder(session.id);
    check("ส่งออร์เดอร์", placed.ok);

    const order = await prisma.order.findFirstOrThrow({
      where: { serviceSessionId: session.id, status: { not: "DRAFT" } },
      include: { items: true },
    });
    const pho = order.items.find((item) => item.menuItemId === PHO)!;
    const readyAfterPlace = await countReadyItems(branch.id);
    check("แถบข้าง: น้ำ 2 ขวด (ไม่ผ่านครัว) นับทันที", readyAfterPlace === readyBefore + 2, `${readyBefore} → ${readyAfterPlace}`);

    const first = await getServeQueue(branch.id);
    const card1 = first.cards.find((card) => card.orderId === order.id);
    check("ของไม่ผ่านครัว (น้ำ) ขึ้นคิวทันที", card1?.items.some((item) => item.name && item.quantity === 2) === true);
    check("ของผ่านครัวที่ยังไม่พร้อมไม่ขึ้นคิว", card1?.items.every((item) => item.id !== pho.id) === true);
    check("มีสัญญาณเสียง (latestReadyAt)", first.latestReadyAt !== null);

    // ครัวกด: รับ → พร้อม (ห่างกันเล็กน้อยให้ readyAt ใหม่กว่าเดิมแน่ ๆ)
    await new Promise((resolve) => setTimeout(resolve, 20));
    await advanceKitchenItem(kitchen, pho.id);
    await advanceKitchenItem(kitchen, pho.id);
    const phoAfter = await prisma.orderItem.findUniqueOrThrow({ where: { id: pho.id } });
    check("พิสูจน์ก่อน: ครัวกดจนเฟอพร้อมแล้วจริง", phoAfter.status === "READY", phoAfter.status);
    const readyAfterKitchen = await countReadyItems(branch.id);
    check("แถบข้าง: ครัวกดพร้อม → +1", readyAfterKitchen === readyBefore + 3, `${readyBefore} → ${readyAfterKitchen}`);

    const second = await getServeQueue(branch.id);
    const card2 = second.cards.find((card) => card.orderId === order.id);
    check("ครัวกดพร้อม → เฟอขึ้นการ์ดเดียวกัน", card2?.items.some((item) => item.id === pho.id) === true);
    check(
      "สัญญาณเสียงขยับไปข้างหน้า (จอพนักงานดังอีกครั้ง)",
      second.latestReadyAt !== null && first.latestReadyAt !== null && second.latestReadyAt > first.latestReadyAt,
      `${first.latestReadyAt} → ${second.latestReadyAt}`,
    );

    const other = await prisma.branch.findFirstOrThrow({ where: { tenantId: branch.tenantId, code: "Q7" } });
    const q7 = await getServeQueue(other.id);
    check("สาขาอื่นไม่เห็นการ์ดนี้", q7.cards.every((card) => card.orderId !== order.id));

    const denied = await serveOrderReadyItems(kitchen, order.id);
    check("ครัวกดเสิร์ฟไม่ได้", !denied.ok && denied.errorKey === "error.cannot_serve_item", denied.ok ? "ok" : denied.errorKey);

    const foreign = await serveOrderReadyItems({ ...waiter, branchId: other.id } as CurrentStaff, order.id);
    check("พนักงานสาขาอื่นเสิร์ฟออร์เดอร์นี้ไม่ได้", !foreign.ok);

    const served = await serveOrderReadyItems(waiter, order.id);
    check("พนักงานเสิร์ฟกด 'เสิร์ฟแล้ว' = ทั้ง 2 รายการ", served.ok && served.changed === 2, served.ok ? String(served.changed) : served.errorKey);
    const statuses = await prisma.orderItem.findMany({ where: { orderId: order.id }, select: { status: true } });
    check("ทุกรายการเป็น SERVED", statuses.every((item) => item.status === "SERVED"));
    const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    check("สถานะบิล roll-up เป็น SERVED", orderAfter.status === "SERVED", orderAfter.status);

    const third = await getServeQueue(branch.id);
    check("การ์ดหายจากคิว", third.cards.every((card) => card.orderId !== order.id));
    const readyAfterServe = await countReadyItems(branch.id);
    check("แถบข้าง: เสิร์ฟแล้ว → กลับเท่าเดิม", readyAfterServe === readyBefore, `${readyBefore} → ${readyAfterServe}`);
    check("แถบข้างของสาขาอื่นไม่ขยับตลอดการทดสอบ", (await countReadyItems(otherBranch.id)) === otherReadyBefore);

    const again = await serveOrderReadyItems(waiter, order.id);
    check("กดซ้ำ = ไม่ error · changed 0", again.ok && again.changed === 0);
  } finally {
    await resetTable();
    await stopRealtime();
    await prisma.$disconnect();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}\n`);
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await prisma.$disconnect();
});
