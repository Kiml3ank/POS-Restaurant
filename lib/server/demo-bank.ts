import "server-only";

import { randomBytes } from "node:crypto";

import QRCode from "qrcode";

import type { MessageKey } from "@/lib/i18n/vi";
import { canActInBranch, canTakePayment } from "@/lib/rbac";
import { getSessionBill, getTableBill } from "@/lib/server/billing";
import { prisma } from "@/lib/server/db";
import { takePayment } from "@/lib/server/payment";
import { getReceipt, type ReceiptDetail } from "@/lib/server/receipt";
import type { CurrentStaff } from "@/lib/server/staff-session";

/**
 * "ธนาคารสาธิต" สำหรับจ่ายด้วย QR (feedback อาจารย์ 2026-11-07 ข้อ 8)
 *
 * ── ลำดับ ─────────────────────────────────────────────────────────────────
 *   1. POS: แคชเชียร์กด "สร้าง QR" → `createDemoPayRequest()` คิดยอดบิล **ฝั่ง server** แล้วเก็บแถว + token
 *   2. จอ POS แสดง QR ของ URL `/pay/<token>` · ลูกค้าสแกนด้วยกล้องมือถือ → หน้าธนาคารสาธิต (ยอดเงินไม่จำกัด)
 *   3. ลูกค้ากดจ่าย → `payDemoRequest()` เรียก **`takePayment()` ตัวเดิม** ในนามแคชเชียร์คนที่สร้าง QR
 *      → บิลปิด · ใบเสร็จออก · กะนับยอด QR · event `payment.completed` → จอ POS ไปหน้าสรุปเอง
 *
 * ── ทำไมเรียก takePayment() แทนเขียนการรับเงินใหม่ ─────────────────────────
 * กติกาการรับเงินทั้งหมด (คิดยอดใหม่ในทรานแซกชัน · กันจ่ายซ้ำ · ตะกร้าค้าง · snapshot อัตรา · ใบเสร็จ · กะ)
 * อยู่ที่นั่นที่เดียว — ธนาคารสาธิตเป็นแค่ "อีกช่องทางที่สั่งให้รับเงิน" เหมือน callback ของ gateway จริง
 * · `expectedTotal = amount` → บิลเปลี่ยนหลังสร้าง QR (ลูกค้าสั่งเพิ่ม) = ปฏิเสธ `error.bill_total_changed`
 *
 * ── ไม่ใช่เงินจริง ────────────────────────────────────────────────────────
 * ไม่มีธนาคารใดเกี่ยวข้อง · token คือสิทธิ์จ่าย (ใครมี URL ก็กดได้) — ยอมรับได้เพราะทั้งระบบรับเงินเป็นโหมดสาธิตอยู่แล้ว
 * วันที่ต่อ gateway จริง: แทนไฟล์นี้ด้วย webhook ที่ตรวจลายเซ็นของธนาคาร แล้วเรียก takePayment() แบบเดียวกัน
 */

const EXPIRES_MS = 15 * 60 * 1000;

type Fail = { ok: false; errorKey: MessageKey };

function fail(errorKey: MessageKey): Fail {
  return { ok: false, errorKey };
}

/**
 * สร้าง (หรือใช้ซ้ำ) คำขอจ่ายของบิลที่เปิดอยู่ — คืน token สำหรับ URL ของ QR
 *
 * ใช้ซ้ำแถว PENDING ที่ยังไม่หมดอายุและยอดเท่าเดิม (กดสร้างซ้ำ/รีเฟรชไม่ได้ QR ใหม่ทุกครั้ง)
 * · `sessionId` จำเป็นเฉพาะเคาน์เตอร์ (หลายบิลเปิดพร้อมกัน) — ตรวจว่าเป็นของสาขานี้และเปิดอยู่จริง
 */
