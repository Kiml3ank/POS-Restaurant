import "dotenv/config";

import { addToCart, placeOrder } from "@/lib/server/cart";
import { createBillCode, getBillStatusView, receiptQrSvg, startBillPayment } from "@/lib/server/bill-qr";
import { getTableBill } from "@/lib/server/billing";
import { prisma } from "@/lib/server/db";
import {
  createDemoPayRequest,
  demoPayPanel,
  getDemoPayReceipt,
  getDemoPayView,
  paidPaymentIdForQr,
  payDemoRequest,
} from "@/lib/server/demo-bank";
import { takePayment } from "@/lib/server/payment";
import { stopRealtime } from "@/lib/server/realtime";
import { openOrJoinServiceSession } from "@/lib/server/service-session";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { seedHqBranch } from "@/scripts/_shared/seed-branch";

/**
 * Smoke test ของ "ธนาคารสาธิต" (QR จ่ายเงิน · feedback อาจารย์ 2026-11-07 ข้อ 8)
 *
 *     npm run smoke:demo-bank
 *
 * พิสูจน์: ยอดคิดฝั่ง server · ใช้ QR ซ้ำ · สิทธิ์ · บิลเปลี่ยน = ปฏิเสธ · จ่ายแล้วบิลปิดด้วย takePayment() เดิม
 * (method QR · ในนามแคชเชียร์ที่สร้าง) · กดซ้ำไม่จ่ายซ้ำ · หมดอายุ · รับเงินสดไปก่อน = ปฏิเสธ (ห้ามผูกใบเงินสด)
 * · หน้าสาธารณะไม่หลุดข้อมูลบิล · ใช้โต๊ะ A2 · ล้างข้อมูลของตัวเองก่อนและหลัง
 */

const TABLE_ID = "seed-table-a2";
const WATER = "seed-item-water";
const ORIGIN = "http://192.168.1.20:3000";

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
  // demo_pay_requests ถูกลบตามรอบขาย (Cascade)
  await prisma.serviceSession.deleteMany({ where: { id: { in: sessionIds } } });
  await prisma.salePoint.update({ where: { id: TABLE_ID }, data: { status: "AVAILABLE" } });
}

async function openWithWater(branchId: string, timezone: string, quantity: number) {
  const session = await openOrJoinServiceSession({ tableId: TABLE_ID, branchId, pax: 2 });
  await addToCart({
    serviceSessionId: session.id,
    branchId,
    tableId: TABLE_ID,
    timezone,
    menuItemId: WATER,
    quantity,
    modifierIds: [],
    note: null,
  });
  await placeOrder(session.id);
  return session;
}

