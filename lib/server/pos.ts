import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { isTableOpenLong } from "@/lib/open-duration";
import { canCancelOrderItem } from "@/lib/rbac";
import { REALTIME_EVENT_VERSION, type RealtimeEventType } from "@/lib/realtime-events";
import { isDineIn, needsQueueNumber } from "@/lib/sale-point";
import { getSessionBill } from "@/lib/server/billing";
import { recalculateOrderSubtotal } from "@/lib/server/cart";
import { prisma } from "@/lib/server/db";
import { syncOrderStatusFromItems } from "@/lib/server/order-progress";
import { publishRealtimeEvent } from "@/lib/server/realtime";
import type { CurrentStaff } from "@/lib/server/staff-session";
import { openOrJoinServiceSession } from "@/lib/server/service-session";

/**
 * ข้อมูลและคำสั่งฝั่งเครื่องพนักงาน (บทที่ 9)
 *
 * ขอบเขตของก้อนนี้: ผังโต๊ะ, เปิด/ปิดรอบโต๊ะ, ดูบิลของโต๊ะ, สั่งแทนลูกค้า,
 * ยกเลิกรายการพร้อมเหตุผล — **ยังไม่รวมย้าย/รวมโต๊ะและแยกบิล** ซึ่งจะทำก้อนถัดไป
 * และต้องเป็น transaction เดียวที่ย้ายออร์เดอร์ทั้งชุด ไม่ใช่แค่เปลี่ยนเลขโต๊ะ
 *
 * ทุกฟังก์ชันในไฟล์นี้รับ `staff` ที่ผ่านการล็อกอินมาแล้วเสมอ และกรองด้วย
 * `staff.branchId` ทุก query — พนักงานสาขา A ต้องมองไม่เห็นโต๊ะของสาขา B
 */

/** บิลที่ยัง "มีชีวิต" อยู่บนโต๊ะ — ตะกร้าที่ยังไม่ส่ง + ของที่ส่งเข้าครัวแล้วแต่ยังไม่จ่าย */
const LIVE_ORDER_STATUSES = ["DRAFT", "PLACED", "IN_PROGRESS", "READY", "SERVED"] as const;

const POS_ORDER_INCLUDE = {
  items: {
    orderBy: { createdAt: "asc" },
    include: {
      modifiers: { orderBy: { nameSnapshot: "asc" } },
      station: { select: { name: true } },
    },
  },
  placedByStaff: { select: { name: true } },
} satisfies Prisma.OrderInclude;

export type PosTableSummary = Awaited<ReturnType<typeof getPosTables>>[number];
export type PosTableDetail = NonNullable<Awaited<ReturnType<typeof getPosTable>>>;
export type PosOrder = PosTableDetail["orders"][number];

/**
 * ผังโต๊ะทั้งสาขา — หน้าจอแรกที่พนักงานเห็น
 *
 * ดึงรอบที่เปิดอยู่พร้อมบิลมาในคำสั่งเดียว แล้วสรุปยอดในหน่วยความจำ
 * (จำนวนโต๊ะต่อสาขาเป็นหลักสิบ ไม่ใช่หลักหมื่น การ aggregate ใน SQL แยกอีกรอบ
 * จะซับซ้อนกว่าโดยไม่ได้เร็วขึ้นจริง)
 */