export async function createDemoPayRequest(
  staff: CurrentStaff,
  input: { tableId: string; sessionId: string | null },
): Promise<{ ok: true; token: string } | Fail> {
  if (!canTakePayment(staff.role)) {
    return fail("error.cannot_take_payment");
  }

  const detail = input.sessionId
    ? await getSessionBill(staff.branchId, input.sessionId)
    : await getTableBill(staff.branchId, input.tableId);

  if (!detail?.session || detail.session.status !== "OPEN" || detail.table.id !== input.tableId) {
    return fail("error.table_no_session_maybe_paid");
  }

  if (detail.isEmpty || detail.bill.grandTotal <= 0) {
    return fail("error.demo_pay_empty_bill");
  }

  const now = new Date();
  const amount = detail.bill.grandTotal;

  const existing = await prisma.demoPayRequest.findFirst({
    where: {
      serviceSessionId: detail.session.id,
      status: "PENDING",
      amount,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: { token: true },
  });

  if (existing) {
    return { ok: true, token: existing.token };
  }

  const created = await prisma.demoPayRequest.create({
    data: {
      branchId: staff.branchId,
      serviceSessionId: detail.session.id,
      salePointId: detail.table.id,
      token: randomBytes(24).toString("base64url"),
      amount,
      currency: detail.branch.currency,
      requestedByStaffId: staff.id,
      expiresAt: new Date(now.getTime() + EXPIRES_MS),
    },
    select: { token: true },
  });

  return { ok: true, token: created.token };
}

/** คำขอของสาขานี้ (จอ POS) — null = ไม่พบ/ของสาขาอื่น */
export async function getDemoPayRequestForBranch(branchId: string, token: string) {
  return prisma.demoPayRequest.findFirst({
    where: { token, branchId },
    select: { token: true, amount: true, currency: true, status: true, paymentId: true, expiresAt: true, serviceSessionId: true },
  });
}

/**
 * ข้อมูลหน้าธนาคารสาธิต (สาธารณะ · ไม่ต้องล็อกอิน) — **ไม่คืนรายการอาหาร/ข้อมูลพนักงาน**
 * แค่ร้าน · ยอด · สถานะ เท่าที่หน้าโอนเงินของธนาคารจริงแสดง
 */
export async function getDemoPayView(token: string) {
  const request = await prisma.demoPayRequest.findUnique({
    where: { token },
    select: {
      token: true,
      amount: true,
      currency: true,
      status: true,
      expiresAt: true,
      paidAt: true,
      branch: { select: { name: true, timezone: true, tenant: { select: { name: true } } } },
      serviceSession: { select: { status: true } },
    },
  });

  if (!request) {
    return null;
  }

  return {
    token: request.token,
    amount: request.amount,
    currency: request.currency,
    merchant: request.branch.tenant.name,
    branchName: request.branch.name,
    timezone: request.branch.timezone,
    status: request.status,
    paidAt: request.paidAt,
    expired: request.status === "PENDING" && request.expiresAt.getTime() <= Date.now(),
    billClosed: request.status === "PENDING" && request.serviceSession.status !== "OPEN",
  };
}

/** ใบเสร็จของคำขอที่จ่ายแล้ว (หน้าจ่ายสำเร็จ) — ยังไม่จ่าย/ไม่พบ = null จึงไม่มีทางเห็นรายการก่อนจ่าย */
export async function getDemoPayReceipt(token: string): Promise<ReceiptDetail | null> {
  const request = await prisma.demoPayRequest.findUnique({
    where: { token },
    select: { status: true, branchId: true, paymentId: true },
  });

  if (request?.status !== "PAID" || !request.paymentId) {
    return null;
  }

  const receipt = await prisma.receipt.findUnique({ where: { paymentId: request.paymentId }, select: { id: true } });
  return receipt ? getReceipt(request.branchId, receipt.id) : null;
}

/**
 * ลูกค้ากด "จ่าย" บนหน้าธนาคารสาธิต
 *
 * กดซ้ำ/สองเครื่องพร้อมกัน: ถ้าจ่ายไปแล้วคืนสำเร็จ · takePayment() กันการปิดบิลซ้ำเองอยู่แล้ว
 * · รอบขายปิดไปแล้ว (เช่นรับเงินสดไปก่อน) = ปฏิเสธ — **ห้าม** ปล่อยให้ takePayment() คืน Payment ใบเงินสด
 *   แล้วไปผูกกับคำขอ QR นี้ (จะกลายเป็นใบเดียวนับสองช่องทาง)
 */
export async function payDemoRequest(token: string): Promise<{ ok: true; paymentId: string } | Fail> {
  const request = await prisma.demoPayRequest.findUnique({
    where: { token },
    include: {
      serviceSession: { select: { id: true, status: true } },
      requestedBy: { include: { branch: true } },
      branch: true,
    },
  });

  if (!request) {
    return fail("error.demo_pay_not_found");
  }

  if (request.status === "PAID" && request.paymentId) {
    return { ok: true, paymentId: request.paymentId };
  }

  if (request.expiresAt.getTime() <= Date.now()) {
    return fail("error.demo_pay_expired");
  }

  if (request.serviceSession.status !== "OPEN") {
    return fail("error.demo_pay_bill_closed");
  }

  const cashier = request.requestedBy;

  // คนที่สร้าง QR ต้องยังเป็นคนที่รับเงินในสาขานี้ได้ (ถูกปิดบัญชี/ย้ายสาขาระหว่างนั้น = ให้สร้าง QR ใหม่)
  if (!cashier || !cashier.isActive || !canActInBranch(cashier.role, cashier.branchId, request.branchId)) {
    return fail("error.demo_pay_cashier_unavailable");
  }

  // รูปเดียวกับ toActingStaff(): สาขาที่ทำงาน = สาขาของคำขอ ไม่ใช่สาขาบ้าน
  const acting = { ...cashier, branchId: request.branchId, branch: request.branch } as CurrentStaff;

  const result = await takePayment(acting, request.salePointId, {
    method: "QR",
    sessionId: request.serviceSessionId,
    expectedTotal: request.amount,
  });

  if (!result.ok) {
    return fail(result.errorKey);
  }

  /**
   * "จ่ายไปแล้ว" ที่ไม่ใช่การจ่ายด้วย QR = แคชเชียร์รับเงินสดของบิลนี้ไปในช่วงระหว่างที่ตรวจด้านบนกับ takePayment()
   * — ห้ามผูกคำขอ QR กับใบเงินสดใบนั้น (กติกาหัวฟังก์ชัน) ตอบเหมือนบิลปิดไปแล้ว
   */
  if (result.alreadyPaid) {
    const existing = await prisma.payment.findUnique({ where: { id: result.paymentId }, select: { method: true } });

    if (existing?.method !== "QR") {
      return fail("error.demo_pay_bill_closed");
    }
  }

  await prisma.demoPayRequest.updateMany({
    where: { id: request.id, status: "PENDING" },
    data: { status: "PAID", paymentId: result.paymentId, paidAt: new Date() },
  });

  return { ok: true, paymentId: result.paymentId };
}

/** คีย์ error ที่หน้าคิดเงินยอมแสดงจาก `?qrError=` — ค่าอื่นใน URL ถูกทิ้ง (ห้ามแสดงข้อความดิบจาก URL) */
export const DEMO_PAY_ERROR_KEYS = [
  "error.cannot_take_payment",
  "error.table_no_session_maybe_paid",
  "error.demo_pay_empty_bill",
] as const satisfies readonly MessageKey[];

export type DemoPayPanel =
  | { status: "ready"; svg: string; amount: number }
  | { status: "expired" }
  | { status: "stale" }
  | { status: "error"; errorKey: (typeof DEMO_PAY_ERROR_KEYS)[number] };

/**
 * สิ่งที่แผงรับเงินควรแสดงสำหรับ QR ธนาคารสาธิต — เรียกจากหน้าคิดเงิน (โต๊ะ · เคาน์เตอร์) ที่เดียวกัน
 *
 * · คำขอต้องเป็นของ **รอบขายที่กำลังคิดเงินอยู่** (token ของบิลอื่นใน URL = ไม่สน)
 * · ยอดไม่ตรงบิลตอนนี้ (สั่งเพิ่มหลังสร้าง QR) = `stale` → ต้องสร้างใหม่ (จ่ายไปก็ถูกปฏิเสธอยู่ดี)
 * · คำขอที่จ่ายแล้วไม่มาถึงตรงนี้ — หน้าคิดเงินพาไปหน้าสรุปก่อน (`paidPaymentIdForQr()`)
 * · `origin` ส่งมาจากหน้า (`appOrigin()`) — ไฟล์นี้ไม่แตะ headers()/cookies() เพื่อให้ smoke เรียกตรงได้
 */
export async function demoPayPanel(
  branchId: string,
  sessionId: string | null | undefined,
  grandTotal: number,
  params: { qr?: string; qrError?: string; origin: string },
): Promise<DemoPayPanel | null> {
  const errorKey = DEMO_PAY_ERROR_KEYS.find((key) => key === params.qrError);

  if (errorKey) {
    return { status: "error", errorKey };
  }

  if (!params.qr || !sessionId) {
    return null;
  }

  const request = await getDemoPayRequestForBranch(branchId, params.qr);

  if (!request || request.serviceSessionId !== sessionId || request.status !== "PENDING") {
    return null;
  }

  if (request.expiresAt.getTime() <= Date.now()) {
    return { status: "expired" };
  }

  if (request.amount !== grandTotal) {
    return { status: "stale" };
  }

  const url = `${params.origin}/pay/${encodeURIComponent(request.token)}`;
  const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 });

  return { status: "ready", svg, amount: request.amount };
}

/** `?qr=` ของคำขอที่จ่ายแล้ว → paymentId ให้หน้าคิดเงินแสดงหน้าสรุป (จอ POS เปลี่ยนเองหลังลูกค้ากดจ่าย) */
export async function paidPaymentIdForQr(branchId: string, qr: string | undefined): Promise<string | null> {
  if (!qr) {
    return null;
  }

  const request = await getDemoPayRequestForBranch(branchId, qr);
  return request?.status === "PAID" ? request.paymentId : null;
}