async function main() {
  const branch = await seedHqBranch();
  const cashier = await loadStaff("seed-staff-cashier");
  const kitchen = await loadStaff("seed-staff-kitchen");

  await resetTable();

  try {
    // ── สร้าง QR ───────────────────────────────────────────────────────
    const emptySession = await openOrJoinServiceSession({ tableId: TABLE_ID, branchId: branch.id, pax: 2 });
    const empty = await createDemoPayRequest(cashier, { tableId: TABLE_ID, sessionId: null });
    check("บิลว่าง = สร้าง QR ไม่ได้", !empty.ok && empty.errorKey === "error.demo_pay_empty_bill", empty.ok ? "ok" : empty.errorKey);

    const session = await openWithWater(branch.id, branch.timezone, 2);
    check("ใช้รอบเดิม (โต๊ะนั่งมีรอบเดียว)", session.id === emptySession.id);

    const denied = await createDemoPayRequest(kitchen, { tableId: TABLE_ID, sessionId: null });
    check("ครัวสร้าง QR ไม่ได้ (canTakePayment)", !denied.ok && denied.errorKey === "error.cannot_take_payment");

    const bill = await getTableBill(branch.id, TABLE_ID);
    const first = await createDemoPayRequest(cashier, { tableId: TABLE_ID, sessionId: null });
    check("สร้าง QR สำเร็จ", first.ok, first.ok ? "" : first.errorKey);
    if (!first.ok || !bill) return;

    const row = await prisma.demoPayRequest.findUniqueOrThrow({ where: { token: first.token } });
    check("ยอดใน QR = ยอดบิลที่ server คิด", row.amount === bill.bill.grandTotal, `${row.amount} / ${bill.bill.grandTotal}`);
    check("token ยาวพอ (สุ่ม 24 ไบต์)", first.token.length >= 32, String(first.token.length));
    check("ผูกแคชเชียร์ที่สร้าง", row.requestedByStaffId === cashier.id);

    const again = await createDemoPayRequest(cashier, { tableId: TABLE_ID, sessionId: null });
    check("กดสร้างซ้ำ ยอดเท่าเดิม = QR เดิม", again.ok && again.token === first.token);

    // ── แผงบนจอ POS ──────────────────────────────────────────────────────
    const ready = await demoPayPanel(branch.id, session.id, bill.bill.grandTotal, { qr: first.token, origin: ORIGIN });
    check("แผง: ready + มี SVG ของ QR", ready?.status === "ready" && ready.svg.includes("<svg"), ready?.status);
    const stale = await demoPayPanel(branch.id, session.id, bill.bill.grandTotal + 1, { qr: first.token, origin: ORIGIN });
    check("แผง: ยอดบิลไม่ตรง = stale", stale?.status === "stale", stale?.status);
    const otherSession = await demoPayPanel(branch.id, "not-this-session", bill.bill.grandTotal, { qr: first.token, origin: ORIGIN });
    check("แผง: token ของบิลอื่น = ไม่สน", otherSession === null);
    const junk = await demoPayPanel(branch.id, session.id, bill.bill.grandTotal, { qrError: "<script>", origin: ORIGIN });
    check("แผง: qrError แปลก ๆ จาก URL ถูกทิ้ง", junk === null);
    const knownError = await demoPayPanel(branch.id, session.id, bill.bill.grandTotal, { qrError: "error.demo_pay_empty_bill", origin: ORIGIN });
    check("แผง: qrError ที่รู้จักแสดงได้", knownError?.status === "error");

    // ── หน้าสาธารณะ ─────────────────────────────────────────────────────
    const view = await getDemoPayView(first.token);
    check("หน้าจ่าย: เห็นร้าน + ยอด", view?.amount === row.amount && !!view?.merchant);
    check(
      "หน้าจ่าย: ไม่หลุดรายการอาหาร/พนักงาน",
      !!view && !Object.keys(view).some((key) => ["lines", "orders", "items", "requestedBy", "requestedByStaffId"].includes(key)),
      Object.keys(view ?? {}).join(","),
    );
    check("หน้าจ่าย: token ไม่มีจริง = null", (await getDemoPayView("nope")) === null);

    check("ยังไม่จ่าย = ไม่มีใบเสร็จให้ดู", (await getDemoPayReceipt(first.token)) === null);

    // ── บิลเปลี่ยนหลังสร้าง QR ──────────────────────────────────────────
    await openWithWater(branch.id, branch.timezone, 1);
    const changed = await payDemoRequest(first.token);
    check("สั่งเพิ่มหลังสร้าง QR → จ่ายไม่ได้ (bill_total_changed)", !changed.ok && changed.errorKey === "error.bill_total_changed", changed.ok ? "ok" : changed.errorKey);
    const stillOpen = await prisma.serviceSession.findUniqueOrThrow({ where: { id: session.id } });
    check("บิลยังเปิดอยู่", stillOpen.status === "OPEN");

    // ── จ่ายสำเร็จ ──────────────────────────────────────────────────────
    const fresh = await createDemoPayRequest(cashier, { tableId: TABLE_ID, sessionId: null });
    check("ยอดเปลี่ยน = QR ใหม่", fresh.ok && fresh.token !== first.token);
    if (!fresh.ok) return;

    const paid = await payDemoRequest(fresh.token);
    check("ลูกค้ากดจ่ายสำเร็จ", paid.ok, paid.ok ? "" : paid.errorKey);
    if (!paid.ok) return;

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paid.paymentId }, include: { receipt: true } });
    const freshRow = await prisma.demoPayRequest.findUniqueOrThrow({ where: { token: fresh.token } });
    check("Payment.method = QR", payment.method === "QR");
    check("Payment ในนามแคชเชียร์ที่สร้าง QR", payment.paidByStaffId === cashier.id);
    check("ยอดที่บันทึก = ยอดใน QR", payment.grandTotal === freshRow.amount, `${payment.grandTotal} / ${freshRow.amount}`);
    check("ออกใบเสร็จแล้ว", payment.receipt !== null);
    check("คำขอเป็น PAID + ผูก paymentId", freshRow.status === "PAID" && freshRow.paymentId === payment.id);
    const closed = await prisma.serviceSession.findUniqueOrThrow({ where: { id: session.id } });
    check("รอบขายปิดแล้ว", closed.status !== "OPEN", closed.status);
    check("จอ POS หา paymentId จาก ?qr= ได้", (await paidPaymentIdForQr(branch.id, fresh.token)) === payment.id);
    check("สาขาอื่นหาไม่เจอ", (await paidPaymentIdForQr("other-branch", fresh.token)) === null);

    const bankReceipt = await getDemoPayReceipt(fresh.token);
    check(
      "จ่ายแล้ว = เห็นใบเสร็จของบิลนี้ ยอดและรายการตรง",
      bankReceipt?.receipt.number === payment.receipt?.number &&
        bankReceipt?.payment.grandTotal === payment.grandTotal &&
        bankReceipt?.lines.reduce((sum, line) => sum + line.quantity, 0) === 3,
      bankReceipt?.receipt.number,
    );
    check("ใบเสร็จของ token ปลอม/QR เก่า = null", (await getDemoPayReceipt("nope")) === null && (await getDemoPayReceipt(first.token)) === null);

    const twice = await payDemoRequest(fresh.token);
    const paymentCount = await prisma.payment.count({ where: { serviceSessionId: session.id } });
    check("กดจ่ายซ้ำ = ใบเดิม ไม่จ่ายซ้ำ", twice.ok && twice.paymentId === payment.id && paymentCount === 1, String(paymentCount));
    const oldQr = await payDemoRequest(first.token);
    check("QR เก่าของบิลที่ปิดแล้ว = ปฏิเสธ", !oldQr.ok && oldQr.errorKey === "error.demo_pay_bill_closed", oldQr.ok ? "ok" : oldQr.errorKey);

    // ── หมดอายุ ─────────────────────────────────────────────────────────
    await openWithWater(branch.id, branch.timezone, 1);
    const expiring = await createDemoPayRequest(cashier, { tableId: TABLE_ID, sessionId: null });
    if (!expiring.ok) return;
    await prisma.demoPayRequest.update({ where: { token: expiring.token }, data: { expiresAt: new Date(Date.now() - 1000) } });
    check("พิสูจน์ก่อน: ตั้งเวลาหมดอายุในอดีตแล้วจริง", (await getDemoPayView(expiring.token))?.expired === true);
    const expired = await payDemoRequest(expiring.token);
    check("QR หมดอายุ = จ่ายไม่ได้", !expired.ok && expired.errorKey === "error.demo_pay_expired", expired.ok ? "ok" : expired.errorKey);

    // ── รับเงินสดไปก่อน แล้วลูกค้ามาสแกน ──────────────────────────────────
    const cashFirst = await createDemoPayRequest(cashier, { tableId: TABLE_ID, sessionId: null });
    if (!cashFirst.ok) return;
    const cashRow = await prisma.demoPayRequest.findUniqueOrThrow({ where: { token: cashFirst.token } });
    const cash = await takePayment(cashier, TABLE_ID, { method: "CASH", receivedAmount: cashRow.amount, expectedTotal: cashRow.amount });
    check("รับเงินสดสำเร็จ", cash.ok);
    const afterCash = await payDemoRequest(cashFirst.token);
    check("จ่ายเงินสดไปแล้ว → QR ถูกปฏิเสธ (ไม่ผูกใบเงินสด)", !afterCash.ok && afterCash.errorKey === "error.demo_pay_bill_closed", afterCash.ok ? "ok" : afterCash.errorKey);
    const cashRowAfter = await prisma.demoPayRequest.findUniqueOrThrow({ where: { token: cashFirst.token } });
    check("คำขอ QR นั้นยังไม่ถูกผูก payment", cashRowAfter.paymentId === null && cashRowAfter.status === "PENDING");

    // ── QR บนใบที่พิมพ์ → หน้าสถานะบิล (2026-11-08 · lib/server/bill-qr.ts) ─────────────
    const cashPaymentId = cash.ok ? cash.paymentId : "";
    const cashCode = createBillCode({ sessionId: cashRow.serviceSessionId, branchId: branch.id, staffId: cashier.id });
    const cashView = await getBillStatusView(cashCode);
    const cashReceipt = await prisma.receipt.findUnique({ where: { paymentId: cashPaymentId }, select: { id: true, number: true } });
    check(
      "ใบเสร็จเงินสด: สแกน = จ่ายแล้ว · CASH · เลขใบเสร็จตรง",
      cashView.state === "paid" && cashView.method === "CASH" && cashView.receiptNumber === cashReceipt?.number,
      cashView.state,
    );
    const receiptSvg = cashReceipt ? await receiptQrSvg(ORIGIN, cashReceipt.id, branch.id, cashier.id) : null;
    check("ใบเสร็จมี QR (svg)", receiptSvg?.includes("<svg") === true);
    check("ใบเสร็จของสาขาอื่น = ไม่มี QR", cashReceipt ? (await receiptQrSvg(ORIGIN, cashReceipt.id, "other-branch", cashier.id)) === null : false);

    const printed = await openWithWater(branch.id, branch.timezone, 1);
    const code = createBillCode({ sessionId: printed.id, branchId: branch.id, staffId: cashier.id });
    check("code ใน URL ไม่มีจุด (matcher ของ proxy)", !code.includes("."));
    const before = await getBillStatusView(code);
    const billBefore = await getTableBill(branch.id, TABLE_ID);
    check(
      "ยังไม่จ่าย = unpaid · ยอดตรงบิล",
      before.state === "unpaid" && before.amount === billBefore?.bill.grandTotal,
      before.state === "unpaid" ? String(before.amount) : before.state,
    );
    check("หน้าสถานะไม่มีรายการอาหาร/ชื่อพนักงาน", !/water|Nước suối|Lê|Trần|Nguyễn/i.test(JSON.stringify(before)));
    check("code ถูกแก้ = ไม่ถูกต้อง", (await getBillStatusView(`${code}x`)).state === "invalid");
    check("code ที่ไม่ใช่ของบิล = ไม่ถูกต้อง", (await getBillStatusView("abc~def")).state === "invalid");

    const kitchenCode = createBillCode({ sessionId: printed.id, branchId: branch.id, staffId: kitchen.id });
    const kitchenStart = await startBillPayment(kitchenCode);
    check(
      "คนพิมพ์รับเงินไม่ได้ = จ่ายผ่านหน้าสถานะไม่ได้",
      !kitchenStart.ok && kitchenStart.errorKey === "error.demo_pay_cashier_unavailable",
      kitchenStart.ok ? "ok" : kitchenStart.errorKey,
    );

    await openWithWater(branch.id, branch.timezone, 2);
    const afterMore = await getBillStatusView(code);
    const billAfter = await getTableBill(branch.id, TABLE_ID);
    check(
      "สั่งเพิ่มหลังพิมพ์ = หน้าสถานะเห็นยอดปัจจุบัน",
      afterMore.state === "unpaid" && afterMore.amount === billAfter?.bill.grandTotal && afterMore.amount > (before.state === "unpaid" ? before.amount : 0),
    );

    const started = await startBillPayment(code);
    check("กดจ่ายบนหน้าสถานะ = ได้คำขอ DemoPay", started.ok, started.ok ? "" : started.errorKey);
    if (!started.ok) return;
    const startedAgain = await startBillPayment(code);
    check("กดซ้ำ = คำขอเดิม", startedAgain.ok && startedAgain.token === started.token);
    const paidByQr = await payDemoRequest(started.token);
    check("จ่ายผ่าน DemoPay สำเร็จ", paidByQr.ok);
    const afterPay = await getBillStatusView(code);
    check(
      "สแกนใบเดิมหลังจ่าย = จ่ายแล้ว · QR · มีเลขใบเสร็จ",
      afterPay.state === "paid" && afterPay.method === "QR" && afterPay.receiptNumber !== null,
      afterPay.state,
    );
    const lateStart = await startBillPayment(code);
    check("จ่ายแล้วกดจ่ายอีก = ปฏิเสธ", !lateStart.ok && lateStart.errorKey === "error.demo_pay_bill_closed");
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