/**
 * ⚠ กฎเรื่อง `expiresAt` ที่ใช้ทั้งไฟล์นี้ — **ฝั่งพนักงานไม่กรองอายุรอบ**
 *
 * `ServiceSession.expiresAt` เป็นด่านของ **ลูกค้า** อย่างเดียว: กันเคส
 * "ถ่ายรูป QR ไว้แล้วสั่งจากบ้านอีกสามวันถัดมา" (ดู resolveSessionByToken())
 *
 * เดิมทุก query ในไฟล์นี้กรอง `expiresAt: { gt: now }` ตามไปด้วย ซึ่งแปลว่า
 * **พอรอบโต๊ะครบ 3 ชม. บิลที่ยังไม่จ่ายจะหายไปจากสายตาพนักงานทั้งหมด**:
 * ผังโต๊ะขึ้นว่าว่าง · หน้าคิดเงินบอกว่าไม่มีบิล · closeServiceSession() ก็ปิดไม่ได้
 * เพราะมีของเข้าครัวไปแล้ว → ของที่ทำเสร็จแล้วค้างบนจอครัวโดยไม่มีใครปิดได้เลย
 * (เจอจริง: รอบโต๊ะ A1 หมดอายุ 04:31 โดยมีกะเพรา READY ค้างอยู่)
 *
 * อายุของรอบไม่ใช่เหตุผลที่จะเลิกเก็บเงิน — รอบที่ `OPEN` และยังมีของค้าง
 * ต้องมองเห็นได้จากฝั่งพนักงานเสมอ ไม่ว่าจะเปิดมานานแค่ไหน
 * มีเคสตรึงไว้ใน `npm run smoke:bill` ทั้งสองด้าน (พนักงานเห็น · ลูกค้าไม่เห็น)
 */
export async function getPosTables(branchId: string) {
  const tables = await prisma.salePoint.findMany({
    /**
     * ผังโต๊ะแสดงเฉพาะ "โต๊ะนั่ง"
     *
     * เคาน์เตอร์ซื้อกลับกับช่องไรเดอร์เป็นแถวในตารางเดียวกัน แต่ตอบคำถามของ
     * หน้านี้ ("โต๊ะไหนว่าง") ไม่ได้ เพราะมีบิลเปิดพร้อมกันได้หลายใบ —
     * บิลซื้อกลับที่ยังไม่ปิดจะโผล่เป็นแถบคิวแยก ไม่ใช่ช่องในผัง
     *
     * เงื่อนไขนี้ต้องตรงกับ showsInTableMap() ใน lib/sale-point.ts เสมอ
     */
    where: { branchId, isActive: true, kind: "DINE_IN" },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      serviceSessions: {
        where: { status: "OPEN" },
        orderBy: { openedAt: "desc" },
        take: 1,
        include: {
          orders: {
            where: { status: { in: [...LIVE_ORDER_STATUSES] } },
            include: { items: { select: { status: true, quantity: true } } },
          },
        },
      },
    },
  });

  const now = Date.now();

  return tables.map((table) => {
    const session = table.serviceSessions[0] ?? null;
    const orders = session?.orders ?? [];
    const items = orders.flatMap((order) => order.items);
    const seatedMinutes = session ? Math.max(0, Math.floor((now - session.openedAt.getTime()) / 60_000)) : 0;

    return {
      id: table.id,
      name: table.name,
      tableCode: table.tableCode,
      seats: table.seats,
      status: table.status,
      session: session && {
        id: session.id,
        pax: session.pax,
        openedAt: session.openedAt,
        /** นาทีที่นั่งมาแล้ว ณ ตอน render — ค่าแรกของ `<Elapsed>` บนผังโต๊ะ (2026-12-21 · ต่อจากนี้เดินเองฝั่ง client) */
        seatedMinutes,
      },
      /** เปิดค้างเกิน 3 ชม. — ป้ายเตือนบนผัง (`lib/open-duration.ts`) · ไม่ปิดให้เอง */
      openedLong: session !== null && isTableOpenLong(seatedMinutes),
      /** ออร์เดอร์ที่ส่งครัวแล้ว — 0 + ตะกร้าว่าง = "ยังไม่สั่ง" ไม่ใช่ "เสิร์ฟครบรอจ่าย" (2026-12-21) */
      sentOrderCount: orders.filter((order) => order.status !== "DRAFT").length,
      /** ลูกค้ากด "Gọi thanh toán" จากมือถือเมื่อไร — null = ยังไม่เรียก (ดู bill-request.ts) */
      billRequestedAt: session?.billRequestedAt ?? null,
      /** ยอดค่าอาหารสะสมของรอบนี้ (ยังไม่รวมเซอร์วิสชาร์จ/VAT — บทที่ 10) */
      runningTotal: orders.reduce((sum, order) => sum + order.subtotal, 0),
      draftCount: orders.filter((order) => order.status === "DRAFT").length,
      /** จำนวนชิ้นที่ครัวยังทำไม่เสร็จ — ตัวเลขที่พนักงานเสิร์ฟต้องจับตา */
      pendingItems: items
        .filter((item) => item.status === "PLACED" || item.status === "IN_PROGRESS")
        .reduce((sum, item) => sum + item.quantity, 0),
      readyItems: items
        .filter((item) => item.status === "READY")
        .reduce((sum, item) => sum + item.quantity, 0),
    };
  });
}

