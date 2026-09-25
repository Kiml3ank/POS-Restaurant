import "server-only";

import type { OrderItemStatus, OrderStatus } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/server/db";

/**
 * แถบ "Món đang hot" / "Món bạn hay gọi" บนหน้าเมนูลูกค้า (ขั้นที่ 5a)
 *
 * **เป็นการนับ ไม่ใช่ ML** — หน่วยคือจำนวนรอบขายที่ต่างกัน ไม่ใช่จำนวนชิ้น
 * (โต๊ะเดียวสั่งน้ำ 20 ขวดต้องไม่ขึ้นอันดับหนึ่ง)
 *
 * ไฟล์นี้ **ไม่ตัดสินว่าเมนูขายได้ไหม** และไม่คืนชื่อ/ราคา — หน้าจอกรองด้วยเมนูที่ `getCustomerMenu()`
 * โหลดมาแล้ว (ขายได้ = ตัดสินที่ menu-resolve.ts ที่เดียว) ผ่าน `pickSuggestions()`
 */

export const HOT_WINDOW_DAYS = 7;
export const HOT_MIN_SESSIONS = 3;
export const HOT_LIMIT = 5;
/** hot เหลือน้อยกว่านี้หลังกรอง = ซ่อนทั้งแถบ (ร้านใหม่ไม่โชว์อันดับจากไม่กี่บิล) */
export const HOT_MIN_SHOWN = 3;
export const FAVORITES_LIMIT = 4;

export type RankedItem = { menuItemId: string; sessionCount: number; lastOrderedAt: Date };

/** ของในตะกร้ายังไม่ใช่การขาย · ของที่ยกเลิกไม่ใช่ความนิยม — กรองทั้งระดับรายการและระดับออร์เดอร์ */
const NOT_COUNTED_ITEM: OrderItemStatus[] = ["DRAFT", "CANCELLED"];
const NOT_COUNTED_ORDER: OrderStatus[] = ["DRAFT", "CANCELLED"];

type Row = { menuItemId: string; order: { serviceSessionId: string | null; placedAt: Date | null } };

function rank(rows: Row[]): RankedItem[] {
  const buckets = new Map<string, { sessions: Set<string>; last: Date }>();

  for (const row of rows) {
    const { serviceSessionId, placedAt } = row.order;

    if (!serviceSessionId || !placedAt) {
      continue;
    }

    const bucket = buckets.get(row.menuItemId) ?? { sessions: new Set<string>(), last: placedAt };
    bucket.sessions.add(serviceSessionId);
    if (placedAt > bucket.last) {
      bucket.last = placedAt;
    }
    buckets.set(row.menuItemId, bucket);
  }

  return [...buckets.entries()]
    .map(([menuItemId, bucket]) => ({
      menuItemId,
      sessionCount: bucket.sessions.size,
      lastOrderedAt: bucket.last,
    }))
    .sort(
      (a, b) =>
        b.sessionCount - a.sessionCount ||
        b.lastOrderedAt.getTime() - a.lastOrderedAt.getTime() ||
        (a.menuItemId < b.menuItemId ? -1 : a.menuItemId > b.menuItemId ? 1 : 0),
    );
}

const ROW_SELECT = {
  menuItemId: true,
  order: { select: { serviceSessionId: true, placedAt: true } },
} as const;

/** เมนูฮิตของร้านนี้ใน 7 × 24 ชม. ล่าสุด — ผ่านเกณฑ์ ≥ 3 รอบแล้ว ยังไม่กรองขายได้/ไม่ตัดจำนวน */
export async function getHotItems(branchId: string, now: Date = new Date()): Promise<RankedItem[]> {
  const since = new Date(now.getTime() - HOT_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const rows = await prisma.orderItem.findMany({
    where: {
      branchId,
      status: { notIn: NOT_COUNTED_ITEM },
      order: { branchId, status: { notIn: NOT_COUNTED_ORDER }, placedAt: { gte: since, lte: now } },
    },
    select: ROW_SELECT,
  });

  return rank(rows).filter((row) => row.sessionCount >= HOT_MIN_SESSIONS);
}

/**
 * เมนูที่เครื่องนี้เคยสั่งในรอบก่อน ๆ (ทุกสาขาในเชน — แถว CustomerDevice เป็นของเชนเดียวอยู่แล้ว)
 * ไม่นับรอบปัจจุบัน: ของที่เพิ่งสั่งไปไม่ใช่ "เคยสั่ง"
 * ผู้เรียกต้องตรวจความยินยอมก่อน (`currentGuestDeviceId()` คืน null = ห้ามเรียก)
 */
export async function getDeviceFavorites(customerDeviceId: string, excludeSessionId: string): Promise<RankedItem[]> {
  const rows = await prisma.orderItem.findMany({
    where: {
      status: { notIn: NOT_COUNTED_ITEM },
      order: {
        customerDeviceId,
        status: { notIn: NOT_COUNTED_ORDER },
        placedAt: { not: null },
        serviceSessionId: { not: excludeSessionId },
      },
    },
    select: ROW_SELECT,
  });

  return rank(rows);
}

/**
 * กรองด้วยเมนูที่ขายได้ **ก่อน** ตัดจำนวน — ไม่งั้นของหมด 2 ตัวในห้าอันดับทำให้แถบเหลือ 3
 * เหลือน้อยกว่า `minShown` = รายการว่าง (หน้าจอซ่อนแถบ)
 */
export function pickSuggestions(
  ranked: RankedItem[],
  sellableIds: ReadonlySet<string>,
  limit: number,
  minShown: number,
): RankedItem[] {
  const picked = ranked.filter((row) => sellableIds.has(row.menuItemId)).slice(0, limit);
  return picked.length < minShown ? [] : picked;
}
