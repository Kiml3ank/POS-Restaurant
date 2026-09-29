import { applyRate } from "@/lib/bill";
import type { BranchClock } from "@/lib/branch-clock";

/**
 * กติกาโปรโมชันแบบบริสุทธิ์ (spec 2026-09-29-plan-promotions-design.md §2 · §4.2)
 *
 * ไม่แตะฐาน ไม่รู้จักหน้าจอ — resolver (`lib/server/menu-resolve.ts`) · หลังร้าน · smoke ใช้ชุดเดียวกัน
 * กติกา: ไม่ซ้อนโปร (ลดมากสุดชนะ) · ลดเฉพาะราคาฐาน · ราคาหลังลดไม่ติดลบ · endMinute ไม่รวม
 */
export type PromotionRule = {
  id: string;
  kind: "PERCENT" | "AMOUNT";
  value: number;
  startDay: string;
  endDay: string | null;
  weekdays: number;
  startMinute: number | null;
  endMinute: number | null;
  isActive: boolean;
  createdAt: Date;
};

/** อยู่ในช่วงวัน (ไม่สนเวลา) — ใช้ร่วมระหว่าง "ตอนนี้ใช้ได้ไหม" กับป้ายสถานะ */
function withinDays(rule: PromotionRule, clock: BranchClock): boolean {
  return rule.startDay <= clock.dayKey && (rule.endDay === null || clock.dayKey <= rule.endDay);
}

export function isPromotionLive(rule: PromotionRule, clock: BranchClock): boolean {
  if (!rule.isActive || !withinDays(rule, clock) || (rule.weekdays & clock.weekdayBit) === 0) {
    return false;
  }

  if (rule.startMinute === null || rule.endMinute === null) {
    return true;
  }

  // endMinute ไม่รวม: "14:00–17:00" หมดตอน 17:00:00 พอดี
  return rule.startMinute <= clock.minute && clock.minute < rule.endMinute;
}

/** ส่วนลดต่อชิ้นของราคาฐาน · ไม่เกินราคา (ราคาหลังลดไม่ติดลบ) · % ปัดด้วย applyRate() ตัวเดียวกับบิล */
export function promotionUnitDiscount(rule: Pick<PromotionRule, "kind" | "value">, basePrice: number): number {
  const raw = rule.kind === "PERCENT" ? applyRate(basePrice, rule.value) : rule.value;

  return Math.max(0, Math.min(basePrice, raw));
}

/** ไม่ซ้อนโปร: ลดมากสุด · เสมอ = สร้างก่อน แล้ว id · ส่วนลด 0 = ไม่มีโปร */
export function pickPromotion<T extends PromotionRule>(
  candidates: T[],
  basePrice: number,
): { promotion: T; unitDiscount: number } | null {
  let best: { promotion: T; unitDiscount: number } | null = null;

  for (const promotion of candidates) {
    const unitDiscount = promotionUnitDiscount(promotion, basePrice);

    if (unitDiscount <= 0) {
      continue;
    }

    const created = promotion.createdAt.getTime();
    const bestCreated = best?.promotion.createdAt.getTime() ?? 0;
    const better =
      !best ||
      unitDiscount > best.unitDiscount ||
      (unitDiscount === best.unitDiscount &&
        (created < bestCreated || (created === bestCreated && promotion.id < best.promotion.id)));

    if (better) {
      best = { promotion, unitDiscount };
    }
  }

  return best;
}

export type PromotionStatus = "live" | "upcoming" | "ended" | "off";

/** ป้ายในหลังร้าน — "upcoming" รวมโปรที่อยู่ในช่วงวันแต่ยังไม่ถึงเวลา/วันในสัปดาห์ */
export function promotionStatus(rule: PromotionRule, clock: BranchClock): PromotionStatus {
  if (!rule.isActive) {
    return "off";
  }

  if (rule.endDay !== null && rule.endDay < clock.dayKey) {
    return "ended";
  }

  return isPromotionLive(rule, clock) ? "live" : "upcoming";
}