/**
 * โต๊ะหนึ่งโต๊ะพร้อมรอบที่เปิดอยู่และบิลทั้งหมดของรอบนั้น
 *
 * ⚠ ใช้ได้เฉพาะจุดขายที่มีรอบเปิดได้ทีละรอบ (โต๊ะนั่ง) — เคาน์เตอร์ซื้อกลับ
 * มีหลายรอบพร้อมกัน แล้วตัวนี้จะคืน "รอบล่าสุด" เสมอ ซึ่งเป็นคนละใบกับที่
 * พนักงานกำลังกดอยู่ ใช้ `getPosSession()` แทน
 */
export async function getPosTable(branchId: string, tableId: string) {
  const table = await prisma.salePoint.findFirst({
    where: { id: tableId, branchId, isActive: true },
  });

  if (!table) {
    return null;
  }

  const session = await prisma.serviceSession.findFirst({
    where: { salePointId: table.id, status: "OPEN" },
    orderBy: { openedAt: "desc" },
  });

  return buildPosDetail(table, session);
}

/**
 * รอบขายใบใดใบหนึ่งพร้อมบิลทั้งหมดของรอบนั้น — ทางเข้าของจุดขายที่มีหลายบิลพร้อมกัน
 *
 * คืนรูปร่างเดียวกับ `getPosTable()` เป๊ะ ๆ เพื่อให้หน้าจอตัวเดียวกัน
 * (`SalePointScreen`) render ได้ทั้งสองทางโดยไม่ต้องมี branch ข้างใน
 *
 * รับเฉพาะรอบที่ **ยังเปิดอยู่** — รอบที่ปิดแล้วคือบิลที่จ่ายเงินไปแล้ว
 * ต้องไปดูที่ใบเสร็จ (บทที่ 12) ไม่ใช่กลับมาสั่งของเพิ่มในรอบที่ปิดไปแล้ว
 */
export async function getPosSession(branchId: string, sessionId: string) {
  const session = await prisma.serviceSession.findFirst({
    where: { id: sessionId, branchId, status: "OPEN" },
  });

  if (!session) {
    return null;
  }

  const table = await prisma.salePoint.findFirst({
    where: { id: session.salePointId, branchId, isActive: true },
  });

  if (!table) {
    return null;
  }

  return buildPosDetail(table, session);
}

/**
 * บิลซื้อกลับ/ไรเดอร์ที่ยังไม่ปิด ทั้งสาขา — "แถบคิว"
 *
 * ── ทำไมต้องมีฟังก์ชันนี้ ────────────────────────────────────────────────
 * จุดขายที่ไม่ใช่โต๊ะนั่งถูกกรองออกจากผังโต๊ะไปแล้ว (`getPosTables()`)
 * ถ้าไม่มีทางเข้านี้ **บิลซื้อกลับที่เปิดค้างอยู่จะมองไม่เห็นจากหน้าจอไหนเลย**
 * — ของถูกทำเสร็จแล้ววางรอ แต่ไม่มีใครรู้ว่ามีบิลค้าง
 *
 * เรียงตามเลขคิวจากน้อยไปมาก = ลำดับที่ลูกค้ามาถึงจริง (คนที่รอนานที่สุดอยู่บนสุด)
 * ไม่ใช่เรียงตามเวลาที่เปิดล่าสุดแบบผังโต๊ะ
 */
/** นาทีที่ผ่านไปนับจากเวลาที่ให้ ณ ตอนเรียก — ค่าแรกของ `<Elapsed>` (หน้าจอห้ามเรียก `Date.now()` ระหว่าง render) */
export function minutesSince(value: Date): number {
  return Math.max(0, Math.floor((Date.now() - value.getTime()) / 60_000));
}

