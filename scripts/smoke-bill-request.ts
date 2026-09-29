import "dotenv/config";

import { getSessionBill } from "@/lib/server/billing";
import { getBillRequests, requestBill } from "@/lib/server/bill-request";
import { addToCart, placeOrder } from "@/lib/server/cart";
import { prisma } from "@/lib/server/db";
import { takePayment } from "@/lib/server/payment";
import { getPosTables, openTableByStaff } from "@/lib/server/pos";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * Smoke test ของปุ่ม "Gọi thanh toán" ของลูกค้า (2026-09-26)
 *
 *     npm run smoke:bill-request
 *
 * สิ่งที่ต้องพิสูจน์:
 *   1. เรียกเช็คบิลได้เฉพาะรอบที่ **มีของส่งครัวแล้ว** — ตะกร้าอย่างเดียว (DRAFT) ไม่นับ
 *   2. กดซ้ำไม่ใช่ error และ **เวลาเดิมไม่ขยับ** (พนักงานต้องเห็นว่าโต๊ะรอมานานเท่าไร ไม่ใช่เริ่มนับใหม่ทุกครั้งที่ลูกค้ากดย้ำ)
 *   3. ผังโต๊ะของพนักงานเห็นธง · **รับเงินแล้วธงหายเอง** (รอบปิด) · รอบที่ปิดแล้ว/ไม่มีอยู่เรียกไม่ได้
 *
 * ใช้โต๊ะของตัวเอง (BR-T1) แล้วลบทิ้งตอนจบ — โต๊ะ seed ถูกชุดอื่นจองหมดแล้ว
 */

const TABLE_NAME = "BR-T1";
const KRAPAO = "seed-item-krapao";
const KRAPAO_OPTIONS = ["seed-mod-spice-mild", "seed-mod-size-regular"];

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    process.exitCode = 1;
  }
}

async function cleanup(branchId: string) {
  const tables = await prisma.salePoint.findMany({ where: { branchId, name: TABLE_NAME }, select: { id: true } });
  const tableIds = tables.map((table) => table.id);

  if (tableIds.length === 0) {
    return;
  }

  const sessions = await prisma.serviceSession.findMany({ where: { salePointId: { in: tableIds } }, select: { id: true } });
  const sessionIds = sessions.map((session) => session.id);

  await prisma.orderItemModifier.deleteMany({ where: { orderItem: { order: { salePointId: { in: tableIds } } } } });
  await prisma.orderItem.deleteMany({ where: { order: { salePointId: { in: tableIds } } } });
  await prisma.order.deleteMany({ where: { salePointId: { in: tableIds } } });
  await prisma.receipt.deleteMany({ where: { payment: { serviceSessionId: { in: sessionIds } } } });
  await prisma.payment.deleteMany({ where: { serviceSessionId: { in: sessionIds } } });
  await prisma.auditLog.deleteMany({ where: { entityId: { in: sessionIds } } });
  await prisma.serviceSession.deleteMany({ where: { id: { in: sessionIds } } });
  await prisma.salePoint.deleteMany({ where: { id: { in: tableIds } } });
}

