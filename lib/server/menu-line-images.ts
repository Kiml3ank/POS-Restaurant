import "server-only";

import { prisma } from "@/lib/server/db";

/**
 * รูปเมนูของบรรทัดในตะกร้า/ออร์เดอร์ **สำหรับหน้าจอลูกค้า** (feedback อาจารย์ 2026-11-07 ข้อ 1)
 *
 * แสดงผลเท่านั้น — ใช้รูป *ปัจจุบัน* ของเมนูตัวเดียวกัน (`menuItemId`) ไม่ใช่ snapshot ของบิล
 * (บิลไม่เคยเก็บรูป และรูปไม่มีผลกับเงิน) · เมนูที่ไม่มีรูปไม่อยู่ใน Map → หน้าจอไม่วาดช่องรูป
 * · กรองด้วย `tenantId` ของโต๊ะเสมอ (เหตุผลเดียวกับ `getLineNameTranslations()`)
 */
export async function getLineImages(
  tenantId: string,
  lines: { menuItemId: string }[],
): Promise<Map<string, string>> {
  const images = new Map<string, string>();
  const itemIds = [...new Set(lines.map((line) => line.menuItemId))];

  if (itemIds.length === 0) {
    return images;
  }

  const rows = await prisma.menuItem.findMany({
    where: { tenantId, id: { in: itemIds }, imageUrl: { not: null } },
    select: { id: true, imageUrl: true },
  });

  for (const row of rows) {
    if (row.imageUrl) images.set(row.id, row.imageUrl);
  }

  return images;
}