export async function getOpenSalePointSessions(branchId: string) {
  const sessions = await prisma.serviceSession.findMany({
    where: {
      branchId,
      status: "OPEN",
      salePoint: { kind: { not: "DINE_IN" } },
    },
    orderBy: [{ queueDay: "asc" }, { queueNumber: "asc" }],
    include: {
      salePoint: { select: { id: true, name: true, kind: true } },
      orders: {
        where: { status: { in: [...LIVE_ORDER_STATUSES] } },
        include: {
          items: {
            where: { status: { not: "CANCELLED" } },
            orderBy: { createdAt: "asc" },
            select: { status: true, quantity: true, menuItemId: true, nameSnapshot: true },
          },
        },
      },
    },
  });

  const now = Date.now();

  return sessions.map((session) => {
    const items = session.orders.flatMap((order) => order.items);

    /**
     * สรุปจานบนการ์ดคิว (2026-12-21) — รวมจานเดียวกันข้ามออร์เดอร์ เรียงตามที่สั่งก่อน · รวมตะกร้าที่ยังไม่ส่งด้วย
     * (การ์ดบอก "ในบิลนี้มีอะไร" ไม่ใช่ "ครัวรู้อะไรแล้ว") · ชื่อเป็น snapshot — หน้าจอแปลตามภาษาเองด้วย menuItemId
     */
    const itemLines: { menuItemId: string; name: string; quantity: number }[] = [];
    for (const item of items) {
      const line = itemLines.find((entry) => entry.menuItemId === item.menuItemId);
      if (line) line.quantity += item.quantity;
      else itemLines.push({ menuItemId: item.menuItemId, name: item.nameSnapshot, quantity: item.quantity });
    }
    const totalItems = itemLines.reduce((sum, line) => sum + line.quantity, 0);
    const sentOrderCount = session.orders.filter((order) => order.status !== "DRAFT").length;

    return {
      id: session.id,
      queueNumber: session.queueNumber,
      customerName: session.customerName,
      openedAt: session.openedAt,
      table: session.salePoint,
      runningTotal: session.orders
        .filter((order) => order.status !== "DRAFT")
        .reduce((sum, order) => sum + order.subtotal, 0),
      /** ตะกร้าที่ยังไม่ได้กดส่งเข้าครัว — บิลที่ค้างตรงนี้คือของที่ครัวยังไม่รู้เลยว่ามี */
      draftCount: session.orders.filter((order) => order.status === "DRAFT").length,
      /** ออร์เดอร์ที่ส่งครัวแล้ว — มีอย่างน้อยหนึ่งใบ = มีของให้คิดเงิน (เงื่อนไขเดียวกับปุ่มคิดเงินในจอสั่ง) */
      sentOrderCount,
      itemLines,
      totalItems,
      /** ไม่มีของเลยทั้งที่ส่งแล้วและในตะกร้า — การ์ดจาง + ปุ่มลบ (`closeServiceSession()` ปิดได้เฉพาะบิลที่ไม่มีของเข้าครัว) */
      isEmpty: sentOrderCount === 0 && totalItems === 0,
      /** นาทีที่รอนับจากเปิดบิล ณ ตอน render — ค่าแรกของ `<Elapsed>` */
      waitedMinutes: Math.max(0, Math.floor((now - session.openedAt.getTime()) / 60_000)),
      readyItems: items
        .filter((item) => item.status === "READY")
        .reduce((sum, item) => sum + item.quantity, 0),
      pendingItems: items
        .filter((item) => item.status === "PLACED" || item.status === "IN_PROGRESS")
        .reduce((sum, item) => sum + item.quantity, 0),
    };
  });
}

export type SalePointQueueEntry = Awaited<ReturnType<typeof getOpenSalePointSessions>>[number];

/**
 * ปลายทางที่ย้าย/รวมโต๊ะไปได้ — แยกสองกลุ่มเพราะเป็นคนละการกระทำ
 *
 * `free` = โต๊ะว่าง → **ย้าย** (ปลอดภัย ย้อนกลับได้ด้วยการย้ายกลับ)
 * `occupied` = โต๊ะที่มีบิลเปิดอยู่ → **รวม** (แยกกลับไม่ได้)
 *
 * กลุ่มหลังแนบ `total` มาด้วยเสมอ เพราะคนกดต้องเห็นว่ากำลังจะรวมเงินก้อนไหน
 * เข้ากับก้อนไหน — ปุ่มที่บอกแค่ชื่อโต๊ะทำให้กดผิดโต๊ะแล้วรู้ตัวตอนคิดเงินแล้ว
 */
