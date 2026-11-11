import "server-only";

import QRCode from "qrcode";

import type { Currency, PaymentMethod } from "@/lib/generated/prisma/enums";

import type { MessageKey } from "@/lib/i18n/vi";
import { canActInBranch, canTakePayment } from "@/lib/rbac";
import { getSessionBill } from "@/lib/server/billing";
import { prisma } from "@/lib/server/db";
import { createDemoPayRequest } from "@/lib/server/demo-bank";
import { readSignedPayload, signPayload } from "@/lib/server/signed-token";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * QR บนทุกใบที่พิมพ์ (ผู้ใช้ขอ 2026-11-08) — "ทุกครั้งที่พิมพ์บิลต้องมี QR และ QR ต้องเช็คว่าบิลจ่ายแล้วหรือยัง"
 *
 * ── หนึ่ง QR ต่อบิล ชี้หน้าสถานะ `/b/<code>` ─────────────────────────────────
 * ใบก่อนจ่าย (Phiếu tạm tính) และใบเสร็จใช้ QR แบบเดียวกัน · สแกนแล้วหน้าสถานะ **อ่านจากฐานตอนสแกน**:
 *   - จ่ายแล้ว → "Đã thanh toán" + ยอด · ช่องทาง · เวลา · เลขใบเสร็จ (จาก `Payment` ไม่ใช่ยอดบนกระดาษ)
 *   - ยังไม่จ่าย → ยอด **ปัจจุบัน** ของบิล + ปุ่มจ่าย → สร้าง/ใช้ซ้ำคำขอ DemoPay ตอนนั้น (`createDemoPayRequest()` เดิม)
 *     → ใบที่พิมพ์ไว้นานแล้ว/สั่งเพิ่มหลังพิมพ์ ยังจ่ายได้ถูกยอด (QR DemoPay เดิมหมดอายุ 15 นาทีและตรึงยอด)
 *   - รอบปิดโดยไม่มีการจ่าย (ยกเลิก) → บอกว่าบิลปิดแล้ว
 *
 * ── code คือ payload ที่เซ็นแล้ว (`signed-token.ts`) ไม่ใช่คอลัมน์ใหม่ ───────────
 * `{ typ: "bill", sid, bid, by }` — ปลอม/เดา sessionId ของบิลอื่นไม่ได้ · ไม่ต้อง migration
 * · `by` = พนักงานที่พิมพ์ใบ → เป็นแคชเชียร์ของคำขอ DemoPay (ต้องยังรับเงินในสาขานี้ได้ตอนสแกน)
 * · `.` ของ token เปลี่ยนเป็น `~` ใน URL (path ที่มีจุดถูก matcher ของ proxy มองเป็นไฟล์)
 * · หน้าสถานะไม่แสดงรายการอาหาร/ชื่อพนักงาน — แค่ร้าน · ยอด · สถานะ (ใครถือกระดาษก็สแกนได้)
 */

type BillQrPayload = { typ: "bill"; sid: string; bid: string; by: string; iat: number };

export function createBillCode(input: { sessionId: string; branchId: string; staffId: string }): string {
  const payload: BillQrPayload = {
    typ: "bill",
    sid: input.sessionId,
    bid: input.branchId,
    by: input.staffId,
    iat: Date.now(),
  };

  return signPayload(payload).replaceAll(".", "~");
}

function readBillCode(code: string): BillQrPayload | null {
  const payload = readSignedPayload(code.replaceAll("~", ".")) as Partial<BillQrPayload> | null;

  if (
    !payload ||
    payload.typ !== "bill" ||
    typeof payload.sid !== "string" ||
    typeof payload.bid !== "string" ||
    typeof payload.by !== "string"
  ) {
    return null;
  }

  return payload as BillQrPayload;
}

/** SVG ของ QR บนกระดาษ — `origin` มาจากหน้า (`appOrigin()`) ไฟล์นี้ไม่แตะ headers() (smoke เรียกตรงได้) */
export async function billQrSvg(origin: string, input: { sessionId: string; branchId: string; staffId: string }) {
  const url = `${origin}/b/${createBillCode(input)}`;
  return QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
}

/** รอบที่ถูกรวมโต๊ะ → เดินไปรอบปลายทาง (ลึกสุด 5 ชั้น เหมือน resolveSessionByToken) — บิลจริงอยู่ที่นั่น */
async function resolveBillSession(branchId: string, sessionId: string) {
  let session = await prisma.serviceSession.findFirst({
    where: { id: sessionId, branchId },
    select: { id: true, status: true, salePointId: true, mergedIntoSessionId: true },
  });

  for (let depth = 0; depth < 5 && session?.status === "MERGED" && session.mergedIntoSessionId; depth++) {
    session = await prisma.serviceSession.findFirst({
      where: { id: session.mergedIntoSessionId, branchId },
      select: { id: true, status: true, salePointId: true, mergedIntoSessionId: true },
    });
  }

  return session;
}