async function main() {
  const owner: CurrentStaff = await prisma.staff.findUniqueOrThrow({
    where: { id: "seed-staff-owner" },
    include: { branch: true },
  });
  const branchId = owner.branchId;

  await cleanup(branchId);

  const table = await prisma.salePoint.create({
    data: { branchId, name: TABLE_NAME, tableCode: `br-t1-${Date.now()}`, seats: 4, kind: "DINE_IN", sortOrder: 920 },
  });

  try {
    const opened = await openTableByStaff(owner, table.id, 2);
    check("เปิดโต๊ะได้", opened.ok);

    const session = await prisma.serviceSession.findFirstOrThrow({
      where: { salePointId: table.id, status: "OPEN" },
    });

    // ── 1. ยังไม่ส่งอะไรเข้าครัว ────────────────────────────────────────────
    const empty = await requestBill(session.id);
    check("ยังไม่มีของ = เรียกไม่ได้", !empty.ok && empty.errorKey === "error.bill_no_items", empty.ok ? "ok" : empty.errorKey);

    await addToCart({
      serviceSessionId: session.id,
      branchId,
      tableId: table.id,
      timezone: owner.branch.timezone,
      menuItemId: KRAPAO,
      quantity: 1,
      modifierIds: KRAPAO_OPTIONS,
      note: null,
    });
    const cartOnly = await requestBill(session.id);
    check(
      "มีแต่ตะกร้า (ยังไม่ส่งครัว) = เรียกไม่ได้",
      !cartOnly.ok && cartOnly.errorKey === "error.bill_no_items",
      cartOnly.ok ? "ok" : cartOnly.errorKey,
    );

    const inBubbleBefore = (await getBillRequests(branchId)).some((row) => row.tableId === table.id);
    check("ลูกลอย: ยังไม่มีโต๊ะนี้ก่อนเรียก", !inBubbleBefore);

    const beforeFlag = (await getPosTables(branchId)).find((row) => row.id === table.id);
    check("ผังโต๊ะ: ยังไม่มีธงก่อนเรียก", beforeFlag?.billRequestedAt === null, `${beforeFlag?.billRequestedAt}`);

    // ── 2. ส่งครัวแล้วเรียก ────────────────────────────────────────────────
    await placeOrder(session.id, { placedByStaffId: owner.id });

    const first = await requestBill(session.id);
    check("ส่งครัวแล้ว = เรียกได้", first.ok && !first.alreadyRequested, first.ok ? `already=${first.alreadyRequested}` : first.errorKey);

    const stamped = await prisma.serviceSession.findUniqueOrThrow({ where: { id: session.id } });
    check("บันทึกเวลาเรียก", stamped.billRequestedAt instanceof Date);

    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await requestBill(session.id);
    check("กดซ้ำไม่ใช่ error", second.ok && second.alreadyRequested, second.ok ? `already=${second.alreadyRequested}` : second.errorKey);
    const restamped = await prisma.serviceSession.findUniqueOrThrow({ where: { id: session.id } });
    check(
      "กดซ้ำเวลาเดิมไม่ขยับ",
      restamped.billRequestedAt?.getTime() === stamped.billRequestedAt?.getTime(),
      `${stamped.billRequestedAt?.toISOString()} → ${restamped.billRequestedAt?.toISOString()}`,
    );

    const flagged = (await getPosTables(branchId)).find((row) => row.id === table.id);
    check(
      "ผังโต๊ะ: เห็นธงเรียกเช็คบิล",
      flagged?.billRequestedAt?.getTime() === stamped.billRequestedAt?.getTime(),
      `${flagged?.billRequestedAt}`,
    );

    const bubble = await getBillRequests(branchId);
    const inBubble = bubble.find((row) => row.tableId === table.id);
    check("ลูกลอย: เห็นโต๊ะที่เรียก พร้อมชื่อและชนิดจุดขาย", inBubble?.tableName === TABLE_NAME && inBubble?.kind === "DINE_IN");
    check(
      "ลูกลอย: เวลาเรียกตรงกับที่บันทึก",
      inBubble?.requestedAt.getTime() === stamped.billRequestedAt?.getTime(),
    );
    check(
      "ลูกลอย: เรียงจากรอนานสุดก่อน",
      bubble.every((row, i) => i === 0 || bubble[i - 1].requestedAt.getTime() <= row.requestedAt.getTime()),
    );
    const otherBranch = await prisma.branch.findFirst({ where: { id: { not: branchId } }, select: { id: true } });
    if (otherBranch) {
      check(
        "ลูกลอย: สาขาอื่นไม่เห็นโต๊ะนี้",
        !(await getBillRequests(otherBranch.id)).some((row) => row.tableId === table.id),
      );
    }

    // ── 3. รับเงินแล้วธงหายเอง ────────────────────────────────────────────
    const bill = await getSessionBill(branchId, session.id);
    const paid = await takePayment(owner, table.id, {
      method: "CASH",
      receivedAmount: bill!.bill.grandTotal,
      expectedTotal: bill!.bill.grandTotal,
      sessionId: session.id,
    });
    check("รับเงินได้", paid.ok, paid.ok ? "" : paid.errorKey);

    const afterPay = (await getPosTables(branchId)).find((row) => row.id === table.id);
    check("ผังโต๊ะ: รับเงินแล้วธงหาย (โต๊ะว่าง)", afterPay?.session === null && afterPay?.billRequestedAt === null);

    check(
      "ลูกลอย: รับเงินแล้วโต๊ะหายจากรายการ",
      !(await getBillRequests(branchId)).some((row) => row.tableId === table.id),
    );

    const closed = await requestBill(session.id);
    check(
      "รอบที่ปิดแล้วเรียกไม่ได้",
      !closed.ok && closed.errorKey === "error.customer_session_expired",
      closed.ok ? "ok" : closed.errorKey,
    );

    const missing = await requestBill("does-not-exist");
    check(
      "รอบที่ไม่มีอยู่เรียกไม่ได้",
      !missing.ok && missing.errorKey === "error.customer_session_expired",
      missing.ok ? "ok" : missing.errorKey,
    );
  } finally {
    await cleanup(branchId);
    await prisma.$disconnect();
  }

  console.log(`\nรวม ${passed + failed} เคส — PASS ${passed} · FAIL ${failed}\n`);
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await prisma.$disconnect();
});
