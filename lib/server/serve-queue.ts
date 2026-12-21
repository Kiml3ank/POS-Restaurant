import "server-only";

import { prisma } from "@/lib/server/db";

/**
 * คิว "อาหารพร้อมเสิร์ฟ" ของจอพนักงานเสิร์ฟ (feedback ผู้ใช้ 2026-11-07)
 *
 * งานของพนักงานเสิร์ฟคือ "รอของพร้อม → ยกไปโต๊ะ → กดเสิร์ฟแล้ว" ไม่ใช่จอผังโต๊ะ/คิดเงินแบบผู้จัดการ
 * · หน่วยคือ **ออร์เดอร์** (หนึ่งการ์ด = ของที่พร้อมของออร์เดอร์นั้น) เรียงตามรายการที่พร้อมนานที่สุดก่อน
 * · นับเฉพาะรายการ `READY` (ครัวกดพร้อมแล้ว หรือของไม่ผ่านครัวอย่างน้ำเปล่าที่ READY ตั้งแต่ส่ง) ไม่สนสถานะบิล —
 *   บิลจ่ายแล้วแต่ของยังไม่ได้ยก ก็ยังต้องยก (กติกาเดียวกับ getKitchenTickets)
 * · `latestReadyAt` = สัญญาณให้ `<OrderChime>` ดังเมื่อมีของพร้อมใหม่ (event SSE ไม่แบกข้อมูล)
 */
export async function getServeQueue(branchId: string) {
  const orders = await prisma.order.findMany({
    where: {
      branchId,
      status: { notIn: ["DRAFT", "CANCELLED"] },
      items: { some: { status: "READY" } },
    },
    select: {
      id: true,
      orderNumber: true,
      salePoint: { select: { id: true, name: true, kind: true } },
      serviceSession: { select: { queueNumber: true } },
      items: {
        where: { status: "READY" },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          menuItemId: true,
          nameSnapshot: true,
          quantity: true,
          note: true,
          readyAt: true,
          createdAt: true,
          modifiers: { select: { modifierId: true, nameSnapshot: true }, orderBy: { nameSnapshot: "asc" } },
        },
      },
    },
    // เรียงก่อนตัด — ไม่มี orderBy แล้วเกิน 60 ใบ Postgres คืนชุดไหนก็ได้ ใบที่รอนานสุดอาจหลุดจอ
    orderBy: { placedAt: "asc" },
    take: 60,
  });

  const now = Date.now();

  const cards = orders
    .map((order) => {
      const readyTimes = order.items.map((item) => (item.readyAt ?? item.createdAt).getTime());
      const oldest = Math.min(...readyTimes);

      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        salePoint: order.salePoint,
        serviceSession: order.serviceSession,
        readySince: oldest,
        waitedMinutes: Math.max(0, Math.floor((now - oldest) / 60_000)),
        newestReadyAt: Math.max(...readyTimes),
        items: order.items.map((item) => ({
          id: item.id,
          name: item.nameSnapshot,
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          note: item.note,
          modifiers: item.modifiers.map((modifier) => modifier.nameSnapshot),
          modifierRefs: item.modifiers.map((modifier) => ({ modifierId: modifier.modifierId, name: modifier.nameSnapshot })),
        })),
      };
    })
    .sort((a, b) => a.readySince - b.readySince);

  return {
    cards,
    latestReadyAt: cards.length > 0 ? Math.max(...cards.map((card) => card.newestReadyAt)) : null,
  };
}

/**
 * จำนวนชิ้นที่พร้อมเสิร์ฟทั้งร้าน — ตัวเลขบนโมดูล "พร้อมเสิร์ฟ" ของแถบข้าง POS (2026-12-21)
 *
 * กติกาเดียวกับ getServeQueue: นับรายการ `READY` ของออร์เดอร์ที่ส่งแล้ว ไม่สนว่าบิลจ่ายแล้วหรือยัง
 * (จ่ายแล้วแต่ยังไม่ได้ยก ก็ยังต้องยก) · ไม่ตัด 60 ใบแบบคิว — นับด้วย aggregate ตัวเดียว
 */
export async function countReadyItems(branchId: string): Promise<number> {
  const result = await prisma.orderItem.aggregate({
    where: {
      status: "READY",
      order: { branchId, status: { notIn: ["DRAFT", "CANCELLED"] } },
    },
    _sum: { quantity: true },
  });

  return result._sum.quantity ?? 0;
}

export type ServeCard =Awaited<ReturnType<typeof getServeQueue>>["cards"][number];
