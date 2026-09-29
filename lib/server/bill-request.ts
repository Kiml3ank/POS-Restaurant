import "server-only";

import { prisma } from "@/lib/server/db";
import { publishRealtimeEvent } from "@/lib/server/realtime";
import { REALTIME_EVENT_VERSION } from "@/lib/realtime-events";

/**
 * ลูกค้ากด "Gọi thanh toán" จากมือถือ (2026-09-26 · ผู้ใช้ถามว่าทำไมเรียกเช็คบิลผ่าน QR ไม่ได้)
 *
 * แค่ **ปักธงเวลา** บนรอบขาย (`ServiceSession.billRequestedAt`) แล้วส่งสัญญาณให้ผังโต๊ะโหลดใหม่ — ไม่คิดเงิน ไม่ปิดบิล
 * การรับเงินยังเป็นของพนักงานผ่าน `takePayment()` ทางเดียว · ธงหายเองเมื่อรอบปิด (ผังโต๊ะดูเฉพาะรอบ OPEN)
 *
 * - เรียกได้เฉพาะรอบที่ **ส่งของเข้าครัวแล้ว** — ตะกร้าอย่างเดียวไม่มีอะไรให้คิดเงิน (กันโต๊ะที่เพิ่งสแกนเล่น ๆ ขึ้นธงหลอก)
 * - กดซ้ำไม่ใช่ error และ **ไม่ขยับเวลาเดิม** — พนักงานต้องเห็นว่ารอมานานเท่าไร
 * - ผู้เรียกต้องผ่าน `resolveCustomerContext()` มาก่อน (Server Action ของลูกค้า) — ไฟล์นี้รับ id ของรอบที่ตรวจแล้ว
 *   ไม่แตะ cookie เอง (smoke เรียกตรงได้)
 * - ไม่เขียน AuditLog (AuditLog เป็นของการกระทำของพนักงาน — กฎเดียวกับ guest-device)
 */

export type BillRequestResult =
  | { ok: true; alreadyRequested: boolean }
  | { ok: false; errorKey: "error.customer_session_expired" | "error.bill_no_items" };

export async function requestBill(serviceSessionId: string): Promise<BillRequestResult> {
  // MERGED/CLOSED ต้องไม่ผ่าน — `status: { not: "CLOSED" }` ไม่ปลอดภัย (กฎใน CLAUDE.md ราก)
  const session = await prisma.serviceSession.findFirst({
    where: { id: serviceSessionId, status: "OPEN" },
    select: { id: true, branchId: true, salePointId: true, billRequestedAt: true },
  });

  if (!session) {
    return { ok: false, errorKey: "error.customer_session_expired" };
  }

  const sentOrders = await prisma.order.count({
    where: { serviceSessionId: session.id, status: { notIn: ["DRAFT", "CANCELLED"] } },
  });

  if (sentOrders === 0) {
    return { ok: false, errorKey: "error.bill_no_items" };
  }

  if (session.billRequestedAt) {
    return { ok: true, alreadyRequested: true };
  }

  // conditional update — สองมือถือโต๊ะเดียวกดพร้อมกัน ได้เวลาเดียว (ตัวแรกที่ชนะ)
  const updated = await prisma.serviceSession.updateMany({
    where: { id: session.id, status: "OPEN", billRequestedAt: null },
    data: { billRequestedAt: new Date() },
  });

  if (updated.count > 0) {
    // หลังเขียนเสร็จเท่านั้น · สัญญาณเปล่าไม่แบกข้อมูล — ผังโต๊ะ/หน้าลูกค้าโต๊ะนี้โหลดใหม่เอง
    await publishRealtimeEvent({
      v: REALTIME_EVENT_VERSION,
      type: "table_session.changed",
      branchId: session.branchId,
      tableId: session.salePointId,
      at: Date.now(),
    });
  }

  return { ok: true, alreadyRequested: updated.count === 0 };
}

/**
 * รายการโต๊ะที่ลูกค้ากดเรียกเช็คบิลอยู่ — ลูกลอยบนทุกหน้าของจอ POS (`app/(pos)/layout.tsx`)
 *
 * เฉพาะรอบ `OPEN` ของสาขานี้ (รับเงินแล้วรอบปิด = หายเอง) · เรียงจากรอนานสุดก่อน (คนที่รอนานควรได้ก่อน)
 * · ไม่กรอง `expiresAt` — ฝั่งพนักงานต้องเห็นบิลที่ยังไม่จ่ายเสมอ (กฎใน `pos.ts`)
 */
export async function getBillRequests(branchId: string) {
  // นาฬิกาเดียวทั้งรายการ · นาทีต่อจากนี้ <Elapsed> เดินเองฝั่ง client (ท่าเดียวกับใบสั่งบนจอครัว)
  const now = Date.now();
  const sessions = await prisma.serviceSession.findMany({
    where: { branchId, status: "OPEN", billRequestedAt: { not: null } },
    orderBy: { billRequestedAt: "asc" },
    select: {
      id: true,
      billRequestedAt: true,
      queueNumber: true,
      salePoint: { select: { id: true, name: true, kind: true } },
    },
  });

  return sessions.map((session) => ({
    sessionId: session.id,
    tableId: session.salePoint.id,
    tableName: session.salePoint.name,
    kind: session.salePoint.kind,
    queueNumber: session.queueNumber,
    // where กรอง null ออกแล้ว — Prisma ยังพิมพ์เป็น nullable
    requestedAt: session.billRequestedAt!,
    waitedMinutes: Math.max(0, Math.floor((now - session.billRequestedAt!.getTime()) / 60_000)),
  }));
}

export type BillRequestRow = Awaited<ReturnType<typeof getBillRequests>>[number];