export async function getMoveTargets(branchId: string, currentTableId: string) {
  const tables = await prisma.salePoint.findMany({
    where: { branchId, isActive: true, kind: "DINE_IN", id: { not: currentTableId } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      serviceSessions: {
        where: { status: "OPEN" },
        orderBy: { openedAt: "desc" },
        take: 1,
        select: { id: true },
      },
    },
  });

  const free: { id: string; name: string }[] = [];
  const occupied: { id: string; name: string; sessionId: string; total: number }[] = [];

  for (const table of tables) {
    const open = table.serviceSessions[0];

    if (!open) {
      free.push({ id: table.id, name: table.name });
      continue;
    }

    // ยอดจาก getSessionBill() ตัวเดียวกับที่หน้าคิดเงินใช้ ไม่ได้บวกเอาเองที่นี่
    const bill = await getSessionBill(branchId, open.id);

    occupied.push({
      id: table.id,
      name: table.name,
      sessionId: open.id,
      total: bill?.bill.grandTotal ?? 0,
    });
  }

  return { free, occupied };
}

/**
 * เปิดบิลซื้อกลับใบใหม่ที่จุดขายที่ไม่ใช่โต๊ะนั่ง
 *
 * แยกจาก `openTableByStaff()` เพราะความหมายต่างกันจริง ไม่ใช่แค่ชื่อ:
 * เปิดโต๊ะต้องกรอกจำนวนคนและ "เข้าร่วมรอบเดิมถ้ามี" · เปิดบิลซื้อกลับไม่มี
 * จำนวนคนให้กรอก (ลูกค้าไม่ได้นั่ง) และ **ต้องได้ใบใหม่เสมอ** ซึ่ง
 * `openOrJoinServiceSession()` จัดการให้แล้วตาม `kind` ของจุดขาย
 *
 * ปฏิเสธจุดขายที่เป็นโต๊ะนั่งโดยตั้งใจ — ถ้าปล่อยผ่าน จะเปิดบิลซ้อนบนโต๊ะที่
 * ลูกค้านั่งอยู่ได้ แล้วบิลของโต๊ะนั้นจะแตกเป็นสองใบโดยไม่มีใครตั้งใจ
 */
export async function openSalePointSession(staff: CurrentStaff, tableId: string) {
  const table = await prisma.salePoint.findFirst({
    where: { id: tableId, branchId: staff.branchId, isActive: true },
  });

  if (!table) {
    return { ok: false as const, errorKey: "error.sale_point_not_found" as const };
  }

  if (isDineIn(table.kind)) {
    return { ok: false as const, errorKey: "error.sale_point_is_table" as const };
  }

  const session = await openOrJoinServiceSession({
    tableId: table.id,
    branchId: staff.branchId,
    pax: 1,
    openedByStaffId: staff.id,
  });

  await announce("table_session.changed", staff.branchId, table.id);

  return { ok: true as const, session };
}

/**
 * ความยาวสูงสุดของชื่อลูกค้า — สั้นพอที่จะไม่ดันหน้าจอแถบคิวเสียรูป
 * และยาวพอสำหรับ "คุณนัท ตึกฝั่งตรงข้าม" ที่พนักงานจดจริง
 */
export const CUSTOMER_NAME_MAX_LENGTH = 40;

