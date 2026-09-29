import "server-only";

import { branchClock } from "@/lib/branch-clock";
import type { Prisma } from "@/lib/generated/prisma/client";
import { isPromotionLive, type PromotionRule } from "@/lib/promotion";
import { startOfBranchDayUtc } from "@/lib/server/branch-time";
import { prisma } from "@/lib/server/db";

/**
 * โหลดโปรของร้าน (spec โปรโมชัน 2026-09-29 §4.3)
 *
 * **ไฟล์นี้ไม่คิดราคา** — ที่เดียวที่คิดราคาโปรคือ `menu-resolve.ts` (ลูกค้า · POS · ตะกร้า · หลังร้านใช้ตัวเดียวกัน)
 * ที่นี่แค่ตอบว่า "โปรไหนใช้กับร้านนี้" และ "ชุดโปรจะเปลี่ยนเมื่อไหร่"
 */
type Db = Prisma.TransactionClient | typeof prisma;

export type LoadedPromotion = PromotionRule & {
  name: string;
  translations: unknown;
  itemIds: Set<string>;
  categoryIds: Set<string>;
};

/** โปรที่เปิดอยู่และใช้กับร้านนี้ (ไม่มีแถว PromotionBranch = ทุกร้าน) — ยังไม่กรองเวลา */
export async function loadBranchPromotions(
  branch: { id: string; tenantId: string },
  db: Db = prisma,
): Promise<LoadedPromotion[]> {
  const rows = await db.promotion.findMany({
    where: {
      tenantId: branch.tenantId,
      isActive: true,
      OR: [{ branches: { none: {} } }, { branches: { some: { branchId: branch.id } } }],
    },
    include: { items: { select: { menuItemId: true } }, categories: { select: { categoryId: true } } },
  });

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    value: row.value,
    startDay: row.startDay,
    endDay: row.endDay,
    weekdays: row.weekdays,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    isActive: row.isActive,
    createdAt: row.createdAt,
    name: row.name,
    translations: row.translations,
    itemIds: new Set(row.items.map((item) => item.menuItemId)),
    categoryIds: new Set(row.categories.map((category) => category.categoryId)),
  }));
}

export function livePromotionsAt(all: LoadedPromotion[], timezone: string, now: Date): LoadedPromotion[] {
  const clock = branchClock(timezone, now);

  return all.filter((promotion) => isPromotionLive(promotion, clock));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * เวลาที่ "ชุดโปรที่ใช้งาน" ของร้านจะเปลี่ยนครั้งถัดไป ภายใน 24 ชม. (spec §6.4) — null = ไม่เปลี่ยน
 *
 * หน้าที่เปิดค้าง (เมนูลูกค้า · หน้าโต๊ะ POS) ตั้งเวลาโหลดใหม่ตามค่านี้ เพราะตอน 17:00 ไม่มี event อะไรเกิดขึ้นเลย
 * ผู้สมัคร = เที่ยงคืน + นาทีเริ่ม/จบของทุกโปร ของวันนี้และพรุ่งนี้ (ตามเวลาร้าน) · คืนตัวแรกที่ชุด id ต่างจากตอนนี้
 * — ขอบที่ไม่มีอะไรเปลี่ยน (เช่นเที่ยงคืนของโปรทั้งวันที่ยังไม่หมด) จึงไม่ทำให้จอโหลดใหม่เปล่า ๆ
 */
export async function nextPromotionChangeAt(
  branch: { id: string; tenantId: string; timezone: string },
  now: Date = new Date(),
): Promise<Date | null> {
  const all = await loadBranchPromotions(branch);

  if (all.length === 0) {
    return null;
  }

  const liveKey = (at: Date) =>
    livePromotionsAt(all, branch.timezone, at)
      .map((promotion) => promotion.id)
      .sort()
      .join(",");
  const current = liveKey(now);
  const today = branchClock(branch.timezone, now).dayKey;
  const minutes = new Set<number>([0]);

  for (const promotion of all) {
    if (promotion.startMinute !== null) minutes.add(promotion.startMinute);
    if (promotion.endMinute !== null) minutes.add(promotion.endMinute);
  }

  const candidates: Date[] = [];

  for (const addDays of [0, 1]) {
    const midnight = startOfBranchDayUtc(today, branch.timezone, addDays);

    if (!midnight) continue;

    for (const minute of minutes) {
      const at = new Date(midnight.getTime() + minute * 60_000);

      if (at > now && at.getTime() - now.getTime() <= DAY_MS) {
        candidates.push(at);
      }
    }
  }

  candidates.sort((a, b) => a.getTime() - b.getTime());

  return candidates.find((at) => liveKey(at) !== current) ?? null;
}
