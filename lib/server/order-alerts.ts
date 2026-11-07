import "server-only";

import { prisma } from "@/lib/server/db";

/**
 * "เวลาล่าสุดของเหตุการณ์ที่ต้องมีเสียง" ต่อจอ (feedback อาจารย์ 2026-11-07 ข้อ 3)
 *
 * ── ทำไมเสียงไม่มากับ SSE ─────────────────────────────────────────────────
 * event เป็นแค่สัญญาณให้โหลดใหม่ ห้ามแบกข้อมูล (CLAUDE.md หัวข้อ 2) และ client
 * ก็แยกไม่ออกว่าสัญญาณไหนคือ "ออร์เดอร์ใหม่" — จึงให้ server คำนวณเวลาล่าสุดมากับ
 * HTML ทุกครั้งที่ `<LiveRefresh>` สั่ง refresh แล้ว `<OrderChime>` ดังเมื่อค่านี้ **ขยับไปข้างหน้า**
 * (ค่าลดลง/เท่าเดิม = ไม่มีอะไรใหม่ · ตอนเปิดจอครั้งแรกไม่ดัง)
 *
 * คืน epoch ms หรือ null (ยังไม่เคยมี) — ส่งข้าม server→client ได้โดยไม่ต้องแปลง Date
 */

/** POS: ลูกค้าส่งออร์เดอร์จากมือถือ (ออร์เดอร์ที่พนักงานกดเองไม่ดัง — คนกดรู้อยู่แล้ว) */
export async function latestCustomerOrderAt(branchId: string): Promise<number | null> {
  const order = await prisma.order.findFirst({
    where: { branchId, placedAt: { not: null }, placedByStaffId: null },
    orderBy: { placedAt: "desc" },
    select: { placedAt: true },
  });

  return order?.placedAt?.getTime() ?? null;
}

/**
 * ครัว: มีตั๋วใหม่เข้าจอ = ออร์เดอร์ที่ส่งแล้วและมีอย่างน้อยหนึ่งรายการที่ต้องเข้าสถานี
 * (ของที่ไม่ผูกสถานี เช่น น้ำเปล่า ไม่ขึ้นจอครัว จึงไม่ควรดังที่ครัว)
 */
export async function latestKitchenOrderAt(branchId: string): Promise<number | null> {
  const order = await prisma.order.findFirst({
    where: {
      branchId,
      placedAt: { not: null },
      items: { some: { stationId: { not: null }, status: { not: "CANCELLED" } } },
    },
    orderBy: { placedAt: "desc" },
    select: { placedAt: true },
  });

  return order?.placedAt?.getTime() ?? null;
}