/**
 * ตั้งชื่อลูกค้าของรอบขาย (ช่องทางที่ไม่ใช่โต๊ะนั่ง)
 *
 * ── ทำไมต้องมีทั้งที่มีเลขคิวแล้ว ────────────────────────────────────────
 * เลขคิวใช้เรียกของได้ก็จริง แต่ร้านจริงเรียกชื่อเมื่อคิวชนกันหลายเจ้าหรือ
 * ลูกค้าประจำสั่งทางโทรศัพท์ไว้ก่อน — ชื่อจึงเป็นของ **เพิ่มเติม** ไม่ใช่ของบังคับ
 * (ฟอร์มตอนเปิดบิลไม่ถามอะไรเลยโดยตั้งใจ ดู archive/report/2026-08-24-takeaway-screens.md)
 *
 * ── กติกา ────────────────────────────────────────────────────────────────
 * - ตั้งได้เฉพาะรอบที่ **ยังเปิดอยู่** ในสาขาของพนักงานคนนั้น
 * - ส่งค่าว่างมา = ล้างชื่อทิ้ง (คืนเป็น null) ไม่ใช่เก็บสตริงว่าง —
 *   ทุกที่ที่แสดงผลเช็คด้วย `customerName ? ...` สตริงว่างจะกลายเป็นบรรทัดเปล่า
 * - โต๊ะนั่งไม่รับ เพราะชื่อโต๊ะทำหน้าที่นี้อยู่แล้ว และช่องกรอกที่ไม่มีใครใช้
 *   คือช่องที่พนักงานจะกรอกอะไรก็ได้ลงไป
 *
 * ไม่เขียน AuditLog เพราะไม่แตะเงินและไม่ใช่สิทธิ์พิเศษ — ต่างจากส่วนลดพนักงาน
 * ที่ต้องมีเสมอ (ดู lib/server/staff-meal.ts)
 */
export async function setSessionCustomerName(
  staff: CurrentStaff,
  sessionId: string,
  rawName: string,
) {
  const session = await prisma.serviceSession.findFirst({
    where: { id: sessionId, branchId: staff.branchId, status: "OPEN" },
    include: { salePoint: { select: { id: true, kind: true } } },
  });

  if (!session) {
    return { ok: false as const, errorKey: "error.open_bill_not_found" as const };
  }

  if (!needsQueueNumber(session.salePoint.kind)) {
    return { ok: false as const, errorKey: "error.dine_in_named_by_table" as const };
  }

  const name = rawName.trim();

  if (name.length > CUSTOMER_NAME_MAX_LENGTH) {
    return {
      ok: false as const,
      errorKey: "error.customer_name_too_long" as const,
      params: { max: CUSTOMER_NAME_MAX_LENGTH },
    };
  }

  await prisma.serviceSession.update({
    where: { id: session.id },
    data: { customerName: name.length > 0 ? name : null },
  });

  await announce("table_session.changed", staff.branchId, session.salePoint.id);

  return { ok: true as const, customerName: name.length > 0 ? name : null };
}

/** จุดขายที่ไม่ใช่โต๊ะนั่งทั้งหมดของสาขา — ใช้เลือกว่าจะเปิดบิลใหม่ที่ช่องไหน */
export async function getSalePoints(branchId: string) {
  return prisma.salePoint.findMany({
    where: { branchId, isActive: true, kind: { not: "DINE_IN" } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, kind: true },
  });
}

/** แกนกลางที่ทั้งสองทางเข้าด้านบนใช้ร่วมกัน — รูปร่างผลลัพธ์ต้องเหมือนกันเสมอ */
async function buildPosDetail(
  table: Prisma.SalePointGetPayload<object>,
  session: Prisma.ServiceSessionGetPayload<object> | null,
) {
  const orders = session
    ? await prisma.order.findMany({
        where: { serviceSessionId: session.id },
        orderBy: { createdAt: "asc" },
        include: POS_ORDER_INCLUDE,
      })
    : [];

  /**
   * จำนวนรอบที่เปิดอยู่ของ "จุดขาย" นี้ (ไม่ใช่ของรอบที่เลือกมา)
   *
   * โต๊ะนั่งเป็น 0 หรือ 1 เสมอ · เคาน์เตอร์เป็นเท่าไหร่ก็ได้ — ตัวเลขนี้คือสิ่งที่
   * ทำให้ผู้เรียกรู้ว่า "การเดาว่าเป็นรอบไหน" ปลอดภัยหรือเปล่า โดยไม่ต้องยิง
   * query เองอีกรอบ (`resolveOpenSession()` ใน actions.ts ใช้ตัวนี้)
   */
  const openSessionCount = await prisma.serviceSession.count({
    where: { salePointId: table.id, status: "OPEN" },
  });

  return {
    table,
    session,
    orders,
    /** ยอดรวมของบิลที่ยังไม่ถูกยกเลิก — ตัวเลขที่จะกลายเป็นฐานของบทที่ 10 */
    runningTotal: orders
      .filter((order) => order.status !== "CANCELLED")
      .reduce((sum, order) => sum + order.subtotal, 0),
    openSessionCount,
  };
}