export type BillStatusView =
  | { state: "invalid" }
  | ({ merchant: string; branchName: string; timezone: string } & (
      | {
          state: "paid";
          amount: number;
          currency: Currency;
          method: PaymentMethod;
          paidAt: Date;
          receiptNumber: string | null;
        }
      | { state: "unpaid"; amount: number; currency: Currency }
      | { state: "closed" }
    ));

/** หน้าสถานะบิล (สาธารณะ) — ทุกค่ามาจากฐานตอนสแกน */
export async function getBillStatusView(code: string): Promise<BillStatusView> {
  const payload = readBillCode(code);

  if (!payload) {
    return { state: "invalid" };
  }

  const [session, branch] = await Promise.all([
    resolveBillSession(payload.bid, payload.sid),
    prisma.branch.findUnique({
      where: { id: payload.bid },
      select: { name: true, timezone: true, currency: true, tenant: { select: { name: true } } },
    }),
  ]);

  if (!session || !branch) {
    return { state: "invalid" };
  }

  const where = { merchant: branch.tenant.name, branchName: branch.name, timezone: branch.timezone };

  const payment = await prisma.payment.findFirst({
    where: { serviceSessionId: session.id, branchId: payload.bid },
    orderBy: { paidAt: "desc" },
    select: { grandTotal: true, currency: true, method: true, paidAt: true, receipt: { select: { number: true } } },
  });

  if (payment) {
    return {
      ...where,
      state: "paid",
      amount: payment.grandTotal,
      currency: payment.currency,
      method: payment.method,
      paidAt: payment.paidAt,
      receiptNumber: payment.receipt?.number ?? null,
    };
  }

  if (session.status !== "OPEN") {
    return { ...where, state: "closed" };
  }

  const detail = await getSessionBill(payload.bid, session.id);

  if (!detail || detail.isEmpty) {
    return { ...where, state: "closed" };
  }

  return { ...where, state: "unpaid", amount: detail.bill.grandTotal, currency: branch.currency };
}

/**
 * ลูกค้ากด "จ่าย" บนหน้าสถานะ → คำขอ DemoPay ของยอดปัจจุบัน (ใช้ซ้ำถ้ายอดเท่าเดิม) → token ของ `/pay/<token>`
 *
 * แคชเชียร์ของคำขอ = คนที่พิมพ์ใบ (`by`) — ต้องยัง active · ทำงานในสาขานี้ได้ · รับเงินได้ ไม่งั้นให้แคชเชียร์พิมพ์ใบใหม่
 */
export async function startBillPayment(code: string): Promise<{ ok: true; token: string } | { ok: false; errorKey: MessageKey }> {
  const payload = readBillCode(code);

  if (!payload) {
    return { ok: false, errorKey: "error.demo_pay_not_found" };
  }

  const session = await resolveBillSession(payload.bid, payload.sid);

  if (!session || session.status !== "OPEN") {
    return { ok: false, errorKey: "error.demo_pay_bill_closed" };
  }

  const cashier = await prisma.staff.findUnique({ where: { id: payload.by }, include: { branch: true } });
  const branch = await prisma.branch.findUnique({ where: { id: payload.bid } });

  if (
    !cashier ||
    !branch ||
    !cashier.isActive ||
    cashier.tenantId !== branch.tenantId ||
    !canActInBranch(cashier.role, cashier.branchId, branch.id) ||
    !canTakePayment(cashier.role)
  ) {
    return { ok: false, errorKey: "error.demo_pay_cashier_unavailable" };
  }

  // รูปเดียวกับ toActingStaff(): สาขาที่ทำงาน = สาขาของบิล
  const acting = { ...cashier, branchId: branch.id, branch } as CurrentStaff;

  return createDemoPayRequest(acting, { tableId: session.salePointId, sessionId: session.id });
}

/** QR ของใบเสร็จ — หาบิลจากใบเสร็จ (ใบเสร็จ → Payment → รอบขาย) · คนพิมพ์ = คนที่ขอดูใบ */
export async function receiptQrSvg(origin: string, receiptId: string, branchId: string, staffId: string) {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, branchId },
    select: { payment: { select: { serviceSessionId: true } } },
  });

  return receipt ? billQrSvg(origin, { sessionId: receipt.payment.serviceSessionId, branchId, staffId }) : null;
}