/** เปิดโต๊ะให้ลูกค้าจากเครื่อง POS (หรือเข้าร่วมรอบที่เปิดค้างอยู่) */
export async function openTableByStaff(staff: CurrentStaff, tableId: string, pax: number) {
  if (!Number.isFinite(pax) || pax < 1 || pax > 50) {
    return { ok: false as const, errorKey: "error.pax_range_50" as const };
  }

  const table = await prisma.salePoint.findFirst({
    where: { id: tableId, branchId: staff.branchId, isActive: true },
  });

  if (!table) {
    return { ok: false as const, errorKey: "error.table_not_found" as const };
  }

  const session = await openOrJoinServiceSession({
    tableId: table.id,
    branchId: staff.branchId,
    pax,
    openedByStaffId: staff.id,
  });

  await announce("table_session.changed", staff.branchId, table.id);

  return { ok: true as const, session };
}

/**
 * ปิดรอบโต๊ะโดยที่ยังไม่ได้รับเงิน
 *
 * ใช้กับเคส "ลูกค้าลุกไปโดยไม่ได้สั่งอะไร" หรือ "เปิดโต๊ะผิดใบ" เท่านั้น
 * จึงยอมให้ปิดได้เฉพาะรอบที่ไม่มีบิลค้างที่ส่งเข้าครัวไปแล้ว —
 * การปิดรอบที่มีของค้างต้องผ่าน `takePayment()` (บทที่ 11) เสมอ ไม่งั้นตรงนี้
 * จะกลายเป็นช่องให้ล้างบิลทิ้งโดยไม่มีร่องรอย (เคสโกงในบทที่ 13)
 *
 * ต่างกันที่ปลายทางด้วย: ที่นี่ปิดเป็น `ABANDONED` ส่วนการรับเงินปิดเป็น `CLOSED`
 * — รายงานบทที่ 15 ต้องแยกสองอย่างนี้ออกจากกันได้ (โต๊ะที่ลูกค้าหนีบิล ไม่ใช่โต๊ะที่ขายได้)
 */
export async function closeServiceSession(staff: CurrentStaff, sessionId: string, reason: string) {
  const note = reason.trim();

  if (note.length < 3) {
    return { ok: false as const, errorKey: "error.reason_too_short" as const };
  }

  const session = await prisma.serviceSession.findFirst({
    where: { id: sessionId, branchId: staff.branchId, status: "OPEN" },
    include: {
      orders: { where: { status: { not: "CANCELLED" } }, select: { id: true, status: true } },
      salePoint: { select: { kind: true } },
    },
  });

  if (!session) {
    return { ok: false as const, errorKey: "error.no_open_session" as const };
  }

  const sentToKitchen = session.orders.filter((order) => order.status !== "DRAFT");

  if (sentToKitchen.length > 0) {
    return {
      ok: false as const,
      errorKey: "error.table_has_kitchen_orders" as const,
    };
  }

  await prisma.$transaction(async (tx) => {
    // ตะกร้าที่ยังไม่ได้ส่ง (DRAFT) ทิ้งไปพร้อมรอบได้ เพราะยังไม่มีของถูกทำจริง
    await tx.order.deleteMany({ where: { serviceSessionId: session.id, status: "DRAFT" } });

    await tx.serviceSession.update({
      where: { id: session.id },
      data: { status: "ABANDONED", closedAt: new Date() },
    });

    await tx.salePoint.update({
      where: { id: session.salePointId },
      data: { status: "AVAILABLE" },
    });

    await tx.auditLog.create({
      data: {
        branchId: staff.branchId,
        staffId: staff.id,
        action: "table_session.abandon",
        entityType: "table_session",
        entityId: session.id,
        metadata: { reason: note, tableId: session.salePointId },
      },
    });
  });

  await announce("table_session.changed", staff.branchId, session.salePointId);

  // kind ของจุดขาย — หน้าจอใช้ตัดสินว่ากลับผังโต๊ะหรือแถบคิวซื้อกลับ (2026-12-21) · อ่านจาก DB ไม่ใช่จากฟอร์ม
  return { ok: true as const, kind: session.salePoint.kind };
}

/**
 * ยกเลิกรายการอาหารหนึ่งบรรทัด
 *
 * เป็นจุดที่เล่มเตือนไว้ตรง ๆ ว่าโกงกันบ่อยที่สุด กติกาที่ตั้งไว้จึงเป็น:
 *   - จำกัดตามตำแหน่ง (พนักงานเสิร์ฟยกเลิกเองไม่ได้)
 *   - บังคับกรอกเหตุผล ไม่มีทางลัด
 *   - เขียน AuditLog พร้อม snapshot ของสถานะและยอดเงิน ณ ตอนที่กด
 *     ในtransaction เดียวกับการยกเลิก — ยกเลิกสำเร็จแต่ log หายไม่ได้
 */
export async function cancelOrderItemByStaff(
  staff: CurrentStaff,
  orderItemId: string,
  reason: string,
) {
  if (!canCancelOrderItem(staff.role)) {
    return { ok: false as const, errorKey: "error.cannot_cancel_item" as const };
  }

  const note = reason.trim();

  if (note.length < 3) {
    return { ok: false as const, errorKey: "error.reason_too_short" as const };
  }

  const item = await prisma.orderItem.findFirst({
    where: { id: orderItemId, branchId: staff.branchId, status: { not: "CANCELLED" } },
    include: { order: { select: { id: true, status: true, orderNumber: true, salePointId: true } } },
  });

  if (!item) {
    return { ok: false as const, errorKey: "error.item_not_found_or_cancelled" as const };
  }

  if (item.order.status === "PAID") {
    return { ok: false as const, errorKey: "error.bill_already_paid" as const };
  }

  await prisma.$transaction(async (tx) => {
    await tx.orderItem.update({
      where: { id: item.id },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: note },
    });

    await tx.auditLog.create({
      data: {
        branchId: staff.branchId,
        staffId: staff.id,
        action: "order_item.cancel",
        entityType: "order_item",
        entityId: item.id,
        metadata: {
          reason: note,
          orderNumber: item.order.orderNumber,
          itemName: item.nameSnapshot,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
          statusBefore: item.status,
        },
      },
    });

    await recalculateOrderSubtotal(tx, item.orderId);

    /**
     * ยกเลิกรายการแล้วสถานะบิลต้องขยับตามด้วย ในtransaction เดียวกัน (บทที่ 8)
     *
     * เคสที่ทำให้ต้องมีบรรทัดนี้: บิลมีสองรายการ น้ำเสิร์ฟไปแล้ว ข้าวผัดยังไม่ได้ทำ
     * แล้วผู้จัดการยกเลิกข้าวผัดทิ้ง — ถ้าไม่ roll-up บิลจะค้างเป็น PLACED
     * ตลอดไปทั้งที่ไม่เหลืออะไรให้ครัวทำ แล้วโต๊ะนั้นจะคิดเงินไม่ได้ในบทที่ 10
     * (เพราะเงื่อนไขปิดบิลคือ SERVED → PAID)
     *
     * และถ้ายกเลิกจนหมดทั้งใบ บิลจะกลายเป็น CANCELLED เองโดยไม่ต้องมีปุ่มแยก
     */
    await syncOrderStatusFromItems(tx, item.orderId);
  });

  await announce("order_item.cancelled", staff.branchId, item.order.salePointId);

  return { ok: true as const };
}

/** ยิง event realtime หลัง commit — เหตุผลและรูปแบบเดียวกับใน lib/server/cart.ts */
async function announce(type: RealtimeEventType, branchId: string, tableId: string | null) {
  await publishRealtimeEvent({
    v: REALTIME_EVENT_VERSION,
    type,
    branchId,
    tableId,
    at: Date.now(),
  });
}
